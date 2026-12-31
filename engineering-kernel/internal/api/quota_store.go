package api

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const MaxDailyFreePrompts = 5

// QuotaIdentifier represents one identity key checked for daily AI quota.
type QuotaIdentifier struct {
	KeyType string // "user_id", "device_id", or "ip_hash"
	KeyHash string // SHA-256 hex digest of the raw identifier
}

// QuotaStatus summarizes daily AI prompt quota for a caller.
type QuotaStatus struct {
	Used           int    `json:"used"`
	RemainingQuota int    `json:"remainingQuota"`
	Limit          int    `json:"limit"`
	ResetAtUTC     string `json:"resetAtUtc"`
}

// QuotaStore tracks daily AI prompt usage across user_id, device_id, and ip_hash.
// Uses Supabase PostgreSQL (daily_ai_usage) when pool is non-nil; falls back to
// thread-safe in-memory storage when DATABASE_URL is not configured in local dev.
type QuotaStore struct {
	pool  *pgxpool.Pool
	limit int

	mu  sync.Mutex
	mem map[string]int // "<date>|<key_type>|<key_hash>" -> count
}

func NewQuotaStore(pool *pgxpool.Pool, limit int) *QuotaStore {
	if limit <= 0 {
		limit = MaxDailyFreePrompts
	}
	return &QuotaStore{
		pool:  pool,
		limit: limit,
		mem:   make(map[string]int),
	}
}

func (s *QuotaStore) Limit() int {
	return s.limit
}

func HashIdentifier(raw string) string {
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

func BuildQuotaIdentifiers(userID, deviceID, ip string) []QuotaIdentifier {
	var ids []QuotaIdentifier
	if userID != "" {
		ids = append(ids, QuotaIdentifier{KeyType: "user_id", KeyHash: HashIdentifier("u:" + userID)})
	}
	if deviceID != "" {
		ids = append(ids, QuotaIdentifier{KeyType: "device_id", KeyHash: HashIdentifier("d:" + deviceID)})
	}
	if ip != "" {
		ids = append(ids, QuotaIdentifier{KeyType: "ip_hash", KeyHash: HashIdentifier("ip:" + ip)})
	}
	return ids
}

func todayUTCDateAndReset(now time.Time) (string, string) {
	u := now.UTC()
	dateStr := u.Format("2006-01-02")
	nextDay := time.Date(u.Year(), u.Month(), u.Day()+1, 0, 0, 0, 0, time.UTC)
	return dateStr, nextDay.Format(time.RFC3339)
}

// GetStatus returns the caller's current max usage across all present identifiers.
func (s *QuotaStore) GetStatus(ctx context.Context, ids []QuotaIdentifier) (QuotaStatus, error) {
	dateStr, resetAt := todayUTCDateAndReset(time.Now())
	if len(ids) == 0 {
		return QuotaStatus{Used: 0, RemainingQuota: s.limit, Limit: s.limit, ResetAtUTC: resetAt}, nil
	}

	if s.pool == nil {
		s.mu.Lock()
		defer s.mu.Unlock()
		maxUsed := 0
		for _, id := range ids {
			key := fmt.Sprintf("%s|%s|%s", dateStr, id.KeyType, id.KeyHash)
			if c := s.mem[key]; c > maxUsed {
				maxUsed = c
			}
		}
		rem := s.limit - maxUsed
		if rem < 0 {
			rem = 0
		}
		return QuotaStatus{Used: maxUsed, RemainingQuota: rem, Limit: s.limit, ResetAtUTC: resetAt}, nil
	}

	maxUsed := 0
	for _, id := range ids {
		var used int
		err := s.pool.QueryRow(ctx,
			`SELECT used_count FROM daily_ai_usage WHERE date = $1 AND key_type = $2 AND key_hash = $3`,
			dateStr, id.KeyType, id.KeyHash,
		).Scan(&used)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return QuotaStatus{}, err
		}
		if used > maxUsed {
			maxUsed = used
		}
	}
	rem := s.limit - maxUsed
	if rem < 0 {
		rem = 0
	}
	return QuotaStatus{Used: maxUsed, RemainingQuota: rem, Limit: s.limit, ResetAtUTC: resetAt}, nil
}

// Consume checks max(counts) < limit across ALL present identifiers and, if allowed,
// atomically increments all of them by 1.
func (s *QuotaStore) Consume(ctx context.Context, ids []QuotaIdentifier) (allowed bool, status QuotaStatus, err error) {
	dateStr, resetAt := todayUTCDateAndReset(time.Now())
	if len(ids) == 0 {
		return true, QuotaStatus{Used: 0, RemainingQuota: s.limit, Limit: s.limit, ResetAtUTC: resetAt}, nil
	}

	if s.pool == nil {
		s.mu.Lock()
		defer s.mu.Unlock()
		maxUsed := 0
		for _, id := range ids {
			key := fmt.Sprintf("%s|%s|%s", dateStr, id.KeyType, id.KeyHash)
			if c := s.mem[key]; c > maxUsed {
				maxUsed = c
			}
		}
		if maxUsed >= s.limit {
			return false, QuotaStatus{Used: maxUsed, RemainingQuota: 0, Limit: s.limit, ResetAtUTC: resetAt}, nil
		}
		newMax := 0
		for _, id := range ids {
			key := fmt.Sprintf("%s|%s|%s", dateStr, id.KeyType, id.KeyHash)
			s.mem[key]++
			if s.mem[key] > newMax {
				newMax = s.mem[key]
			}
		}
		rem := s.limit - newMax
		if rem < 0 {
			rem = 0
		}
		return true, QuotaStatus{Used: newMax, RemainingQuota: rem, Limit: s.limit, ResetAtUTC: resetAt}, nil
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return false, QuotaStatus{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Ensure rows exist so we can lock them consistently.
	for _, id := range ids {
		if _, err := tx.Exec(ctx,
			`INSERT INTO daily_ai_usage (date, key_type, key_hash, used_count)
			 VALUES ($1, $2, $3, 0)
			 ON CONFLICT (date, key_type, key_hash) DO NOTHING`,
			dateStr, id.KeyType, id.KeyHash,
		); err != nil {
			return false, QuotaStatus{}, err
		}
	}

	maxUsed := 0
	for _, id := range ids {
		var used int
		if err := tx.QueryRow(ctx,
			`SELECT used_count FROM daily_ai_usage
			 WHERE date = $1 AND key_type = $2 AND key_hash = $3
			 FOR UPDATE`,
			dateStr, id.KeyType, id.KeyHash,
		).Scan(&used); err != nil {
			return false, QuotaStatus{}, err
		}
		if used > maxUsed {
			maxUsed = used
		}
	}

	if maxUsed >= s.limit {
		_ = tx.Commit(ctx)
		return false, QuotaStatus{Used: maxUsed, RemainingQuota: 0, Limit: s.limit, ResetAtUTC: resetAt}, nil
	}

	newMax := 0
	for _, id := range ids {
		var updated int
		if err := tx.QueryRow(ctx,
			`UPDATE daily_ai_usage
			 SET used_count = used_count + 1
			 WHERE date = $1 AND key_type = $2 AND key_hash = $3
			 RETURNING used_count`,
			dateStr, id.KeyType, id.KeyHash,
		).Scan(&updated); err != nil {
			return false, QuotaStatus{}, err
		}
		if updated > newMax {
			newMax = updated
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return false, QuotaStatus{}, err
	}
	rem := s.limit - newMax
	if rem < 0 {
		rem = 0
	}
	return true, QuotaStatus{Used: newMax, RemainingQuota: rem, Limit: s.limit, ResetAtUTC: resetAt}, nil
}

// MergeDeviceIntoUser sets user_used = max(user_used, device_used) for today
// so signing in with Google never resets an anonymous device's daily 5-prompt limit.
func (s *QuotaStore) MergeDeviceIntoUser(ctx context.Context, deviceID, userID string) (QuotaStatus, error) {
	dateStr, resetAt := todayUTCDateAndReset(time.Now())
	if userID == "" {
		return QuotaStatus{Limit: s.limit, ResetAtUTC: resetAt}, errors.New("userID is required")
	}
	userHash := HashIdentifier("u:" + userID)
	deviceHash := ""
	if deviceID != "" {
		deviceHash = HashIdentifier("d:" + deviceID)
	}

	if s.pool == nil {
		s.mu.Lock()
		defer s.mu.Unlock()
		uKey := fmt.Sprintf("%s|user_id|%s", dateStr, userHash)
		uUsed := s.mem[uKey]
		dUsed := 0
		if deviceHash != "" {
			dKey := fmt.Sprintf("%s|device_id|%s", dateStr, deviceHash)
			dUsed = s.mem[dKey]
		}
		merged := uUsed
		if dUsed > merged {
			merged = dUsed
		}
		s.mem[uKey] = merged
		if deviceHash != "" {
			s.mem[fmt.Sprintf("%s|device_id|%s", dateStr, deviceHash)] = merged
		}
		rem := s.limit - merged
		if rem < 0 {
			rem = 0
		}
		return QuotaStatus{Used: merged, RemainingQuota: rem, Limit: s.limit, ResetAtUTC: resetAt}, nil
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return QuotaStatus{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var uUsed, dUsed int
	err = tx.QueryRow(ctx,
		`SELECT used_count FROM daily_ai_usage WHERE date = $1 AND key_type = 'user_id' AND key_hash = $2`,
		dateStr, userHash,
	).Scan(&uUsed)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return QuotaStatus{}, err
	}

	if deviceHash != "" {
		err = tx.QueryRow(ctx,
			`SELECT used_count FROM daily_ai_usage WHERE date = $1 AND key_type = 'device_id' AND key_hash = $2`,
			dateStr, deviceHash,
		).Scan(&dUsed)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return QuotaStatus{}, err
		}
	}

	merged := uUsed
	if dUsed > merged {
		merged = dUsed
	}

	if _, err := tx.Exec(ctx,
		`INSERT INTO daily_ai_usage (date, key_type, key_hash, used_count)
		 VALUES ($1, 'user_id', $2, $3)
		 ON CONFLICT (date, key_type, key_hash)
		 DO UPDATE SET used_count = GREATEST(daily_ai_usage.used_count, EXCLUDED.used_count)`,
		dateStr, userHash, merged,
	); err != nil {
		return QuotaStatus{}, err
	}

	if deviceHash != "" {
		if _, err := tx.Exec(ctx,
			`INSERT INTO daily_ai_usage (date, key_type, key_hash, used_count)
			 VALUES ($1, 'device_id', $2, $3)
			 ON CONFLICT (date, key_type, key_hash)
			 DO UPDATE SET used_count = GREATEST(daily_ai_usage.used_count, EXCLUDED.used_count)`,
			dateStr, deviceHash, merged,
		); err != nil {
			return QuotaStatus{}, err
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return QuotaStatus{}, err
	}

	rem := s.limit - merged
	if rem < 0 {
		rem = 0
	}
	return QuotaStatus{Used: merged, RemainingQuota: rem, Limit: s.limit, ResetAtUTC: resetAt}, nil
}
