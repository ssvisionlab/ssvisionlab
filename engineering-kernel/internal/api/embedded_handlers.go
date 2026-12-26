package api

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"ssvisionlab/engineering-kernel/internal/application/services"
	"ssvisionlab/engineering-kernel/internal/middleware"
)

type embeddedProjectPayload struct {
	ID       string                                 `json:"id"`
	Name     string                                 `json:"name"`
	DeviceID string                                 `json:"deviceId"`
	Files    map[string]services.EmbeddedFileInput  `json:"files"`
	Settings struct {
		CompilerFlags string `json:"compilerFlags"`
		Port          string `json:"port"`
	} `json:"settings"`
}

type embeddedDevicePayload struct {
	ID            string `json:"id"`
	ToolchainType string `json:"toolchainType"`
	FlashKB       int    `json:"flashKb"`
}

type embeddedProgrammerPayload struct {
	ID   string `json:"id"`
	Tool string `json:"tool"`
}

type embeddedRequest struct {
	Project    embeddedProjectPayload    `json:"project"`
	Device     embeddedDevicePayload     `json:"device"`
	Programmer embeddedProgrammerPayload `json:"programmer"`
}

func registerEmbeddedRoutes(router *gin.Engine, projectService services.ProjectService, jobService services.JobService) {
	router.POST("/api/compile-firmware", embeddedHandler("compile", projectService, jobService))
	router.POST("/api/flash-firmware", embeddedHandler("flash", projectService, jobService))
	router.POST("/api/embedded/erase", embeddedHandler("erase", projectService, jobService))
	router.POST("/api/embedded/reset", embeddedHandler("reset", projectService, jobService))
}

func embeddedHandler(action string, projectService services.ProjectService, jobService services.JobService) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req embeddedRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		projectID := req.Project.ID
		if projectID == "" {
			projectID = "embedded_default"
		}

		uid := middleware.FirebaseUID(c)
		if !projectService.CanAccessProject(projectID, uid) {
			// Create an isolated project owned by the caller instead of overwriting an existing ID.
			name := req.Project.Name
			if name == "" {
				name = "Embedded Project"
			}
			created, err := projectService.CreateProject(name, "")
			if err != nil {
				handleError(c, err)
				return
			}
			if err := projectService.SetProjectOwner(created.ID, uid); err != nil {
				_ = projectService.DeleteProject(created.ID)
				handleError(c, err)
				return
			}
			projectID = created.ID
		}

		var files []services.EmbeddedFileInput
		for key, f := range req.Project.Files {
			if f.Path == "" {
				f.Path = key
			}
			files = append(files, f)
		}

		deviceID := req.Device.ID
		if deviceID == "" {
			deviceID = req.Project.DeviceID
		}

		job, err := jobService.SubmitEmbeddedJob(services.EmbeddedJobRequest{
			Action:     action,
			ProjectID:  projectID,
			DeviceID:   deviceID,
			Toolchain:  req.Device.ToolchainType,
			FlashKB:    req.Device.FlashKB,
			Port:       req.Project.Settings.Port,
			Programmer: req.Programmer.Tool,
			Flags:      req.Project.Settings.CompilerFlags,
			Files:      files,
		})
		if err != nil {
			handleError(c, err)
			return
		}

		c.JSON(http.StatusAccepted, gin.H{
			"id":         job.ID,
			"jobId":      job.ID,
			"projectId":  job.ProjectID,
			"pipelineId": job.PipelineID,
			"status":     job.Status,
			"progress":   job.Progress,
		})
	}
}
