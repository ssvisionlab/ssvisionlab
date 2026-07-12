package api_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"ssvisionlab/engineering-kernel/internal/api"
	"ssvisionlab/engineering-kernel/internal/application/services"
	"ssvisionlab/engineering-kernel/internal/domain"
	"ssvisionlab/engineering-kernel/internal/engineering/toolchains"
	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"
	"ssvisionlab/engineering-kernel/internal/infrastructure/repositories"
	"ssvisionlab/engineering-kernel/internal/infrastructure/scheduler"
	"ssvisionlab/engineering-kernel/internal/infrastructure/websocket"
	"ssvisionlab/engineering-kernel/internal/logger"
)

func setupTestRouter() (*gin.Engine, func()) {
	gin.SetMode(gin.TestMode)
	router := gin.New()

	log := logger.New("development")
	sb, err := filesystem.NewSandbox("test_workspace")
	if err != nil {
		panic(err)
	}

	projectRepo := repositories.NewFilesystemProjectRepository(sb)
	jobRepo := repositories.NewInMemoryJobRepository()
	buildRepo := repositories.NewFilesystemBuildRepository(sb)
	artifactRepo := repositories.NewFilesystemArtifactRepository(sb)
	workspaceRepo := repositories.NewFilesystemWorkspaceRepository(sb)

	hdlParser := services.NewHDLParserService()
	pipelineService := services.NewPipelineService()
	toolchainService := services.NewToolchainService()
	projectService := services.NewProjectService(projectRepo, workspaceRepo)
	sched := scheduler.New(1)
	toolchainRegistry := toolchains.NewRegistry()
	_ = toolchainRegistry.Discover(log)

	buildService := services.NewBuildService(buildRepo)
	artifactService := services.NewArtifactService(artifactRepo)
	hub := websocket.NewHub(log)
	go hub.Run()

	jobService := services.NewJobService(jobRepo, workspaceRepo, hdlParser, pipelineService, toolchainService, sb, sched, toolchainRegistry, buildService, artifactService, hub)
	sessionService := services.NewSessionService()

	api.RegisterRoutes(router, projectService, jobService, buildService, artifactService, toolchainService, hdlParser, sessionService, sb, hub, log, toolchainRegistry)

	cleanup := func() {
		_ = sb.Remove(".")
		sessionService.Close()
		hub.Close()
	}

	return router, cleanup
}

func createTestProject(t *testing.T, router *gin.Engine) *domain.Project {
	w := httptest.NewRecorder()
	createPayload := `{"name": "Test Project"}`
	req, _ := http.NewRequest("POST", "/api/v1/project/create", strings.NewReader(createPayload))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusCreated, w.Code)

	var createdProject domain.Project
	err := json.Unmarshal(w.Body.Bytes(), &createdProject)
	assert.NoError(t, err)
	assert.NotEmpty(t, createdProject.ID)

	// Manually create the workspace directory and a dummy file
	sb, _ := filesystem.NewSandbox("test_workspace")
	workspacePath, _ := sb.ResolvePath(filepath.Join("projects", createdProject.ID, "workspace"))
	err = os.MkdirAll(workspacePath, 0755)
	assert.NoError(t, err)
	err = sb.WriteFile(filepath.Join("projects", createdProject.ID, "workspace", "top.v"), []byte("module top; endmodule;"))
	assert.NoError(t, err)

	return &createdProject
}

func TestCompileJobSubmission(t *testing.T) {
	router, cleanup := setupTestRouter()
	defer cleanup()

	project := createTestProject(t, router)

	// Submit a compile job
	w := httptest.NewRecorder()
	jobPayload := `{"projectId": "` + project.ID + `"}`
	req, _ := http.NewRequest("POST", "/api/v1/compile", strings.NewReader(jobPayload))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusAccepted, w.Code)

	var job domain.Job
	err := json.Unmarshal(w.Body.Bytes(), &job)
	assert.NoError(t, err)
	assert.NotEmpty(t, job.ID)
	assert.Equal(t, domain.StatusQueued, job.Status)

	// Wait for the job to complete
	time.Sleep(100 * time.Millisecond)

	// Check the job status
	w = httptest.NewRecorder()
	req, _ = http.NewRequest("GET", "/api/v1/job/"+job.ID, nil)
	router.ServeHTTP(w, req)
	assert.Equal(t, http.StatusOK, w.Code)
	var finalJob domain.Job
	json.Unmarshal(w.Body.Bytes(), &finalJob)
	assert.Equal(t, domain.StatusCompleted, finalJob.Status)
}
