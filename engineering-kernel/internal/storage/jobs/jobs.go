// Package jobs implements a thread-safe in-memory job repository.
package jobs

import (
	"sync"

	"ssvisionlab/engineering-kernel/internal/domain/entities"
	"ssvisionlab/engineering-kernel/internal/domain/errors"
)

// InMemoryRepository tracks job execution states in memory.
type InMemoryRepository struct {
	mu   sync.RWMutex
	jobs map[string]*entities.Job
}

// New creates a new instance of InMemoryRepository.
func New() *InMemoryRepository {
	return &InMemoryRepository{
		jobs: make(map[string]*entities.Job),
	}
}

// Save inserts or updates job details in the memory store.
func (r *InMemoryRepository) Save(job *entities.Job) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.jobs[job.ID] = job
	return nil
}

// Get retrieves a job by ID.
func (r *InMemoryRepository) Get(id string) (*entities.Job, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	job, exists := r.jobs[id]
	if !exists {
		return nil, errors.NewNotFound("job not found", nil)
	}
	return job, nil
}

// List returns all tracked jobs associated with a project.
func (r *InMemoryRepository) List(projectID string) ([]*entities.Job, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	var matches []*entities.Job
	for _, job := range r.jobs {
		if job.ProjectID == projectID {
			matches = append(matches, job)
		}
	}
	return matches, nil
}
