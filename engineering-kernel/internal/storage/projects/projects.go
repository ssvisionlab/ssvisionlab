// Package projects implements a JSON-based persistent file-system repository for projects.
package projects

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sync"

	"ssvisionlab/engineering-kernel/internal/domain/entities"
	"ssvisionlab/engineering-kernel/internal/domain/errors"
	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"
)

// FileRepository implements domain/interfaces.ProjectRepository using the local file system.
type FileRepository struct {
	mu      sync.RWMutex
	sandbox *filesystem.Sandbox
}

// New creates a new instance of FileRepository.
func New(sandbox *filesystem.Sandbox) *FileRepository {
	return &FileRepository{
		sandbox: sandbox,
	}
}

// Create persists new project metadata.
func (r *FileRepository) Create(project *entities.Project) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	metaFile := filepath.Join("projects", project.ID, "project.json")

	// If metadata file already exists, return conflict
	if _, err := r.sandbox.ReadFile(metaFile); err == nil {
		return errors.NewConflict(fmt.Sprintf("project %q already exists", project.ID), nil)
	}

	data, err := json.MarshalIndent(project, "", "  ")
	if err != nil {
		return errors.NewInternal("serialization failed for project metadata", err)
	}

	return r.sandbox.WriteFile(metaFile, data)
}

// Get retrieves project details by ID.
func (r *FileRepository) Get(id string) (*entities.Project, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	metaFile := filepath.Join("projects", id, "project.json")
	data, err := r.sandbox.ReadFile(metaFile)
	if err != nil {
		return nil, errors.NewNotFound(fmt.Sprintf("project %q not found", id), err)
	}

	var project entities.Project
	if err := json.Unmarshal(data, &project); err != nil {
		return nil, errors.NewInternal("deserialization failed for project metadata", err)
	}

	return &project, nil
}

// List scans the sandbox and returns all project entities.
func (r *FileRepository) List() ([]*entities.Project, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	projectsDir, err := r.sandbox.ResolvePath("projects")
	if err != nil {
		// If "projects" dir doesn't exist yet, return empty list
		if _, statErr := os.Stat(projectsDir); os.IsNotExist(statErr) {
			return []*entities.Project{}, nil
		}
		return nil, err
	}

	entries, err := os.ReadDir(projectsDir)
	if err != nil {
		return nil, errors.NewInternal("failed to read projects directory", err)
	}

	var projects []*entities.Project
	for _, entry := range entries {
		if entry.IsDir() {
			p, err := r.Get(entry.Name())
			if err != nil {
				// Skip corrupt projects to prevent blocking the entire interface
				continue
			}
			projects = append(projects, p)
		}
	}

	return projects, nil
}

// SaveFiles writes multiple source files into a project's workspace folder.
func (r *FileRepository) SaveFiles(projectID string, files []entities.File) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	// Ensure project exists
	if _, err := r.Get(projectID); err != nil {
		return err
	}

	for _, file := range files {
		// Save inside projects/<id>/workspace/
		subPath := filepath.Join("projects", projectID, "workspace", file.Path)
		if err := r.sandbox.WriteFile(subPath, []byte(file.Content)); err != nil {
			return err
		}
	}
	return nil
}

// ListFiles returns all files inside the project workspace directory recursively.
func (r *FileRepository) ListFiles(projectID string) ([]entities.File, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	// Ensure project exists
	if _, err := r.Get(projectID); err != nil {
		return nil, err
	}

	workspacePath := filepath.Join("projects", projectID, "workspace")
	absWorkspace, err := r.sandbox.ResolvePath(workspacePath)
	if err != nil {
		return nil, err
	}

	var files []entities.File
	err = filepath.Walk(absWorkspace, func(path string, info os.FileInfo, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if !info.IsDir() {
			relPath, err := filepath.Rel(absWorkspace, path)
			if err != nil {
				return err
			}
			content, err := os.ReadFile(path)
			if err != nil {
				return err
			}
			files = append(files, entities.File{
				Path:    relPath,
				Content: string(content),
			})
		}
		return nil
	})

	if err != nil {
		return nil, errors.NewInternal("failed to list project files recursively", err)
	}

	return files, nil
}

// GetWorkspacePath returns the absolute sandbox workspace path for the project.
func (r *FileRepository) GetWorkspacePath(projectID string) (string, error) {
	projectPath := filepath.Join("projects", projectID, "workspace")
	return r.sandbox.ResolvePath(projectPath)
}
