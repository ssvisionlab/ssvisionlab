package api_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"ssvisionlab/engineering-kernel/internal/api"
	"ssvisionlab/engineering-kernel/internal/config"
	"ssvisionlab/engineering-kernel/internal/jobs"
	"ssvisionlab/engineering-kernel/internal/logger"
	"ssvisionlab/engineering-kernel/internal/websocket"
	"ssvisionlab/engineering-kernel/internal/workspace"
)

func TestHealthCheckAndTools(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()

	log := logger.New("development")
	hub := websocket.NewHub(log)
	jobManager := jobs.NewManager(log, hub)
	workspaceService := workspace.NewService("test_jobs", log)

	api.RegisterRoutes(router, jobManager, workspaceService, hub, log)

	// Test Health Endpoint
	req, _ := http.NewRequest("GET", "/api/health", nil)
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
	req2, _ := http.NewRequest("GET", "/api/tools", nil)
	w2 := httptest.NewRecorder()
	router.ServeHTTP(w2, req2)

	if w2.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", w2.Code)
	}

	var toolsResp config.ToolStatus
	if err := json.Unmarshal(w2.Body.Bytes(), &toolsResp); err != nil {
		t.Fatal(err)
	}
}
