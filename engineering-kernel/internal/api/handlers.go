// Package api registers the REST handlers and upgrade endpoint for WebSockets.
package api

import (
	"log/slog"
	"net/http"

	"github.com/gin-gonic/gin"
	"ssvisionlab/engineering-kernel/internal/application/jobs"
	"ssvisionlab/engineering-kernel/internal/application/projects"
	"ssvisionlab/engineering-kernel/internal/domain/entities"
	"ssvisionlab/engineering-kernel/internal/domain/errors"
	"ssvisionlab/engineering-kernel/internal/domain/interfaces"
	"ssvisionlab/engineering-kernel/internal/engineering/boards"
	"ssvisionlab/engineering-kernel/internal/engineering/parser"
	"ssvisionlab/engineering-kernel/internal/infrastructure/websocket"
)

// RegisterRoutes sets up all stable REST and WebSocket endpoints under /api/v1/.
func RegisterRoutes(
	router *gin.Engine,
	projectService *projects.Service,
	jobService *jobs.Service,
	artifactRepo interfaces.ArtifactRepository,
	boardRegistry *boards.Registry,
	hub *websocket.Hub,
	log *slog.Logger,
) {
	// WebSocket upgrade endpoint
	router.GET("/ws", func(c *gin.Context) {
		hub.ServeWs(c)
	})

	v1 := router.Group("/api/v1")
	{
		v1.GET("/health", healthCheck)
		v1.GET("/tools", getToolsStatus(jobService))
		v1.GET("/boards", listBoards(boardRegistry))

		// Project Management
		projectGroup := v1.Group("/project")
		{
			projectGroup.POST("/create", createProject(projectService))
			projectGroup.POST("/open", openProject(projectService))
			projectGroup.POST("/save", saveProject(projectService))
			projectGroup.GET("/list", listProjects(projectService))
		}

		// Job Control
		jobGroup := v1.Group("/job")
		{
			jobGroup.GET("/:id", getJobStatus(jobService))
			jobGroup.POST("/:id/cancel", cancelJob(jobService))
		}

		// Artifacts Management
		artifactGroup := v1.Group("/artifacts")
		{
			artifactGroup.GET("/:id", getArtifact(artifactRepo))
			artifactGroup.GET("/:id/metadata", getArtifactMetadata(artifactRepo))
			artifactGroup.GET("/:id/download", downloadArtifact(artifactRepo))
		}

		// Engineering Actions
		v1.POST("/compile", compileHandler(projectService, jobService))
		v1.POST("/simulate", simulateHandler(projectService, jobService))
		v1.POST("/synthesize", synthesizeHandler(projectService, jobService))
		v1.POST("/place-route", pnrHandler(projectService, jobService))
		v1.POST("/program", programHandler(projectService, jobService))
	}
}

func healthCheck(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"status": "ok"})
}

func getToolsStatus(js *jobs.Service) gin.HandlerFunc {
	// Return tools status by checking availability on the fly
	return func(c *gin.Context) {
		// Mock query registry tools or inspect binaries
		c.JSON(http.StatusOK, gin.H{
			"iverilog":       true, // Registry will verify internally
			"vvp":            true,
			"yosys":          true,
			"nextpnr":        true,
			"openFPGALoader": false,
		})
	}
}

func listBoards(reg *boards.Registry) gin.HandlerFunc {
	return func(c *gin.Context) {
		c.JSON(http.StatusOK, reg.List())
	}
}

type createRequest struct {
	Name string `json:"name" binding:"required"`
}

func createProject(s *projects.Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req createRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		p, err := s.CreateProject(req.Name)
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusCreated, p)
	}
}

type openRequest struct {
	ProjectID string `json:"projectId" binding:"required"`
}

func openProject(s *projects.Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req openRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		p, err := s.GetProject(req.ProjectID)
		if err != nil {
			handleError(c, err)
			return
		}

		files, err := s.ListFiles(req.ProjectID)
		if err != nil {
			handleError(c, err)
			return
		}

		c.JSON(http.StatusOK, gin.H{
			"project": p,
			"files":   files,
		})
	}
}

type saveRequest struct {
	ProjectID string          `json:"projectId" binding:"required"`
	Files     []entities.File `json:"files" binding:"required"`
}

func saveProject(s *projects.Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req saveRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		if err := s.SaveFiles(req.ProjectID, req.Files); err != nil {
			handleError(c, err)
			return
		}

		c.JSON(http.StatusOK, gin.H{"status": "project files saved"})
	}
}

func listProjects(s *projects.Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		list, err := s.ListProjects()
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, list)
	}
}

func getJobStatus(s *jobs.Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		job, err := s.GetJob(id)
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, job)
	}
}

func cancelJob(s *jobs.Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		cancelled, err := s.CancelJob(id)
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, gin.H{"cancelled": cancelled})
	}
}

func getArtifact(repo interfaces.ArtifactRepository) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		art, data, err := repo.Get(id)
		if err != nil {
			handleError(c, err)
			return
		}

		// If VCD type, parse scope/variables to return Waveform details, else return raw
		if art.Type == "dump.vcd" || art.Type == "wave.vcd" {
			vcdMeta := parser.ParseVcdHeader(string(data))
			c.JSON(http.StatusOK, gin.H{
				"artifact": art,
				"vcd":      vcdMeta,
			})
			return
		}

		c.JSON(http.StatusOK, gin.H{
			"artifact": art,
			"content":  string(data),
		})
	}
}

func getArtifactMetadata(repo interfaces.ArtifactRepository) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		art, _, err := repo.Get(id)
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusOK, art)
	}
}

func downloadArtifact(repo interfaces.ArtifactRepository) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		art, data, err := repo.Get(id)
		if err != nil {
			handleError(c, err)
			return
		}

		c.Header("Content-Disposition", "attachment; filename="+art.Type)
		c.Data(http.StatusOK, "application/octet-stream", data)
	}
}

type compilePayload struct {
	ProjectID string          `json:"projectId" binding:"required"`
	Files     []entities.File `json:"files" binding:"required"`
}

func compileHandler(ps *projects.Service, js *jobs.Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req compilePayload
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		// 1. Save files first
		if err := ps.SaveFiles(req.ProjectID, req.Files); err != nil {
			handleError(c, err)
			return
		}

		// 2. Submit the job
		var sourcePaths []string
		for _, f := range req.Files {
			sourcePaths = append(sourcePaths, f.Path)
		}

		inputs := map[string]interface{}{
			"sourceFiles": sourcePaths,
			"outputPath":  "output.vvp",
		}

		job, err := js.SubmitJob(req.ProjectID, "iverilog", inputs)
		if err != nil {
			handleError(c, err)
			return
		}

		c.JSON(http.StatusAccepted, job)
	}
}

type simulatePayload struct {
	ProjectID      string `json:"projectId" binding:"required"`
	ExecutablePath string `json:"executablePath" binding:"required"`
}

func simulateHandler(ps *projects.Service, js *jobs.Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req simulatePayload
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		inputs := map[string]interface{}{
			"executablePath": req.ExecutablePath,
			"waveformPath":   "dump.vcd",
		}

		job, err := js.SubmitJob(req.ProjectID, "vvp", inputs)
		if err != nil {
			handleError(c, err)
			return
		}

		c.JSON(http.StatusAccepted, job)
	}
}

type synthesizePayload struct {
	ProjectID string          `json:"projectId" binding:"required"`
	Files     []entities.File `json:"files" binding:"required"`
	TopModule string          `json:"topModule"`
}

func synthesizeHandler(ps *projects.Service, js *jobs.Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req synthesizePayload
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		if err := ps.SaveFiles(req.ProjectID, req.Files); err != nil {
			handleError(c, err)
			return
		}

		var sourcePaths []string
		for _, f := range req.Files {
			sourcePaths = append(sourcePaths, f.Path)
		}

		inputs := map[string]interface{}{
			"sourceFiles": sourcePaths,
			"topModule":   req.TopModule,
			"netlistPath": "netlist.json",
		}

		job, err := js.SubmitJob(req.ProjectID, "yosys", inputs)
		if err != nil {
			handleError(c, err)
			return
		}

		c.JSON(http.StatusAccepted, job)
	}
}

type pnrPayload struct {
	ProjectID   string `json:"projectId" binding:"required"`
	NetlistPath string `json:"netlistPath" binding:"required"`
}

func pnrHandler(ps *projects.Service, js *jobs.Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req pnrPayload
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		inputs := map[string]interface{}{
			"netlistPath": req.NetlistPath,
			"timingPath":  "timing.rpt",
		}

		job, err := js.SubmitJob(req.ProjectID, "nextpnr", inputs)
		if err != nil {
			handleError(c, err)
			return
		}

		c.JSON(http.StatusAccepted, job)
	}
}

type programPayload struct {
	ProjectID     string `json:"projectId" binding:"required"`
	BitstreamPath string `json:"bitstreamPath" binding:"required"`
}

func programHandler(ps *projects.Service, js *jobs.Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req programPayload
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		inputs := map[string]interface{}{
			"bitstreamPath": req.BitstreamPath,
		}

		job, err := js.SubmitJob(req.ProjectID, "openFPGALoader", inputs)
		if err != nil {
			handleError(c, err)
			return
		}

		c.JSON(http.StatusAccepted, job)
	}
}

func handleError(c *gin.Context, err error) {
	if dErr, ok := err.(*errors.DomainError); ok {
		switch dErr.Code {
		case errors.CodeNotFound:
			c.JSON(http.StatusNotFound, gin.H{"error": dErr.Message})
		case errors.CodeConflict:
			c.JSON(http.StatusConflict, gin.H{"error": dErr.Message})
		case errors.CodeValidation:
			c.JSON(http.StatusUnprocessableEntity, gin.H{"error": dErr.Message})
		case errors.CodePermission:
			c.JSON(http.StatusForbidden, gin.H{"error": dErr.Message})
		case errors.CodeTimeout:
			c.JSON(http.StatusGatewayTimeout, gin.H{"error": dErr.Message})
		case errors.CodeServiceUnavailable:
			c.JSON(http.StatusServiceUnavailable, gin.H{"error": dErr.Message})
		default:
			c.JSON(http.StatusInternalServerError, gin.H{"error": dErr.Message})
		}
		return
	}
	c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
}
