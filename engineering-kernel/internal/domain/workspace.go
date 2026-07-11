package domain

// File represents a single file within a project's workspace.
type File struct {
	Path    string `json:"path"`
	Content []byte `json:"content"`
}

// Workspace represents the collection of user-editable files for a project.
type Workspace struct {
	ProjectID string `json:"projectId"`
	Files     []File `json:"files"`
}
