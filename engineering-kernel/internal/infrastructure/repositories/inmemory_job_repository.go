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
	return job, nil
}

func (r *inMemoryJobRepository) Save(job *domain.Job) error {
	r.mutex.Lock()
	defer r.mutex.Unlock()

	r.jobs[job.ID] = job
	return nil
}
