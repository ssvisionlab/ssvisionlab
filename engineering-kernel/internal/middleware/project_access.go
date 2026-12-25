package middleware

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"

	"github.com/gin-gonic/gin"
	"ssvisionlab/engineering-kernel/internal/application/services"
)

func ProjectAccess(projects services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.FullPath() == "/api/v1/project/create" || c.FullPath() == "/api/v1/project/list" {
			c.Next()
			return
		}

		projectID := c.Param("id")
		if projectID == "" {
			body, err := io.ReadAll(c.Request.Body)
			if err != nil {
				c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{"error": "invalid request body"})
				return
			}
			c.Request.Body = io.NopCloser(bytes.NewReader(body))
			var request struct {
				ProjectID string `json:"projectId"`
			}
			if err := json.Unmarshal(body, &request); err != nil || request.ProjectID == "" {
				c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{"error": "projectId is required"})
				return
			}
			projectID = request.ProjectID
		}

		if !projects.CanAccessProject(projectID, FirebaseUID(c)) {
			c.AbortWithStatusJSON(http.StatusNotFound, gin.H{"error": "project not found"})
			return
		}
		c.Next()
	}
}

func JobAccess(jobs services.JobService, projects services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		job, err := jobs.GetJobStatus(c.Param("id"))
		if err != nil || job == nil || !projects.CanAccessProject(job.ProjectID, FirebaseUID(c)) {
			c.AbortWithStatusJSON(http.StatusNotFound, gin.H{"error": "job not found"})
			return
		}
		c.Next()
	}
}

func BuildAccess(builds services.BuildService, projects services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.Param("id")
		if id == "" {
			id = c.Param("buildId")
		}
		build, err := builds.GetBuild(id)
		if err != nil || build == nil || !projects.CanAccessProject(build.ProjectID, FirebaseUID(c)) {
			c.AbortWithStatusJSON(http.StatusNotFound, gin.H{"error": "build not found"})
			return
		}
		c.Next()
	}
}

func ArtifactAccess(artifacts services.ArtifactService, projects services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		artifact, err := artifacts.GetArtifact(c.Param("id"))
		if err != nil || artifact == nil || !projects.CanAccessProject(artifact.ProjectID, FirebaseUID(c)) {
			c.AbortWithStatusJSON(http.StatusNotFound, gin.H{"error": "artifact not found"})
			return
		}
		c.Next()
	}
}

func SessionAccess(sessions services.SessionService, projects services.ProjectService) gin.HandlerFunc {
	return func(c *gin.Context) {
		projectID, err := sessions.GetSessionProjectID(c.Param("id"))
		if err != nil || !projects.CanAccessProject(projectID, FirebaseUID(c)) {
			c.AbortWithStatusJSON(http.StatusNotFound, gin.H{"error": "session not found"})
			return
		}
		c.Next()
	}
}
