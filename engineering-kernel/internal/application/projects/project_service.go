// Package projects implements the application service for managing projects and project workspaces.
package projects

import (
	"time"

	"github.com/google/uuid"
	"ssvisionlab/engineering-kernel/internal/domain/entities"
	"ssvisionlab/engineering-kernel/internal/domain/events"
	"ssvisionlab/engineering-kernel/internal/domain/interfaces"
)

// Service coordinates project creation, retrieval, listing, and workspace file saving.
type Service struct {
	repo     interfaces.ProjectRepository
	eventBus interfaces.EventBus
}

// NewService creates a new Service instance.
func NewService(repo interfaces.ProjectRepository, eventBus interfaces.EventBus) *Service {
	return &Service{
		repo:     repo,
		eventBus: eventBus,
	}
}

// CreateProject handles project creation logic and triggers ProjectCreated event.
func (s *Service) CreateProject(name string) (*entities.Project, error) {
	project := &entities.Project{
		ID:        uuid.New().String(),
		Name:      name,
		CreatedAt: time.Now(),
		UpdatedAt: time.Now(),
	}

	if err := s.repo.Create(project); err != nil {
		return nil, err
	}

	// Publish Event
	s.eventBus.Publish(events.EventProjectCreated, events.ProjectCreatedPayload{
		ProjectID: project.ID,
		Name:      project.Name,
		Timestamp: project.CreatedAt,
	})

	return project, nil
}

// GetProject retrieves project details.
func (s *Service) GetProject(id string) (*entities.Project, error) {
	return s.repo.Get(id)
}

// ListProjects returns all existing projects.
func (s *Service) ListProjects() ([]*entities.Project, error) {
	return s.repo.List()
}

// SaveFiles persists source files inside the project workspace directory.
func (s *Service) SaveFiles(projectID string, files []entities.File) error {
	if err := s.repo.SaveFiles(projectID, files); err != nil {
		return err
	}

	// Publish FileSaved Event for each file
	for _, f := range files {
		s.eventBus.Publish(events.EventFileSaved, events.FileSavedPayload{
			ProjectID: projectID,
			FilePath:  f.Path,
			Timestamp: time.Now(),
		})
	}

	return nil
}

// ListFiles recursively returns all source files within the project workspace.
func (s *Service) ListFiles(projectID string) ([]entities.File, error) {
	return s.repo.ListFiles(projectID)
}

// GetWorkspacePath returns the absolute directory path of the project workspace.
func (s *Service) GetWorkspacePath(projectID string) (string, error) {
	return s.repo.GetWorkspacePath(projectID)
}
