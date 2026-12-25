package services

import (
	"fmt"
	"ssvisionlab/engineering-kernel/internal/application/repositories"
	"ssvisionlab/engineering-kernel/internal/domain"
	"sync"
	"time"

	"github.com/google/uuid"
)

type projectService struct {
	projectRepo   repositories.ProjectRepository
	workspaceRepo repositories.WorkspaceRepository
	ownerMu       sync.RWMutex
	projectOwners map[string]string
}

func NewProjectService(projectRepo repositories.ProjectRepository, workspaceRepo repositories.WorkspaceRepository) ProjectService {
	return &projectService{
		projectRepo:   projectRepo,
		workspaceRepo: workspaceRepo,
		projectOwners: make(map[string]string),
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

func (s *projectService) SetProjectOwner(projectID, userID string) error {
	if _, err := s.projectRepo.FindByID(projectID); err != nil {
		return err
	}
	s.ownerMu.Lock()
	defer s.ownerMu.Unlock()
	if owner, exists := s.projectOwners[projectID]; exists && owner != userID {
		return fmt.Errorf("project owner cannot be changed")
	}
	s.projectOwners[projectID] = userID
	return nil
}

func (s *projectService) CanAccessProject(projectID, userID string) bool {
	if _, err := s.projectRepo.FindByID(projectID); err != nil {
		return false
	}
	s.ownerMu.RLock()
	defer s.ownerMu.RUnlock()
	return s.projectOwners[projectID] == userID
}

func (s *projectService) ListProjectsForOwner(userID string) ([]*domain.Project, error) {
	projects, err := s.projectRepo.List()
	if err != nil {
		return nil, err
	}
	s.ownerMu.RLock()
	defer s.ownerMu.RUnlock()

	owned := make([]*domain.Project, 0, len(projects))
	for _, project := range projects {
		if s.projectOwners[project.ID] == userID {
			owned = append(owned, project)
		}
	}
	return owned, nil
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
