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

// JobLogEntry represents a single structured log line emitted by a job.
type JobLogEntry struct {
	Timestamp string `json:"timestamp"`
	Text      string `json:"text"`
	Type      string `json:"type"` // "info" | "warning" | "error" | "success"
}

// JobArtifact represents a lightweight artifact descriptor attached to a job response.
type JobArtifact struct {
	ID      string `json:"id"`
	BuildID string `json:"buildId,omitempty"`
	Tool    string `json:"tool,omitempty"`
	Type    string `json:"type"`
	Path    string `json:"path"`
	Content string `json:"content,omitempty"`
}

// Job represents a task to be executed by the pipeline engine.
type Job struct {
	ID         string        `json:"id"`
	PipelineID string        `json:"pipelineId"`
	ProjectID  string        `json:"projectId"`
	Status     JobStatus     `json:"status"`
	Progress   int           `json:"progress,omitempty"`
	Logs       []JobLogEntry `json:"logs,omitempty"`
	Artifacts  []JobArtifact `json:"artifacts,omitempty"`
	Result     interface{}   `json:"result,omitempty"`
	Error      string        `json:"error,omitempty"`
}
