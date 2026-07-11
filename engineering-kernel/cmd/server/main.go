package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"github.com/gin-gonic/gin"
	"ssvisionlab/engineering-kernel/internal/api"
	"ssvisionlab/engineering-kernel/internal/config"
	"ssvisionlab/engineering-kernel/internal/jobs"
	"ssvisionlab/engineering-kernel/internal/logger"
	"ssvisionlab/engineering-kernel/internal/middleware"
	"ssvisionlab/engineering-kernel/internal/websocket"
	"ssvisionlab/engineering-kernel/internal/workspace"
)

func main() {
	// Initialization
	cfg := config.New()
	log := logger.New(cfg.Env)

	if err := run(cfg, log); err != nil {
		log.Error("server startup failed", "error", err)
		os.Exit(1)
	}
}

func run(cfg *config.Config, log *slog.Logger) error {
	// Detect tools on startup
	tools := config.DetectTools()
	log.Info("fpga toolchain detection completed",
		"iverilog", tools.Iverilog,
		"vvp", tools.Vvp,
		"yosys", tools.Yosys,
		"nextpnr", tools.Nextpnr,
		"openFPGALoader", tools.OpenFPGALoader,
	)

	// Create root cancelable context for all background routines
	rootCtx, rootCancel := context.WithCancel(context.Background())
	defer rootCancel()

	// Set Gin mode
	if cfg.Env == "production" {
		gin.SetMode(gin.ReleaseMode)
	} else {
		gin.SetMode(gin.DebugMode)
	}

	// Create a new Gin router
	router := gin.New()

	// Initialize services
	hub := websocket.NewHub(log)
	go hub.Run()

	jobManager := jobs.NewManager(log, hub)
	workspaceService := workspace.NewService(cfg.WorkspaceRoot, log)

	// Start the cleanup worker to remove temporary job workspaces older than 24 hours.
	// Runs once every hour, scanning for directories older than 24 hours.
	startCleanupWorker(cfg.WorkspaceRoot, 1*time.Hour, 24*time.Hour, log, rootCtx)

	// Setup middleware
	router.Use(middleware.RequestID())
	router.Use(middleware.StructuredLogger(log))
	router.Use(middleware.Recovery(log))
	router.Use(middleware.CORS(cfg.AllowedOrigins))
	
	// Timeout middleware (2 minutes for longer running nextpnr/yosys jobs)
	router.Use(middleware.Timeout(2 * time.Minute))

	// Register API routes
	api.RegisterRoutes(router, jobManager, workspaceService, hub, log)

	// Create the HTTP server
	srv := &http.Server{
		Addr:         ":" + cfg.Port,
		Handler:      router,
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 120 * time.Second,
		IdleTimeout:  120 * time.Second,
	}

	// Start the server in a goroutine
	log.Info("starting server", "addr", srv.Addr, "env", cfg.Env)
	go func() {
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Error("server listen and serve error", "error", err)
		}
	}()

	// Wait for interrupt signal to gracefully shut down the server
	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit

	log.Info("shutting down server...")
	rootCancel() // Signal background tasks to stop

	// Inform the server it has 10 seconds to finish currently active requests
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	if err := srv.Shutdown(ctx); err != nil {
		return fmt.Errorf("server forced to shutdown: %w", err)
	}

	log.Info("server exiting")
	return nil
}

// startCleanupWorker runs a ticker to clean up temporary workspace dirs older than ageThreshold.
func startCleanupWorker(workspaceRoot string, interval time.Duration, ageThreshold time.Duration, log *slog.Logger, ctx context.Context) {
	ticker := time.NewTicker(interval)
	go func() {
		defer ticker.Stop()
		for {
			select {
			case <-ticker.C:
				log.Info("running automatic workspace directory cleanup")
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

						// If directory hasn't been modified in ageThreshold duration, clean it up
						if now.Sub(info.ModTime()) > ageThreshold {
							log.Info("cleaning up expired workspace", "path", dirPath, "last_modified", info.ModTime().Format(time.RFC3339))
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
