package api_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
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

	jobRepo := repositories.NewInMemoryJobRepository()
	buildRepo := repositories.NewFilesystemBuildRepository(sb)
	artifactRepo := repositories.NewFilesystemArtifactRepository(sb)

	hdlParser := services.NewHDLParserService()
	pipelineService := services.NewPipelineService()
	toolchainService := services.NewToolchainService()
	hub := websocket.NewHub(log)
	go hub.Run()

	pm := services.NewSessionProjectManager(sb, hub)
	buildService := services.NewBuildService(buildRepo)
	artifactService := services.NewArtifactService(artifactRepo, pm)

	sched := scheduler.New(1)
	toolchainRegistry := toolchains.NewRegistry()
	_ = toolchainRegistry.Discover(log)

	jobService := services.NewJobService(jobRepo, pm, hdlParser, pipelineService, toolchainService, sb, sched, toolchainRegistry, buildService, artifactService, hub)
	sessionService := services.NewSessionService()

	api.RegisterRoutes(router, pm, jobService, buildService, artifactService, toolchainService, hdlParser, sessionService, sb, hub, log, toolchainRegistry)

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

	// Create a dummy file top.v via the API so it registers in the session project manager
	wFile := httptest.NewRecorder()
	filePayload := `{"path": "top.v", "content": "module top; endmodule;"}`
	reqFile, _ := http.NewRequest("POST", "/api/v1/project/"+createdProject.ID+"/file", strings.NewReader(filePayload))
	reqFile.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(wFile, reqFile)
	assert.Equal(t, http.StatusCreated, wFile.Code)

	return &createdProject
}

func TestCompileJobSubmission(t *testing.T) {
	t.Setenv("SKIP_TOOLCHAIN_EXECUTION", "true")
	router, cleanup := setupTestRouter()
	defer cleanup()

	project := createTestProject(t, router)

	// Submit a compile job
	w := httptest.NewRecorder()
	jobPayload := `{"projectId": "` + project.ID + `", "topModule": "top"}`
	req, _ := http.NewRequest("POST", "/api/v1/compile", strings.NewReader(jobPayload))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusAccepted, w.Code)

	var job domain.Job
	err := json.Unmarshal(w.Body.Bytes(), &job)
	assert.NoError(t, err)
	assert.NotEmpty(t, job.ID)
	assert.Equal(t, domain.StatusQueued, job.Status)

	// Wait for the job to complete (poll up to 2s to avoid flakiness under Windows I/O)
	var finalJob domain.Job
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		w = httptest.NewRecorder()
		req, _ = http.NewRequest("GET", "/api/v1/job/"+job.ID, nil)
		router.ServeHTTP(w, req)
		assert.Equal(t, http.StatusOK, w.Code)
		_ = json.Unmarshal(w.Body.Bytes(), &finalJob)
		if finalJob.Status != domain.StatusQueued && finalJob.Status != domain.StatusRunning {
			break
		}
		time.Sleep(25 * time.Millisecond)
	}
	assert.Equal(t, domain.StatusCompleted, finalJob.Status)
	assert.Equal(t, 100, finalJob.Progress)
	assert.NotEmpty(t, finalJob.Logs)
	assert.NotEmpty(t, finalJob.Artifacts)
}

func TestCompileValidationErrors(t *testing.T) {
	router, cleanup := setupTestRouter()
	defer cleanup()

	project := createTestProject(t, router)

	// 1. Compile without topModule
	w := httptest.NewRecorder()
	jobPayload1 := `{"projectId": "` + project.ID + `"}`
	req, _ := http.NewRequest("POST", "/api/v1/compile", strings.NewReader(jobPayload1))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)
	assert.Equal(t, http.StatusAccepted, w.Code)

	var job1 domain.Job
	json.Unmarshal(w.Body.Bytes(), &job1)
	time.Sleep(100 * time.Millisecond)

	w = httptest.NewRecorder()
	req, _ = http.NewRequest("GET", "/api/v1/job/"+job1.ID, nil)
	router.ServeHTTP(w, req)
	var finalJob1 domain.Job
	json.Unmarshal(w.Body.Bytes(), &finalJob1)
	assert.Equal(t, domain.StatusFailed, finalJob1.Status)

	// 2. Compile with non-existent topModule
	w = httptest.NewRecorder()
	jobPayload2 := `{"projectId": "` + project.ID + `", "topModule": "nonexistent"}`
	req, _ = http.NewRequest("POST", "/api/v1/compile", strings.NewReader(jobPayload2))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)
	assert.Equal(t, http.StatusAccepted, w.Code)

	var job2 domain.Job
	json.Unmarshal(w.Body.Bytes(), &job2)
	time.Sleep(100 * time.Millisecond)

	w = httptest.NewRecorder()
	req, _ = http.NewRequest("GET", "/api/v1/job/"+job2.ID, nil)
	router.ServeHTTP(w, req)
	var finalJob2 domain.Job
	json.Unmarshal(w.Body.Bytes(), &finalJob2)
	assert.Equal(t, domain.StatusFailed, finalJob2.Status)
}

func TestCreateProjectFromExample(t *testing.T) {
	router, cleanup := setupTestRouter()
	defer cleanup()

	w := httptest.NewRecorder()
	createPayload := `{"name": "Counter Project", "example": "counter"}`
	req, _ := http.NewRequest("POST", "/api/v1/project/create", strings.NewReader(createPayload))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusCreated, w.Code)

	var createdProject domain.Project
	err := json.Unmarshal(w.Body.Bytes(), &createdProject)
	assert.NoError(t, err)
	assert.Equal(t, "top", createdProject.TopModule)
}
