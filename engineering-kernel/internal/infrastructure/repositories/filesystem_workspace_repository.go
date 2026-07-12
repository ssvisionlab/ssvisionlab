package repositories

import (
	"os"
	"path/filepath"
	"ssvisionlab/engineering-kernel/internal/application/repositories"
	"ssvisionlab/engineering-kernel/internal/domain"
	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"
)

type filesystemWorkspaceRepository struct {
	sandbox *filesystem.Sandbox
}

func NewFilesystemWorkspaceRepository(sandbox *filesystem.Sandbox) repositories.WorkspaceRepository {
	return &filesystemWorkspaceRepository{sandbox: sandbox}
}

func (r *filesystemWorkspaceRepository) GetWorkspace(projectID string) (*domain.Workspace, error) {
	workspacePath, err := r.sandbox.ResolvePath(filepath.Join("projects", projectID, "workspace"))
	if err != nil {
		return nil, err
	}

	var files []domain.File
	err = filepath.Walk(workspacePath, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		if !info.IsDir() {
			content, err := os.ReadFile(path)
			if err != nil {
				return err
			}
			relPath, _ := filepath.Rel(workspacePath, path)
			files = append(files, domain.File{Path: relPath, Content: content})
		}
		return nil
	})

	if err != nil {
		return nil, err
	}

	return &domain.Workspace{ProjectID: projectID, Files: files}, nil
}

func (r *filesystemWorkspaceRepository) SaveWorkspace(workspace *domain.Workspace) error {
	for _, file := range workspace.Files {
		path := filepath.Join("projects", workspace.ProjectID, "workspace", file.Path)
		if err := r.sandbox.WriteFile(path, file.Content); err != nil {
			return err
		}
	}
	return nil
}

func (r *filesystemWorkspaceRepository) ReadFile(projectID, path string) ([]byte, error) {
	subPath := filepath.Join("projects", projectID, "workspace", path)
	return r.sandbox.ReadFile(subPath)
}

func (r *filesystemWorkspaceRepository) WriteFile(projectID, path string, content []byte) error {
	subPath := filepath.Join("projects", projectID, "workspace", path)
	return r.sandbox.WriteFile(subPath, content)
}

func (r *filesystemWorkspaceRepository) DeleteFile(projectID, path string) error {
	subPath := filepath.Join("projects", projectID, "workspace", path)
	return r.sandbox.Remove(subPath)
}

func (r *filesystemWorkspaceRepository) MoveFile(projectID, oldPath, newPath string) error {
	absOld, err := r.sandbox.ResolvePath(filepath.Join("projects", projectID, "workspace", oldPath))
	if err != nil {
		return err
	}
	absNew, err := r.sandbox.ResolvePath(filepath.Join("projects", projectID, "workspace", newPath))
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(absNew), 0755); err != nil {
		return err
	}
	return os.Rename(absOld, absNew)
}

func (r *filesystemWorkspaceRepository) CopyFile(projectID, srcPath, destPath string) error {
	absSrc, err := r.sandbox.ResolvePath(filepath.Join("projects", projectID, "workspace", srcPath))
	if err != nil {
		return err
	}
	absDest, err := r.sandbox.ResolvePath(filepath.Join("projects", projectID, "workspace", destPath))
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(absDest), 0755); err != nil {
		return err
	}
	data, err := os.ReadFile(absSrc)
	if err != nil {
		return err
	}
	return os.WriteFile(absDest, data, 0644)
}
