package repositories

import (
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"sync"
	"time"

	"ssvisionlab/engineering-kernel/internal/application/repositories"
	"ssvisionlab/engineering-kernel/internal/domain"
	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"
)

type filesystemProjectRepository struct {
	sandbox *filesystem.Sandbox
	mutex   sync.RWMutex
}

func NewFilesystemProjectRepository(sandbox *filesystem.Sandbox) repositories.ProjectRepository {
	return &filesystemProjectRepository{sandbox: sandbox}
}

func (r *filesystemProjectRepository) FindByID(id string) (*domain.Project, error) {
	r.mutex.RLock()
	defer r.mutex.RUnlock()

	path := filepath.Join("projects", id, "metadata.json")
	data, err := r.sandbox.ReadFile(path)
	if err != nil {
		return nil, err
	}

	var project domain.Project
	err = json.Unmarshal(data, &project)
	return &project, err
}

func (r *filesystemProjectRepository) List() ([]*domain.Project, error) {
	r.mutex.RLock()
	defer r.mutex.RUnlock()

	projectsDir, err := r.sandbox.ResolvePath("projects")
	if err != nil {
		return nil, err
	}

	dirs, err := os.ReadDir(projectsDir)
	if err != nil {
		return nil, err
	}

	var projects []*domain.Project
	for _, dir := range dirs {
		if dir.IsDir() {
			project, err := r.FindByID(dir.Name())
			if err == nil && project != nil {
				projects = append(projects, project)
			}
		}
	}
	return projects, nil
}

func (r *filesystemProjectRepository) Save(project *domain.Project) error {
	r.mutex.Lock()
	defer r.mutex.Unlock()

	project.UpdatedAt = time.Now()
	path := filepath.Join("projects", project.ID, "metadata.json")

	data, err := json.MarshalIndent(project, "", "  ")
	if err != nil {
		return err
	}

	return r.sandbox.WriteFile(path, data)
}

func (r *filesystemProjectRepository) Delete(id string) error {
	r.mutex.Lock()
	defer r.mutex.Unlock()

	path := filepath.Join("projects", id)
	return r.sandbox.Remove(path)
}

func (r *filesystemProjectRepository) Clone(sourceID, newID, newName string) (*domain.Project, error) {
	r.mutex.Lock()
	defer r.mutex.Unlock()

	sourcePath, err := r.sandbox.ResolvePath(filepath.Join("projects", sourceID))
	if err != nil {
		return nil, err
	}

	newPath, err := r.sandbox.ResolvePath(filepath.Join("projects", newID))
	if err != nil {
		return nil, err
	}

	if err := r.copyDir(sourcePath, newPath); err != nil {
		return nil, err
	}

	newProject := &domain.Project{
		ID:        newID,
		Name:      newName,
		CreatedAt: time.Now(),
		UpdatedAt: time.Now(),
	}

	return newProject, r.Save(newProject)
}

func (r *filesystemProjectRepository) copyDir(src, dest string) error {
	return filepath.Walk(src, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return err
		}

		relPath, err := filepath.Rel(src, path)
		if err != nil {
			return err
		}

		destPath := filepath.Join(dest, relPath)

		if info.IsDir() {
			return os.MkdirAll(destPath, info.Mode())
		}

		srcFile, err := os.Open(path)
		if err != nil {
			return err
		}
		defer srcFile.Close()

		destFile, err := os.Create(destPath)
		if err != nil {
			return err
		}
		defer destFile.Close()

		_, err = io.Copy(destFile, srcFile)
		return err
	})
}
