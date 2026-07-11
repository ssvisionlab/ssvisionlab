package workspace

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"time"

	"github.com/google/uuid"
	"ssvisionlab/engineering-kernel/internal/domain"
)

// Service handles workspace and project-related operations.
type Service struct {
	rootPath string
	log      *slog.Logger
}

// NewService creates a new WorkspaceService.
func NewService(rootPath string, log *slog.Logger) *Service {
	return &Service{
		rootPath: rootPath,
		log:      log,
	}
}

// GetRootPath returns the root path of the workspace.
func (s *Service) GetRootPath() string {
	return s.rootPath
}

// CreateProject creates a new project directory and metadata file.
func (s *Service) CreateProject(name string) (*domain.Project, error) {
	projectID := uuid.New().String()
	project := &domain.Project{
		ID:        projectID,
		Name:      name,
		CreatedAt: time.Now(),
		UpdatedAt: time.Now(),
	}

	projectPath := filepath.Join(s.rootPath, projectID)
	if err := os.MkdirAll(projectPath, 0755); err != nil {
		s.log.Error("failed to create project directory", "error", err, "path", projectPath)
		return nil, fmt.Errorf("could not create project directory: %w", err)
	}

	if err := s.saveProjectMetadata(project); err != nil {
		return nil, err
	}

	s.log.Info("project created", "project_id", projectID, "name", name)
	return project, nil
}

// GetProject retrieves project metadata.
func (s *Service) GetProject(projectID string) (*domain.Project, error) {
	metadataPath := filepath.Join(s.rootPath, projectID, "project.json")
	file, err := os.ReadFile(metadataPath)
	if err != nil {
		if os.IsNotExist(err) {
			s.log.Warn("project metadata not found", "project_id", projectID)
			return nil, fmt.Errorf("project %s not found", projectID)
		}
		s.log.Error("failed to read project metadata", "error", err, "project_id", projectID)
		return nil, fmt.Errorf("could not read project metadata: %w", err)
	}

	var project domain.Project
	if err := json.Unmarshal(file, &project); err != nil {
		s.log.Error("failed to unmarshal project metadata", "error", err, "project_id", projectID)
		return nil, fmt.Errorf("could not parse project metadata: %w", err)
	}

	return &project, nil
}

// ListProjects lists all available projects.
func (s *Service) ListProjects() ([]*domain.Project, error) {
	entries, err := os.ReadDir(s.rootPath)
	if err != nil {
		s.log.Error("failed to list projects directory", "error", err, "path", s.rootPath)
		return nil, fmt.Errorf("could not list projects: %w", err)
	}

	var projects []*domain.Project
	for _, entry := range entries {
		if entry.IsDir() {
			project, err := s.GetProject(entry.Name())
			if err != nil {
				// Log the error but continue, so one broken project doesn't break the whole list
				s.log.Warn("could not retrieve project details", "project_id", entry.Name(), "error", err)
				continue
			}
			projects = append(projects, project)
		}
	}
	return projects, nil
}

// SaveFiles writes a set of files to the specified project directory.
func (s *Service) SaveFiles(projectID string, files []domain.File) error {
	projectPath := filepath.Join(s.rootPath, projectID)
	for _, file := range files {
		filePath := filepath.Join(projectPath, file.Path)
		dirPath := filepath.Dir(filePath)

		if err := os.MkdirAll(dirPath, 0755); err != nil {
			s.log.Error("failed to create directory for file", "error", err, "path", dirPath)
			return fmt.Errorf("could not create directory %s: %w", dirPath, err)
		}

		if err := os.WriteFile(filePath, []byte(file.Content), 0644); err != nil {
			s.log.Error("failed to write file", "error", err, "path", filePath)
			return fmt.Errorf("could not write file %s: %w", filePath, err)
		}
		s.log.Info("file saved", "project_id", projectID, "path", file.Path)
	}
	return nil
}


// saveProjectMetadata saves the project's metadata to a file.
func (s *Service) saveProjectMetadata(project *domain.Project) error {
	metadataPath := filepath.Join(s.rootPath, project.ID, "project.json")
	data, err := json.MarshalIndent(project, "", "  ")
	if err != nil {
		s.log.Error("failed to marshal project metadata", "error", err, "project_id", project.ID)
		return fmt.Errorf("could not serialize project metadata: %w", err)
	}

	if err := os.WriteFile(metadataPath, data, 0644); err != nil {
		s.log.Error("failed to write project metadata", "error", err, "path", metadataPath)
		return fmt.Errorf("could not write project metadata file: %w", err)
	}

	return nil
}
