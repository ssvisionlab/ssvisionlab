package api_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"ssvisionlab/engineering-kernel/internal/api"
	"ssvisionlab/engineering-kernel/internal/domain/entities"
	"ssvisionlab/engineering-kernel/internal/engineering/boards"
	"ssvisionlab/engineering-kernel/internal/engineering/toolchains"
	"ssvisionlab/engineering-kernel/internal/infrastructure/eventbus"
	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"
	"ssvisionlab/engineering-kernel/internal/infrastructure/scheduler"
	"ssvisionlab/engineering-kernel/internal/infrastructure/websocket"
	"ssvisionlab/engineering-kernel/internal/logger"

	jobService "ssvisionlab/engineering-kernel/internal/application/jobs"
	projectService "ssvisionlab/engineering-kernel/internal/application/projects"
	artifactsStore "ssvisionlab/engineering-kernel/internal/storage/artifacts"
	jobsStore "ssvisionlab/engineering-kernel/internal/storage/jobs"
	projectsStore "ssvisionlab/engineering-kernel/internal/storage/projects"
)

func setupTestRouter() (*gin.Engine, func()) {
	gin.SetMode(gin.TestMode)
	router := gin.New()

	log := logger.New("development")
	eb := eventbus.New()
	sb, err := filesystem.NewSandbox("test_jobs_sandbox")
	if err != nil {
		panic(err)
	}

	projectRepo := projectsStore.New(sb)
	jobRepo := jobsStore.New()
	artifactRepo := artifactsStore.New(sb)

	toolReg := toolchains.NewRegistry()
	boardReg := boards.NewRegistry()

	hub := websocket.NewHub(log)
	sched := scheduler.New(4)

	ps := projectService.NewService(projectRepo, eb)
	js := jobService.NewService(jobRepo, artifactRepo, eb, sched, toolReg, sb)

	api.RegisterRoutes(router, ps, js, artifactRepo, boardReg, hub, log)

	cleanup := func() {
		_ = sb.Remove(".")
	}

	return router, cleanup
}

func TestHealthCheck(t *testing.T) {
	router, cleanup := setupTestRouter()
	defer cleanup()

	w := httptest.NewRecorder()
	req, _ := http.NewRequest("GET", "/api/v1/health", nil)
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	assert.JSONEq(t, `{"status":"ok"}`, w.Body.String())
}

func TestGetToolsStatus(t *testing.T) {
	router, cleanup := setupTestRouter()
	defer cleanup()

	w := httptest.NewRecorder()
	req, _ := http.NewRequest("GET", "/api/v1/tools", nil)
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	// a simple check to see if the response is a json
	assert.Contains(t, w.Body.String(), "iverilog")
}

func TestListBoards(t *testing.T) {
	router, cleanup := setupTestRouter()
	defer cleanup()

	w := httptest.NewRecorder()
	req, _ := http.NewRequest("GET", "/api/v1/boards", nil)
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	// a simple check to see if the response is a json array
	assert.True(t, len(w.Body.String()) > 2)
	assert.Equal(t, '[', rune(w.Body.String()[0]))
}

func TestProjectHandlers(t *testing.T) {
	router, cleanup := setupTestRouter()
	defer cleanup()

	var projectID string

	// 1. Test Create Project
	t.Run("CreateProject", func(t *testing.T) {
		w := httptest.NewRecorder()
		createPayload := `{"name": "Test Project"}`
		req, _ := http.NewRequest("POST", "/api/v1/project/create", strings.NewReader(createPayload))
		req.Header.Set("Content-Type", "application/json")
		router.ServeHTTP(w, req)

		assert.Equal(t, http.StatusCreated, w.Code)
		assert.Contains(t, w.Body.String(), "Test Project")

		var createResp entities.Project
		err := json.Unmarshal(w.Body.Bytes(), &createResp)
		assert.NoError(t, err)
		projectID = createResp.ID

		// Manually create the workspace directory for the test project
		sb, _ := filesystem.NewSandbox("test_jobs_sandbox")
		projectPath, _ := sb.ResolvePath(filepath.Join("projects", projectID, "workspace"))
		err = os.MkdirAll(projectPath, 0755)
		assert.NoError(t, err)
	})

	// 2. Test List Projects
	t.Run("ListProjects", func(t *testing.T) {
		w := httptest.NewRecorder()
		req, _ := http.NewRequest("GET", "/api/v1/project/list", nil)
		router.ServeHTTP(w, req)

		assert.Equal(t, http.StatusOK, w.Code)
		assert.Contains(t, w.Body.String(), "Test Project")
	})

	// 3. Test Open Project
	t.Run("OpenProject", func(t *testing.T) {
		w := httptest.NewRecorder()
		openPayload := `{"projectId": "` + projectID + `"}`
		req, _ := http.NewRequest("POST", "/api/v1/project/open", strings.NewReader(openPayload))
		req.Header.Set("Content-Type", "application/json")
		router.ServeHTTP(w, req)

		assert.Equal(t, http.StatusOK, w.Code)
		assert.Contains(t, w.Body.String(), "Test Project")
	})

	// 4. Test Save Project
	t.Run("SaveProject", func(t *testing.T) {
		w := httptest.NewRecorder()
		savePayload := `{
			"projectId": "` + projectID + `",
			"files": [
				{"path": "top.v", "content": "module top; endmodule"}
			]
		}`
		req, _ := http.NewRequest("POST", "/api/v1/project/save", strings.NewReader(savePayload))
		req.Header.Set("Content-Type", "application/json")
		router.ServeHTTP(w, req)

		assert.Equal(t, http.StatusOK, w.Code)
		assert.JSONEq(t, `{"status":"project files saved"}`, w.Body.String())
	})
}
