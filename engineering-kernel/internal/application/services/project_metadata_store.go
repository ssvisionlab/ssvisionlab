package services

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

const manifestFileName = ".projects_manifest.json"

// ProjectMetadataRecord is the durable metadata persisted per project.
type ProjectMetadataRecord struct {
	ProjectID      string    `json:"project_id"`
	OwnerID        string    `json:"owner_id"`
	Name           string    `json:"name"`
	CreatedAt      time.Time `json:"created_at"`
	LastAccessedAt time.Time `json:"last_accessed_at"`
}

// ProjectMetadataStore persists project metadata & ownership to PostgreSQL
// (projects_metadata) when pool != nil, or to a durable local manifest file
// inside workspaceRoot in local dev mode.
type ProjectMetadataStore struct {
	pool         *pgxpool.Pool
	manifestPath string
	mu           sync.Mutex
	local        map[string]ProjectMetadataRecord
}

func NewProjectMetadataStore(pool *pgxpool.Pool, workspaceRoot string) *ProjectMetadataStore {
	s := &ProjectMetadataStore{
		pool:         pool,
		manifestPath: filepath.Join(workspaceRoot, manifestFileName),
		local:        make(map[string]ProjectMetadataRecord),
	}
	if pool == nil && workspaceRoot != "" {
		s.loadManifestLocked()
	}
	return s
}

func (s *ProjectMetadataStore) loadManifestLocked() {
	data, err := os.ReadFile(s.manifestPath)
	if err != nil {
		return
	}
	var records map[string]ProjectMetadataRecord
	if json.Unmarshal(data, &records) == nil && records != nil {
		s.local = records
	}
}

func (s *ProjectMetadataStore) saveManifestLocked() error {
	if s.manifestPath == "" {
		return nil
	}
	if err := os.MkdirAll(filepath.Dir(s.manifestPath), 0o755); err != nil {
		return err
	}
	data, err := json.MarshalIndent(s.local, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(s.manifestPath, data, 0o600)
}

func (s *ProjectMetadataStore) Upsert(ctx context.Context, rec ProjectMetadataRecord) error {
	if rec.ProjectID == "" {
		return nil
	}
	now := time.Now().UTC()
	if rec.CreatedAt.IsZero() {
		rec.CreatedAt = now
	}
	if rec.LastAccessedAt.IsZero() {
		rec.LastAccessedAt = now
	}

	if s.pool == nil {
		s.mu.Lock()
		defer s.mu.Unlock()
		s.local[rec.ProjectID] = rec
		return s.saveManifestLocked()
	}

	_, err := s.pool.Exec(ctx,
		`INSERT INTO projects_metadata (project_id, owner_id, name, created_at, last_accessed_at, updated_at)
		 VALUES ($1, $2, $3, $4, $5, NOW())
		 ON CONFLICT (project_id) DO UPDATE SET
		     owner_id = CASE WHEN EXCLUDED.owner_id <> '' THEN EXCLUDED.owner_id ELSE projects_metadata.owner_id END,
		     name = CASE WHEN EXCLUDED.name <> '' THEN EXCLUDED.name ELSE projects_metadata.name END,
		     last_accessed_at = GREATEST(projects_metadata.last_accessed_at, EXCLUDED.last_accessed_at),
		     updated_at = NOW()`,
		rec.ProjectID, rec.OwnerID, rec.Name, rec.CreatedAt, rec.LastAccessedAt,
	)
	return err
}

func (s *ProjectMetadataStore) Touch(ctx context.Context, projectID string, ts time.Time) error {
	if projectID == "" {
		return nil
	}
	if s.pool == nil {
		s.mu.Lock()
		defer s.mu.Unlock()
		rec := s.local[projectID]
		rec.ProjectID = projectID
		if rec.CreatedAt.IsZero() {
			rec.CreatedAt = ts.UTC()
		}
		rec.LastAccessedAt = ts.UTC()
		s.local[projectID] = rec
		return s.saveManifestLocked()
	}
	_, err := s.pool.Exec(ctx,
		`UPDATE projects_metadata SET last_accessed_at = $2, updated_at = NOW() WHERE project_id = $1`,
		projectID, ts.UTC(),
	)
	return err
}

func (s *ProjectMetadataStore) Delete(ctx context.Context, projectID string) error {
	if projectID == "" {
		return nil
	}
	if s.pool == nil {
		s.mu.Lock()
		defer s.mu.Unlock()
		delete(s.local, projectID)
		return s.saveManifestLocked()
	}
	_, err := s.pool.Exec(ctx, `DELETE FROM projects_metadata WHERE project_id = $1`, projectID)
	return err
}

func (s *ProjectMetadataStore) LoadAll(ctx context.Context) ([]ProjectMetadataRecord, error) {
	if s.pool == nil {
		s.mu.Lock()
		defer s.mu.Unlock()
		out := make([]ProjectMetadataRecord, 0, len(s.local))
		for _, rec := range s.local {
			out = append(out, rec)
		}
		return out, nil
	}
	rows, err := s.pool.Query(ctx,
		`SELECT project_id, owner_id, name, created_at, last_accessed_at
		 FROM projects_metadata
		 ORDER BY created_at DESC`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]ProjectMetadataRecord, 0)
	for rows.Next() {
		var rec ProjectMetadataRecord
		if err := rows.Scan(&rec.ProjectID, &rec.OwnerID, &rec.Name, &rec.CreatedAt, &rec.LastAccessedAt); err != nil {
			return nil, err
		}
		out = append(out, rec)
	}
	return out, rows.Err()
}
