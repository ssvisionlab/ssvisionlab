// Package artifacts implements an immutable persistent artifact manager.
package artifacts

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

// FileRepository implements domain/interfaces.ArtifactRepository.
// Saves artifacts immutably on disk with separate metadata.json and data payloads.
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

// Save writes the immutable data payload and JSON metadata for an artifact to the file system.
func (r *FileRepository) Save(artifact *entities.Artifact, content []byte) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	// Store data in: artifacts/<id>/data
	dataPath := filepath.Join("artifacts", artifact.ID, "data")
	if err := r.sandbox.WriteFile(dataPath, content); err != nil {
		return err
	}

	// Update size in the struct
	artifact.SizeBytes = int64(len(content))

	// Store metadata in: artifacts/<id>/metadata.json
	metaPath := filepath.Join("artifacts", artifact.ID, "metadata.json")
	metaBytes, err := json.MarshalIndent(artifact, "", "  ")
	if err != nil {
		return errors.NewInternal("failed to serialize artifact metadata", err)
	}

	return r.sandbox.WriteFile(metaPath, metaBytes)
}

// Get retrieves the metadata and the raw file content of an artifact.
func (r *FileRepository) Get(id string) (*entities.Artifact, []byte, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	metaPath := filepath.Join("artifacts", id, "metadata.json")
	metaBytes, err := r.sandbox.ReadFile(metaPath)
	if err != nil {
		return nil, nil, errors.NewNotFound(fmt.Sprintf("artifact %q not found", id), err)
	}

	var artifact entities.Artifact
	if err := json.Unmarshal(metaBytes, &artifact); err != nil {
		return nil, nil, errors.NewInternal("failed to deserialize artifact metadata", err)
	}

	dataPath := filepath.Join("artifacts", id, "data")
	dataBytes, err := r.sandbox.ReadFile(dataPath)
	if err != nil {
		return nil, nil, errors.NewInternal("failed to read artifact data", err)
	}

	return &artifact, dataBytes, nil
}

// List scans all stored artifacts and returns matches filtering by projectID.
func (r *FileRepository) List(projectID string) ([]entities.Artifact, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	artifactsDir, err := r.sandbox.ResolvePath("artifacts")
	if err != nil {
		// If artifacts folder does not exist yet, return empty list
		if _, statErr := os.Stat(artifactsDir); os.IsNotExist(statErr) {
			return []entities.Artifact{}, nil
		}
		return nil, err
	}

	entries, err := os.ReadDir(artifactsDir)
	if err != nil {
		return nil, errors.NewInternal("failed to read artifacts folder", err)
	}

	var matches []entities.Artifact
	for _, entry := range entries {
		if entry.IsDir() {
			metaPath := filepath.Join("artifacts", entry.Name(), "metadata.json")
			metaBytes, err := r.sandbox.ReadFile(metaPath)
			if err != nil {
				continue
			}

			var a entities.Artifact
			if err := json.Unmarshal(metaBytes, &a); err == nil && a.ProjectID == projectID {
				matches = append(matches, a)
			}
		}
	}

	return matches, nil
}
