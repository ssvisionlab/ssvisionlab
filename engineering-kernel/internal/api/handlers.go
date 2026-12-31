// Package api registers the REST handlers and upgrade endpoint for WebSockets.
package api

import (
	stderrors "errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os/exec"
	"runtime"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"ssvisionlab/engineering-kernel/internal/application/services"
	"ssvisionlab/engineering-kernel/internal/domain"
	"ssvisionlab/engineering-kernel/internal/domain/errors"
	"ssvisionlab/engineering-kernel/internal/engineering/parser"
	"ssvisionlab/engineering-kernel/internal/engineering/toolchains"
	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"
	"ssvisionlab/engineering-kernel/internal/infrastructure/scheduler"
	"ssvisionlab/engineering-kernel/internal/infrastructure/websocket"
	"ssvisionlab/engineering-kernel/internal/middleware"
)

// RegisterRoutes sets up all stable REST and WebSocket endpoints under /api/v1/.
func RegisterRoutes(
	router *gin.Engine,
	projectService services.ProjectService,
	jobService services.JobService,
	buildService services.BuildService,
	artifactService services.ArtifactService,
	toolchainService services.ToolchainService,
	hdlParserService services.HDLParserService,
	sessionService services.SessionService,
	sandbox *filesystem.Sandbox,
	hub *websocket.Hub,
	log *slog.Logger,
	toolchainRegistry *toolchains.Registry,
) {
	// WebSocket upgrade endpoint
	router.GET("/ws", func(c *gin.Context) {
		projectID := c.Query("projectId")
		if projectID == "" || !projectService.CanAccessProject(projectID, middleware.FirebaseUID(c)) {
			c.JSON(http.StatusNotFound, gin.H{"error": "project not found"})
			return
		}
		hub.ServeWs(c)
	})

	v1 := router.Group("/api/v1")
	{
		v1.GET("/health", healthCheck)
		v1.GET("/tools", getToolsStatus(toolchainRegistry))

		// Project Management
		projectGroup := v1.Group("/project")
		projectGroup.Use(middleware.ProjectAccess(projectService))
		{
			projectGroup.POST("/create", createProject(projectService))
			projectGroup.POST("/open", openProject(projectService))
			projectGroup.POST("/save", saveProject(projectService))
			projectGroup.GET("/list", listProjects(projectService))
			projectGroup.POST("/:id/rename", renameProject(projectService))
			projectGroup.PUT("/:id/top", setProjectTopModule(projectService))
			projectGroup.DELETE("/:id", deleteProject(projectService))
			projectGroup.POST("/:id/clone", cloneProject(projectService))
			projectGroup.GET("/:id/builds", getBuildHistory(buildService))
			projectGroup.GET("/:id/file", getProjectFile(projectService))
			projectGroup.POST("/:id/file", createProjectFile(projectService))
			projectGroup.PUT("/:id/file", updateProjectFile(projectService))
			projectGroup.DELETE("/:id/file", deleteProjectFile(projectService))
			projectGroup.Handle("MOVE", "/:id/file", moveProjectFile(projectService))
			projectGroup.Handle("COPY", "/:id/file", copyProjectFile(projectService))
			projectGroup.GET("/:id/tree", getProjectTree(projectService))
			projectGroup.GET("/:id/symbols", getProjectSymbols(projectService, hdlParserService))
			projectGroup.GET("/:id/elaborate", getProjectElaboration(projectService, hdlParserService))
			projectGroup.GET("/:id/behavioral-rtl", getProjectBehavioralRTL(projectService, hdlParserService))
			projectGroup.GET("/:id/validate", validateProject(projectService))
			projectGroup.POST("/:id/export", exportProject(projectService))
			projectGroup.POST("/:id/import", importProject(projectService))
			projectGroup.GET("/:id/logs", getProjectLogs(projectService))
			projectGroup.DELETE("/:id/logs", clearProjectLogs(projectService))
		}

		// Session Management
		sessionGroup := v1.Group("/session")
		{
			sessionGroup.POST("/create", middleware.ProjectAccess(projectService), createSession(sessionService, projectService))
			sessionGroup.POST("/:id/keep-alive", middleware.SessionAccess(sessionService, projectService), keepAliveSession(sessionService))
			sessionGroup.POST("/:id/toggle-inputs", middleware.SessionAccess(sessionService, projectService), toggleInputs(sessionService, projectService))
			sessionGroup.DELETE("/:id", middleware.SessionAccess(sessionService, projectService), destroySession(sessionService))
		}

		// Engineering Actions
		v1.POST("/compile", middleware.ProjectAccess(projectService), compileHandler(jobService, projectService))
		v1.POST("/simulate", middleware.ProjectAccess(projectService), simulateHandler(jobService, projectService))
		v1.POST("/diagnostics", middleware.ProjectAccess(projectService), getDiagnostics(hdlParserService, sandbox, toolchainService))
		v1.POST("/synthesize", middleware.ProjectAccess(projectService), synthesizeHandler(jobService, projectService))
		v1.POST("/place-route", middleware.ProjectAccess(projectService), pnrHandler(jobService, projectService))
		v1.POST("/program", middleware.ProjectAccess(projectService), programHandler(jobService, projectService))

		// Build & Artifacts
		buildGroup := v1.Group("/build")
		buildGroup.Use(middleware.BuildAccess(buildService, projectService))
		{
			buildGroup.GET("/:id", getBuildStatus(buildService))
			buildGroup.GET("/:id/artifacts", getArtifactsForBuild(artifactService))
		}

		// Artifacts Group
		artifactGroup := v1.Group("/artifact")
		artifactGroup.Use(middleware.ArtifactAccess(artifactService, projectService))
		{
			artifactGroup.GET("/:id/download", downloadArtifact(artifactService))
		}

		// Waveform API
		v1.GET("/waveform/:buildId", middleware.BuildAccess(buildService, projectService), getWaveform(artifactService))

		// Job Control
		jobGroup := v1.Group("/job")
		jobGroup.Use(middleware.JobAccess(jobService, projectService))
		{
			jobGroup.GET("/:id", getJobStatus(jobService))
			jobGroup.POST("/:id/cancel", cancelJob(jobService))
		}

		// Metrics and Plugins
		v1.GET("/metrics", getMetrics(jobService, sessionService))
		v1.GET("/plugins/boards", getPluginBoards(toolchainService))
		v1.GET("/plugins/toolchains", getPluginToolchains(toolchainService))
		v1.GET("/plugins", getPlugins(toolchainService))
	}

	// Optional embedded firmware routes (non-v1 paths expected by frontend)
	registerEmbeddedRoutes(router, projectService, jobService)
	// Universal Python circuit solver endpoint
	registerSolveCircuitRoute(router, log)
}

// RegisterBackendV2Routes wires the Supabase-backed quota/explain, Google OAuth
// exchange, public Custom IC REST API, and black-box /api/simulate endpoints.
func RegisterBackendV2Routes(
	router *gin.Engine,
	log *slog.Logger,
	quotaStore *QuotaStore,
	customICStore *CustomICStore,
	defStore *ComponentDefinitionStore,
	isProduction bool,
) {
	registerCatalogRoute(router, customICStore, defStore, log)
	registerExplainCircuitRoute(router, log, quotaStore)
	registerAuthGoogleExchangeRoute(router, quotaStore, isProduction)
	registerCustomICRoutes(router, customICStore, defStore, log)
	registerSimulateBlackboxRoute(router, customICStore, defStore, log)
}

func getBuildHistory(s services.BuildService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		builds, err := s.GetBuildHistory(id)
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, builds)
	}
}

func getArtifactsForBuild(s services.ArtifactService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		artifacts, err := s.GetArtifactsForBuild(id)
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, artifacts)
	}
}

// ... (rest of the handlers remain the same)
func healthCheck(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"status": "ok"})
}

func getToolsStatus(registry *toolchains.Registry) gin.HandlerFunc {
	return func(c *gin.Context) {
		status := make(map[string]bool)
		for _, name := range []string{"iverilog", "vvp", "yosys", "nextpnr", "openFPGALoader"} {
			if plugin, ok := registry.Get(name); ok {
				status[name] = plugin.CheckAvailability()
			} else {
				status[name] = false
			}
		}
		for _, optTool := range []string{"ngspice", "arduino-cli", "avr-gcc", "avrdude", "arm-none-eabi-gcc", "esptool"} {
			_, err := exec.LookPath(optTool)
			if err != nil && optTool == "esptool" {
				_, err = exec.LookPath("esptool.py")
			}
			status[optTool] = (err == nil)
		}
		c.JSON(http.StatusOK, status)
	}
}

type createRequest struct {
	Name    string `json:"name" binding:"required"`
	Example string `json:"example"`
}

func createProject(s services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req createRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		p, err := s.CreateProject(req.Name, req.Example)
		if err != nil {
			handleError(c, err)
			return
		}
		if err := s.SetProjectOwner(p.ID, middleware.FirebaseUID(c)); err != nil {
			_ = s.DeleteProject(p.ID)
			handleError(c, err)
			return
		}
		c.JSON(http.StatusCreated, p)
	}
}

type setTopModuleRequest struct {
	TopModule string `json:"topModule" binding:"required"`
}

func setProjectTopModule(s services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		var req setTopModuleRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		if err := s.SetTopModule(id, req.TopModule); err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "top module updated"})
	}
}

type openRequest struct {
	ProjectID string `json:"projectId" binding:"required"`
}

func openProject(s services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req openRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		p, err := s.OpenProject(req.ProjectID)
		if err != nil {
			handleError(c, err)
			return
		}
		workspace, err := s.GetWorkspace(req.ProjectID)
		fileList := []saveFile{}
		if err == nil && workspace != nil {
			for _, f := range workspace.Files {
				fileList = append(fileList, saveFile{
					Path:    f.Path,
					Content: string(f.Content),
				})
			}
		}
		c.JSON(http.StatusOK, gin.H{
			"id":        p.ID,
			"name":      p.Name,
			"topModule": p.TopModule,
			"project":   p,
			"files":     fileList,
		})
	}
}

type saveFile struct {
	Path    string `json:"path"`
	Content string `json:"content"`
}

type saveRequest struct {
	ProjectID string     `json:"projectId" binding:"required"`
	Files     []saveFile `json:"files" binding:"required"`
}

func saveProject(s services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req saveRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		for _, f := range req.Files {
			if err := s.WriteFile(req.ProjectID, f.Path, []byte(f.Content)); err != nil {
				handleError(c, err)
				return
			}
		}
		c.JSON(http.StatusOK, gin.H{
			"success":   true,
			"projectId": req.ProjectID,
			"status":    "project files saved",
		})
	}
}

func listProjects(s services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		list, err := s.ListProjectsForOwner(middleware.FirebaseUID(c))
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, list)
	}
}

type renameRequest struct {
	Name string `json:"name" binding:"required"`
}

func renameProject(s services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		var req renameRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		if err := s.RenameProject(id, req.Name); err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "project renamed"})
	}
}

func deleteProject(s services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		if err := s.DeleteProject(id); err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "project deleted"})
	}
}

type cloneRequest struct {
	Name string `json:"name" binding:"required"`
}

func cloneProject(s services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		var req cloneRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		p, err := s.CloneProject(id, req.Name)
		if err != nil {
			handleError(c, err)
			return
		}
		if err := s.SetProjectOwner(p.ID, middleware.FirebaseUID(c)); err != nil {
			_ = s.DeleteProject(p.ID)
			handleError(c, err)
			return
		}
		c.JSON(http.StatusCreated, p)
	}
}

func getJobStatus(s services.JobService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		job, err := s.GetJobStatus(id)
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, job)
	}
}

func cancelJob(s services.JobService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		err := s.CancelJob(id)
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, gin.H{"cancelled": true})
	}
}

type jobSubmissionRequest struct {
	ProjectID   string     `json:"projectId" binding:"required"`
	TopModule   string     `json:"topModule"`
	Files       []saveFile `json:"files"`
	NetlistPath string     `json:"netlistPath"`
	BoardID     string     `json:"boardId"`
}

func syncRequestFilesAndTop(ps services.ProjectService, req jobSubmissionRequest) error {
	for _, f := range req.Files {
		if f.Path == "" {
			continue
		}
		if err := ps.WriteFile(req.ProjectID, f.Path, []byte(f.Content)); err != nil {
			return err
		}
	}
	if req.TopModule != "" {
		if err := ps.SetTopModule(req.ProjectID, req.TopModule); err != nil {
			return err
		}
	}
	return nil
}

func submitPipelineJob(s services.JobService, ps services.ProjectService, pipeline string) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req jobSubmissionRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		if err := syncRequestFilesAndTop(ps, req); err != nil {
			handleError(c, err)
			return
		}
		var (
			job *domain.Job
			err error
		)
		if req.NetlistPath != "" || req.BoardID != "" {
			job, err = s.SubmitJobWithOptions(req.ProjectID, pipeline, services.JobOptions{
				NetlistPath: req.NetlistPath,
				BoardID:     req.BoardID,
			})
		} else {
			job, err = s.SubmitJob(req.ProjectID, pipeline)
		}
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusAccepted, job)
	}
}

func compileHandler(s services.JobService, ps services.ProjectService) gin.HandlerFunc {
	return submitPipelineJob(s, ps, "compile")
}

func simulateHandler(s services.JobService, ps services.ProjectService) gin.HandlerFunc {
	return submitPipelineJob(s, ps, "simulate")
}

func synthesizeHandler(s services.JobService, ps services.ProjectService) gin.HandlerFunc {
	return submitPipelineJob(s, ps, "synthesize")
}

func pnrHandler(s services.JobService, ps services.ProjectService) gin.HandlerFunc {
	return submitPipelineJob(s, ps, "place-route")
}

func programHandler(s services.JobService, ps services.ProjectService) gin.HandlerFunc {
	return submitPipelineJob(s, ps, "program")
}

func handleError(c *gin.Context, err error) {
	if stderrors.Is(err, scheduler.ErrQueueFull) {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "job queue is full; please retry shortly"})
		return
	}
	if dErr, ok := err.(*errors.DomainError); ok {
		switch dErr.Code {
		case errors.CodeNotFound:
			c.JSON(http.StatusNotFound, gin.H{"error": dErr.Message})
		case errors.CodeConflict:
			c.JSON(http.StatusConflict, gin.H{"error": dErr.Message})
		case errors.CodeValidation:
			c.JSON(http.StatusUnprocessableEntity, gin.H{"error": dErr.Message})
		default:
			c.JSON(http.StatusInternalServerError, gin.H{"error": dErr.Message})
		}
		return
	}
	c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
}

func getProjectFile(s services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		filePath := c.Query("path")
		if filePath == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "missing path query parameter"})
			return
		}
		data, err := s.ReadFile(id, filePath)
		if err != nil {
			handleError(c, err)
			return
		}
		c.Data(http.StatusOK, "text/plain; charset=utf-8", data)
	}
}

type fileCreateRequest struct {
	Path    string `json:"path" binding:"required"`
	Content string `json:"content"`
}

func createProjectFile(s services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		var req fileCreateRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		err := s.WriteFile(id, req.Path, []byte(req.Content))
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusCreated, gin.H{"status": "file created"})
	}
}

type fileUpdateRequest struct {
	Path    string `json:"path" binding:"required"`
	Content string `json:"content"`
}

func updateProjectFile(s services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		var req fileUpdateRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		err := s.WriteFile(id, req.Path, []byte(req.Content))
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "file updated"})
	}
}

func deleteProjectFile(s services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		filePath := c.Query("path")
		if filePath == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "missing path query parameter"})
			return
		}
		err := s.DeleteFile(id, filePath)
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "file deleted"})
	}
}

type fileMoveRequest struct {
	OldPath string `json:"oldPath" binding:"required"`
	NewPath string `json:"newPath" binding:"required"`
}

func moveProjectFile(s services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		var req fileMoveRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		err := s.MoveFile(id, req.OldPath, req.NewPath)
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "file moved"})
	}
}

type fileCopyRequest struct {
	SourcePath      string `json:"sourcePath" binding:"required"`
	DestinationPath string `json:"destinationPath" binding:"required"`
}

func copyProjectFile(s services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		var req fileCopyRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		err := s.CopyFile(id, req.SourcePath, req.DestinationPath)
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "file copied"})
	}
}

func getProjectTree(s services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		workspace, err := s.GetWorkspace(id)
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, workspace.Files)
	}
}

func getBuildStatus(s services.BuildService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		build, err := s.GetBuild(id)
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, build)
	}
}

func downloadArtifact(s services.ArtifactService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		content, filename, err := s.DownloadArtifact(id)
		if err != nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "Artifact Not Generated"})
			return
		}
		c.Header("Content-Description", "File Transfer")
		c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=%s", filename))
		c.Header("Content-Type", "application/octet-stream")
		c.Header("Content-Transfer-Encoding", "binary")
		c.Header("Expires", "0")
		c.Header("Cache-Control", "must-revalidate")
		c.Header("Pragma", "public")
		c.Data(http.StatusOK, "application/octet-stream", content)
	}
}

func getWaveform(s services.ArtifactService) gin.HandlerFunc {
	return func(c *gin.Context) {
		buildID := c.Param("buildId")

		signalsStr := c.Query("signals")
		var targetSignals []string
		if signalsStr != "" {
			targetSignals = strings.Split(signalsStr, ",")
		}

		timeStart, _ := strconv.ParseFloat(c.Query("timeStart"), 64)
		timeEnd, _ := strconv.ParseFloat(c.Query("timeEnd"), 64)

		artifacts, err := s.GetArtifactsForBuild(buildID)
		if err != nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "Artifact Not Generated"})
			return
		}

		var vcdArtifact *domain.Artifact
		for _, art := range artifacts {
			if strings.HasSuffix(strings.ToLower(art.Path), ".vcd") {
				vcdArtifact = art
				break
			}
		}

		if vcdArtifact == nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "Artifact Not Generated"})
			return
		}

		content, _, err := s.DownloadArtifact(vcdArtifact.ID)
		if err != nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "Artifact Not Generated"})
			return
		}

		waveformData := parser.ParseVcdValues(string(content), targetSignals, timeStart, timeEnd)
		c.JSON(http.StatusOK, waveformData)
	}
}

type diagnosticsRequest struct {
	ProjectID string `json:"projectId" binding:"required"`
	FilePath  string `json:"filePath" binding:"required"`
	Content   string `json:"content" binding:"required"`
}

func getDiagnostics(
	hdl services.HDLParserService,
	sb *filesystem.Sandbox,
	ts services.ToolchainService,
) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req diagnosticsRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		res, err := hdl.GetDiagnostics(req.ProjectID, req.FilePath, req.Content, sb, ts)
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, res)
	}
}

func getProjectSymbols(
	projectService services.ProjectService,
	hdl services.HDLParserService,
) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")

		filePath := c.Query("filePath")
		line, _ := strconv.Atoi(c.Query("line"))
		column, _ := strconv.Atoi(c.Query("column"))
		name := c.Query("name")

		workspace, err := projectService.GetWorkspace(id)
		if err != nil {
			handleError(c, err)
			return
		}

		symbols, err := hdl.GetSymbols(workspace, filePath, line, column, name)
		if err != nil {
			handleError(c, err)
			return
		}

		c.JSON(http.StatusOK, symbols)
	}
}

func getProjectElaboration(
	projectService services.ProjectService,
	hdl services.HDLParserService,
) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")

		workspace, err := projectService.GetWorkspace(id)
		if err != nil {
			handleError(c, err)
			return
		}

		ast, err := hdl.ParseProject(workspace)
		if err != nil {
			handleError(c, err)
			return
		}

		model, report, err := hdl.Elaborate(ast)
		if err != nil {
			handleError(c, err)
			return
		}

		c.JSON(http.StatusOK, gin.H{
			"model":  model,
			"report": report,
		})
	}
}

func getProjectBehavioralRTL(
	projectService services.ProjectService,
	hdl services.HDLParserService,
) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")

		workspace, err := projectService.GetWorkspace(id)
		if err != nil {
			handleError(c, err)
			return
		}

		ast, err := hdl.ParseProject(workspace)
		if err != nil {
			handleError(c, err)
			return
		}

		elabModel, _, err := hdl.Elaborate(ast)
		if err != nil {
			handleError(c, err)
			return
		}

		model, err := hdl.GenerateBehavioralRTL(elabModel)
		if err != nil {
			handleError(c, err)
			return
		}

		report := parser.GenerateBehavioralRTLReport(model)

		c.JSON(http.StatusOK, gin.H{
			"model":  model,
			"report": report,
		})
	}
}

type sessionCreateRequest struct {
	ProjectID string `json:"projectId" binding:"required"`
}

func createSession(s services.SessionService, ps services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req sessionCreateRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		sess, err := s.CreateSession(req.ProjectID, ps)
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusCreated, sess)
	}
}

func keepAliveSession(s services.SessionService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		err := s.KeepAlive(id)
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "session kept alive"})
	}
}

type sessionToggleRequest struct {
	Inputs map[string]int `json:"inputs" binding:"required"`
}

func toggleInputs(s services.SessionService, ps services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		var req sessionToggleRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		sess, err := s.ToggleInputs(id, req.Inputs, ps)
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, sess)
	}
}

func destroySession(s services.SessionService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		err := s.DestroySession(id)
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "session destroyed"})
	}
}

func getMetrics(js services.JobService, ss services.SessionService) gin.HandlerFunc {
	return func(c *gin.Context) {
		active, queued := js.GetSchedulerStatus()
		activeSessions := len(ss.ListSessions())

		var mem runtime.MemStats
		runtime.ReadMemStats(&mem)

		c.JSON(http.StatusOK, gin.H{
			"queueDepth":        queued,
			"workerUtilization": float64(active) / 4.0 * 100.0,
			"activeSessions":    activeSessions,
			"memoryUsageBytes":  mem.Alloc,
		})
	}
}

func getPluginBoards(s services.ToolchainService) gin.HandlerFunc {
	return func(c *gin.Context) {
		boards := []gin.H{
			{"id": "ice40_hx8k", "name": "iCE40 HX8K Breakout Board", "vendor": "Lattice", "fpga": "iCE40-HX8K-CT256"},
			{"id": "upduino_v3", "name": "UPduino v3.0", "vendor": "TinyVision.ai", "fpga": "iCE40UP5K-SG48"},
			{"id": "arty_a7", "name": "Arty A7-35T", "vendor": "Digilent", "fpga": "XC7A35TICSG324-1L"},
		}
		c.JSON(http.StatusOK, boards)
	}
}

func getPluginToolchains(s services.ToolchainService) gin.HandlerFunc {
	return func(c *gin.Context) {
		toolchains := []gin.H{
			{"id": "iverilog", "name": "Icarus Verilog", "version": "11.0", "type": "simulator"},
			{"id": "yosys", "name": "Yosys Open SYnthesis Suite", "version": "0.38", "type": "synthesis"},
			{"id": "nextpnr", "name": "nextpnr FPGA Place and Route", "version": "0.6", "type": "pnr"},
		}
		c.JSON(http.StatusOK, toolchains)
	}
}

func getPlugins(s services.ToolchainService) gin.HandlerFunc {
	return func(c *gin.Context) {
		plugins := gin.H{
			"boards": []gin.H{
				{"id": "ice40_hx8k", "name": "iCE40 HX8K Breakout Board", "vendor": "Lattice"},
				{"id": "upduino_v3", "name": "UPduino v3.0", "vendor": "TinyVision.ai"},
			},
			"toolchains": []gin.H{
				{"id": "iverilog", "name": "Icarus Verilog", "version": "11.0"},
				{"id": "yosys", "name": "Yosys Open SYnthesis Suite", "version": "0.38"},
				{"id": "nextpnr", "name": "nextpnr FPGA Place and Route", "version": "0.6"},
			},
		}
		c.JSON(http.StatusOK, plugins)
	}
}

func validateProject(projectService services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		pm, ok := projectService.(*services.SessionProjectManager)
		if !ok {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Session project manager is not active"})
			return
		}
		diagnostics, err := pm.ValidateProject(c.Param("id"))
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, diagnostics)
	}
}

func exportProject(projectService services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		pm, ok := projectService.(*services.SessionProjectManager)
		if !ok {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Session project manager is not active"})
			return
		}
		incBuild := c.Query("includeBuild") == "true"
		incReports := c.Query("includeReports") == "true"
		incWaveforms := c.Query("includeWaveforms") == "true"
		incLogs := c.Query("includeLogs") == "true"

		projectID := c.Param("id")
		data, err := pm.ExportProject(projectID, incBuild, incReports, incWaveforms, incLogs)
		if err != nil {
			handleError(c, err)
			return
		}

		proj := pm.GetProject(projectID)
		name := "session-project"
		if proj != nil {
			name = proj.Metadata.Name
		}

		c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=%s-export.zip", name))
		c.Data(http.StatusOK, "application/zip", data)
	}
}

func importProject(projectService services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		pm, ok := projectService.(*services.SessionProjectManager)
		if !ok {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Session project manager is not active"})
			return
		}
		file, err := c.FormFile("file")
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Failed to read uploaded file"})
			return
		}
		f, err := file.Open()
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Failed to open uploaded file"})
			return
		}
		defer f.Close()

		zipData, err := io.ReadAll(f)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Failed to read zip content"})
			return
		}

		project, err := pm.ImportProject(zipData)
		if err != nil {
			handleError(c, err)
			return
		}

		c.JSON(http.StatusOK, project)
	}
}

func getProjectLogs(projectService services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		pm, ok := projectService.(*services.SessionProjectManager)
		if !ok {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Session project manager is not active"})
			return
		}
		project := pm.GetProject(c.Param("id"))
		if project == nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "Project not found"})
			return
		}
		c.JSON(http.StatusOK, project.Artifacts.Logs)
	}
}

func clearProjectLogs(projectService services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		pm, ok := projectService.(*services.SessionProjectManager)
		if !ok {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Session project manager is not active"})
			return
		}
		pm.LogManager.ClearAllLogs(c.Param("id"))
		c.JSON(http.StatusOK, gin.H{"status": "logs cleared"})
	}
}
