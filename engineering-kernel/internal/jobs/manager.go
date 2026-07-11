package jobs

import (
	"log/slog"
	"sync"
	"time"

	"github.com/google/uuid"
	"ssvisionlab/engineering-kernel/internal/domain"
	"ssvisionlab/engineering-kernel/internal/websocket"
)

// Manager handles all asynchronous jobs.
type Manager struct {
	jobs map[string]*domain.Job
	mu   sync.RWMutex
	log  *slog.Logger
	hub  *websocket.Hub
}

// NewManager creates a new JobManager.
func NewManager(log *slog.Logger, hub *websocket.Hub) *Manager {
	return &Manager{
		jobs: make(map[string]*domain.Job),
		log:  log,
		hub:  hub,
	}
}

// NewJob creates a new job and stores it.
func (m *Manager) NewJob(jobType string) *domain.Job {
	m.mu.Lock()
	defer m.mu.Unlock()

	job := &domain.Job{
		ID:        uuid.New().String(),
		Type:      jobType,
		Status:    domain.StatusQueued,
		CreatedAt: time.Now(),
		UpdatedAt: time.Now(),
	}

	m.jobs[job.ID] = job
	m.log.Info("new job created", "job_id", job.ID, "type", job.Type)
	m.hub.BroadcastJobUpdate(job)
	return job
}

// GetJob retrieves a job by its ID.
func (m *Manager) GetJob(id string) (*domain.Job, bool) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	job, exists := m.jobs[id]
	return job, exists
}

// SetStatus updates the status of a job.
func (m *Manager) SetStatus(id string, status domain.JobStatus) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if job, exists := m.jobs[id]; exists {
		job.Status = status
		job.UpdatedAt = time.Now()
		m.log.Info("job status updated", "job_id", id, "status", status)
		m.hub.BroadcastJobUpdate(job)
	}
}

// SetResult sets the final result of a completed job.
func (m *Manager) SetResult(id string, result interface{}) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if job, exists := m.jobs[id]; exists {
		job.Status = domain.StatusCompleted
		job.Result = result
		job.UpdatedAt = time.Now()
		m.log.Info("job completed", "job_id", id)
		m.hub.BroadcastJobUpdate(job)
	}
}

// SetError sets the error for a failed job.
func (m *Manager) SetError(id string, err error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if job, exists := m.jobs[id]; exists {
		job.Status = domain.StatusFailed
		job.Error = err.Error()
		job.UpdatedAt = time.Now()
		m.log.Error("job failed", "job_id", id, "error", err)
		m.hub.BroadcastJobUpdate(job)
	}
}
