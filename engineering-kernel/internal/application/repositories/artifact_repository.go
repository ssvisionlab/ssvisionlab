package repositories

import "ssvisionlab/engineering-kernel/internal/domain"

// ArtifactRepository defines the interface for artifact data access.
type ArtifactRepository interface {
	FindByID(id string) (*domain.Artifact, error)
	FindByBuild(buildID string) ([]*domain.Artifact, error)
	Save(artifact *domain.Artifact, content []byte) error
	GetContent(artifact *domain.Artifact) ([]byte, error)
}
