package repositories

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"

	"ssvisionlab/engineering-kernel/internal/application/repositories"
	"ssvisionlab/engineering-kernel/internal/domain"
	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"
)

type filesystemArtifactRepository struct {
	sandbox *filesystem.Sandbox
	mutex   sync.RWMutex
}

func NewFilesystemArtifactRepository(sandbox *filesystem.Sandbox) repositories.ArtifactRepository {
	return &filesystemArtifactRepository{sandbox: sandbox}
}

func (r *filesystemArtifactRepository) FindByID(id string) (*domain.Artifact, error) {
	// Inefficient, requires scanning all builds.
	return nil, nil
}

func (r *filesystemArtifactRepository) FindByBuild(buildID string) ([]*domain.Artifact, error) {
	r.mutex.RLock()
	defer r.mutex.RUnlock()

	// This is also complex, as we don't know the project ID from the build ID.
	// A proper database is needed. For now, we return an empty list.
	return []*domain.Artifact{}, nil
}

func (r *filesystemArtifactRepository) Save(artifact *domain.Artifact) error {
	r.mutex.Lock()
	defer r.mutex.Unlock()

	// This is a simplified implementation. A real one would need to find the project
	// and build number from the build ID.
	// For now, we assume we have the path.
	path := filepath.Join("projects", artifact.ProjectID, "builds", "1", "artifacts.json") // Simplified

	resolvedPath, err := r.sandbox.ResolvePath(path)
	if err != nil {
		return err
	}

	// Read existing artifacts, append, and write back.
	// This is inefficient and prone to race conditions without proper locking.
	// A database is the correct solution.
	data, _ := os.ReadFile(resolvedPath)
	var artifacts []*domain.Artifact
	if len(data) > 0 {
		_ = json.Unmarshal(data, &artifacts)
	}
	artifacts = append(artifacts, artifact)

	newData, err := json.MarshalIndent(artifacts, "", "  ")
	if err != nil {
		return err
	}

	return r.sandbox.WriteFile(path, newData)
}
