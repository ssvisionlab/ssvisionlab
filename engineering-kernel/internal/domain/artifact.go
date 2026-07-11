package domain

import "time"

// Artifact represents a single, immutable file produced during a build.
type Artifact struct {
	ID        string    `json:"id"`
	ProjectID string    `json:"projectId"`
	BuildID   string    `json:"buildId"`
	Tool      string    `json:"tool"`
	Type      string    `json:"type"`
	Path      string    `json:"path"`
	Hash      string    `json:"hash"`
	Timestamp time.Time `json:"timestamp"`
}
