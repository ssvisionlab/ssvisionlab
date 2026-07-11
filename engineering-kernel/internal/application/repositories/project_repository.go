package repositories

import "ssvisionlab/engineering-kernel/internal/domain"

// ProjectRepository defines the interface for project data access.
type ProjectRepository interface {
	FindByID(id string) (*domain.Project, error)
	List() ([]*domain.Project, error)
	Save(project *domain.Project) error
	Delete(id string) error
	Clone(sourceID, newID, newName string) (*domain.Project, error)
}
