// Package cleanup implements the periodic workspace disk cleaner.
package cleanup

import (
	"context"
	"log/slog"
	"os"
	"path/filepath"
	"time"
)

// StartWorker spins up an asynchronous timer that purges project directories older than ageThreshold.
func StartWorker(workspaceRoot string, interval time.Duration, ageThreshold time.Duration, log *slog.Logger, ctx context.Context) {
	ticker := time.NewTicker(interval)
	go func() {
		defer ticker.Stop()
		for {
			select {
			case <-ticker.C:
				log.Info("starting periodic workspace directory cleanup")
				entries, err := os.ReadDir(workspaceRoot)
				if err != nil {
					log.Error("cleanup worker failed to read workspace root directory", "error", err)
					continue
				}

				now := time.Now()
				removedCount := 0

				for _, entry := range entries {
					if entry.IsDir() {
						dirPath := filepath.Join(workspaceRoot, entry.Name())
						info, err := os.Stat(dirPath)
						if err != nil {
							log.Error("cleanup worker failed to stat directory", "path", dirPath, "error", err)
							continue
						}

						if now.Sub(info.ModTime()) > ageThreshold {
							log.Info("cleaning up expired workspace folder", "path", dirPath, "last_modified", info.ModTime().Format(time.RFC3339))
							if err := os.RemoveAll(dirPath); err != nil {
								log.Error("cleanup worker failed to remove directory", "path", dirPath, "error", err)
							} else {
								removedCount++
							}
						}
					}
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
