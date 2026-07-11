package repositories

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"sync"

	"ssvisionlab/engineering-kernel/internal/application/repositories"
	"ssvisionlab/engineering-kernel/internal/domain"
	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"
)

type filesystemBuildRepository struct {
	sandbox *filesystem.Sandbox
	mutex   sync.RWMutex
}

func NewFilesystemBuildRepository(sandbox *filesystem.Sandbox) repositories.BuildRepository {
	return &filesystemBuildRepository{sandbox: sandbox}
}

func (r *filesystemBuildRepository) FindByID(id string) (*domain.Build, error) {
	// This would require searching all projects, which is inefficient.
	// A proper database would be better here. For now, we'll simplify.
	return nil, nil
}

func (r *filesystemBuildRepository) FindByProject(projectID string) ([]*domain.Build, error) {
	r.mutex.RLock()
	defer r.mutex.RUnlock()

	buildsDir, err := r.sandbox.ResolvePath(filepath.Join("projects", projectID, "builds"))
	if err != nil {
		return nil, err
	}

	dirs, err := os.ReadDir(buildsDir)
	if err != nil {
		return nil, err
	}

	var builds []*domain.Build
	for _, dir := range dirs {
		if dir.IsDir() {
			build, err := r.readBuildMetadata(projectID, dir.Name())
			if err == nil && build != nil {
				builds = append(builds, build)
			}
		}
	}

	sort.Slice(builds, func(i, j int) bool {
		return builds[i].BuildNumber < builds[j].BuildNumber
	})

	return builds, nil
}

func (r *filesystemBuildRepository) GetNextBuildNumber(projectID string) (int, error) {
	r.mutex.Lock()
	defer r.mutex.Unlock()

	builds, err := r.FindByProject(projectID)
	if err != nil {
		return 1, nil // No builds yet
	}
	if len(builds) == 0 {
		return 1, nil
	}
	return builds[len(builds)-1].BuildNumber + 1, nil
}

func (r *filesystemBuildRepository) Save(build *domain.Build) error {
	r.mutex.Lock()
	defer r.mutex.Unlock()

	path, err := r.sandbox.ResolvePath(filepath.Join("projects", build.ProjectID, "builds", strconv.Itoa(build.BuildNumber), "metadata.json"))
	if err != nil {
		return err
	}

	data, err := json.MarshalIndent(build, "", "  ")
	if err != nil {
		return err
	}

	return r.sandbox.WriteFile(path, data)
}

func (r *filesystemBuildRepository) readBuildMetadata(projectID, buildNumber string) (*domain.Build, error) {
	path, err := r.sandbox.ResolvePath(filepath.Join("projects", projectID, "builds", buildNumber, "metadata.json"))
	if err != nil {
		return nil, err
	}

	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}

	var build domain.Build
	err = json.Unmarshal(data, &build)
	return &build, err
}
