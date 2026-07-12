package repositories

import "ssvisionlab/engineering-kernel/internal/domain"

// WorkspaceRepository defines the interface for workspace file access.
type WorkspaceRepository interface {
	GetWorkspace(projectID string) (*domain.Workspace, error)
	SaveWorkspace(workspace *domain.Workspace) error
	ReadFile(projectID, path string) ([]byte, error)
	WriteFile(projectID, path string, content []byte) error
	DeleteFile(projectID, path string) error
	MoveFile(projectID, oldPath, newPath string) error
	CopyFile(projectID, srcPath, destPath string) error
}
