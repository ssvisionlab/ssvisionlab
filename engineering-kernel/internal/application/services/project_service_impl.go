package services

import (
	"ssvisionlab/engineering-kernel/internal/application/repositories"
	"ssvisionlab/engineering-kernel/internal/domain"
	"time"

	"github.com/google/uuid"
)

type projectService struct {
	projectRepo   repositories.ProjectRepository
	workspaceRepo repositories.WorkspaceRepository
}

func NewProjectService(projectRepo repositories.ProjectRepository, workspaceRepo repositories.WorkspaceRepository) ProjectService {
	return &projectService{
		projectRepo:   projectRepo,
		workspaceRepo: workspaceRepo,
	}
}

func (s *projectService) CreateProject(name string, example string) (*domain.Project, error) {
	project := &domain.Project{
		ID:        uuid.New().String(),
		Name:      name,
		CreatedAt: time.Now(),
		UpdatedAt: time.Now(),
	}
	if example != "" {
		project.TopModule = "top"
	}
	return project, s.projectRepo.Save(project)
}

func (s *projectService) SetTopModule(id, topModule string) error {
	project, err := s.projectRepo.FindByID(id)
	if err != nil {
		return err
	}
	project.TopModule = topModule
	project.UpdatedAt = time.Now()
	return s.projectRepo.Save(project)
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

func (s *projectService) ReadFile(projectID, path string) ([]byte, error) {
	return s.workspaceRepo.ReadFile(projectID, path)
}

func (s *projectService) WriteFile(projectID, path string, content []byte) error {
	return s.workspaceRepo.WriteFile(projectID, path, content)
}

func (s *projectService) DeleteFile(projectID, path string) error {
	return s.workspaceRepo.DeleteFile(projectID, path)
}

func (s *projectService) MoveFile(projectID, oldPath, newPath string) error {
	return s.workspaceRepo.MoveFile(projectID, oldPath, newPath)
}

func (s *projectService) CopyFile(projectID, srcPath, destPath string) error {
	return s.workspaceRepo.CopyFile(projectID, srcPath, destPath)
}

func (s *projectService) GetWorkspace(projectID string) (*domain.Workspace, error) {
	return s.workspaceRepo.GetWorkspace(projectID)
}
