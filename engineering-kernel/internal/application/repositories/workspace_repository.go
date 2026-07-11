package repositories

import "ssvisionlab/engineering-kernel/internal/domain"

// WorkspaceRepository defines the interface for workspace file access.
type WorkspaceRepository interface {
	GetWorkspace(projectID string) (*domain.Workspace, error)
	SaveWorkspace(workspace *domain.Workspace) error
}
