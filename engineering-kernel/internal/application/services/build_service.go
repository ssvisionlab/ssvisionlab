package services

import "ssvisionlab/engineering-kernel/internal/domain"

// BuildService defines the interface for build management.
type BuildService interface {
	CreateBuild(projectID string) (*domain.Build, error)
	GetBuild(id string) (*domain.Build, error)
	GetBuildHistory(projectID string) ([]*domain.Build, error)
}
