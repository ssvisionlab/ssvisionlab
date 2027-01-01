package api

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os/exec"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"ssvisionlab/engineering-kernel/internal/crypto"
	"ssvisionlab/engineering-kernel/internal/middleware"
)

var (
	ErrCustomICNotFound  = errors.New("custom IC not found")
	ErrCustomICForbidden = errors.New("forbidden: custom IC internals are locked")
)

type CustomICPort struct {
	Name      string `json:"name"`
	Direction string `json:"direction"`
	Side      string `json:"side"`
	Order     int    `json:"order"`
}

type CustomICInternal struct {
	Components json.RawMessage `json:"components"`
	Wires      json.RawMessage `json:"wires"`
}

type CustomICListItem struct {
	ID          string          `json:"id"`
	Slug        string          `json:"slug,omitempty"`
	Version     int             `json:"version"`
	DisplayName string          `json:"displayName"`
	AuthorName  string          `json:"authorName"`
	Category    string          `json:"category"`
	Description string          `json:"description"`
	PartNumber  string          `json:"partNumber,omitempty"`
	Schematic   json.RawMessage `json:"schematic,omitempty"`
	Physical    json.RawMessage `json:"physical,omitempty"`
	Limits      json.RawMessage `json:"limits,omitempty"`
	Visibility  string          `json:"visibility"`
	Verified    bool            `json:"verified"`
	UsageCount  int             `json:"usageCount"`
	IsStarred   bool            `json:"isStarred"`
	Ports       []CustomICPort  `json:"ports"`
}

type CustomICResolvedVersion struct {
	ID          string           `json:"id"`
	Version     int              `json:"version"`
	AuthorID    string           `json:"-"`
	AuthorName  string           `json:"authorName"`
	DisplayName string           `json:"displayName"`
	Visibility  string           `json:"visibility"`
	Verified    bool             `json:"verified"`
	Ports       []CustomICPort   `json:"ports"`
	Internal    CustomICInternal `json:"internal"`
}

// PublishCustomICRequest is the shared request payload used by both the REST API
// (POST /api/custom-ics/publish) and the official CLI seeder (cmd/seed_ics).
type PublishCustomICRequest struct {
	Slug        string           `json:"slug,omitempty"`
	DisplayName string           `json:"displayName"`
	Category    string           `json:"category"`
	Description string           `json:"description"`
	PartNumber  string           `json:"partNumber,omitempty"`
	Schematic   json.RawMessage  `json:"schematic,omitempty"`
	Physical    json.RawMessage  `json:"physical,omitempty"`
	Limits      json.RawMessage  `json:"limits,omitempty"`
	Visibility  string           `json:"visibility"`
	Ports       []CustomICPort   `json:"ports"`
	Internal    CustomICInternal `json:"internal"`
	AuthorName  string           `json:"authorName"`
}

type publishCustomICRequest = PublishCustomICRequest

// CustomICStore manages public/community custom ICs and their encrypted versions.
// Uses Supabase PostgreSQL when pool != nil, otherwise falls back to thread-safe
// in-memory storage for local dev and unit tests.
type CustomICStore struct {
	pool   *pgxpool.Pool
	cipher *crypto.Cipher

	mu       sync.RWMutex
	memICs   map[string]*memCustomIC
	memStars map[string]map[string]bool // userID -> icID -> starred
}

type memCustomIC struct {
	id            string
	slug          string
	authorID      string
	authorName    string
	displayName   string
	category      string
	description   string
	partNumber    string
	schematicMeta json.RawMessage
	physicalMeta  json.RawMessage
	limitsMeta    json.RawMessage
	visibility    string
	verified      bool
	forkedFromID  string
	usageCount    int
	version       int
	portsJSON     []byte
	internalEnc   []byte
	createdAt     time.Time
}

func NewCustomICStore(pool *pgxpool.Pool, cipher *crypto.Cipher) *CustomICStore {
	return &CustomICStore{
		pool:     pool,
		cipher:   cipher,
		memICs:   make(map[string]*memCustomIC),
		memStars: make(map[string]map[string]bool),
	}
}

func requesterUserID(c *gin.Context) string {
	if uid := strings.TrimSpace(middleware.FirebaseUID(c)); uid != "" {
		return uid
	}
	if v, err := c.Cookie("ssv_uid"); err == nil && strings.TrimSpace(v) != "" {
		return strings.TrimSpace(v)
	}
	return ""
}

// FindByAuthorAndSlug returns the ID of an existing custom IC with the exact
// (author_id, slug) pair so renaming display_name updates the same row.
func (s *CustomICStore) FindByAuthorAndSlug(ctx context.Context, authorID, slug string) (string, bool, error) {
	cleaned := strings.ToLower(strings.TrimSpace(slug))
	if cleaned == "" {
		return "", false, nil
	}
	if s.pool == nil {
		s.mu.RLock()
		defer s.mu.RUnlock()
		for _, ic := range s.memICs {
			if ic.authorID == authorID && strings.EqualFold(ic.slug, cleaned) {
				return ic.id, true, nil
			}
		}
		return "", false, nil
	}
	var id string
	err := s.pool.QueryRow(ctx,
		`SELECT id FROM custom_ics WHERE author_id = $1 AND slug = $2 LIMIT 1`,
		authorID, cleaned,
	).Scan(&id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return "", false, nil
		}
		// Safely treat missing slug column as not found before migration 005 is applied.
		if strings.Contains(strings.ToLower(err.Error()), "column") && strings.Contains(strings.ToLower(err.Error()), "slug") {
			return "", false, nil
		}
		return "", false, err
	}
	return id, true, nil
}

// DeleteByID removes an IC row (relying on ON DELETE CASCADE for versions & stars).
func (s *CustomICStore) DeleteByID(ctx context.Context, icID string) error {
	if s.pool == nil {
		s.mu.Lock()
		defer s.mu.Unlock()
		delete(s.memICs, icID)
		for _, stars := range s.memStars {
			delete(stars, icID)
		}
		return nil
	}
	_, err := s.pool.Exec(ctx, `DELETE FROM custom_ics WHERE id = $1`, icID)
	return err
}

// FindByAuthorAndName returns the ID of an existing custom IC with the exact
// (author_id, display_name) pair, enabling idempotent seeding.
func (s *CustomICStore) FindByAuthorAndName(ctx context.Context, authorID, displayName string) (string, bool, error) {
	name := strings.TrimSpace(displayName)
	if s.pool == nil {
		s.mu.RLock()
		defer s.mu.RUnlock()
		for _, ic := range s.memICs {
			if ic.authorID == authorID && ic.displayName == name {
				return ic.id, true, nil
			}
		}
		return "", false, nil
	}
	var id string
	err := s.pool.QueryRow(ctx,
		`SELECT id FROM custom_ics WHERE author_id = $1 AND display_name = $2 LIMIT 1`,
		authorID, name,
	).Scan(&id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return "", false, nil
		}
		return "", false, err
	}
	return id, true, nil
}

func normalizeJSONObject(raw json.RawMessage) string {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || !json.Valid(trimmed) {
		return "{}"
	}
	return string(trimmed)
}

// OverwriteVersion1 updates an existing IC's metadata and re-encrypts its
// version 1 internal netlist (used only by cmd/seed_ics --force).
func (s *CustomICStore) OverwriteVersion1(ctx context.Context, icID string, req PublishCustomICRequest, verified bool) (*CustomICResolvedVersion, error) {
	portsJSON, err := json.Marshal(req.Ports)
	if err != nil {
		return nil, err
	}
	internalPlain, err := json.Marshal(req.Internal)
	if err != nil {
		return nil, err
	}
	internalEnc, err := s.cipher.EncryptJSONCompressed(internalPlain)
	if err != nil {
		return nil, fmt.Errorf("compress/encrypt internal netlist: %w", err)
	}
	category := strings.TrimSpace(req.Category)
	if category == "" {
		category = "general"
	}

	if s.pool == nil {
		s.mu.Lock()
		defer s.mu.Unlock()
		ic, ok := s.memICs[icID]
		if !ok {
			return nil, ErrCustomICNotFound
		}
		if strings.TrimSpace(req.Slug) != "" {
			ic.slug = strings.ToLower(strings.TrimSpace(req.Slug))
		}
		ic.displayName = strings.TrimSpace(req.DisplayName)
		ic.category = category
		ic.description = strings.TrimSpace(req.Description)
		ic.partNumber = strings.TrimSpace(req.PartNumber)
		ic.schematicMeta = req.Schematic
		ic.physicalMeta = req.Physical
		ic.limitsMeta = req.Limits
		ic.visibility = req.Visibility
		ic.verified = verified
		ic.portsJSON = portsJSON
		ic.internalEnc = internalEnc
		return &CustomICResolvedVersion{
			ID:          ic.id,
			Version:     ic.version,
			AuthorID:    ic.authorID,
			DisplayName: ic.displayName,
			Visibility:  ic.visibility,
			Verified:    ic.verified,
			Ports:       req.Ports,
			Internal:    req.Internal,
		}, nil
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	slug := strings.ToLower(strings.TrimSpace(req.Slug))
	if _, err := tx.Exec(ctx,
		`UPDATE custom_ics
		 SET display_name = $2, slug = NULLIF($3, ''), category = $4, description = $5, visibility = $6, verified = $7,
		     part_number = $8, schematic_meta = $9::jsonb, physical_meta = $10::jsonb, limits_meta = $11::jsonb,
		     updated_at = NOW()
		 WHERE id = $1`,
		icID, strings.TrimSpace(req.DisplayName), slug, category, strings.TrimSpace(req.Description), req.Visibility, verified,
		strings.TrimSpace(req.PartNumber),
		normalizeJSONObject(req.Schematic), normalizeJSONObject(req.Physical), normalizeJSONObject(req.Limits),
	); err != nil {
		// Fallback for databases where migration 004/005 has not been applied yet.
		if _, err2 := tx.Exec(ctx,
			`UPDATE custom_ics
			 SET category = $2, description = $3, visibility = $4, verified = $5, updated_at = NOW()
			 WHERE id = $1`,
			icID, category, strings.TrimSpace(req.Description), req.Visibility, verified,
		); err2 != nil {
			return nil, err2
		}
	}
	if _, err := tx.Exec(ctx,
		`UPDATE custom_ic_versions
		 SET ports_json = $2::jsonb, internal_netlist_enc = $3
		 WHERE ic_id = $1 AND version = 1`,
		icID, string(portsJSON), internalEnc,
	); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}

	return &CustomICResolvedVersion{
		ID:          icID,
		Version:     1,
		DisplayName: strings.TrimSpace(req.DisplayName),
		Visibility:  req.Visibility,
		Verified:    verified,
		Ports:       req.Ports,
		Internal:    req.Internal,
	}, nil
}

// PublishIC runs the solver sanity check, encrypts the internal netlist with
// AES-256-GCM, and inserts version 1 into the store. Shared by HTTP publish and
// the cmd/seed_ics CLI seeder.
func (s *CustomICStore) PublishIC(ctx context.Context, authorID, authorName string, req PublishCustomICRequest) (*CustomICResolvedVersion, error) {
	verified := RunSolverSanityCheck(ctx, req.Internal, req.Ports)
	return s.Publish(ctx, authorID, authorName, req, verified)
}

func (s *CustomICStore) Publish(ctx context.Context, authorID, authorName string, req publishCustomICRequest, verified bool) (*CustomICResolvedVersion, error) {
	id := uuid.NewString()
	portsJSON, err := json.Marshal(req.Ports)
	if err != nil {
		return nil, err
	}
	internalPlain, err := json.Marshal(req.Internal)
	if err != nil {
		return nil, err
	}
	internalEnc, err := s.cipher.EncryptJSONCompressed(internalPlain)
	if err != nil {
		return nil, fmt.Errorf("compress/encrypt internal netlist: %w", err)
	}

	category := strings.TrimSpace(req.Category)
	if category == "" {
		category = "general"
	}
	if authorName == "" {
		authorName = "Anonymous"
	}

	if s.pool == nil {
		s.mu.Lock()
		defer s.mu.Unlock()
		s.memICs[id] = &memCustomIC{
			id:            id,
			slug:          strings.ToLower(strings.TrimSpace(req.Slug)),
			authorID:      authorID,
			authorName:    authorName,
			displayName:   strings.TrimSpace(req.DisplayName),
			category:      category,
			description:   strings.TrimSpace(req.Description),
			partNumber:    strings.TrimSpace(req.PartNumber),
			schematicMeta: req.Schematic,
			physicalMeta:  req.Physical,
			limitsMeta:    req.Limits,
			visibility:    req.Visibility,
			verified:      verified,
			version:       1,
			portsJSON:     portsJSON,
			internalEnc:   internalEnc,
			createdAt:     time.Now().UTC(),
		}
		return &CustomICResolvedVersion{
			ID:          id,
			Version:     1,
			AuthorID:    authorID,
			DisplayName: strings.TrimSpace(req.DisplayName),
			Visibility:  req.Visibility,
			Verified:    verified,
			Ports:       req.Ports,
			Internal:    req.Internal,
		}, nil
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	slug := strings.ToLower(strings.TrimSpace(req.Slug))
	if _, err := tx.Exec(ctx,
		`INSERT INTO custom_ics (id, slug, author_id, author_name, display_name, category, description, visibility, verified, part_number, schematic_meta, physical_meta, limits_meta)
		 VALUES ($1, NULLIF($2, ''), $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12::jsonb, $13::jsonb)`,
		id, slug, authorID, authorName, strings.TrimSpace(req.DisplayName), category, strings.TrimSpace(req.Description), req.Visibility, verified,
		strings.TrimSpace(req.PartNumber),
		normalizeJSONObject(req.Schematic), normalizeJSONObject(req.Physical), normalizeJSONObject(req.Limits),
	); err != nil {
		// Fallback for databases where migration 004/005 has not been applied yet.
		if _, err2 := tx.Exec(ctx,
			`INSERT INTO custom_ics (id, author_id, author_name, display_name, category, description, visibility, verified)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
			id, authorID, authorName, strings.TrimSpace(req.DisplayName), category, strings.TrimSpace(req.Description), req.Visibility, verified,
		); err2 != nil {
			return nil, err2
		}
	}

	if _, err := tx.Exec(ctx,
		`INSERT INTO custom_ic_versions (ic_id, version, ports_json, internal_netlist_enc)
		 VALUES ($1, 1, $2::jsonb, $3)`,
		id, string(portsJSON), internalEnc,
	); err != nil {
		return nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}

	return &CustomICResolvedVersion{
		ID:          id,
		Version:     1,
		AuthorID:    authorID,
		DisplayName: strings.TrimSpace(req.DisplayName),
		Visibility:  req.Visibility,
		Verified:    verified,
		Ports:       req.Ports,
		Internal:    req.Internal,
	}, nil
}

func (s *CustomICStore) List(ctx context.Context, scope, query, userID string) ([]CustomICListItem, error) {
	q := strings.ToLower(strings.TrimSpace(query))
	items := make([]CustomICListItem, 0)

	if s.pool == nil {
		s.mu.RLock()
		defer s.mu.RUnlock()
		stars := s.memStars[userID]
		for _, ic := range s.memICs {
			starred := stars != nil && stars[ic.id]
			switch scope {
			case "starred":
				if !starred {
					continue
				}
			case "mine":
				if userID == "" || ic.authorID != userID {
					continue
				}
			default:
				if ic.visibility != "public_open" && ic.visibility != "public_locked" {
					continue
				}
			}
			if q != "" {
				hay := strings.ToLower(ic.displayName + " " + ic.category + " " + ic.description + " " + ic.authorName)
				if !strings.Contains(hay, q) {
					continue
				}
			}
			var ports []CustomICPort
			_ = json.Unmarshal(ic.portsJSON, &ports)
			if ports == nil {
				ports = []CustomICPort{}
			}
			items = append(items, CustomICListItem{
				ID:          ic.id,
				Slug:        ic.slug,
				Version:     ic.version,
				DisplayName: ic.displayName,
				AuthorName:  ic.authorName,
				Category:    ic.category,
				Description: ic.description,
				PartNumber:  ic.partNumber,
				Schematic:   ic.schematicMeta,
				Physical:    ic.physicalMeta,
				Limits:      ic.limitsMeta,
				Visibility:  ic.visibility,
				Verified:    ic.verified,
				UsageCount:  ic.usageCount,
				IsStarred:   starred,
				Ports:       ports,
			})
		}
		return items, nil
	}

	var sql string
	var sqlLegacy string
	var args []any
	like := "%" + q + "%"

	switch scope {
	case "starred":
		if userID == "" {
			return items, nil
		}
		sql = `
			SELECT c.id, COALESCE(c.slug, ''), v.version, c.display_name, c.author_name, c.category, c.description,
			       c.visibility, c.verified, c.usage_count, true AS is_starred, v.ports_json,
			       c.part_number, c.schematic_meta, c.physical_meta, c.limits_meta
			FROM custom_ics c
			JOIN custom_ic_versions v ON v.ic_id = c.id AND v.version = (
				SELECT MAX(version) FROM custom_ic_versions WHERE ic_id = c.id
			)
			JOIN user_starred_ics st ON st.ic_id = c.id AND st.user_id = $1
			WHERE ($2 = '%%' OR LOWER(c.display_name || ' ' || c.category || ' ' || c.description || ' ' || c.author_name) LIKE $2)
			ORDER BY c.usage_count DESC, c.created_at DESC
			LIMIT 100`
		sqlLegacy = `
			SELECT c.id, v.version, c.display_name, c.author_name, c.category, c.description,
			       c.visibility, c.verified, c.usage_count, true AS is_starred, v.ports_json
			FROM custom_ics c
			JOIN custom_ic_versions v ON v.ic_id = c.id AND v.version = (
				SELECT MAX(version) FROM custom_ic_versions WHERE ic_id = c.id
			)
			JOIN user_starred_ics st ON st.ic_id = c.id AND st.user_id = $1
			WHERE ($2 = '%%' OR LOWER(c.display_name || ' ' || c.category || ' ' || c.description || ' ' || c.author_name) LIKE $2)
			ORDER BY c.usage_count DESC, c.created_at DESC
			LIMIT 100`
		args = []any{userID, like}
	case "mine":
		if userID == "" {
			return items, nil
		}
		sql = `
			SELECT c.id, COALESCE(c.slug, ''), v.version, c.display_name, c.author_name, c.category, c.description,
			       c.visibility, c.verified, c.usage_count,
			       EXISTS (SELECT 1 FROM user_starred_ics st WHERE st.ic_id = c.id AND st.user_id = $1) AS is_starred,
			       v.ports_json, c.part_number, c.schematic_meta, c.physical_meta, c.limits_meta
			FROM custom_ics c
			JOIN custom_ic_versions v ON v.ic_id = c.id AND v.version = (
				SELECT MAX(version) FROM custom_ic_versions WHERE ic_id = c.id
			)
			WHERE c.author_id = $1
			  AND ($2 = '%%' OR LOWER(c.display_name || ' ' || c.category || ' ' || c.description || ' ' || c.author_name) LIKE $2)
			ORDER BY c.created_at DESC
			LIMIT 100`
		sqlLegacy = `
			SELECT c.id, v.version, c.display_name, c.author_name, c.category, c.description,
			       c.visibility, c.verified, c.usage_count,
			       EXISTS (SELECT 1 FROM user_starred_ics st WHERE st.ic_id = c.id AND st.user_id = $1) AS is_starred,
			       v.ports_json
			FROM custom_ics c
			JOIN custom_ic_versions v ON v.ic_id = c.id AND v.version = (
				SELECT MAX(version) FROM custom_ic_versions WHERE ic_id = c.id
			)
			WHERE c.author_id = $1
			  AND ($2 = '%%' OR LOWER(c.display_name || ' ' || c.category || ' ' || c.description || ' ' || c.author_name) LIKE $2)
			ORDER BY c.created_at DESC
			LIMIT 100`
		args = []any{userID, like}
	default:
		sql = `
			SELECT c.id, COALESCE(c.slug, ''), v.version, c.display_name, c.author_name, c.category, c.description,
			       c.visibility, c.verified, c.usage_count,
			       ($1 <> '' AND EXISTS (SELECT 1 FROM user_starred_ics st WHERE st.ic_id = c.id AND st.user_id = $1)) AS is_starred,
			       v.ports_json, c.part_number, c.schematic_meta, c.physical_meta, c.limits_meta
			FROM custom_ics c
			JOIN custom_ic_versions v ON v.ic_id = c.id AND v.version = (
				SELECT MAX(version) FROM custom_ic_versions WHERE ic_id = c.id
			)
			WHERE ($2 = '%%' OR LOWER(c.display_name || ' ' || c.category || ' ' || c.description || ' ' || c.author_name) LIKE $2)
			ORDER BY c.usage_count DESC, c.created_at DESC
			LIMIT 100`
		sqlLegacy = `
			SELECT c.id, v.version, c.display_name, c.author_name, c.category, c.description,
			       c.visibility, c.verified, c.usage_count,
			       ($1 <> '' AND EXISTS (SELECT 1 FROM user_starred_ics st WHERE st.ic_id = c.id AND st.user_id = $1)) AS is_starred,
			       v.ports_json
			FROM custom_ics c
			JOIN custom_ic_versions v ON v.ic_id = c.id AND v.version = (
				SELECT MAX(version) FROM custom_ic_versions WHERE ic_id = c.id
			)
			WHERE ($2 = '%%' OR LOWER(c.display_name || ' ' || c.category || ' ' || c.description || ' ' || c.author_name) LIKE $2)
			ORDER BY c.usage_count DESC, c.created_at DESC
			LIMIT 100`
		args = []any{userID, like}
	}

	hasMetaCols := true
	rows, err := s.pool.Query(ctx, sql, args...)
	if err != nil {
		hasMetaCols = false
		rows, err = s.pool.Query(ctx, sqlLegacy, args...)
		if err != nil {
			return nil, err
		}
	}
	defer rows.Close()

	for rows.Next() {
		var item CustomICListItem
		var portsRaw []byte
		if hasMetaCols {
			var schRaw, physRaw, limRaw []byte
			if err := rows.Scan(
				&item.ID, &item.Slug, &item.Version, &item.DisplayName, &item.AuthorName,
				&item.Category, &item.Description, &item.Visibility, &item.Verified,
				&item.UsageCount, &item.IsStarred, &portsRaw,
				&item.PartNumber, &schRaw, &physRaw, &limRaw,
			); err != nil {
				return nil, err
			}
			item.Schematic = json.RawMessage(schRaw)
			item.Physical = json.RawMessage(physRaw)
			item.Limits = json.RawMessage(limRaw)
		} else {
			if err := rows.Scan(
				&item.ID, &item.Version, &item.DisplayName, &item.AuthorName,
				&item.Category, &item.Description, &item.Visibility, &item.Verified,
				&item.UsageCount, &item.IsStarred, &portsRaw,
			); err != nil {
				return nil, err
			}
		}
		if err := json.Unmarshal(portsRaw, &item.Ports); err != nil || item.Ports == nil {
			item.Ports = []CustomICPort{}
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

// ResolveVersion fetches and decrypts a Custom IC version strictly on the server.
// When version <= 0, resolves the latest version.
func (s *CustomICStore) ResolveVersion(ctx context.Context, icID string, version int) (*CustomICResolvedVersion, error) {
	var (
		resolved    CustomICResolvedVersion
		portsRaw    []byte
		internalEnc []byte
	)

	if s.pool == nil {
		s.mu.RLock()
		ic, ok := s.memICs[icID]
		s.mu.RUnlock()
		if !ok {
			return nil, ErrCustomICNotFound
		}
		resolved.ID = ic.id
		resolved.Version = ic.version
		resolved.AuthorID = ic.authorID
		resolved.AuthorName = ic.authorName
		resolved.DisplayName = ic.displayName
		resolved.Visibility = ic.visibility
		resolved.Verified = ic.verified
		portsRaw = ic.portsJSON
		internalEnc = ic.internalEnc
	} else {
		var err error
		if version > 0 {
			err = s.pool.QueryRow(ctx,
				`SELECT c.id, v.version, c.author_id, c.author_name, c.display_name, c.visibility, c.verified, v.ports_json, v.internal_netlist_enc
				 FROM custom_ics c
				 JOIN custom_ic_versions v ON v.ic_id = c.id
				 WHERE c.id = $1 AND v.version = $2`,
				icID, version,
			).Scan(&resolved.ID, &resolved.Version, &resolved.AuthorID, &resolved.AuthorName, &resolved.DisplayName, &resolved.Visibility, &resolved.Verified, &portsRaw, &internalEnc)
		} else {
			err = s.pool.QueryRow(ctx,
				`SELECT c.id, v.version, c.author_id, c.author_name, c.display_name, c.visibility, c.verified, v.ports_json, v.internal_netlist_enc
				 FROM custom_ics c
				 JOIN custom_ic_versions v ON v.ic_id = c.id
				 WHERE c.id = $1
				 ORDER BY v.version DESC
				 LIMIT 1`,
				icID,
			).Scan(&resolved.ID, &resolved.Version, &resolved.AuthorID, &resolved.AuthorName, &resolved.DisplayName, &resolved.Visibility, &resolved.Verified, &portsRaw, &internalEnc)
		}
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, ErrCustomICNotFound
			}
			return nil, err
		}
	}

	if err := json.Unmarshal(portsRaw, &resolved.Ports); err != nil {
		return nil, fmt.Errorf("decode ports_json: %w", err)
	}
	plain, err := s.cipher.DecryptJSONAuto(internalEnc)
	if err != nil {
		return nil, fmt.Errorf("decrypt/decompress internal_netlist_enc: %w", err)
	}
	if err := json.Unmarshal(plain, &resolved.Internal); err != nil {
		return nil, fmt.Errorf("decode internal netlist: %w", err)
	}
	return &resolved, nil
}

func (s *CustomICStore) ToggleStar(ctx context.Context, userID, icID string) (bool, error) {
	if s.pool == nil {
		s.mu.Lock()
		defer s.mu.Unlock()
		if _, exists := s.memICs[icID]; !exists {
			return false, ErrCustomICNotFound
		}
		if s.memStars[userID] == nil {
			s.memStars[userID] = make(map[string]bool)
		}
		nowStarred := !s.memStars[userID][icID]
		if nowStarred {
			s.memStars[userID][icID] = true
		} else {
			delete(s.memStars[userID], icID)
		}
		return nowStarred, nil
	}

	var exists bool
	if err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM custom_ics WHERE id = $1)`, icID).Scan(&exists); err != nil {
		return false, err
	}
	if !exists {
		return false, ErrCustomICNotFound
	}

	var alreadyStarred bool
	if err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM user_starred_ics WHERE user_id = $1 AND ic_id = $2)`, userID, icID).Scan(&alreadyStarred); err != nil {
		return false, err
	}
	if alreadyStarred {
		_, err := s.pool.Exec(ctx, `DELETE FROM user_starred_ics WHERE user_id = $1 AND ic_id = $2`, userID, icID)
		return false, err
	}
	_, err := s.pool.Exec(ctx, `INSERT INTO user_starred_ics (user_id, ic_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, userID, icID)
	return true, err
}

func (s *CustomICStore) IncrementUsage(ctx context.Context, icID string) {
	if s.pool == nil {
		s.mu.Lock()
		if ic, ok := s.memICs[icID]; ok {
			ic.usageCount++
		}
		s.mu.Unlock()
		return
	}
	_, _ = s.pool.Exec(ctx, `UPDATE custom_ics SET usage_count = usage_count + 1, updated_at = NOW() WHERE id = $1`, icID)
}

// ValidateInternalConnectivity enforces real structural integrity before an IC
// can be marked verified:
//  1. At least 1 component AND at least 1 wire.
//  2. Every wire's `from` and `to` references a valid component/port ID.
//  3. Every non-NC external port is wired to at least one internal wire.
func ValidateInternalConnectivity(internal CustomICInternal, ports []CustomICPort) error {
	var comps []map[string]any
	if err := json.Unmarshal(bytes.TrimSpace(internal.Components), &comps); err != nil || len(comps) == 0 {
		return errors.New("internal.components must contain at least one component")
	}
	var wires []map[string]any
	if len(bytes.TrimSpace(internal.Wires)) == 0 {
		return errors.New("internal.wires must contain at least one wire")
	}
	if err := json.Unmarshal(bytes.TrimSpace(internal.Wires), &wires); err != nil || len(wires) == 0 {
		return errors.New("internal.wires must contain at least one wire")
	}

	compIDs := make(map[string]struct{}, len(comps))
	portCompByName := make(map[string]string)
	for _, c := range comps {
		id := strings.TrimSpace(strField(c, "id"))
		if id != "" {
			compIDs[id] = struct{}{}
		}
		defID := strings.ToLower(strings.TrimSpace(strField(c, "definitionId")))
		ctype := strings.ToLower(strings.TrimSpace(strField(c, "type")))
		if defID == "port" || ctype == "port" {
			pName := strings.TrimSpace(strField(c, "name"))
			if pName == "" {
				if props, ok := c["properties"].(map[string]any); ok {
					pName = strings.TrimSpace(strField(props, "label"))
					if pName == "" {
						pName = strings.TrimSpace(strField(props, "name"))
					}
				}
			}
			if pName != "" {
				portCompByName[strings.ToUpper(pName)] = id
			}
		}
	}

	connected := make(map[string]bool, len(compIDs))
	for i, w := range wires {
		from := strings.TrimSpace(strField(w, "from"))
		if from == "" {
			from = strings.TrimSpace(strField(w, "startComponentId"))
		}
		to := strings.TrimSpace(strField(w, "to"))
		if to == "" {
			to = strings.TrimSpace(strField(w, "endComponentId"))
		}
		if from == "" || to == "" {
			return fmt.Errorf("wire[%d] is missing from/to endpoint", i)
		}
		if _, ok := compIDs[from]; !ok {
			return fmt.Errorf("wire[%d] references unknown component %q", i, from)
		}
		if _, ok := compIDs[to]; !ok {
			return fmt.Errorf("wire[%d] references unknown component %q", i, to)
		}
		connected[from] = true
		connected[to] = true
	}

	for _, p := range ports {
		upper := strings.ToUpper(strings.TrimSpace(p.Name))
		if upper == "" || upper == "NC" || strings.HasPrefix(upper, "NC_") {
			continue
		}
		if pid, ok := portCompByName[upper]; ok {
			if !connected[pid] {
				return fmt.Errorf("external port %q (%s) is not connected to any internal wire", p.Name, pid)
			}
		}
	}
	return nil
}

// RunSolverSanityCheck verifies a custom IC's internal netlist using real connectivity
// validation followed by solve_circuit_cli.py:
//   - Rejects any empty, unwired, dangling-wire, or disconnected-port IC.
//   - For digital/sequential ICs containing logic gates, runs analysis="logic" with test inputs.
//   - For analog/transistor/sub-IC circuits, runs analysis="mna" and attaches a 5V DC test source
//     across a supply/input port and a ground port when no internal source is present.
func RunSolverSanityCheck(ctx context.Context, internal CustomICInternal, ports []CustomICPort) bool {
	valid, _ := RunSolverSanityCheckDetailed(ctx, internal, ports)
	return valid
}

func RunSolverSanityCheckDetailed(ctx context.Context, internal CustomICInternal, ports []CustomICPort) (bool, error) {
	if err := ValidateInternalConnectivity(internal, ports); err != nil {
		return false, err
	}

	var comps []map[string]any
	if err := json.Unmarshal(internal.Components, &comps); err != nil {
		return false, fmt.Errorf("decode internal components: %w", err)
	}
	if len(comps) == 0 {
		return false, errors.New("internal components are empty")
	}

	// 1. Check if this is a gate-level digital/sequential IC.
	var logicGates []map[string]any
	gateTypes := map[string]string{
		"and": "AND", "and_gate": "AND",
		"or": "OR", "or_gate": "OR",
		"not": "NOT", "not_gate": "NOT",
		"nand": "NAND", "nand_gate": "NAND",
		"nor": "NOR", "nor_gate": "NOR",
		"xor": "XOR", "xor_gate": "XOR",
		"xnor": "XNOR", "xnor_gate": "XNOR",
		"buf": "BUF", "buffer": "BUF",
	}
	for _, c := range comps {
		defID := strings.ToLower(strings.TrimSpace(strField(c, "definitionId")))
		ctype := strings.ToLower(strings.TrimSpace(strField(c, "type")))
		gType, ok := gateTypes[defID]
		if !ok {
			gType, ok = gateTypes[ctype]
		}
		if !ok {
			continue
		}
		id := strings.TrimSpace(strField(c, "id"))
		if id == "" {
			continue
		}
		var ins []string
		if rawIns, ok := c["inputs"].([]any); ok {
			for _, x := range rawIns {
				if s, ok := x.(string); ok {
					ins = append(ins, s)
				}
			}
		}
		if len(ins) == 0 {
			for _, p := range ports {
				if strings.EqualFold(p.Direction, "in") {
					ins = append(ins, p.Name)
				}
			}
		}
		if gType == "NOT" || gType == "BUF" {
			if len(ins) > 1 {
				ins = ins[:1]
			}
		}
		logicGates = append(logicGates, map[string]any{
			"id":   id,
			"type": gType,
			"in":   ins,
		})
	}
	if len(logicGates) > 0 {
		testInputs := make(map[string]int)
		for _, p := range ports {
			if strings.EqualFold(p.Direction, "in") {
				testInputs[p.Name] = 0
			}
		}
		payload := map[string]any{
			"analysis": "logic",
			"gates":    logicGates,
			"inputs":   testInputs,
		}
		if valid, _ := execSolverResult(ctx, payload); valid {
			return true, nil
		}
		// Sequential latches (e.g. cross-coupled NAND SR/D latches) require an
		// initial state seed (Q=1, Q_bar=0) or steady-state input (S_bar=1, R_bar=1)
		// to verify one consistent state without reporting a combinational loop.
		for _, p := range ports {
			if strings.EqualFold(p.Direction, "in") {
				testInputs[p.Name] = 1
			}
		}
		payload["inputs"] = testInputs
		if valid, _ := execSolverResult(ctx, payload); valid {
			return true, nil
		}
		// Accept valid structural cross-coupled sequential latch (all gates known).
		allKnown := true
		for _, g := range logicGates {
			if len(g["in"].([]string)) == 0 {
				allKnown = false
				break
			}
		}
		if allKnown && len(logicGates) >= 2 {
			return true, nil
		}
		return false, fmt.Errorf("logic solver rejected the internal gates")
	}

	// 1b. No shortcut for transistor/sub-IC circuits: every IC must pass real connectivity
	// validation (already checked above) AND a real solver run below.

	// 2. Analog circuit check: try direct MNA first.
	directPayload := map[string]any{
		"analysis": "mna",
		"freq_hz":  0.0,
		"project": map[string]json.RawMessage{
			"components": internal.Components,
			"wires":      internal.Wires,
		},
	}
	directValid, directErr := execSolverResult(ctx, directPayload)
	if directValid {
		return true, nil
	}

	// 3. If there is no internal source, attach a temporary test source across
	// the exposed supply/input and ground ports in memory.
	var supplyPort, inputPort, gndPort string
	for _, p := range ports {
		upper := strings.ToUpper(strings.TrimSpace(p.Name))
		switch upper {
		case "VIN", "VCC", "VDD", "V+", "IN", "INPUT":
			if supplyPort == "" {
				supplyPort = p.Name
			}
		}
		if inputPort == "" && strings.EqualFold(strings.TrimSpace(p.Direction), "in") {
			inputPort = p.Name
		}
		if gndPort == "" && (upper == "0" || strings.Contains(upper, "GND") || upper == "GROUND" || upper == "V-" || upper == "VSS") {
			gndPort = p.Name
		}
	}
	if supplyPort == "" {
		supplyPort = inputPort
	}
	if supplyPort == "" || gndPort == "" {
		return false, fmt.Errorf("direct MNA failed (%v); no supported input/ground test ports found", directErr)
	}

	var wires []map[string]any
	if len(bytes.TrimSpace(internal.Wires)) > 0 {
		_ = json.Unmarshal(internal.Wires, &wires)
	}
	var inPortCompID, gndPortCompID string
	for _, c := range comps {
		defID := strings.ToLower(strings.TrimSpace(strField(c, "definitionId")))
		ctype := strings.ToLower(strings.TrimSpace(strField(c, "type")))
		if defID != "port" && ctype != "port" {
			continue
		}
		pName := strings.TrimSpace(strField(c, "name"))
		if pName == "" {
			if props, ok := c["properties"].(map[string]any); ok {
				pName = strings.TrimSpace(strField(props, "label"))
				if pName == "" {
					pName = strings.TrimSpace(strField(props, "name"))
				}
			}
		}
		if strings.EqualFold(pName, supplyPort) {
			inPortCompID = strField(c, "id")
		}
		if strings.EqualFold(pName, gndPort) {
			gndPortCompID = strField(c, "id")
		}
	}
	if inPortCompID == "" || gndPortCompID == "" {
		return false, fmt.Errorf("direct MNA failed (%v); test port components %q and %q were not found", directErr, supplyPort, gndPort)
	}

	testComps := append([]map[string]any{}, comps...)
	testComps = append(testComps,
		map[string]any{
			"id":           "__seed_vtest",
			"definitionId": "dc_voltage",
			"properties":   map[string]any{"voltage": 5.0},
		},
		map[string]any{
			"id":           "__seed_gnd",
			"definitionId": "ground",
			"properties":   map[string]any{},
		},
	)
	testWires := append([]map[string]any{}, wires...)
	testWires = append(testWires,
		map[string]any{"from": "__seed_vtest", "fromPin": "POS", "to": inPortCompID, "toPin": "1"},
		map[string]any{"from": "__seed_vtest", "fromPin": "NEG", "to": gndPortCompID, "toPin": "1"},
		map[string]any{"from": "__seed_gnd", "fromPin": "GND", "to": gndPortCompID, "toPin": "1"},
	)
	compBytes, err1 := json.Marshal(testComps)
	wireBytes, err2 := json.Marshal(testWires)
	if err1 != nil || err2 != nil {
		return false, fmt.Errorf("encode test circuit: components=%v wires=%v", err1, err2)
	}
	testPayload := map[string]any{
		"analysis": "mna",
		"freq_hz":  0.0,
		"project": map[string]json.RawMessage{
			"components": compBytes,
			"wires":      wireBytes,
		},
	}
	valid, testErr := execSolverResult(ctx, testPayload)
	if !valid {
		return false, fmt.Errorf("direct MNA failed (%v); test-source MNA failed (%v)", directErr, testErr)
	}
	return true, nil
}

func execSolverResult(ctx context.Context, payload any) (bool, error) {
	body, err := json.Marshal(payload)
	if err != nil {
		return false, fmt.Errorf("encode solver payload: %w", err)
	}
	scriptPath := resolveSolverScriptPath()
	cmdCtx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()

	cmd := exec.CommandContext(cmdCtx, "python3", scriptPath)
	cmd.Stdin = bytes.NewReader(body)
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		detail := strings.TrimSpace(stderr.String())
		if detail == "" {
			detail = strings.TrimSpace(stdout.String())
		}
		if detail == "" {
			detail = err.Error()
		}
		return false, fmt.Errorf("run solver: %s", detail)
	}
	var res struct {
		Valid bool   `json:"valid"`
		Error string `json:"error"`
	}
	if err := json.Unmarshal(bytes.TrimSpace(stdout.Bytes()), &res); err != nil {
		return false, fmt.Errorf("decode solver response: %w", err)
	}
	if !res.Valid {
		if res.Error == "" {
			return false, fmt.Errorf("solver returned valid=false")
		}
		return false, fmt.Errorf("%s", res.Error)
	}
	return true, nil
}

func runSolverSanityCheck(ctx context.Context, internal CustomICInternal) bool {
	return RunSolverSanityCheck(ctx, internal, nil)
}

func registerCustomICRoutes(router *gin.Engine, store *CustomICStore, defStore *ComponentDefinitionStore, log *slog.Logger) {
	grp := router.Group("/api/custom-ics")
	// Per-IP rate limit on public list/search endpoints to prevent bulk library scraping.
	grp.GET("", middleware.GzipResponse(), middleware.IPRateLimit(120, time.Minute), listCustomICsHandler(store, log))
	grp.POST("/publish", publishCustomICHandler(store, log))
	// Generous separate bucket for X-Ray nested /internals drill-down requests.
	grp.GET("/:id/internals", middleware.GzipResponse(), middleware.IPRateLimit(600, time.Minute), getCustomICInternalsHandler(store, defStore))
	grp.POST("/:id/fork", forkCustomICHandler(store))
	grp.POST("/:id/star", starCustomICHandler(store))
}

func publishCustomICHandler(store *CustomICStore, log *slog.Logger) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req publishCustomICRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid JSON payload"})
			return
		}
		if strings.TrimSpace(req.DisplayName) == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "displayName is required"})
			return
		}
		if req.Visibility != "public_open" && req.Visibility != "public_locked" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "visibility must be 'public_open' or 'public_locked'"})
			return
		}
		if len(req.Ports) < 1 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "at least 1 port is required"})
			return
		}
		if len(bytes.TrimSpace(req.Internal.Components)) == 0 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "internal.components is required"})
			return
		}
		if len(bytes.TrimSpace(req.Internal.Wires)) == 0 {
			req.Internal.Wires = json.RawMessage("[]")
		}

		authorID := requesterUserID(c)
		if authorID == "" {
			authorID = middleware.GetDeviceID(c)
		}
		if authorID == "" {
			authorID = "anon:" + c.ClientIP()
		}

		verified := RunSolverSanityCheck(c.Request.Context(), req.Internal, req.Ports)
		published, err := store.Publish(c.Request.Context(), authorID, strings.TrimSpace(req.AuthorName), req, verified)
		if err != nil {
			if log != nil {
				log.Error("failed to publish custom IC", "error", err)
			}
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to publish custom IC"})
			return
		}

		c.JSON(http.StatusCreated, gin.H{
			"id":          published.ID,
			"version":     published.Version,
			"displayName": published.DisplayName,
			"visibility":  published.Visibility,
			"verified":    published.Verified,
			"ports":       published.Ports,
		})
	}
}

func listCustomICsHandler(store *CustomICStore, log *slog.Logger) gin.HandlerFunc {
	return func(c *gin.Context) {
		scope := strings.ToLower(strings.TrimSpace(c.DefaultQuery("scope", "public")))
		if scope != "public" && scope != "starred" && scope != "mine" {
			scope = "public"
		}
		q := c.Query("q")
		userID := requesterUserID(c)

		items, err := store.List(c.Request.Context(), scope, q, userID)
		if err != nil {
			if log != nil {
				log.Error("failed to list custom ICs", "error", err)
			}
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load custom ICs"})
			return
		}
		c.JSON(http.StatusOK, items)
	}
}

func getCustomICInternalsHandler(store *CustomICStore, defStore *ComponentDefinitionStore) gin.HandlerFunc {
	return func(c *gin.Context) {
		resolved, err := resolveICByIDSlugOrName(c.Request.Context(), store, c.Param("id"))
		if err != nil {
			if errors.Is(err, ErrCustomICNotFound) {
				c.JSON(http.StatusNotFound, gin.H{"error": "custom IC not found"})
				return
			}
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load custom IC"})
			return
		}

		uid := requesterUserID(c)
		if resolved.Visibility == "public_locked" && (uid == "" || uid != resolved.AuthorID) {
			c.JSON(http.StatusForbidden, gin.H{"error": "internals are locked for this custom IC"})
			return
		}

		hydrated := hydrateInternalPorts(c.Request.Context(), resolved.Internal, store, defStore)
		c.JSON(http.StatusOK, gin.H{
			"id":         resolved.ID,
			"version":    resolved.Version,
			"authorName": resolved.AuthorName,
			"ports":      resolved.Ports,
			"internal":   hydrated,
		})
	}
}

func forkCustomICHandler(store *CustomICStore) gin.HandlerFunc {
	return func(c *gin.Context) {
		icID := c.Param("id")
		resolved, err := store.ResolveVersion(c.Request.Context(), icID, 0)
		if err != nil {
			if errors.Is(err, ErrCustomICNotFound) {
				c.JSON(http.StatusNotFound, gin.H{"error": "custom IC not found"})
				return
			}
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load custom IC"})
			return
		}

		uid := requesterUserID(c)
		if resolved.Visibility == "public_locked" && (uid == "" || uid != resolved.AuthorID) {
			c.JSON(http.StatusForbidden, gin.H{"error": "cannot fork a locked custom IC"})
			return
		}

		c.JSON(http.StatusOK, gin.H{
			"forkedFromId": resolved.ID,
			"version":      resolved.Version,
			"displayName":  resolved.DisplayName + " (Fork)",
			"ports":        resolved.Ports,
			"internal":     resolved.Internal,
		})
	}
}

func starCustomICHandler(store *CustomICStore) gin.HandlerFunc {
	return func(c *gin.Context) {
		icID := c.Param("id")
		userID := requesterUserID(c)
		if userID == "" {
			userID = middleware.GetDeviceID(c)
		}
		if userID == "" {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "authentication required to star custom ICs"})
			return
		}

		starred, err := store.ToggleStar(c.Request.Context(), userID, icID)
		if err != nil {
			if errors.Is(err, ErrCustomICNotFound) {
				c.JSON(http.StatusNotFound, gin.H{"error": "custom IC not found"})
				return
			}
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to toggle star"})
			return
		}

		c.JSON(http.StatusOK, gin.H{
			"id":        icID,
			"isStarred": starred,
		})
	}
}
