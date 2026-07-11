package repositories

import "ssvisionlab/engineering-kernel/internal/domain"

// BuildRepository defines the interface for build data access.
type BuildRepository interface {
	FindByID(id string) (*domain.Build, error)
	FindByProject(projectID string) ([]*domain.Build, error)
	GetNextBuildNumber(projectID string) (int, error)
	Save(build *domain.Build) error
}
