package services

import (
	"ssvisionlab/engineering-kernel/internal/application/repositories"
	"ssvisionlab/engineering-kernel/internal/domain"
	"time"

	"github.com/google/uuid"
)

type projectService struct {
	projectRepo repositories.ProjectRepository
}

func NewProjectService(projectRepo repositories.ProjectRepository) ProjectService {
	return &projectService{projectRepo: projectRepo}
}

func (s *projectService) CreateProject(name string) (*domain.Project, error) {
	project := &domain.Project{
		ID:        uuid.New().String(),
		Name:      name,
		CreatedAt: time.Now(),
		UpdatedAt: time.Now(),
	}
	return project, s.projectRepo.Save(project)
}

func (s *projectService) OpenProject(id string) (*domain.Project, error) {
	return s.projectRepo.FindByID(id)
}

func (s *projectService) RenameProject(id, newName string) error {
	project, err := s.projectRepo.FindByID(id)
	if err != nil {
		return err
	}
	project.Name = newName
	project.UpdatedAt = time.Now()
	return s.projectRepo.Save(project)
}

func (s *projectService) DeleteProject(id string) error {
	return s.projectRepo.Delete(id)
}

func (s *projectService) CloneProject(sourceID, newName string) (*domain.Project, error) {
	newID := uuid.New().String()
	return s.projectRepo.Clone(sourceID, newID, newName)
}

func (s *projectService) ListProjects() ([]*domain.Project, error) {
	return s.projectRepo.List()
}
