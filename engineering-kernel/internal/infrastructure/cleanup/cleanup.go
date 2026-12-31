// Package cleanup implements the periodic workspace disk cleaner.
package cleanup

import (
	"context"
	"encoding/json"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"time"
)

const ActivityFileName = ".ssv_activity.json"

type activityRecord struct {
	LastAccessedAt time.Time `json:"last_accessed_at"`
	UpdatedAt      time.Time `json:"updated_at"`
}

// TouchProjectActivity persists/updates the project's activity timestamp record.
func TouchProjectActivity(projectDir string, ts time.Time) error {
	if projectDir == "" {
		return nil
	}
	if err := os.MkdirAll(projectDir, 0o755); err != nil {
		return err
	}
	rec := activityRecord{
		LastAccessedAt: ts.UTC(),
		UpdatedAt:      ts.UTC(),
	}
	data, err := json.Marshal(rec)
	if err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(projectDir, ActivityFileName), data, 0o644)
}

// projectLastActivity determines a project's effective last activity timestamp:
// 1. Uses the tracked .ssv_activity.json record if present and valid.
// 2. Falls back to (and compares against) the newest file mtime anywhere inside
//    the project tree so modifying nested files always keeps the project alive.
func projectLastActivity(dirPath string) (time.Time, error) {
	var newest time.Time

	actPath := filepath.Join(dirPath, ActivityFileName)
	if data, err := os.ReadFile(actPath); err == nil {
		var rec activityRecord
		if json.Unmarshal(data, &rec) == nil {
			if rec.LastAccessedAt.After(newest) {
				newest = rec.LastAccessedAt
			}
			if rec.UpdatedAt.After(newest) {
				newest = rec.UpdatedAt
			}
		}
	}

	_ = filepath.WalkDir(dirPath, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.IsDir() {
			return nil
		}
		if info, sErr := d.Info(); sErr == nil {
			if info.ModTime().After(newest) {
				newest = info.ModTime()
			}
		}
		return nil
	})

	if newest.IsZero() {
		info, err := os.Stat(dirPath)
		if err != nil {
			return time.Time{}, err
		}
		return info.ModTime(), nil
	}
	return newest, nil
}

// RunOnce evaluates every project directory in workspaceRoot and removes only
// directories whose tracked activity (or newest nested file mtime) is older than ageThreshold.
func RunOnce(workspaceRoot string, ageThreshold time.Duration, log *slog.Logger) (int, error) {
	return RunOnceWithCallback(workspaceRoot, ageThreshold, log, nil)
}

// RunOnceWithCallback evaluates every project directory and invokes onDeleted(projectID)
// whenever an expired project directory is removed from disk so metadata stays reconciled.
func RunOnceWithCallback(workspaceRoot string, ageThreshold time.Duration, log *slog.Logger, onDeleted func(projectID string)) (int, error) {
	entries, err := os.ReadDir(workspaceRoot)
	if err != nil {
		return 0, err
	}

	now := time.Now()
	removedCount := 0

	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		dirPath := filepath.Join(workspaceRoot, entry.Name())
		// Never evaluate non-project system folders as a single project if nested under "projects".
		if entry.Name() == "projects" {
			n, nestedErr := RunOnceWithCallback(dirPath, ageThreshold, log, onDeleted)
			removedCount += n
			if nestedErr != nil {
				if log != nil {
					log.Error("cleanup worker failed to scan nested projects directory", "path", dirPath, "error", nestedErr)
				}
				return removedCount, nestedErr
			}
			continue
		}
		lastAct, err := projectLastActivity(dirPath)
		if err != nil {
			if log != nil {
				log.Error("cleanup worker failed to determine project activity", "path", dirPath, "error", err)
			}
			continue
		}
		if now.Sub(lastAct) > ageThreshold {
			if log != nil {
				log.Info("cleaning up expired workspace folder", "path", dirPath, "last_activity", lastAct.Format(time.RFC3339))
			}
			if err := os.RemoveAll(dirPath); err != nil {
				if log != nil {
					log.Error("cleanup worker failed to remove directory", "path", dirPath, "error", err)
				}
			} else {
				removedCount++
				if onDeleted != nil {
					onDeleted(entry.Name())
				}
			}
		}
	}
	return removedCount, nil
}

// StartWorker spins up an asynchronous timer that purges project directories older than ageThreshold.
func StartWorker(workspaceRoot string, interval time.Duration, ageThreshold time.Duration, log *slog.Logger, ctx context.Context) {
	StartWorkerWithCallback(workspaceRoot, interval, ageThreshold, log, ctx, nil)
}

// StartWorkerWithCallback is like StartWorker but invokes onDeleted(projectID) when a project is purged.
func StartWorkerWithCallback(workspaceRoot string, interval time.Duration, ageThreshold time.Duration, log *slog.Logger, ctx context.Context, onDeleted func(projectID string)) {
	ticker := time.NewTicker(interval)
	go func() {
		defer ticker.Stop()
		for {
			select {
			case <-ticker.C:
				log.Info("starting periodic workspace directory cleanup")
				removedCount, err := RunOnceWithCallback(workspaceRoot, ageThreshold, log, onDeleted)
				if err != nil {
					log.Error("cleanup worker failed to read workspace root directory", "error", err)
					continue
				}
				if removedCount > 0 {
					log.Info("workspace cleanup complete", "removed_directories", removedCount)
				}

			case <-ctx.Done():
				log.Info("cleanup worker shutting down")
				return
			}
		}
	}()
}
