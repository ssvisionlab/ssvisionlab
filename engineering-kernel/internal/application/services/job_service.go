package services

import "ssvisionlab/engineering-kernel/internal/domain"

// Broadcaster defines the interface for broadcasting events (e.g. over WebSockets).
type Broadcaster interface {
	Broadcast(eventType string, payload interface{})
}

// JobService defines the interface for job management.
type JobService interface {
	SubmitJob(projectID, pipelineID string) (*domain.Job, error)
	GetJobStatus(id string) (*domain.Job, error)
	CancelJob(id string) error
	GetSchedulerStatus() (active int, queued int)
}
