package api

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/mock"
	"ssvisionlab/engineering-kernel/internal/domain/entities"
	"ssvisionlab/engineering-kernel/internal/engineering/boards"
	"ssvisionlab/engineering-kernel/internal/infrastructure/websocket"
)

// Mock services
type MockProjectService struct {
	mock.Mock
}

func (m *MockProjectService) CreateProject(name string) (*entities.Project, error) {
	args := m.Called(name)
	if args.Get(0) == nil {
		return nil, args.Error(1)
	}
	return args.Get(0).(*entities.Project), args.Error(1)
}

func (m *MockProjectService) GetProject(id string) (*entities.Project, error) {
	args := m.Called(id)
	if args.Get(0) == nil {
		return nil, args.Error(1)
	}
	return args.Get(0).(*entities.Project), args.Error(1)
}

func (m *MockProjectService) ListFiles(id string) ([]entities.File, error) {
	args := m.Called(id)
	if args.Get(0) == nil {
		return nil, args.Error(1)
	}
	return args.Get(0).([]entities.File), args.Error(1)
}

func (m *MockProjectService) SaveFiles(id string, files []entities.File) error {
	args := m.Called(id, files)
	return args.Error(0)
}

func (m *MockProjectService) ListProjects() ([]*entities.Project, error) {
	args := m.Called()
	if args.Get(0) == nil {
		return nil, args.Error(1)
	}
	return args.Get(0).([]*entities.Project), args.Error(1)
}

func (m *MockProjectService) GetWorkspacePath(id string) (string, error) {
	args := m.Called(id)
	return args.String(0), args.Error(1)
}

type MockJobService struct {
	mock.Mock
}

func (m *MockJobService) GetJob(id string) (*entities.Job, error) {
	args := m.Called(id)
	if args.Get(0) == nil {
		return nil, args.Error(1)
	}
	return args.Get(0).(*entities.Job), args.Error(1)
}

func (m *MockJobService) CancelJob(id string) (bool, error) {
	args := m.Called(id)
	return args.Bool(0), args.Error(1)
}

func (m *MockJobService) SubmitJob(projectID, tool string, inputs map[string]interface{}) (*entities.Job, error) {
	args := m.Called(projectID, tool, inputs)
	if args.Get(0) == nil {
		return nil, args.Error(1)
	}
	return args.Get(0).(*entities.Job), args.Error(1)
}

type MockArtifactRepository struct {
	mock.Mock
}

func (m *MockArtifactRepository) Save(artifact *entities.Artifact, content []byte) error {
	args := m.Called(artifact, content)
	return args.Error(0)
}

func (m *MockArtifactRepository) Get(id string) (*entities.Artifact, []byte, error) {
	args := m.Called(id)
	if args.Get(0) == nil {
		return nil, nil, args.Error(2)
	}
	return args.Get(0).(*entities.Artifact), args.Get(1).([]byte), args.Error(2)
}

func (m *MockArtifactRepository) List(projectID string) ([]entities.Artifact, error) {
	args := m.Called(projectID)
	if args.Get(0) == nil {
		return nil, args.Error(1)
	}
	return args.Get(0).([]entities.Artifact), args.Error(1)
}

func setupRouter() (*gin.Engine, *MockProjectService, *MockJobService, *MockArtifactRepository, *boards.Registry, *websocket.Hub, *slog.Logger) {
	gin.SetMode(gin.TestMode)
	router := gin.New()

	ps := new(MockProjectService)
	js := new(MockJobService)
	ar := new(MockArtifactRepository)
	br := boards.NewRegistry()
	hub := websocket.NewHub(slog.New(slog.NewTextHandler(os.Stdout, nil)))
	log := slog.New(slog.NewTextHandler(os.Stdout, nil))

	RegisterRoutes(router, ps, js, ar, br, hub, log)

	return router, ps, js, ar, br, hub, log
}

func TestHealthCheck(t *testing.T) {
	router, _, _, _, _, _, _ := setupRouter()

	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodGet, "/api/v1/health", nil)
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	assert.JSONEq(t, `{"status":"ok"}`, w.Body.String())
}

func TestGetToolsStatus(t *testing.T) {
	router, _, _, _, _, _, _ := setupRouter()

	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodGet, "/api/v1/tools", nil)
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	assert.JSONEq(t, `{"iverilog":true,"vvp":true,"yosys":true,"nextpnr":true,"openFPGALoader":false}`, w.Body.String())
}

func TestListBoards(t *testing.T) {
	router, _, _, _, br, _, _ := setupRouter()

	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodGet, "/api/v1/boards", nil)
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	expected, _ := json.Marshal(br.List())
	assert.JSONEq(t, string(expected), w.Body.String())
}

func TestCreateProject(t *testing.T) {
	router, ps, _, _, _, _, _ := setupRouter()

	project := &entities.Project{ID: "1", Name: "test"}
	ps.On("CreateProject", "test").Return(project, nil)

	body, _ := json.Marshal(createRequest{Name: "test"})
	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodPost, "/api/v1/project/create", bytes.NewBuffer(body))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusCreated, w.Code)
	expected, _ := json.Marshal(project)
	assert.JSONEq(t, string(expected), w.Body.String())
}

func TestOpenProject(t *testing.T) {
	router, ps, _, _, _, _, _ := setupRouter()

	project := &entities.Project{ID: "1", Name: "test"}
	files := []entities.File{{Path: "file.v", Content: "content"}}
	ps.On("GetProject", "1").Return(project, nil)
	ps.On("ListFiles", "1").Return(files, nil)

	body, _ := json.Marshal(openRequest{ProjectID: "1"})
	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodPost, "/api/v1/project/open", bytes.NewBuffer(body))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	expected, _ := json.Marshal(gin.H{"project": project, "files": files})
	assert.JSONEq(t, string(expected), w.Body.String())
}

func TestSaveProject(t *testing.T) {
	router, ps, _, _, _, _, _ := setupRouter()

	files := []entities.File{{Path: "file.v", Content: "new content"}}
	ps.On("SaveFiles", "1", files).Return(nil)

	body, _ := json.Marshal(saveRequest{ProjectID: "1", Files: files})
	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodPost, "/api/v1/project/save", bytes.NewBuffer(body))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	assert.JSONEq(t, `{"status":"project files saved"}`, w.Body.String())
}

func TestListProjects(t *testing.T) {
	router, ps, _, _, _, _, _ := setupRouter()

	projects := []*entities.Project{{ID: "1", Name: "test"}}
	ps.On("ListProjects").Return(projects, nil)

	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodGet, "/api/v1/project/list", nil)
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	expected, _ := json.Marshal(projects)
	assert.JSONEq(t, string(expected), w.Body.String())
}

func TestGetJobStatus(t *testing.T) {
	router, _, js, _, _, _, _ := setupRouter()

	job := &entities.Job{ID: "1", Status: "running"}
	js.On("GetJob", "1").Return(job, nil)

	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodGet, "/api/v1/job/1", nil)
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	expected, _ := json.Marshal(job)
	assert.JSONEq(t, string(expected), w.Body.String())
}

func TestCancelJob(t *testing.T) {
	router, _, js, _, _, _, _ := setupRouter()

	js.On("CancelJob", "1").Return(true, nil)

	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodPost, "/api/v1/job/1/cancel", nil)
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	assert.JSONEq(t, `{"cancelled":true}`, w.Body.String())
}

func TestGetArtifact(t *testing.T) {
	router, _, _, ar, _, _, _ := setupRouter()

	artifact := &entities.Artifact{ID: "1", Type: "log"}
	content := []byte("log content")
	ar.On("Get", "1").Return(artifact, content, nil)

	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodGet, "/api/v1/artifacts/1", nil)
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	expected, _ := json.Marshal(gin.H{"artifact": artifact, "content": "log content"})
	assert.JSONEq(t, string(expected), w.Body.String())
}

func TestGetArtifactMetadata(t *testing.T) {
	router, _, _, ar, _, _, _ := setupRouter()

	artifact := &entities.Artifact{ID: "1", Type: "log"}
	ar.On("Get", "1").Return(artifact, []byte{}, nil)

	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodGet, "/api/v1/artifacts/1/metadata", nil)
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	expected, _ := json.Marshal(artifact)
	assert.JSONEq(t, string(expected), w.Body.String())
}

func TestDownloadArtifact(t *testing.T) {
	router, _, _, ar, _, _, _ := setupRouter()

	artifact := &entities.Artifact{ID: "1", Type: "log.txt"}
	content := []byte("log content")
	ar.On("Get", "1").Return(artifact, content, nil)

	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodGet, "/api/v1/artifacts/1/download", nil)
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	assert.Equal(t, "attachment; filename=log.txt", w.Header().Get("Content-Disposition"))
	assert.Equal(t, "application/octet-stream", w.Header().Get("Content-Type"))
	assert.Equal(t, "log content", w.Body.String())
}


func TestCompileHandler(t *testing.T) {
	router, ps, js, _, _, _, _ := setupRouter()

	files := []entities.File{{Path: "file.v", Content: "content"}}
	ps.On("SaveFiles", "1", files).Return(nil)

	job := &entities.Job{ID: "job-1", Status: "queued"}
	js.On("SubmitJob", "1", "iverilog", mock.Anything).Return(job, nil)

	body, _ := json.Marshal(compilePayload{ProjectID: "1", Files: files})
	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodPost, "/api/v1/compile", bytes.NewBuffer(body))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusAccepted, w.Code)
	expected, _ := json.Marshal(job)
	assert.JSONEq(t, string(expected), w.Body.String())
}

func TestSimulateHandler(t *testing.T) {
	router, _, js, _, _, _, _ := setupRouter()

	job := &entities.Job{ID: "job-2", Status: "queued"}
	js.On("SubmitJob", "1", "vvp", mock.Anything).Return(job, nil)

	body, _ := json.Marshal(simulatePayload{ProjectID: "1", ExecutablePath: "output.vvp"})
	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodPost, "/api/v1/simulate", bytes.NewBuffer(body))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusAccepted, w.Code)
	expected, _ := json.Marshal(job)
	assert.JSONEq(t, string(expected), w.Body.String())
}

func TestSynthesizeHandler(t *testing.T) {
	router, ps, js, _, _, _, _ := setupRouter()

	files := []entities.File{{Path: "file.v", Content: "content"}}
	ps.On("SaveFiles", "1", files).Return(nil)

	job := &entities.Job{ID: "job-3", Status: "queued"}
	js.On("SubmitJob", "1", "yosys", mock.Anything).Return(job, nil)

	body, _ := json.Marshal(synthesizePayload{ProjectID: "1", Files: files, TopModule: "top"})
	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodPost, "/api/v1/synthesize", bytes.NewBuffer(body))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusAccepted, w.Code)
	expected, _ := json.Marshal(job)
	assert.JSONEq(t, string(expected), w.Body.String())
}

func TestPnrHandler(t *testing.T) {
	router, _, js, _, _, _, _ := setupRouter()

	job := &entities.Job{ID: "job-4", Status: "queued"}
	js.On("SubmitJob", "1", "nextpnr", mock.Anything).Return(job, nil)

	body, _ := json.Marshal(pnrPayload{ProjectID: "1", NetlistPath: "netlist.json"})
	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodPost, "/api/v1/place-route", bytes.NewBuffer(body))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusAccepted, w.Code)
	expected, _ := json.Marshal(job)
	assert.JSONEq(t, string(expected), w.Body.String())
}

func TestProgramHandler(t *testing.T) {
	router, _, js, _, _, _, _ := setupRouter()

	job := &entities.Job{ID: "job-5", Status: "queued"}
	js.On("SubmitJob", "1", "openFPGALoader", mock.Anything).Return(job, nil)

	body, _ := json.Marshal(programPayload{ProjectID: "1", BitstreamPath: "bitstream.bin"})
	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodPost, "/api/v1/program", bytes.NewBuffer(body))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusAccepted, w.Code)
	expected, _ := json.Marshal(job)
	assert.JSONEq(t, string(expected), w.Body.String())
}
