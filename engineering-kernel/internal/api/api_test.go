package api

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/mock"
	"ssvisionlab/engineering-kernel/internal/application/services"
	"ssvisionlab/engineering-kernel/internal/domain"
	"ssvisionlab/engineering-kernel/internal/engineering/parser"
	"ssvisionlab/engineering-kernel/internal/engineering/toolchains"
	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"
	"ssvisionlab/engineering-kernel/internal/infrastructure/websocket"
)

// Mock Services
type MockHDLParserService struct{ mock.Mock }

func (m *MockHDLParserService) AnalyzeProject(workspace *domain.Workspace) (*services.AnalysisResult, error) {
	args := m.Called(workspace)
	return args.Get(0).(*services.AnalysisResult), args.Error(1)
}
func (m *MockHDLParserService) GetDiagnostics(projectID, filePath, content string, sb *filesystem.Sandbox, ts services.ToolchainService) (*services.DiagnosticsResult, error) {
	args := m.Called(projectID, filePath, content, sb, ts)
	return args.Get(0).(*services.DiagnosticsResult), args.Error(1)
}
func (m *MockHDLParserService) GetSymbols(workspace *domain.Workspace, filePath string, line, column int, name string) ([]services.SymbolInfo, error) {
	args := m.Called(workspace, filePath, line, column, name)
	return args.Get(0).([]services.SymbolInfo), args.Error(1)
}
func (m *MockHDLParserService) ParseProject(workspace *domain.Workspace) (*parser.AST, error) {
	args := m.Called(workspace)
	return args.Get(0).(*parser.AST), args.Error(1)
}
func (m *MockHDLParserService) Elaborate(ast *parser.AST) (*parser.ElaboratedDesignModel, string, error) {
	args := m.Called(ast)
	return args.Get(0).(*parser.ElaboratedDesignModel), args.String(1), args.Error(2)
}
func (m *MockHDLParserService) GenerateBehavioralRTL(elabModel *parser.ElaboratedDesignModel) (*parser.BehavioralRTLModel, error) {
	args := m.Called(elabModel)
	return args.Get(0).(*parser.BehavioralRTLModel), args.Error(1)
}

type MockProjectService struct{ mock.Mock }

func (m *MockProjectService) CreateProject(name, example string) (*domain.Project, error) {
	args := m.Called(name, example)
	return args.Get(0).(*domain.Project), args.Error(1)
}
func (m *MockProjectService) OpenProject(id string) (*domain.Project, error) {
	args := m.Called(id)
	return args.Get(0).(*domain.Project), args.Error(1)
}
func (m *MockProjectService) RenameProject(id, newName string) error {
	args := m.Called(id, newName)
	return args.Error(0)
}
func (m *MockProjectService) DeleteProject(id string) error {
	args := m.Called(id)
	return args.Error(0)
}
func (m *MockProjectService) CloneProject(sourceID, newName string) (*domain.Project, error) {
	args := m.Called(sourceID, newName)
	return args.Get(0).(*domain.Project), args.Error(1)
}
func (m *MockProjectService) ListProjects() ([]*domain.Project, error) {
	args := m.Called()
	return args.Get(0).([]*domain.Project), args.Error(1)
}
func (m *MockProjectService) ReadFile(projectID, path string) ([]byte, error) {
	args := m.Called(projectID, path)
	return args.Get(0).([]byte), args.Error(1)
}
func (m *MockProjectService) WriteFile(projectID, path string, content []byte) error {
	args := m.Called(projectID, path, content)
	return args.Error(0)
}
func (m *MockProjectService) DeleteFile(projectID, path string) error {
	args := m.Called(projectID, path)
	return args.Error(0)
}
func (m *MockProjectService) MoveFile(projectID, oldPath, newPath string) error {
	args := m.Called(projectID, oldPath, newPath)
	return args.Error(0)
}
func (m *MockProjectService) CopyFile(projectID, srcPath, destPath string) error {
	args := m.Called(projectID, srcPath, destPath)
	return args.Error(0)
}
func (m *MockProjectService) GetWorkspace(projectID string) (*domain.Workspace, error) {
	args := m.Called(projectID)
	return args.Get(0).(*domain.Workspace), args.Error(1)
}
func (m *MockProjectService) SetTopModule(id, topModule string) error {
	args := m.Called(id, topModule)
	return args.Error(0)
}
func (m *MockProjectService) SetProjectOwner(projectID, userID string) error {
	return nil
}
func (m *MockProjectService) CanAccessProject(projectID, userID string) bool {
	return userID == ""
}
func (m *MockProjectService) ListProjectsForOwner(userID string) ([]*domain.Project, error) {
	return m.ListProjects()
}

type MockJobService struct{ mock.Mock }

func (m *MockJobService) SubmitJob(projectID, pipelineID string) (*domain.Job, error) {
	args := m.Called(projectID, pipelineID)
	return args.Get(0).(*domain.Job), args.Error(1)
}
func (m *MockJobService) SubmitJobWithOptions(projectID, pipelineID string, opts services.JobOptions) (*domain.Job, error) {
	args := m.Called(projectID, pipelineID, opts)
	return args.Get(0).(*domain.Job), args.Error(1)
}
func (m *MockJobService) SubmitEmbeddedJob(req services.EmbeddedJobRequest) (*domain.Job, error) {
	args := m.Called(req)
	return args.Get(0).(*domain.Job), args.Error(1)
}
func (m *MockJobService) GetJobStatus(id string) (*domain.Job, error) {
	args := m.Called(id)
	return args.Get(0).(*domain.Job), args.Error(1)
}
func (m *MockJobService) CancelJob(id string) error { args := m.Called(id); return args.Error(0) }
func (m *MockJobService) GetSchedulerStatus() (active int, queued int) {
	args := m.Called()
	return args.Int(0), args.Int(1)
}

type MockBuildService struct{ mock.Mock }

func (m *MockBuildService) CreateBuild(projectID string) (*domain.Build, error) {
	args := m.Called(projectID)
	return args.Get(0).(*domain.Build), args.Error(1)
}
func (m *MockBuildService) GetBuild(id string) (*domain.Build, error) {
	args := m.Called(id)
	return args.Get(0).(*domain.Build), args.Error(1)
}
func (m *MockBuildService) GetBuildHistory(projectID string) ([]*domain.Build, error) {
	args := m.Called(projectID)
	return args.Get(0).([]*domain.Build), args.Error(1)
}

type MockArtifactService struct{ mock.Mock }

func (m *MockArtifactService) RecordArtifact(projectID, buildID, tool, artifactType, path string, content []byte) (*domain.Artifact, error) {
	args := m.Called(projectID, buildID, tool, artifactType, path, content)
	return args.Get(0).(*domain.Artifact), args.Error(1)
}
func (m *MockArtifactService) GetArtifact(id string) (*domain.Artifact, error) {
	args := m.Called(id)
	return args.Get(0).(*domain.Artifact), args.Error(1)
}
func (m *MockArtifactService) GetArtifactsForBuild(buildID string) ([]*domain.Artifact, error) {
	args := m.Called(buildID)
	return args.Get(0).([]*domain.Artifact), args.Error(1)
}
func (m *MockArtifactService) DownloadArtifact(id string) ([]byte, string, error) {
	args := m.Called(id)
	return args.Get(0).([]byte), args.Get(1).(string), args.Error(2)
}

type MockToolchainService struct{ mock.Mock }

func (m *MockToolchainService) Execute(ctx context.Context, workDir, toolName string, args ...string) (stdout, stderr []byte, err error) {
	callArgs := m.Called(ctx, workDir, toolName, args)
	return callArgs.Get(0).([]byte), callArgs.Get(1).([]byte), callArgs.Error(2)
}

type MockSessionService struct{ mock.Mock }

func (m *MockSessionService) CreateSession(projectID string, ps services.ProjectService) (*services.Session, error) {
	args := m.Called(projectID, ps)
	return args.Get(0).(*services.Session), args.Error(1)
}
func (m *MockSessionService) GetSessionProjectID(id string) (string, error) {
	args := m.Called(id)
	return args.String(0), args.Error(1)
}
func (m *MockSessionService) KeepAlive(id string) error { args := m.Called(id); return args.Error(0) }
func (m *MockSessionService) ToggleInputs(id string, inputs map[string]int, ps services.ProjectService) (*services.Session, error) {
	args := m.Called(id, inputs, ps)
	return args.Get(0).(*services.Session), args.Error(1)
}
func (m *MockSessionService) DestroySession(id string) error {
	args := m.Called(id)
	return args.Error(0)
}
func (m *MockSessionService) ListSessions() []*services.Session {
	args := m.Called()
	return args.Get(0).([]*services.Session)
}
func (m *MockSessionService) Close() {}

func setupTestRouter() (*gin.Engine, *MockProjectService, *MockJobService, *MockBuildService, *MockArtifactService, *MockToolchainService) {
	gin.SetMode(gin.TestMode)
	router := gin.New()

	ps := new(MockProjectService)
	js := new(MockJobService)
	bs := new(MockBuildService)
	as := new(MockArtifactService)
	ts := new(MockToolchainService)
	hdl := new(MockHDLParserService)
	sess := new(MockSessionService)
	hub := websocket.NewHub(slog.New(slog.NewTextHandler(os.Stdout, nil)))
	log := slog.New(slog.NewTextHandler(os.Stdout, nil))
	registry := toolchains.NewRegistry()
	_ = registry.Discover(log)

	RegisterRoutes(router, ps, js, bs, as, ts, hdl, sess, nil, hub, log, registry)

	return router, ps, js, bs, as, ts
}

func TestCreateProject(t *testing.T) {
	router, ps, _, _, _, _ := setupTestRouter()

	project := &domain.Project{ID: "1", Name: "test"}
	ps.On("CreateProject", "test", "").Return(project, nil)

	body, _ := json.Marshal(createRequest{Name: "test"})
	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodPost, "/api/v1/project/create", bytes.NewBuffer(body))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusCreated, w.Code)
	expected, _ := json.Marshal(project)
	assert.JSONEq(t, string(expected), w.Body.String())
}

func TestCompileHandler(t *testing.T) {
	router, _, js, _, _, _ := setupTestRouter()

	job := &domain.Job{ID: "job-1", Status: domain.StatusQueued}
	js.On("SubmitJob", "proj-1", "compile").Return(job, nil)

	body, _ := json.Marshal(jobSubmissionRequest{ProjectID: "proj-1"})
	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodPost, "/api/v1/compile", bytes.NewBuffer(body))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusAccepted, w.Code)
	expected, _ := json.Marshal(job)
	assert.JSONEq(t, string(expected), w.Body.String())
}

func TestOpenProjectPlaintextFiles(t *testing.T) {
	router, ps, _, _, _, _ := setupTestRouter()

	project := &domain.Project{ID: "p-1", Name: "Demo", TopModule: "top"}
	ws := &domain.Workspace{
		ProjectID: "p-1",
		Files: []domain.File{
			{Path: "top.v", Content: []byte("module top; endmodule")},
		},
	}
	ps.On("OpenProject", "p-1").Return(project, nil)
	ps.On("GetWorkspace", "p-1").Return(ws, nil)

	body, _ := json.Marshal(openRequest{ProjectID: "p-1"})
	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodPost, "/api/v1/project/open", bytes.NewBuffer(body))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	var resp map[string]interface{}
	assert.NoError(t, json.Unmarshal(w.Body.Bytes(), &resp))
	assert.Equal(t, "p-1", resp["id"])
	assert.Equal(t, "Demo", resp["name"])
	files := resp["files"].([]interface{})
	first := files[0].(map[string]interface{})
	assert.Equal(t, "top.v", first["path"])
	assert.Equal(t, "module top; endmodule", first["content"])
}

func TestSaveProjectResponseShape(t *testing.T) {
	router, ps, _, _, _, _ := setupTestRouter()

	ps.On("WriteFile", "p-1", "top.v", []byte("module top; endmodule")).Return(nil)

	body, _ := json.Marshal(saveRequest{
		ProjectID: "p-1",
		Files:     []saveFile{{Path: "top.v", Content: "module top; endmodule"}},
	})
	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodPost, "/api/v1/project/save", bytes.NewBuffer(body))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code)
	var resp map[string]interface{}
	assert.NoError(t, json.Unmarshal(w.Body.Bytes(), &resp))
	assert.Equal(t, true, resp["success"])
	assert.Equal(t, "p-1", resp["projectId"])
}

func TestCompileHandlerSyncsInlineFilesAndTopModule(t *testing.T) {
	router, ps, js, _, _, _ := setupTestRouter()

	job := &domain.Job{ID: "job-2", ProjectID: "proj-2", PipelineID: "compile", Status: domain.StatusQueued}
	ps.On("WriteFile", "proj-2", "top.v", []byte("module top; endmodule")).Return(nil)
	ps.On("SetTopModule", "proj-2", "top").Return(nil)
	js.On("SubmitJob", "proj-2", "compile").Return(job, nil)

	body, _ := json.Marshal(jobSubmissionRequest{
		ProjectID: "proj-2",
		TopModule: "top",
		Files:     []saveFile{{Path: "top.v", Content: "module top; endmodule"}},
	})
	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodPost, "/api/v1/compile", bytes.NewBuffer(body))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusAccepted, w.Code)
	ps.AssertExpectations(t)
	js.AssertExpectations(t)
}

func TestEmbeddedCompileEndpoint(t *testing.T) {
	router, _, js, _, _, _ := setupTestRouter()

	job := &domain.Job{ID: "emb-1", ProjectID: "mcu-1", PipelineID: "embedded-compile", Status: domain.StatusQueued}
	js.On("SubmitEmbeddedJob", mock.AnythingOfType("services.EmbeddedJobRequest")).Return(job, nil)

	payload := `{"project":{"id":"mcu-1","name":"Blink","files":{"main.c":{"path":"main.c","content":"int main(void){return 0;}"}}},"device":{"id":"atmega328p","toolchainType":"avr-gcc","flashKb":32},"programmer":{"id":"arduino","tool":"avrdude"}}`
	w := httptest.NewRecorder()
	req, _ := http.NewRequest(http.MethodPost, "/api/compile-firmware", bytes.NewBufferString(payload))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusAccepted, w.Code)
	var resp map[string]interface{}
	assert.NoError(t, json.Unmarshal(w.Body.Bytes(), &resp))
	assert.Equal(t, "emb-1", resp["id"])
	assert.Equal(t, "emb-1", resp["jobId"])
	assert.Equal(t, string(domain.StatusQueued), resp["status"])
}
