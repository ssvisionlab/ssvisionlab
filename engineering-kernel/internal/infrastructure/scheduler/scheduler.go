// Package scheduler implements a concurrent job execution queue that manages limits and cancellations.
package scheduler

import (
	"context"
	"errors"
	"sync"

	"ssvisionlab/engineering-kernel/internal/domain"
)

const DefaultMaxQueuedJobs = 100

// ErrQueueFull is returned by TrySubmit when the scheduler queue is at capacity.
var ErrQueueFull = errors.New("scheduler queue is full")

// Task represents a runnable unit of work wrapped in a job context.
type Task struct {
	Job    *domain.Job
	Ctx    context.Context
	Cancel context.CancelFunc
	Run    func(ctx context.Context) error
}

// Scheduler coordinates queueing and thread-limited execution of Tasks.
type Scheduler struct {
	mu             sync.Mutex
	activeTasks    map[string]*Task
	queue          []*Task
	maxConcurrency int
	maxQueueSize   int
	runningCount   int
}

// New creates a new Scheduler instance with validated concurrency (>= 1) and
// the default bounded queue size (DefaultMaxQueuedJobs).
func New(maxConcurrency int) *Scheduler {
	return NewWithQueueLimit(maxConcurrency, DefaultMaxQueuedJobs)
}

// NewWithQueueLimit creates a Scheduler with explicit worker and queue caps.
func NewWithQueueLimit(maxConcurrency, maxQueueSize int) *Scheduler {
	if maxConcurrency <= 0 {
		maxConcurrency = 1
	}
	if maxQueueSize <= 0 {
		maxQueueSize = DefaultMaxQueuedJobs
	}
	return &Scheduler{
		activeTasks:    make(map[string]*Task),
		maxConcurrency: maxConcurrency,
		maxQueueSize:   maxQueueSize,
	}
}

// MaxConcurrency returns the validated worker concurrency limit.
func (s *Scheduler) MaxConcurrency() int {
	return s.maxConcurrency
}

// GetQueueMetrics returns the number of active (running) and queued tasks.
func (s *Scheduler) GetQueueMetrics() (active int, queued int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.runningCount, len(s.queue)
}

// TrySubmit enqueues a task if capacity permits, returning ErrQueueFull otherwise.
func (s *Scheduler) TrySubmit(task *Task) error {
	s.mu.Lock()
	if s.runningCount >= s.maxConcurrency && len(s.queue) >= s.maxQueueSize {
		s.mu.Unlock()
		return ErrQueueFull
	}
	task.Job.Status = domain.StatusQueued
	s.queue = append(s.queue, task)
	s.activeTasks[task.Job.ID] = task
	s.mu.Unlock()

	s.processQueue()
	return nil
}

// Submit enqueues a task for asynchronous execution.
// Deprecated: use TrySubmit to handle ErrQueueFull explicitly.
func (s *Scheduler) Submit(task *Task) {
	_ = s.TrySubmit(task)
}

// Cancel interrupts a queued or currently executing task.
func (s *Scheduler) Cancel(jobID string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()

	task, exists := s.activeTasks[jobID]
	if !exists {
		return false
	}

	if task.Cancel != nil {
		task.Cancel()
	}
	task.Job.Status = domain.StatusCancelled

	// Remove from queue if it hasn't started running yet
	for i, qTask := range s.queue {
		if qTask.Job.ID == jobID {
			s.queue = append(s.queue[:i], s.queue[i+1:]...)
			delete(s.activeTasks, jobID)
			return true
		}
	}

	return true
}

// GetStatus returns the current status of a job.
func (s *Scheduler) GetStatus(jobID string) (domain.JobStatus, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()

	task, exists := s.activeTasks[jobID]
	if !exists {
		return "", false
	}
	return task.Job.Status, true
}

// List returns a snapshot of all jobs, both running and queued.
func (s *Scheduler) List() []*domain.Job {
	s.mu.Lock()
	defer s.mu.Unlock()

	var jobs []*domain.Job
	for _, task := range s.activeTasks {
		jobs = append(jobs, task.Job)
	}
	return jobs
}

func (s *Scheduler) processQueue() {
	s.mu.Lock()
	defer s.mu.Unlock()

	if s.runningCount >= s.maxConcurrency || len(s.queue) == 0 {
		return
	}

	// Dequeue
	task := s.queue[0]
	s.queue = s.queue[1:]
	s.runningCount++
	task.Job.Status = domain.StatusRunning

	go func(t *Task) {
		defer func() {
			s.mu.Lock()
			s.runningCount--
			delete(s.activeTasks, t.Job.ID)
			s.mu.Unlock()
			s.processQueue()
		}()

		err := t.Run(t.Ctx)
		s.mu.Lock()
		defer s.mu.Unlock()

		// Check if the task still exists before updating status
		if _, ok := s.activeTasks[t.Job.ID]; ok {
			if err != nil {
				t.Job.Status = domain.StatusFailed
			} else {
				t.Job.Status = domain.StatusCompleted
			}
		}
	}(task)
}
