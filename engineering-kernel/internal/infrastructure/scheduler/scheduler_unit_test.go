package scheduler_test

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"ssvisionlab/engineering-kernel/internal/domain"
	"ssvisionlab/engineering-kernel/internal/infrastructure/scheduler"
)

func TestSchedulerDefaultsInvalidConcurrencyToOne(t *testing.T) {
	s := scheduler.New(0)
	if s.MaxConcurrency() != 1 {
		t.Fatalf("expected worker concurrency 1 when <= 0, got %d", s.MaxConcurrency())
	}

	done := make(chan struct{})
	err := s.TrySubmit(&scheduler.Task{
		Job: &domain.Job{ID: "j1"},
		Ctx: context.Background(),
		Run: func(ctx context.Context) error {
			close(done)
			return nil
		},
	})
	if err != nil {
		t.Fatalf("TrySubmit failed: %v", err)
	}
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("scheduler stalled with concurrency=0")
	}
}

func TestSchedulerQueueCapRejectsWhenFull(t *testing.T) {
	s := scheduler.NewWithQueueLimit(1, 1)
	release := make(chan struct{})
	var wg sync.WaitGroup
	wg.Add(2)

	blockTask := &scheduler.Task{
		Job: &domain.Job{ID: "active"},
		Ctx: context.Background(),
		Run: func(ctx context.Context) error {
			defer wg.Done()
			<-release
			return nil
		},
	}
	queuedTask := &scheduler.Task{
		Job: &domain.Job{ID: "queued"},
		Ctx: context.Background(),
		Run: func(ctx context.Context) error {
			defer wg.Done()
			return nil
		},
	}
	overflowTask := &scheduler.Task{
		Job: &domain.Job{ID: "overflow"},
		Ctx: context.Background(),
		Run: func(ctx context.Context) error {
			return nil
		},
	}

	if err := s.TrySubmit(blockTask); err != nil {
		t.Fatalf("active submit failed: %v", err)
	}
	if err := s.TrySubmit(queuedTask); err != nil {
		t.Fatalf("queued submit failed: %v", err)
	}
	if err := s.TrySubmit(overflowTask); !errors.Is(err, scheduler.ErrQueueFull) {
		t.Fatalf("expected ErrQueueFull, got %v", err)
	}

	close(release)
	wg.Wait()
}
