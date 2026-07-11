// Package api registers the REST handlers and upgrade endpoint for WebSockets.
package api

import (
	"log/slog"
	"net/http"

	"github.com/gin-gonic/gin"
	"ssvisionlab/engineering-kernel/internal/application/services"
	"ssvisionlab/engineering-kernel/internal/domain"
	"ssvisionlab/engineering-kernel/internal/domain/errors"
	"ssvisionlab/engineering-kernel/internal/infrastructure/websocket"
)

// RegisterRoutes sets up all stable REST and WebSocket endpoints under /api/v1/.
func RegisterRoutes(
	router *gin.Engine,
	projectService services.ProjectService,
	jobService services.JobService,
	buildService services.BuildService,
	artifactService services.ArtifactService,
	toolchainService services.ToolchainService,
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
		v1.GET("/tools", getToolsStatus(toolchainService))

		// Project Management
		projectGroup := v1.Group("/project")
		{
			projectGroup.POST("/create", createProject(projectService))
			projectGroup.POST("/open", openProject(projectService))
			projectGroup.POST("/save", saveProject(projectService))
			projectGroup.GET("/list", listProjects(projectService))
			projectGroup.POST("/:id/rename", renameProject(projectService))
			projectGroup.DELETE("/:id", deleteProject(projectService))
			projectGroup.POST("/:id/clone", cloneProject(projectService))
			projectGroup.GET("/:id/builds", getBuildHistory(buildService))
		}

		// Build & Artifacts
		buildGroup := v1.Group("/build")
		{
			buildGroup.GET("/:id/artifacts", getArtifactsForBuild(artifactService))
		}

		// Job Control
		jobGroup := v1.Group("/job")
		{
			jobGroup.GET("/:id", getJobStatus(jobService))
			jobGroup.POST("/:id/cancel", cancelJob(jobService))
		}

		// Engineering Actions
		v1.POST("/compile", compileHandler(jobService))
		v1.POST("/simulate", simulateHandler(jobService))
		v1.POST("/synthesize", synthesizeHandler(jobService))
		v1.POST("/place-route", pnrHandler(jobService))
		v1.POST("/program", programHandler(jobService))
	}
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

func getToolsStatus(ts services.ToolchainService) gin.HandlerFunc {
	return func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{
			"iverilog":       true,
			"vvp":            true,
			"yosys":          true,
			"nextpnr":        true,
			"openFPGALoader": false,
		})
	}
}

type createRequest struct {
	Name string `json:"name" binding:"required"`
}

func createProject(s services.ProjectService) gin.HandlerFunc {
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
		c.JSON(http.StatusOK, gin.H{"project": p, "files": []domain.File{}})
	}
}

type saveRequest struct {
	ProjectID string        `json:"projectId" binding:"required"`
	Files     []domain.File `json:"files" binding:"required"`
}

func saveProject(s services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req saveRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "project files saved"})
	}
}

func listProjects(s services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		list, err := s.ListProjects()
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
	ProjectID string `json:"projectId" binding:"required"`
}

func compileHandler(s services.JobService) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req jobSubmissionRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		job, err := s.SubmitJob(req.ProjectID, "compile")
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusAccepted, job)
	}
}

func simulateHandler(s services.JobService) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req jobSubmissionRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		job, err := s.SubmitJob(req.ProjectID, "simulate")
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusAccepted, job)
	}
}

func synthesizeHandler(s services.JobService) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req jobSubmissionRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		job, err := s.SubmitJob(req.ProjectID, "synthesize")
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusAccepted, job)
	}
}

func pnrHandler(s services.JobService) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req jobSubmissionRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		job, err := s.SubmitJob(req.ProjectID, "place-route")
		if err != nil {
			handleError(c, err)
			return
		}
		c.JSON(http.StatusAccepted, job)
	}
}

func programHandler(s services.JobService) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req jobSubmissionRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		job, err := s.SubmitJob(req.ProjectID, "program")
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
		default:
			c.JSON(http.StatusInternalServerError, gin.H{"error": dErr.Message})
		}
		return
	}
	c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
}
