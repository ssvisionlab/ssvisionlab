package domain

// JobStatus represents the state of a job in the queue.
type JobStatus string

const (
	StatusQueued    JobStatus = "Queued"
	StatusRunning   JobStatus = "Running"
	StatusCompleted JobStatus = "Completed"
	StatusFailed    JobStatus = "Failed"
	StatusCancelled JobStatus = "Cancelled"
)

// Job represents a task to be executed by the pipeline engine.
type Job struct {
	ID         string    `json:"id"`
	PipelineID string    `json:"pipelineId"`
	ProjectID  string    `json:"projectId"`
	Status     JobStatus `json:"status"`
}
