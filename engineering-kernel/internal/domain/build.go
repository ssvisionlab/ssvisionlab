package domain

import "time"

// Build represents a single, immutable execution of a workflow for a project.
type Build struct {
	ID          string    `json:"id"`
	ProjectID   string    `json:"projectId"`
	BuildNumber int       `json:"buildNumber"`
	Timestamp   time.Time `json:"timestamp"`
}
