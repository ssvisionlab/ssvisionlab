// Package entities defines the core business objects for projects, files, jobs, artifacts, and boards.
package entities

import "time"

// File represents a source file in a project workspace.
type File struct {
	Path    string `json:"path"`
	Content string `json:"content"`
}

// Folder represents a directory inside a project.
type Folder struct {
	Path  string   `json:"path"`
	Files []File   `json:"files,omitempty"`
}

// Project represents an engineering project owning workspaces, files, and artifacts.
type Project struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

// Artifact represents an immutable generated output of an engineering step.
type Artifact struct {
	ID        string    `json:"id"`
	ProjectID string    `json:"projectId"`
	Type      string    `json:"type"` // e.g., "compile.log", "simulation.vcd", "netlist.json", "timing.rpt", etc.
	FilePath  string    `json:"filePath"`
	SizeBytes int64     `json:"sizeBytes"`
	CreatedAt time.Time `json:"createdAt"`
}

// JobStatus defines the valid states of an asynchronous execution.
type JobStatus string

const (
	StatusQueued    JobStatus = "queued"
	StatusRunning   JobStatus = "running"
	StatusCompleted JobStatus = "completed"
	StatusFailed    JobStatus = "failed"
	StatusCancelled JobStatus = "cancelled"
	StatusPaused    JobStatus = "paused"
)

// Job represents an engineering execution job.
type Job struct {
	ID        string      `json:"id"`
	ProjectID string      `json:"projectId"`
	Type      string      `json:"type"` // "compile", "simulation", "synthesis", "place-route", "program"
	Status    JobStatus   `json:"status"`
	Progress  int         `json:"progress"` // 0 to 100
	Logs      string      `json:"logs"`
	Result    interface{} `json:"result,omitempty"`
	Artifacts []Artifact  `json:"artifacts,omitempty"`
	CreatedAt time.Time   `json:"createdAt"`
	UpdatedAt time.Time   `json:"updatedAt"`
}

// Peripheral represents a peripheral hardware module associated with a board pinout.
type Peripheral struct {
	Name string `json:"name"`
	Type string `json:"type"`
	Pin  string `json:"pin"`
}

// Board represents the hardware specifications of an FPGA board config plugin.
type Board struct {
	ID          string            `json:"id"`
	Name        string            `json:"name"`
	Constraints string            `json:"constraints"`
	Pinmap      map[string]string `json:"pinmap"`
	Peripherals []Peripheral      `json:"peripherals"`
	SvgLayers   []string          `json:"svgLayers"`
}

// Toolchain contains metadata for engineering tool plugins.
type Toolchain struct {
	Name      string `json:"name"`
	Available bool   `json:"available"`
	Version   string `json:"version"`
}
