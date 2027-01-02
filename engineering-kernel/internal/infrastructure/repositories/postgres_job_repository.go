package repositories

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"ssvisionlab/engineering-kernel/internal/application/repositories"
	"ssvisionlab/engineering-kernel/internal/domain"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

type jobDatabase interface {
	Exec(ctx context.Context, sql string, arguments ...any) (pgconn.CommandTag, error)
	QueryRow(ctx context.Context, sql string, arguments ...any) pgx.Row
}

type PostgresJobRepository struct {
	db jobDatabase
}

func NewPostgresJobRepository(db jobDatabase) *PostgresJobRepository {
	return &PostgresJobRepository{db: db}
}

var _ repositories.JobRepository = (*PostgresJobRepository)(nil)

func (r *PostgresJobRepository) FindByID(id string) (*domain.Job, error) {
	var payload []byte
	err := r.db.QueryRow(
		context.Background(),
		`SELECT payload
		 FROM public.engineering_jobs
		 WHERE id = $1
		   AND (finished_at IS NULL OR finished_at >= now() - make_interval(secs => $2))`,
		id,
		DefaultCompletedJobTTL.Seconds(),
	).Scan(&payload)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("job with ID %s not found", id)
	}
	if err != nil {
		return nil, fmt.Errorf("load job %s: %w", id, err)
	}

	var job domain.Job
	if err := json.Unmarshal(payload, &job); err != nil {
		return nil, fmt.Errorf("decode job %s: %w", id, err)
	}
	return &job, nil
}

func (r *PostgresJobRepository) Save(job *domain.Job) error {
	if job == nil || job.ID == "" {
		return errors.New("cannot persist a job without an ID")
	}

	payload, err := json.Marshal(job)
	if err != nil {
		return fmt.Errorf("encode job %s: %w", job.ID, err)
	}
	finished := isFinishedStatus(job.Status)
	_, err = r.db.Exec(
		context.Background(),
		`INSERT INTO public.engineering_jobs AS current_job (id, status, updated_at, finished_at, payload)
		 VALUES ($1, $2, now(), CASE WHEN $3 THEN now() ELSE NULL END, $4::jsonb)
		 ON CONFLICT (id) DO UPDATE
		 SET status = EXCLUDED.status,
		     updated_at = now(),
		     finished_at = CASE
		       WHEN $3 THEN COALESCE(current_job.finished_at, now())
		       ELSE NULL
		     END,
		     payload = EXCLUDED.payload`,
		job.ID,
		job.Status,
		finished,
		string(payload),
	)
	if err != nil {
		return fmt.Errorf("save job %s: %w", job.ID, err)
	}
	if finished {
		_, err = r.db.Exec(
			context.Background(),
			`DELETE FROM public.engineering_jobs
			 WHERE finished_at IS NOT NULL
			   AND (
			     finished_at < now() - make_interval(secs => $1)
			     OR id IN (
			       SELECT id
			       FROM public.engineering_jobs
			       WHERE finished_at IS NOT NULL
			       ORDER BY finished_at DESC, id
			       OFFSET $2
			     )
			   )`,
			DefaultCompletedJobTTL.Seconds(),
			DefaultMaxCompletedJobs,
		)
		if err != nil {
			return fmt.Errorf("prune completed jobs after saving %s: %w", job.ID, err)
		}
	}
	return nil
}
