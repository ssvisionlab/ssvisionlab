package repositories

import (
	"fmt"
	"sync"
	"time"

	"ssvisionlab/engineering-kernel/internal/application/repositories"
	"ssvisionlab/engineering-kernel/internal/domain"
)

const (
	DefaultMaxCompletedJobs = 1000
	DefaultCompletedJobTTL  = 24 * time.Hour
)

type InMemoryJobRepository struct {
	jobs           map[string]*domain.Job
	finishedAt     map[string]time.Time
	completedOrder []string // FIFO order of finished job IDs for bounded eviction
	maxCompleted   int
	completedTTL   time.Duration
	mutex          sync.RWMutex
}

func NewInMemoryJobRepository() repositories.JobRepository {
	return NewInMemoryJobRepositoryWithLimits(DefaultMaxCompletedJobs, DefaultCompletedJobTTL)
}

func NewInMemoryJobRepositoryWithLimits(maxCompleted int, completedTTL time.Duration) *InMemoryJobRepository {
	if maxCompleted <= 0 {
		maxCompleted = DefaultMaxCompletedJobs
	}
	if completedTTL <= 0 {
		completedTTL = DefaultCompletedJobTTL
	}
	return &InMemoryJobRepository{
		jobs:         make(map[string]*domain.Job),
		finishedAt:   make(map[string]time.Time),
		maxCompleted: maxCompleted,
		completedTTL: completedTTL,
	}
}

func isFinishedStatus(s domain.JobStatus) bool {
	return s == domain.StatusCompleted || s == domain.StatusFailed || s == domain.StatusCancelled
}

func cloneJob(job *domain.Job) *domain.Job {
	if job == nil {
		return nil
	}
	jobCopy := *job
	if job.Logs != nil {
		jobCopy.Logs = make([]domain.JobLogEntry, len(job.Logs))
		copy(jobCopy.Logs, job.Logs)
	}
	if job.Artifacts != nil {
		jobCopy.Artifacts = make([]domain.JobArtifact, len(job.Artifacts))
		copy(jobCopy.Artifacts, job.Artifacts)
	}
	return &jobCopy
}

func (r *InMemoryJobRepository) FindByID(id string) (*domain.Job, error) {
	r.mutex.RLock()
	defer r.mutex.RUnlock()

	job, ok := r.jobs[id]
	if !ok {
		return nil, fmt.Errorf("job with ID %s not found", id)
	}
	return cloneJob(job), nil
}

func (r *InMemoryJobRepository) Save(job *domain.Job) error {
	return r.SaveAt(job, time.Now().UTC())
}

// SaveAt persists a job using an explicit timestamp for finished-job TTL tracking.
func (r *InMemoryJobRepository) SaveAt(job *domain.Job, now time.Time) error {
	r.mutex.Lock()
	defer r.mutex.Unlock()

	cp := cloneJob(job)
	r.jobs[cp.ID] = cp

	if isFinishedStatus(cp.Status) {
		if _, exists := r.finishedAt[cp.ID]; !exists {
			r.finishedAt[cp.ID] = now.UTC()
		}
		r.completedOrder = append(r.completedOrder, cp.ID)
	} else {
		delete(r.finishedAt, cp.ID)
	}
	r.evictLocked(time.Now().UTC())
	return nil
}

func (r *InMemoryJobRepository) evictLocked(now time.Time) {
	if len(r.completedOrder) == 0 {
		return
	}
	kept := make([]string, 0, len(r.completedOrder))
	seen := make(map[string]struct{}, len(r.completedOrder))
	for _, id := range r.completedOrder {
		if _, dup := seen[id]; dup {
			continue
		}
		j, ok := r.jobs[id]
		if !ok || !isFinishedStatus(j.Status) {
			delete(r.finishedAt, id)
			continue
		}
		if fin, hasFin := r.finishedAt[id]; hasFin && now.Sub(fin) > r.completedTTL {
			delete(r.jobs, id)
			delete(r.finishedAt, id)
			continue
		}
		seen[id] = struct{}{}
		kept = append(kept, id)
	}
	for len(kept) > r.maxCompleted {
		oldest := kept[0]
		kept = kept[1:]
		delete(r.jobs, oldest)
		delete(r.finishedAt, oldest)
	}
	r.completedOrder = kept
}
