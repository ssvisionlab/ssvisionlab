package repositories

import "ssvisionlab/engineering-kernel/internal/domain"

// JobRepository defines the interface for job data access.
type JobRepository interface {
	FindByID(id string) (*domain.Job, error)
	Save(job *domain.Job) error
}
