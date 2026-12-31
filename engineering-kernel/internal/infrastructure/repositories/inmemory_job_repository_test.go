package repositories_test

import (
	"testing"
	"time"

	"ssvisionlab/engineering-kernel/internal/domain"
	"ssvisionlab/engineering-kernel/internal/infrastructure/repositories"
)

func TestInMemoryJobRepositoryBoundedRetentionAndTTL(t *testing.T) {
	repo := repositories.NewInMemoryJobRepositoryWithLimits(2, 1*time.Hour)

	// Save an expired completed job => evicted immediately.
	expired := &domain.Job{
		ID:     "expired",
		Status: domain.StatusCompleted,
	}
	_ = repo.SaveAt(expired, time.Now().UTC().Add(-2*time.Hour))
	if _, err := repo.FindByID("expired"); err == nil {
		t.Fatal("expected expired completed job to be evicted")
	}

	// Save 3 recent completed jobs => only newest 2 retained.
	for _, id := range []string{"j1", "j2", "j3"} {
		_ = repo.Save(&domain.Job{ID: id, Status: domain.StatusCompleted})
	}
	if _, err := repo.FindByID("j1"); err == nil {
		t.Fatal("expected oldest completed job j1 to be evicted when over cap")
	}
	if _, err := repo.FindByID("j2"); err != nil {
		t.Fatalf("expected j2 to be retained: %v", err)
	}
	if _, err := repo.FindByID("j3"); err != nil {
		t.Fatalf("expected j3 to be retained: %v", err)
	}
}
