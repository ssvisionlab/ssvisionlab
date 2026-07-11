package domain

import "time"

// File represents a single file in a project.
type File struct {
	Path    string `json:"path"`
	Content string `json:"content"`
}

// CompileRequest is the request body for the /api/compile endpoint.
type CompileRequest struct {
	ProjectID string `json:"projectId" binding:"required"`
	Files     []File `json:"files" binding:"required"`
}

// CompileResult is the result of a compilation job.
type CompileResult struct {
	Success           bool     `json:"success"`
	Warnings          []string `json:"warnings"`
	Errors            []string `json:"errors"`
	GeneratedFilePath string   `json:"generatedFilePath"`
	ExitCode          int      `json:"exitCode"`
}

// SimulateRequest is the request body for the /api/simulate endpoint.
type SimulateRequest struct {
	ProjectID      string `json:"projectId" binding:"required"`
	ExecutablePath string `json:"executablePath" binding:"required"`
}

// SimulateResult is the result of a simulation job.
type SimulateResult struct {
	WaveformPath string `json:"waveformPath"`
	Console      string `json:"console"`
	ExitCode     int    `json:"exitCode"`
	Success      bool   `json:"success"`
}

// SynthesizeRequest is the request body for the /api/synthesize endpoint.
type SynthesizeRequest struct {
	ProjectID string `json:"projectId" binding:"required"`
	Files     []File `json:"files" binding:"required"`
}

// ResourceReport represents the resource usage from a synthesis run.
type ResourceReport struct {
	LUTs  int `json:"luts"`
	FFs   int `json:"ffs"`
	BRAM  int `json:"bram"`
	DSPs  int `json:"dsps"`
	IOs   int `json:"ios"`
}

// SynthesizeResult is the result of a synthesis job.
type SynthesizeResult struct {
	Success        bool           `json:"success"`
	NetlistPath    string         `json:"netlistPath"`
	ResourceReport ResourceReport `json:"resourceReport"`
	Console        string         `json:"console"`
	ExitCode       int            `json:"exitCode"`
}

// PlaceAndRouteRequest is the request body for the /api/place-route endpoint.
type PlaceAndRouteRequest struct {
	ProjectID   string `json:"projectId" binding:"required"`
	NetlistPath string `json:"netlistPath" binding:"required"`
}

// PlaceAndRouteResult is the result of a place-and-route job.
type PlaceAndRouteResult struct {
	Success          bool    `json:"success"`
	RoutingReport    string  `json:"routingReport"`
	TimingReport     string  `json:"timingReport"`
	CriticalPath     string  `json:"criticalPath"`
	MaximumFrequency float64 `json:"maximumFrequency"`
	ExitCode         int     `json:"exitCode"`
}

// ProgramRequest is the request body for the /api/program endpoint.
type ProgramRequest struct {
	ProjectID     string `json:"projectId" binding:"required"`
	BitstreamPath string `json:"bitstreamPath" binding:"required"`
}

// ProgramResult is the result of a programming job.
type ProgramResult struct {
	Success  bool   `json:"success"`
	Log      string `json:"log"`
	ExitCode int    `json:"exitCode"`
}

// Project represents a user project.
type Project struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

// JobStatus represents the status of an asynchronous job.
type JobStatus string

const (
	StatusQueued    JobStatus = "queued"
	StatusRunning   JobStatus = "running"
	StatusCompleted JobStatus = "completed"
	StatusFailed    JobStatus = "failed"
)

// Job represents an asynchronous job.
type Job struct {
	ID        string      `json:"id"`
	Type      string      `json:"type"`
	Status    JobStatus   `json:"status"`
	Result    interface{} `json:"result,omitempty"`
	Error     string      `json:"error,omitempty"`
	CreatedAt time.Time   `json:"createdAt"`
	UpdatedAt time.Time   `json:"updatedAt"`
}
