// Package events defines the domain events published on the Event Bus.
package events

import "time"

const (
	EventProjectCreated       = "ProjectCreated"
	EventFileSaved            = "FileSaved"
	EventCompileStarted       = "CompileStarted"
	EventCompileCompleted     = "CompileCompleted"
	EventSimulationStarted     = "SimulationStarted"
	EventSimulationCompleted   = "SimulationCompleted"
	EventSimulationTick       = "SimulationTick"
	EventArtifactGenerated    = "ArtifactGenerated"
	EventProgrammingCompleted = "ProgrammingCompleted"
	EventJobUpdated           = "JobUpdated"
)

// ProjectCreatedPayload is the event payload when a new project is created.
type ProjectCreatedPayload struct {
	ProjectID string    `json:"projectId"`
	Name      string    `json:"name"`
	Timestamp time.Time `json:"timestamp"`
}

// FileSavedPayload is the event payload when project files are modified.
type FileSavedPayload struct {
	ProjectID string    `json:"projectId"`
	FilePath  string    `json:"filePath"`
	Timestamp time.Time `json:"timestamp"`
}

// CompileStartedPayload is the payload when iverilog compiles Verilog code.
type CompileStartedPayload struct {
	JobID     string    `json:"jobId"`
	ProjectID string    `json:"projectId"`
	Timestamp time.Time `json:"timestamp"`
}

// CompileCompletedPayload is the event payload when compilation finishes.
type CompileCompletedPayload struct {
	JobID     string    `json:"jobId"`
	Success   bool      `json:"success"`
	Errors    []string  `json:"errors"`
	Timestamp time.Time `json:"timestamp"`
}

// SimulationTickPayload is sent during simulations for live signal updates.
type SimulationTickPayload struct {
	JobID      string            `json:"jobId"`
	TimeValue  int64             `json:"timeValue"`
	SignalVals map[string]string `json:"signalVals"`
	Timestamp  time.Time         `json:"timestamp"`
}

// ArtifactGeneratedPayload is published when an immutable artifact is created.
type ArtifactGeneratedPayload struct {
	ArtifactID string    `json:"artifactId"`
	ProjectID  string    `json:"projectId"`
	Type       string    `json:"type"`
	Timestamp  time.Time `json:"timestamp"`
}

// JobUpdatedPayload is published when any asynchronous task changes status.
type JobUpdatedPayload struct {
	JobID     string    `json:"jobId"`
	Status    string    `json:"status"`
	Progress  int       `json:"progress"`
	Type      string    `json:"type"`
	Timestamp time.Time `json:"timestamp"`
}
