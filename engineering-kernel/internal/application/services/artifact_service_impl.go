package services

import (
	"crypto/sha256"
	"fmt"
	"ssvisionlab/engineering-kernel/internal/application/repositories"
	"ssvisionlab/engineering-kernel/internal/domain"
	"time"

	"github.com/google/uuid"
)

type artifactService struct {
	artifactRepo repositories.ArtifactRepository
}

func NewArtifactService(artifactRepo repositories.ArtifactRepository) ArtifactService {
	return &artifactService{artifactRepo: artifactRepo}
}

func (s *artifactService) RecordArtifact(buildID, tool, artifactType, path string, content []byte) (*domain.Artifact, error) {
	hash := fmt.Sprintf("%x", sha256.Sum256(content))

	artifact := &domain.Artifact{
		ID:        uuid.New().String(),
		BuildID:   buildID,
		Tool:      tool,
		Type:      artifactType,
		Path:      path,
		Hash:      hash,
		Timestamp: time.Now(),
	}

	// In a real implementation, we would also save the content to the filesystem.
	// For now, we just record the metadata.

	return artifact, s.artifactRepo.Save(artifact)
}

func (s *artifactService) GetArtifact(id string) (*domain.Artifact, error) {
	return s.artifactRepo.FindByID(id)
}

func (s *artifactService) GetArtifactsForBuild(buildID string) ([]*domain.Artifact, error) {
	return s.artifactRepo.FindByBuild(buildID)
}
