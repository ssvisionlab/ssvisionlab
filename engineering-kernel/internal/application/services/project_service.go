package services

import "ssvisionlab/engineering-kernel/internal/domain"

// ProjectService defines the interface for project management.
type ProjectService interface {
	CreateProject(name string) (*domain.Project, error)
	OpenProject(id string) (*domain.Project, error)
	RenameProject(id, newName string) error
	DeleteProject(id string) error
	CloneProject(sourceID, newName string) (*domain.Project, error)
	ListProjects() ([]*domain.Project, error)
}
