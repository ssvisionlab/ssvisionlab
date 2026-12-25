package services

import (
	"crypto/sha256"
	"fmt"
	"path/filepath"
	"ssvisionlab/engineering-kernel/internal/application/repositories"
	"ssvisionlab/engineering-kernel/internal/domain"
	"time"

	"github.com/google/uuid"
)

type artifactService struct {
	artifactRepo repositories.ArtifactRepository
	pm           *SessionProjectManager
}

func NewArtifactService(artifactRepo repositories.ArtifactRepository, pm *SessionProjectManager) ArtifactService {
	return &artifactService{
		artifactRepo: artifactRepo,
		pm:           pm,
	}
}

func (s *artifactService) RecordArtifact(projectID, buildID, tool, artifactType, path string, content []byte) (*domain.Artifact, error) {
	hash := fmt.Sprintf("%x", sha256.Sum256(content))

	artifact := &domain.Artifact{
		ID:        uuid.New().String(),
		ProjectID: projectID,
		BuildID:   buildID,
		Tool:      tool,
		Type:      artifactType,
		Path:      path,
		Hash:      hash,
		Timestamp: time.Now(),
	}

	if s.pm != nil {
		s.pm.RecordSessionArtifact(projectID, path, content)
	}

	return artifact, s.artifactRepo.Save(artifact, content)
}

func (s *artifactService) GetArtifact(id string) (*domain.Artifact, error) {
	return s.artifactRepo.FindByID(id)
}

func (s *artifactService) GetArtifactsForBuild(buildID string) ([]*domain.Artifact, error) {
	return s.artifactRepo.FindByBuild(buildID)
}

func (s *artifactService) DownloadArtifact(id string) ([]byte, string, error) {
	art, err := s.artifactRepo.FindByID(id)
	if err != nil {
		return nil, "", err
	}
	content, err := s.artifactRepo.GetContent(art)
	if err != nil {
		return nil, "", err
	}
	filename := filepath.Base(art.Path)
	return content, filename, nil
}
