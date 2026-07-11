package services

import (
	"ssvisionlab/engineering-kernel/internal/application/repositories"
	"ssvisionlab/engineering-kernel/internal/domain"
	"time"

	"github.com/google/uuid"
)

type buildService struct {
	buildRepo repositories.BuildRepository
}

func NewBuildService(buildRepo repositories.BuildRepository) BuildService {
	return &buildService{buildRepo: buildRepo}
}

func (s *buildService) CreateBuild(projectID string) (*domain.Build, error) {
	buildNumber, err := s.buildRepo.GetNextBuildNumber(projectID)
	if err != nil {
		return nil, err
	}

	build := &domain.Build{
		ID:          uuid.New().String(),
		ProjectID:   projectID,
		BuildNumber: buildNumber,
		Timestamp:   time.Now(),
	}

	return build, s.buildRepo.Save(build)
}

func (s *buildService) GetBuild(id string) (*domain.Build, error) {
	return s.buildRepo.FindByID(id)
}

func (s *buildService) GetBuildHistory(projectID string) ([]*domain.Build, error) {
	return s.buildRepo.FindByProject(projectID)
}
