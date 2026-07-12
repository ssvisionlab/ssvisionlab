//go:build integration

package scheduler_test

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"ssvisionlab/engineering-kernel/internal/domain"
	"ssvisionlab/engineering-kernel/internal/infrastructure/scheduler"
)

func TestScheduler(t *testing.T) {
	t.Parallel()

	t.Run("should execute tasks up to the concurrency limit", func(t *testing.T) {
		t.Parallel()

		s := scheduler.New(2)
		var wg sync.WaitGroup
		wg.Add(2)

		task1 := &scheduler.Task{
			Job: &domain.Job{ID: "1"},
			Run: func(ctx context.Context) error {
				defer wg.Done()
				time.Sleep(100 * time.Millisecond)
				return nil
			},
		}
		task2 := &scheduler.Task{
			Job: &domain.Job{ID: "2"},
			Run: func(ctx context.Context) error {
				defer wg.Done()
				time.Sleep(100 * time.Millisecond)
				return nil
			},
		}

		s.Submit(task1)
		s.Submit(task2)

		done := make(chan struct{})
		go func() {
			wg.Wait()
			close(done)
		}()

		select {
		case <-done:
			// Test passed
		case <-time.After(500 * time.Millisecond):
			t.Fatal("tasks did not complete within the expected time")
		}
	})

	t.Run("should queue tasks beyond the concurrency limit", func(t *testing.T) {
		t.Parallel()

		s := scheduler.New(1)
		var executionOrder []string
		var mu sync.Mutex
		wg := sync.WaitGroup{}
		wg.Add(2)

		task1 := &scheduler.Task{
			Job: &domain.Job{ID: "1"},
			Run: func(ctx context.Context) error {
				defer wg.Done()
				mu.Lock()
				executionOrder = append(executionOrder, "1")
				mu.Unlock()
				time.Sleep(100 * time.Millisecond)
				return nil
			},
		}
		task2 := &scheduler.Task{
			Job: &domain.Job{ID: "2"},
			Run: func(ctx context.Context) error {
				defer wg.Done()
				mu.Lock()
				executionOrder = append(executionOrder, "2")
				mu.Unlock()
				return nil
			},
		}

		s.Submit(task1)
		s.Submit(task2)

		wg.Wait()

		mu.Lock()
		defer mu.Unlock()
		require.Equal(t, []string{"1", "2"}, executionOrder)
	})

	t.Run("should cancel a queued task", func(t *testing.T) {
		t.Parallel()

		s := scheduler.New(1)
		var wg sync.WaitGroup
		wg.Add(1)

		task1 := &scheduler.Task{
			Job: &domain.Job{ID: "1"},
			Run: func(ctx context.Context) error {
				defer wg.Done()
				time.Sleep(200 * time.Millisecond)
				return nil
			},
		}

		ctx, cancel := context.WithCancel(context.Background())
		task2 := &scheduler.Task{
			Job:    &domain.Job{ID: "2"},
			Ctx:    ctx,
			Cancel: cancel,
			Run: func(ctx context.Context) error {
				// This should not run
				return errors.New("task 2 should have been cancelled")
			},
		}

		s.Submit(task1)
		s.Submit(task2)

		time.Sleep(50 * time.Millisecond) // Give scheduler time to start task1
		cancelled := s.Cancel("2")
		assert.True(t, cancelled, "expected task 2 to be cancelled")

		wg.Wait() // Wait for task1 to finish

		// We can't easily check if task2 ran, but the cancel logic should prevent it.
		// A more robust test might use channels to signal execution.
	})

	t.Run("should handle task execution errors", func(t *testing.T) {
		t.Parallel()

		s := scheduler.New(1)
		var wg sync.WaitGroup
		wg.Add(1)

		expectedErr := errors.New("task failed")
		task1 := &scheduler.Task{
			Job: &domain.Job{ID: "1"},
			Run: func(ctx context.Context) error {
				defer wg.Done()
				return expectedErr
			},
		}

		s.Submit(task1)
		wg.Wait()
		// Poll until the task is no longer active (meaning the goroutine's defer has run)
		for {
			_, active := s.GetStatus("1")
			if !active {
				break
			}
			time.Sleep(5 * time.Millisecond)
		}

		assert.Equal(t, domain.StatusFailed, task1.Job.Status)
	})

	t.Run("should not exceed max concurrency", func(t *testing.T) {
		t.Parallel()

		maxConcurrency := 5
		s := scheduler.New(maxConcurrency)
		var mu sync.Mutex
		var currentConcurrent int
		var maxConcurrent int

		var wg sync.WaitGroup
		numTasks := 20
		wg.Add(numTasks)

		for i := 0; i < numTasks; i++ {
			task := &scheduler.Task{
				Job: &domain.Job{ID: fmt.Sprintf("%d", i)},
				Run: func(ctx context.Context) error {
					defer wg.Done()

					mu.Lock()
					currentConcurrent++
					if currentConcurrent > maxConcurrent {
						maxConcurrent = currentConcurrent
					}
					mu.Unlock()

					time.Sleep(50 * time.Millisecond)

					mu.Lock()
					currentConcurrent--
					mu.Unlock()
					return nil
				},
			}
			s.Submit(task)
		}

		wg.Wait()

		assert.LessOrEqual(t, maxConcurrent, maxConcurrency, "exceeded max concurrency")
	})

	t.Run("should get status of a running job", func(t *testing.T) {
		t.Parallel()

		s := scheduler.New(1)
		var wg sync.WaitGroup
		wg.Add(1)

		task := &scheduler.Task{
			Job: &domain.Job{ID: "1"},
			Run: func(ctx context.Context) error {
				defer wg.Done()
				time.Sleep(100 * time.Millisecond)
				return nil
			},
		}

		s.Submit(task)
		time.Sleep(50 * time.Millisecond) // Let task start

		status, exists := s.GetStatus("1")
		assert.True(t, exists)
		assert.Equal(t, domain.StatusRunning, status)

		wg.Wait()
	})

	t.Run("should list all active and queued jobs", func(t *testing.T) {
		t.Parallel()

		s := scheduler.New(1)
		var wg sync.WaitGroup
		wg.Add(1)

		task1 := &scheduler.Task{Job: &domain.Job{ID: "1"}, Run: func(ctx context.Context) error {
			defer wg.Done()
			time.Sleep(100 * time.Millisecond)
			return nil
		}}
		task2 := &scheduler.Task{Job: &domain.Job{ID: "2"}, Run: func(ctx context.Context) error { return nil }}

		s.Submit(task1)
		s.Submit(task2)

		jobs := s.List()
		assert.Len(t, jobs, 2)
		assert.ElementsMatch(t, []*domain.Job{task1.Job, task2.Job}, jobs)

		wg.Wait()
	})

	t.Run("should handle a large number of concurrent tasks", func(t *testing.T) {
		t.Parallel()

		maxConcurrency := 10
		s := scheduler.New(maxConcurrency)
		var mu sync.Mutex
		var currentConcurrent int
		var maxConcurrent int

		var wg sync.WaitGroup
		numTasks := 100
		wg.Add(numTasks)

		for i := 0; i < numTasks; i++ {
			task := &scheduler.Task{
				Job: &domain.Job{ID: fmt.Sprintf("%d", i)},
				Run: func(ctx context.Context) error {
					defer wg.Done()

					mu.Lock()
					currentConcurrent++
					if currentConcurrent > maxConcurrent {
						maxConcurrent = currentConcurrent
					}
					mu.Unlock()

					time.Sleep(50 * time.Millisecond)

					mu.Lock()
					currentConcurrent--
					mu.Unlock()
					return nil
				},
			}
			s.Submit(task)
		}

		wg.Wait()

		assert.LessOrEqual(t, maxConcurrent, maxConcurrency, "exceeded max concurrency")
	})
}