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
	ErrCustomICNotFound = errors.New("custom IC not found")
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
	ID          string         `json:"id"`
	Version     int            `json:"version"`
	DisplayName string         `json:"displayName"`
	AuthorName  string         `json:"authorName"`
	Category    string         `json:"category"`
	Description string         `json:"description"`
	Visibility  string         `json:"visibility"`
	Verified    bool           `json:"verified"`
	UsageCount  int            `json:"usageCount"`
	IsStarred   bool           `json:"isStarred"`
	Ports       []CustomICPort `json:"ports"`
}

type CustomICResolvedVersion struct {
	ID          string           `json:"id"`
	Version     int              `json:"version"`
	AuthorID    string           `json:"-"`
	DisplayName string           `json:"displayName"`
	Visibility  string           `json:"visibility"`
	Verified    bool             `json:"verified"`
	Ports       []CustomICPort   `json:"ports"`
	Internal    CustomICInternal `json:"internal"`
}

type publishCustomICRequest struct {
	DisplayName string           `json:"displayName"`
	Category    string           `json:"category"`
	Description string           `json:"description"`
	Visibility  string           `json:"visibility"`
	Ports       []CustomICPort   `json:"ports"`
	Internal    CustomICInternal `json:"internal"`
	AuthorName  string           `json:"authorName"`
}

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
	id           string
	authorID     string
	authorName   string
	displayName  string
	category     string
	description  string
	visibility   string
	verified     bool
	forkedFromID string
	usageCount   int
	version      int
	portsJSON    []byte
	internalEnc  []byte
	createdAt    time.Time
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
	internalEnc, err := s.cipher.Encrypt(internalPlain)
	if err != nil {
		return nil, fmt.Errorf("encrypt internal netlist: %w", err)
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
			id:          id,
			authorID:    authorID,
			authorName:  authorName,
			displayName: strings.TrimSpace(req.DisplayName),
			category:    category,
			description: strings.TrimSpace(req.Description),
			visibility:  req.Visibility,
			verified:    verified,
			version:     1,
			portsJSON:   portsJSON,
			internalEnc: internalEnc,
			createdAt:   time.Now().UTC(),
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

	if _, err := tx.Exec(ctx,
		`INSERT INTO custom_ics (id, author_id, author_name, display_name, category, description, visibility, verified)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
		id, authorID, authorName, strings.TrimSpace(req.DisplayName), category, strings.TrimSpace(req.Description), req.Visibility, verified,
	); err != nil {
		return nil, err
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
				Version:     ic.version,
				DisplayName: ic.displayName,
				AuthorName:  ic.authorName,
				Category:    ic.category,
				Description: ic.description,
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
	var args []any
	like := "%" + q + "%"

	switch scope {
	case "starred":
		if userID == "" {
			return items, nil
		}
		sql = `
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

	rows, err := s.pool.Query(ctx, sql, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	for rows.Next() {
		var item CustomICListItem
		var portsRaw []byte
		if err := rows.Scan(
			&item.ID, &item.Version, &item.DisplayName, &item.AuthorName,
			&item.Category, &item.Description, &item.Visibility, &item.Verified,
			&item.UsageCount, &item.IsStarred, &portsRaw,
		); err != nil {
			return nil, err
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
		resolved.DisplayName = ic.displayName
		resolved.Visibility = ic.visibility
		resolved.Verified = ic.verified
		portsRaw = ic.portsJSON
		internalEnc = ic.internalEnc
	} else {
		var err error
		if version > 0 {
			err = s.pool.QueryRow(ctx,
				`SELECT c.id, v.version, c.author_id, c.display_name, c.visibility, c.verified, v.ports_json, v.internal_netlist_enc
				 FROM custom_ics c
				 JOIN custom_ic_versions v ON v.ic_id = c.id
				 WHERE c.id = $1 AND v.version = $2`,
				icID, version,
			).Scan(&resolved.ID, &resolved.Version, &resolved.AuthorID, &resolved.DisplayName, &resolved.Visibility, &resolved.Verified, &portsRaw, &internalEnc)
		} else {
			err = s.pool.QueryRow(ctx,
				`SELECT c.id, v.version, c.author_id, c.display_name, c.visibility, c.verified, v.ports_json, v.internal_netlist_enc
				 FROM custom_ics c
				 JOIN custom_ic_versions v ON v.ic_id = c.id
				 WHERE c.id = $1
				 ORDER BY v.version DESC
				 LIMIT 1`,
				icID,
			).Scan(&resolved.ID, &resolved.Version, &resolved.AuthorID, &resolved.DisplayName, &resolved.Visibility, &resolved.Verified, &portsRaw, &internalEnc)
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
	plain, err := s.cipher.Decrypt(internalEnc)
	if err != nil {
		return nil, fmt.Errorf("decrypt internal_netlist_enc: %w", err)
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

func runSolverSanityCheck(ctx context.Context, internal CustomICInternal) bool {
	if len(bytes.TrimSpace(internal.Components)) == 0 {
		return false
	}
	payload := map[string]any{
		"analysis": "mna",
		"freq_hz":  0.0,
		"project": map[string]json.RawMessage{
			"components": internal.Components,
			"wires":      internal.Wires,
		},
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return false
	}
	scriptPath := resolveSolverScriptPath()
	cmdCtx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()

	cmd := exec.CommandContext(cmdCtx, "python3", scriptPath)
	cmd.Stdin = bytes.NewReader(body)
	var stdout bytes.Buffer
	cmd.Stdout = &stdout
	if err := cmd.Run(); err != nil {
		return false
	}
	var res struct {
		Valid bool `json:"valid"`
	}
	if err := json.Unmarshal(bytes.TrimSpace(stdout.Bytes()), &res); err != nil {
		return false
	}
	return res.Valid
}

func registerCustomICRoutes(router *gin.Engine, store *CustomICStore, log *slog.Logger) {
	grp := router.Group("/api/custom-ics")
	// Per-IP rate limit on public list/search endpoints to prevent bulk library scraping.
	grp.GET("", middleware.IPRateLimit(60, time.Minute), listCustomICsHandler(store, log))
	grp.POST("/publish", publishCustomICHandler(store, log))
	grp.GET("/:id/internals", getCustomICInternalsHandler(store))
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

		verified := runSolverSanityCheck(c.Request.Context(), req.Internal)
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

func getCustomICInternalsHandler(store *CustomICStore) gin.HandlerFunc {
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
			c.JSON(http.StatusForbidden, gin.H{"error": "internals are locked for this custom IC"})
			return
		}

		c.JSON(http.StatusOK, gin.H{
			"id":       resolved.ID,
			"version":  resolved.Version,
			"ports":    resolved.Ports,
			"internal": resolved.Internal,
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
