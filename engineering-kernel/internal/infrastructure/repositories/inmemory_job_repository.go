package repositories

import (
	"fmt"
	"sync"

	"ssvisionlab/engineering-kernel/internal/application/repositories"
	"ssvisionlab/engineering-kernel/internal/domain"
)

type inMemoryJobRepository struct {
	jobs  map[string]*domain.Job
	mutex sync.RWMutex
}

func NewInMemoryJobRepository() repositories.JobRepository {
	return &inMemoryJobRepository{
		jobs: make(map[string]*domain.Job),
	}
}

func (r *inMemoryJobRepository) FindByID(id string) (*domain.Job, error) {
	r.mutex.RLock()
	defer r.mutex.RUnlock()

	job, ok := r.jobs[id]
	if !ok {
		return nil, fmt.Errorf("job with ID %s not found", id)
	}
	jobCopy := *job
	return &jobCopy, nil
}

func (r *inMemoryJobRepository) Save(job *domain.Job) error {
	r.mutex.Lock()
	defer r.mutex.Unlock()

	jobCopy := *job
	r.jobs[job.ID] = &jobCopy
	return nil
}
