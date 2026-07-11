// Package interfaces defines the ports/interfaces for repositories, plugins, and the Event Bus.
package interfaces

import (
	"context"

	"ssvisionlab/engineering-kernel/internal/domain/entities"
)

// EventBus defines the interface for internal pub-sub communication.
type EventBus interface {
	Publish(event string, payload interface{})
	Subscribe(event string, handler func(payload interface{}))
}

// ProjectRepository defines persistent operations for projects and files.
type ProjectRepository interface {
	Create(project *entities.Project) error
	Get(id string) (*entities.Project, error)
	List() ([]*entities.Project, error)
	SaveFiles(projectID string, files []entities.File) error
	ListFiles(projectID string) ([]entities.File, error)
	GetWorkspacePath(projectID string) (string, error)
}

// JobRepository defines operations for asynchronous job metadata tracking.
type JobRepository interface {
	Save(job *entities.Job) error
	Get(id string) (*entities.Job, error)
	List(projectID string) ([]*entities.Job, error)
}

// ArtifactRepository manages immutable artifacts produced by toolchains.
type ArtifactRepository interface {
	Save(artifact *entities.Artifact, content []byte) error
	Get(id string) (*entities.Artifact, []byte, error)
	List(projectID string) ([]entities.Artifact, error)
}

// ToolchainPlugin defines a generic tool plugin interface.
type ToolchainPlugin interface {
	Name() string
	CheckAvailability() bool
	Execute(ctx context.Context, workingDir string, inputs map[string]interface{}) (result interface{}, logs string, err error)
}

// BoardPlugin defines a modular hardware board specification plugin.
type BoardPlugin interface {
	ID() string
	Metadata() entities.Board
}
