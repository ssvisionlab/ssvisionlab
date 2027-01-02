package repositories_test

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"ssvisionlab/engineering-kernel/internal/domain"
	"ssvisionlab/engineering-kernel/internal/infrastructure/repositories"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

type fakeJobDatabase struct {
	rowPayload []byte
	rowError   error
	execCalls  []jobExecCall
	execError  error
}

type jobExecCall struct {
	query string
	args  []any
}

func (db *fakeJobDatabase) Exec(_ context.Context, query string, args ...any) (pgconn.CommandTag, error) {
	db.execCalls = append(db.execCalls, jobExecCall{query: query, args: args})
	return pgconn.CommandTag{}, db.execError
}

func (db *fakeJobDatabase) QueryRow(_ context.Context, _ string, _ ...any) pgx.Row {
	return fakeJobRow{payload: db.rowPayload, err: db.rowError}
}

type fakeJobRow struct {
	payload []byte
	err     error
}

func (row fakeJobRow) Scan(dest ...any) error {
	if row.err != nil {
		return row.err
	}
	if len(dest) != 1 {
		return errors.New("expected one payload destination")
	}
	payload, ok := dest[0].(*[]byte)
	if !ok {
		return errors.New("payload destination must be a byte slice")
	}
	*payload = append([]byte(nil), row.payload...)
	return nil
}

func TestPostgresJobRepositoryFindByID(t *testing.T) {
	want := &domain.Job{
		ID:         "job-1",
		PipelineID: "build",
		ProjectID:  "project-1",
		Status:     domain.StatusRunning,
		Progress:   42,
	}
	payload, err := json.Marshal(want)
	if err != nil {
		t.Fatal(err)
	}
	repo := repositories.NewPostgresJobRepository(&fakeJobDatabase{rowPayload: payload})

	got, err := repo.FindByID(want.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.ID != want.ID || got.Status != want.Status || got.Progress != want.Progress {
		t.Fatalf("unexpected job: got %#v, want %#v", got, want)
	}
}

func TestPostgresJobRepositorySaveUpsertsAndPrunesCompletedJobs(t *testing.T) {
	db := &fakeJobDatabase{}
	repo := repositories.NewPostgresJobRepository(db)
	job := &domain.Job{ID: "job-2", Status: domain.StatusCompleted}

	if err := repo.Save(job); err != nil {
		t.Fatal(err)
	}
	if len(db.execCalls) != 2 {
		t.Fatalf("expected upsert and retention cleanup, got %d queries", len(db.execCalls))
	}
	if !strings.Contains(db.execCalls[0].query, "ON CONFLICT (id) DO UPDATE") {
		t.Fatalf("job save is not an upsert: %s", db.execCalls[0].query)
	}
	if !strings.Contains(db.execCalls[1].query, "DELETE FROM public.engineering_jobs") {
		t.Fatalf("completed job retention cleanup was not issued: %s", db.execCalls[1].query)
	}
	if db.execCalls[0].args[0] != job.ID || db.execCalls[0].args[1] != job.Status {
		t.Fatalf("unexpected upsert arguments: %#v", db.execCalls[0].args)
	}
}

func TestPostgresJobRepositoryFindByIDReturnsNotFound(t *testing.T) {
	repo := repositories.NewPostgresJobRepository(&fakeJobDatabase{rowError: pgx.ErrNoRows})

	_, err := repo.FindByID("missing")
	if err == nil || !strings.Contains(err.Error(), "job with ID missing not found") {
		t.Fatalf("expected a not-found error, got %v", err)
	}
}
