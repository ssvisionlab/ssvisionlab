package repositories

import (
	"encoding/json"
	"fmt"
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
	r.mutex.RLock()
	defer r.mutex.RUnlock()
	return findBuildByID(r.sandbox, id)
}

func findBuildByID(sandbox *filesystem.Sandbox, buildID string) (*domain.Build, error) {
	projectsDir, err := sandbox.ResolvePath("projects")
	if err != nil {
		return nil, err
	}

	dirs, err := os.ReadDir(projectsDir)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, fmt.Errorf("build with ID %s not found", buildID)
		}
		return nil, err
	}

	for _, dir := range dirs {
		if !dir.IsDir() {
			continue
		}
		buildsDir := filepath.Join(projectsDir, dir.Name(), "builds")
		buildDirs, err := os.ReadDir(buildsDir)
		if err != nil {
			continue
		}
		for _, buildDir := range buildDirs {
			if !buildDir.IsDir() {
				continue
			}
			path := filepath.Join(buildsDir, buildDir.Name(), "metadata.json")
			data, err := os.ReadFile(path)
			if err == nil {
				var build domain.Build
				if json.Unmarshal(data, &build) == nil && build.ID == buildID {
					return &build, nil
				}
			}
		}
	}
	return nil, fmt.Errorf("build with ID %s not found", buildID)
}

func (r *filesystemBuildRepository) FindByProject(projectID string) ([]*domain.Build, error) {
	r.mutex.RLock()
	defer r.mutex.RUnlock()
	return r.findByProjectLocked(projectID)
}

func (r *filesystemBuildRepository) findByProjectLocked(projectID string) ([]*domain.Build, error) {
	buildsDir, err := r.sandbox.ResolvePath(filepath.Join("projects", projectID, "builds"))
	if err != nil {
		return nil, err
	}

	dirs, err := os.ReadDir(buildsDir)
	if err != nil {
		if os.IsNotExist(err) {
			return []*domain.Build{}, nil
		}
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

	builds, err := r.findByProjectLocked(projectID)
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

	subPath := filepath.Join("projects", build.ProjectID, "builds", strconv.Itoa(build.BuildNumber), "metadata.json")

	data, err := json.MarshalIndent(build, "", "  ")
	if err != nil {
		return err
	}

	return r.sandbox.WriteFile(subPath, data)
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
