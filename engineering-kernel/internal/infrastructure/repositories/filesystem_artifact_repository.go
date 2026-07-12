package repositories

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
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
	r.mutex.RLock()
	defer r.mutex.RUnlock()

	projectsDir, err := r.sandbox.ResolvePath("projects")
	if err != nil {
		return nil, err
	}

	dirs, err := os.ReadDir(projectsDir)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, fmt.Errorf("artifact with ID %s not found (no projects)", id)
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
			buildNum := buildDir.Name()
			bNum, _ := strconv.Atoi(buildNum)
			build := &domain.Build{
				ProjectID:   dir.Name(),
				BuildNumber: bNum,
			}
			artifacts, err := readArtifactsForBuild(r.sandbox, build)
			if err == nil {
				for _, art := range artifacts {
					if art.ID == id {
						return art, nil
					}
				}
			}
		}
	}
	return nil, fmt.Errorf("artifact with ID %s not found", id)
}

func (r *filesystemArtifactRepository) FindByBuild(buildID string) ([]*domain.Artifact, error) {
	r.mutex.RLock()
	defer r.mutex.RUnlock()

	build, err := findBuildByID(r.sandbox, buildID)
	if err != nil {
		return nil, err
	}

	return readArtifactsForBuild(r.sandbox, build)
}

func (r *filesystemArtifactRepository) Save(artifact *domain.Artifact, content []byte) error {
	r.mutex.Lock()
	defer r.mutex.Unlock()

	build, err := findBuildByID(r.sandbox, artifact.BuildID)
	if err != nil {
		return err
	}
	artifact.ProjectID = build.ProjectID

	destSubPath := filepath.Join("projects", build.ProjectID, "builds", strconv.Itoa(build.BuildNumber), "artifacts", filepath.Base(artifact.Path))
	if err := r.sandbox.WriteFile(destSubPath, content); err != nil {
		return err
	}

	metaPath := filepath.Join("projects", build.ProjectID, "builds", strconv.Itoa(build.BuildNumber), "artifacts.json")
	artifacts, err := readArtifactsForBuild(r.sandbox, build)
	if err != nil {
		return err
	}

	found := false
	for i, art := range artifacts {
		if art.ID == artifact.ID {
			artifacts[i] = artifact
			found = true
			break
		}
	}
	if !found {
		artifacts = append(artifacts, artifact)
	}

	newData, err := json.MarshalIndent(artifacts, "", "  ")
	if err != nil {
		return err
	}
	return r.sandbox.WriteFile(metaPath, newData)
}

func (r *filesystemArtifactRepository) GetContent(artifact *domain.Artifact) ([]byte, error) {
	r.mutex.RLock()
	defer r.mutex.RUnlock()

	build, err := findBuildByID(r.sandbox, artifact.BuildID)
	if err != nil {
		return nil, err
	}

	srcSubPath := filepath.Join("projects", build.ProjectID, "builds", strconv.Itoa(build.BuildNumber), "artifacts", filepath.Base(artifact.Path))
	return r.sandbox.ReadFile(srcSubPath)
}

func readArtifactsForBuild(sandbox *filesystem.Sandbox, build *domain.Build) ([]*domain.Artifact, error) {
	path := filepath.Join("projects", build.ProjectID, "builds", strconv.Itoa(build.BuildNumber), "artifacts.json")
	resolvedPath, err := sandbox.ResolvePath(path)
	if err != nil {
		return nil, err
	}
	data, err := os.ReadFile(resolvedPath)
	if err != nil {
		if os.IsNotExist(err) {
			return []*domain.Artifact{}, nil
		}
		return nil, err
	}
	var list []*domain.Artifact
	if len(data) > 0 {
		if err := json.Unmarshal(data, &list); err != nil {
			return nil, err
		}
	}
	return list, nil
}
