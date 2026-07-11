package api

import (
	"ssvisionlab/engineering-kernel/internal/domain/entities"
)

// ProjectService defines the interface for project management operations.
type ProjectService interface {
	CreateProject(name string) (*entities.Project, error)
	GetProject(id string) (*entities.Project, error)
	ListFiles(id string) ([]entities.File, error)
	SaveFiles(id string, files []entities.File) error
	ListProjects() ([]*entities.Project, error)
	GetWorkspacePath(id string) (string, error)
}

// JobService defines the interface for job control operations.
type JobService interface {
	GetJob(id string) (*entities.Job, error)
	CancelJob(id string) (bool, error)
	SubmitJob(projectID, tool string, inputs map[string]interface{}) (*entities.Job, error)
}
