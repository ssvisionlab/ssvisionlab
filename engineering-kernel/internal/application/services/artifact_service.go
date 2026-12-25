package services

import "ssvisionlab/engineering-kernel/internal/domain"

// ArtifactService defines the interface for artifact management.
type ArtifactService interface {
	RecordArtifact(projectID, buildID, tool, artifactType, path string, content []byte) (*domain.Artifact, error)
	GetArtifact(id string) (*domain.Artifact, error)
	GetArtifactsForBuild(buildID string) ([]*domain.Artifact, error)
	DownloadArtifact(id string) ([]byte, string, error)
}
