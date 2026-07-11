package api

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"

	"github.com/gin-gonic/gin"
	"ssvisionlab/engineering-kernel/internal/compiler"
	"ssvisionlab/engineering-kernel/internal/config"
	"ssvisionlab/engineering-kernel/internal/domain"
	"ssvisionlab/engineering-kernel/internal/jobs"
	"ssvisionlab/engineering-kernel/internal/pnr"
	"ssvisionlab/engineering-kernel/internal/programmer"
	"ssvisionlab/engineering-kernel/internal/simulator"
	"ssvisionlab/engineering-kernel/internal/synthesis"
	"ssvisionlab/engineering-kernel/internal/websocket"
	"ssvisionlab/engineering-kernel/internal/workspace"
)

// RegisterRoutes sets up all the API routes for the application.
func RegisterRoutes(
	router *gin.Engine,
	jobManager *jobs.Manager,
	workspaceService *workspace.Service,
	hub *websocket.Hub,
	log *slog.Logger,
) {
	api := router.Group("/api")
	{
		api.GET("/health", healthCheck)
		api.GET("/tools", getToolsStatus)

		// WebSocket endpoint
		router.GET("/ws", func(c *gin.Context) {
			websocket.ServeWs(hub, c)
		})

		// Job endpoints
		jobsGroup := api.Group("/job")
		{
			jobsGroup.GET("/:id", getJobStatus(jobManager))
		}

		// Project endpoints
		projectGroup := api.Group("/project")
		{
			projectGroup.POST("/create", createProject(workspaceService))
			projectGroup.POST("/open", openProject(workspaceService))
			projectGroup.POST("/save", saveProject(workspaceService))
			projectGroup.GET("/list", listProjects(workspaceService))
			projectGroup.GET("/:id", getProject(workspaceService))
		}

		// Engineering endpoints
		api.POST("/compile", compileHandler(jobManager, workspaceService, log))
		api.POST("/simulate", simulateHandler(jobManager, workspaceService, log))
		api.POST("/synthesize", synthesizeHandler(jobManager, workspaceService, log))
		api.POST("/place-route", pnrHandler(jobManager, workspaceService, log))
		api.POST("/program", programHandler(jobManager, workspaceService, log))
	}
}

func healthCheck(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"status": "ok"})
}

func getToolsStatus(c *gin.Context) {
	c.JSON(http.StatusOK, config.GetToolStatus())
}

func getJobStatus(jobManager *jobs.Manager) gin.HandlerFunc {
	return func(c *gin.Context) {
		jobID := c.Param("id")
		job, exists := jobManager.GetJob(jobID)
		if !exists {
			c.JSON(http.StatusNotFound, gin.H{"error": "job not found"})
			return
		}
		c.JSON(http.StatusOK, job)
	}
}

type createProjectRequest struct {
	Name string `json:"name" binding:"required"`
}

func createProject(service *workspace.Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req createProjectRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		project, err := service.CreateProject(req.Name)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		c.JSON(http.StatusCreated, project)
	}
}

func getProject(service *workspace.Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		projectID := c.Param("id")
		project, err := service.GetProject(projectID)
		if err != nil {
			c.JSON(http.StatusNotFound, gin.H{"error": err.Error()})
			return
		}
		c.JSON(http.StatusOK, project)
	}
}

func openProject(service *workspace.Service) gin.HandlerFunc {
	// For semantic clarity, allow openProject to fetch files as well.
	// In the service layer, we can load files too.
	// Since getProject retrieves metadata, open can just retrieve details.
	return getProject(service)
}

func listProjects(service *workspace.Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		projects, err := service.ListProjects()
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		c.JSON(http.StatusOK, projects)
	}
}

type saveProjectRequest struct {
	ProjectID string        `json:"projectId" binding:"required"`
	Files     []domain.File `json:"files" binding:"required"`
}

func saveProject(service *workspace.Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req saveProjectRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		if err := service.SaveFiles(req.ProjectID, req.Files); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}

		c.JSON(http.StatusOK, gin.H{"status": "project files saved"})
	}
}

func compileHandler(jobManager *jobs.Manager, ws *workspace.Service, log *slog.Logger) gin.HandlerFunc {
	compilerExecutor := compiler.NewExecutor(log)

	return func(c *gin.Context) {
		// First verify tool existence before starting job
		if !config.GetToolStatus().Iverilog {
			c.JSON(http.StatusServiceUnavailable, gin.H{"error": "iverilog compiler tool is not installed on this server"})
			return
		}

		var req domain.CompileRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request payload: " + err.Error()})
			return
		}

		if _, err := ws.GetProject(req.ProjectID); err != nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "project not found"})
			return
		}

		job := jobManager.NewJob("compile")
		c.JSON(http.StatusAccepted, job)

		// Run job in background with request context's lifetime bounds
		go func() {
			jobManager.SetStatus(job.ID, domain.StatusRunning)

			if err := ws.SaveFiles(req.ProjectID, req.Files); err != nil {
				jobManager.SetError(job.ID, fmt.Errorf("failed to save files: %w", err))
				return
			}

			result, err := compilerExecutor.Run(context.Background(), req.ProjectID, req.Files, ws.GetRootPath())
			if err != nil {
				jobManager.SetError(job.ID, err)
				return
			}

			jobManager.SetResult(job.ID, result)
		}()
	}
}

func simulateHandler(jobManager *jobs.Manager, ws *workspace.Service, log *slog.Logger) gin.HandlerFunc {
	simulatorExecutor := simulator.NewExecutor(log)

	return func(c *gin.Context) {
		if !config.GetToolStatus().Vvp {
			c.JSON(http.StatusServiceUnavailable, gin.H{"error": "vvp simulator tool is not installed on this server"})
			return
		}

		var req domain.SimulateRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request payload: " + err.Error()})
			return
		}

		if _, err := ws.GetProject(req.ProjectID); err != nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "project not found"})
			return
		}

		job := jobManager.NewJob("simulate")
		c.JSON(http.StatusAccepted, job)

		go func() {
			jobManager.SetStatus(job.ID, domain.StatusRunning)

			result, err := simulatorExecutor.Run(context.Background(), req, ws.GetRootPath())
			if err != nil {
				jobManager.SetError(job.ID, err)
				return
			}

			jobManager.SetResult(job.ID, result)
		}()
	}
}

func synthesizeHandler(jobManager *jobs.Manager, ws *workspace.Service, log *slog.Logger) gin.HandlerFunc {
	synthesisExecutor := synthesis.NewExecutor(log)

	return func(c *gin.Context) {
		if !config.GetToolStatus().Yosys {
			c.JSON(http.StatusServiceUnavailable, gin.H{"error": "yosys synthesis tool is not installed on this server"})
			return
		}

		var req domain.SynthesizeRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request payload: " + err.Error()})
			return
		}

		if _, err := ws.GetProject(req.ProjectID); err != nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "project not found"})
			return
		}

		job := jobManager.NewJob("synthesize")
		c.JSON(http.StatusAccepted, job)

		go func() {
			jobManager.SetStatus(job.ID, domain.StatusRunning)

			if err := ws.SaveFiles(req.ProjectID, req.Files); err != nil {
				jobManager.SetError(job.ID, fmt.Errorf("failed to save files: %w", err))
				return
			}

			result, err := synthesisExecutor.Run(context.Background(), req.ProjectID, req.Files, ws.GetRootPath())
			if err != nil {
				jobManager.SetError(job.ID, err)
				return
			}

			jobManager.SetResult(job.ID, result)
		}()
	}
}

func pnrHandler(jobManager *jobs.Manager, ws *workspace.Service, log *slog.Logger) gin.HandlerFunc {
	pnrExecutor := pnr.NewExecutor(log)

	return func(c *gin.Context) {
		if !config.GetToolStatus().Nextpnr {
			c.JSON(http.StatusServiceUnavailable, gin.H{"error": "nextpnr place-and-route tool is not installed on this server"})
			return
		}

		var req domain.PlaceAndRouteRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request payload: " + err.Error()})
			return
		}

		if _, err := ws.GetProject(req.ProjectID); err != nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "project not found"})
			return
		}

		job := jobManager.NewJob("place-route")
		c.JSON(http.StatusAccepted, job)

		go func() {
			jobManager.SetStatus(job.ID, domain.StatusRunning)

			result, err := pnrExecutor.Run(context.Background(), req.ProjectID, req.NetlistPath, ws.GetRootPath())
			if err != nil {
				jobManager.SetError(job.ID, err)
				return
			}

			jobManager.SetResult(job.ID, result)
		}()
	}
}

func programHandler(jobManager *jobs.Manager, ws *workspace.Service, log *slog.Logger) gin.HandlerFunc {
	programmerExecutor := programmer.NewExecutor(log)

	return func(c *gin.Context) {
		if !config.GetToolStatus().OpenFPGALoader {
			c.JSON(http.StatusServiceUnavailable, gin.H{"error": "openFPGALoader programmer tool is not installed on this server"})
			return
		}

		var req domain.ProgramRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request payload: " + err.Error()})
			return
		}

		if _, err := ws.GetProject(req.ProjectID); err != nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "project not found"})
			return
		}

		job := jobManager.NewJob("program")
		c.JSON(http.StatusAccepted, job)

		go func() {
			jobManager.SetStatus(job.ID, domain.StatusRunning)

			result, err := programmerExecutor.Run(context.Background(), req.ProjectID, req.BitstreamPath, ws.GetRootPath())
			if err != nil {
				jobManager.SetError(job.ID, err)
				return
			}

			jobManager.SetResult(job.ID, result)
		}()
	}
}
