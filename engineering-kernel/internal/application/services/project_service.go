package services

import "ssvisionlab/engineering-kernel/internal/domain"

// ProjectService defines the interface for project management.
type ProjectService interface {
	CreateProject(name string, example string) (*domain.Project, error)
	OpenProject(id string) (*domain.Project, error)
	RenameProject(id, newName string) error
	DeleteProject(id string) error
	CloneProject(sourceID, newName string) (*domain.Project, error)
	ListProjects() ([]*domain.Project, error)
	ReadFile(projectID, path string) ([]byte, error)
	WriteFile(projectID, path string, content []byte) error
	DeleteFile(projectID, path string) error
	MoveFile(projectID, oldPath, newPath string) error
	CopyFile(projectID, srcPath, destPath string) error
	GetWorkspace(projectID string) (*domain.Workspace, error)
	SetTopModule(id, topModule string) error
	SetProjectOwner(projectID, userID string) error
	CanAccessProject(projectID, userID string) bool
	ListProjectsForOwner(userID string) ([]*domain.Project, error)
}
