// Package projects implements a JSON-based persistent file-system repository for projects.
package projects

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"sync"
	"time"

	"ssvisionlab/engineering-kernel/internal/domain/entities"
	"ssvisionlab/engineering-kernel/internal/domain/errors"
	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"
)

// fsTimeout is applied to every blocking filesystem operation to prevent
// GET /api/v1/project/list (and similar handlers) from hanging indefinitely.
const fsTimeout = 10 * time.Second

// skipDirs lists workspace sub-directories that must never be recursed into
// when listing source files.
var skipDirs = map[string]bool{
	"jobs":      true,
	"outputs":   true,
	"artifacts": true,
	"temp":      true,
}

// FileRepository implements domain/interfaces.ProjectRepository using the local file system.
type FileRepository struct {
	mu      sync.RWMutex
	sandbox *filesystem.Sandbox
	log     *slog.Logger
}

// New creates a new instance of FileRepository.
func New(sandbox *filesystem.Sandbox) *FileRepository {
	return &FileRepository{
		sandbox: sandbox,
		log:     slog.Default(),
	}
}

// NewWithLogger creates a new instance of FileRepository with an injected logger.
func NewWithLogger(sandbox *filesystem.Sandbox, log *slog.Logger) *FileRepository {
	return &FileRepository{
		sandbox: sandbox,
		log:     log,
	}
}

// Create persists new project metadata.
func (r *FileRepository) Create(project *entities.Project) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	metaFile := filepath.Join("projects", project.ID, "project.json")

	// If metadata file already exists, return conflict
	if _, err := r.sandbox.ReadFile(metaFile); err == nil {
		return errors.NewConflict(fmt.Sprintf("project %q already exists", project.ID), nil)
	}

	data, err := json.MarshalIndent(project, "", "  ")
	if err != nil {
		return errors.NewInternal("serialization failed for project metadata", err)
	}

	return r.sandbox.WriteFile(metaFile, data)
}

// Get retrieves project details by ID.
// Callers that already hold mu (read or write) MUST call the lock-free get() instead
// to avoid a reentrant deadlock.
func (r *FileRepository) Get(id string) (*entities.Project, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.get(id)
}

// get is the internal, lock-free equivalent of Get.
// It MUST only be called while mu is already held (read or write).
func (r *FileRepository) get(id string) (*entities.Project, error) {
	metaFile := filepath.Join("projects", id, "project.json")
	data, err := r.sandbox.ReadFile(metaFile)
	if err != nil {
		return nil, errors.NewNotFound(fmt.Sprintf("project %q not found", id), err)
	}

	var project entities.Project
	if err := json.Unmarshal(data, &project); err != nil {
		return nil, errors.NewInternal("deserialization failed for project metadata", err)
	}

	return &project, nil
}

// List scans the projects directory and returns all project entities.
//
// Concurrency: acquires a single RLock for the whole operation and calls the
// lock-free get() for each entry — eliminating the reentrant-mutex deadlock
// that occurred when the old code called Get() (which tried to acquire RLock
// again) from inside the already-locked List().
//
// Empty result: always returns a non-nil slice so the JSON encoder produces []
// rather than null.
//
// Timeout: a 10-second context guards every blocking FS call.
func (r *FileRepository) List() ([]*entities.Project, error) {
	ctx, cancel := context.WithTimeout(context.Background(), fsTimeout)
	defer cancel()

	r.log.Info("project.repo.List: acquiring read lock")
	r.mu.RLock()
	defer r.mu.RUnlock()
	r.log.Info("project.repo.List: read lock acquired")

	// Always return a non-nil slice so the JSON encoder produces [] not null.
	projects := make([]*entities.Project, 0)

	r.log.Info("project.repo.List: resolving projects directory")
	projectsDir, err := r.sandbox.ResolvePath("projects")
	if err != nil {
		// The "projects" path is invalid or doesn't exist yet — return empty.
		r.log.Info("project.repo.List: projects directory not resolvable, returning []", "reason", err)
		return projects, nil
	}

	r.log.Info("project.repo.List: stat projects directory", "path", projectsDir)
	if _, statErr := os.Stat(projectsDir); os.IsNotExist(statErr) {
		r.log.Info("project.repo.List: projects directory absent, returning []")
		return projects, nil
	}

	// Guard the blocking ReadDir with the deadline.
	select {
	case <-ctx.Done():
		r.log.Warn("project.repo.List: timeout before ReadDir", "limit", fsTimeout)
		return nil, errors.NewInternal("list projects timed out before ReadDir", ctx.Err())
	default:
	}

	r.log.Info("project.repo.List: calling os.ReadDir", "path", projectsDir)
	entries, err := os.ReadDir(projectsDir)
	if err != nil {
		r.log.Error("project.repo.List: os.ReadDir failed", "path", projectsDir, "error", err)
		return nil, errors.NewInternal("failed to read projects directory", err)
	}
	r.log.Info("project.repo.List: os.ReadDir completed", "entries", len(entries))

	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}

		name := entry.Name()

		// Check timeout between iterations to avoid stalling on many projects.
		select {
		case <-ctx.Done():
			r.log.Warn("project.repo.List: timeout while iterating entries",
				"last_entry", name, "limit", fsTimeout)
			return nil, errors.NewInternal("list projects timed out during iteration", ctx.Err())
		default:
		}

		r.log.Info("project.repo.List: loading project metadata", "id", name)
		// IMPORTANT: call lock-free get() — r.mu.RLock is already held above.
		// Calling Get() here would attempt a second RLock acquisition and deadlock
		// whenever any goroutine is waiting for a write lock.
		p, err := r.get(name)
		if err != nil {
			r.log.Warn("project.repo.List: skipping corrupt or missing project",
				"id", name, "error", err)
			continue
		}
		projects = append(projects, p)
	}

	r.log.Info("project.repo.List: returning list", "count", len(projects))
	return projects, nil
}

// SaveFiles writes multiple source files into a project's workspace folder.
func (r *FileRepository) SaveFiles(projectID string, files []entities.File) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	// Ensure project exists — call lock-free get() since we hold mu.Lock().
	if _, err := r.get(projectID); err != nil {
		return err
	}

	for _, file := range files {
		// Save inside projects/<id>/workspace/
		subPath := filepath.Join("projects", projectID, "workspace", file.Path)
		if err := r.sandbox.WriteFile(subPath, []byte(file.Content)); err != nil {
			return err
		}
	}
	return nil
}

// ListFiles returns all files inside the project workspace directory recursively,
// skipping jobs/, outputs/, artifacts/, and temp/ subdirectories.
func (r *FileRepository) ListFiles(projectID string) ([]entities.File, error) {
	ctx, cancel := context.WithTimeout(context.Background(), fsTimeout)
	defer cancel()

	r.mu.RLock()
	defer r.mu.RUnlock()

	// Ensure project exists (lock-free).
	if _, err := r.get(projectID); err != nil {
		return nil, err
	}

	workspacePath := filepath.Join("projects", projectID, "workspace")
	absWorkspace, err := r.sandbox.ResolvePath(workspacePath)
	if err != nil {
		return nil, err
	}

	r.log.Info("project.repo.ListFiles: starting WalkDir", "workspace", absWorkspace)

	var files []entities.File
	err = filepath.WalkDir(absWorkspace, func(path string, d os.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}

		// Honour the context timeout on every visited entry.
		select {
		case <-ctx.Done():
			r.log.Warn("project.repo.ListFiles: WalkDir timed out", "path", path, "limit", fsTimeout)
			return fmt.Errorf("filesystem walk timed out: %w", ctx.Err())
		default:
		}

		if d.IsDir() {
			// Always descend into the workspace root itself.
			if path == absWorkspace {
				return nil
			}
			// Skip protected subdirectories.
			if skipDirs[d.Name()] {
				r.log.Info("project.repo.ListFiles: skipping protected directory", "dir", path)
				return filepath.SkipDir
			}
			return nil
		}

		relPath, err := filepath.Rel(absWorkspace, path)
		if err != nil {
			return err
		}
		content, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		files = append(files, entities.File{
			Path:    relPath,
			Content: string(content),
		})
		return nil
	})

	if err != nil {
		r.log.Error("project.repo.ListFiles: WalkDir failed", "workspace", absWorkspace, "error", err)
		return nil, errors.NewInternal("failed to list project files recursively", err)
	}

	r.log.Info("project.repo.ListFiles: completed", "files", len(files))
	return files, nil
}

// GetWorkspacePath returns the absolute sandbox workspace path for the project.
func (r *FileRepository) GetWorkspacePath(projectID string) (string, error) {
	projectPath := filepath.Join("projects", projectID, "workspace")
	return r.sandbox.ResolvePath(projectPath)
}
