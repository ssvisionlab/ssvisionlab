package services

import "ssvisionlab/engineering-kernel/internal/domain"

// Broadcaster defines the interface for broadcasting events (e.g. over WebSockets).
type Broadcaster interface {
	Broadcast(eventType string, payload interface{})
}

// JobOptions carries optional per-job parameters supplied by API callers.
type JobOptions struct {
	NetlistPath    string
	ConstraintPath string
	BoardID        string
	Device         string
	Package        string
}

// EmbeddedFileInput represents a single firmware source file sent by the frontend.
type EmbeddedFileInput struct {
	Path    string `json:"path"`
	Name    string `json:"name"`
	Content string `json:"content"`
}

// EmbeddedJobRequest describes a firmware compile/flash/erase/reset job.
type EmbeddedJobRequest struct {
	Action     string
	ProjectID  string
	DeviceID   string
	Toolchain  string
	FlashKB    int
	Port       string
	Programmer string
	Flags      string
	Files      []EmbeddedFileInput
}

// JobService defines the interface for job management.
type JobService interface {
	SubmitJob(projectID, pipelineID string) (*domain.Job, error)
	SubmitJobWithOptions(projectID, pipelineID string, opts JobOptions) (*domain.Job, error)
	SubmitEmbeddedJob(req EmbeddedJobRequest) (*domain.Job, error)
	GetJobStatus(id string) (*domain.Job, error)
	CancelJob(id string) error
	GetSchedulerStatus() (active int, queued int)
}
