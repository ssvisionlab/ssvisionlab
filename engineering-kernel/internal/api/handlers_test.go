package api_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"ssvisionlab/engineering-kernel/internal/api"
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

func TestHealthCheckAndTools(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()

	log := logger.New("development")
	eb := eventbus.New()
	sb, err := filesystem.NewSandbox("test_jobs_sandbox")
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		_ = sb.Remove(".")
	}()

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

	// Test Health Endpoint
	req, _ := http.NewRequest("GET", "/api/v1/health", nil)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", w.Code)
	}

	var healthResp map[string]string
	if err := json.Unmarshal(w.Body.Bytes(), &healthResp); err != nil {
		t.Fatal(err)
	}
	if healthResp["status"] != "ok" {
		t.Fatalf("expected status ok, got %s", healthResp["status"])
	}

	// Test Tools Endpoint
	req2, _ := http.NewRequest("GET", "/api/v1/tools", nil)
	w2 := httptest.NewRecorder()
	router.ServeHTTP(w2, req2)

	if w2.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", w2.Code)
	}
}
