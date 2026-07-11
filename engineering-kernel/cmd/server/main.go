package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/gin-gonic/gin"
	"ssvisionlab/engineering-kernel/internal/api"
	"ssvisionlab/engineering-kernel/internal/config"
	"ssvisionlab/engineering-kernel/internal/domain/events"
	"ssvisionlab/engineering-kernel/internal/engineering/boards"
	"ssvisionlab/engineering-kernel/internal/engineering/toolchains"
	"ssvisionlab/engineering-kernel/internal/engineering/toolchains/iverilog"
	"ssvisionlab/engineering-kernel/internal/engineering/toolchains/nextpnr"
	"ssvisionlab/engineering-kernel/internal/engineering/toolchains/openfpgaloader"
	"ssvisionlab/engineering-kernel/internal/engineering/toolchains/vvp"
	"ssvisionlab/engineering-kernel/internal/engineering/toolchains/yosys"
	"ssvisionlab/engineering-kernel/internal/infrastructure/cleanup"
	"ssvisionlab/engineering-kernel/internal/infrastructure/eventbus"
	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"
	"ssvisionlab/engineering-kernel/internal/infrastructure/scheduler"
	"ssvisionlab/engineering-kernel/internal/infrastructure/websocket"
	"ssvisionlab/engineering-kernel/internal/logger"
	"ssvisionlab/engineering-kernel/internal/middleware"

	projectService "ssvisionlab/engineering-kernel/internal/application/projects"
	jobService "ssvisionlab/engineering-kernel/internal/application/jobs"
	projectsStore "ssvisionlab/engineering-kernel/internal/storage/projects"
	jobsStore "ssvisionlab/engineering-kernel/internal/storage/jobs"
	artifactsStore "ssvisionlab/engineering-kernel/internal/storage/artifacts"
)

func main() {
	// Initialize Config and Logger
	cfg := config.New()
	log := logger.New(cfg.Env)

	if err := run(cfg, log); err != nil {
		log.Error("server startup failed", "error", err)
		os.Exit(1)
	}
}

func run(cfg *config.Config, log *slog.Logger) error {
	// Create cancelable application context
	rootCtx, rootCancel := context.WithCancel(context.Background())
	defer rootCancel()

	// 1. Initialize Event Bus
	eb := eventbus.New()

	// 2. Initialize filesystem Sandbox
	sb, err := filesystem.NewSandbox(cfg.WorkspaceRoot)
	if err != nil {
		return fmt.Errorf("failed to initialize sandbox directory: %w", err)
	}

	// 3. Initialize Repositories (Storage Layer)
	projectRepo := projectsStore.NewWithLogger(sb, log)
	jobRepo := jobsStore.New()
	artifactRepo := artifactsStore.New(sb)

	// 4. Initialize Toolchain Registry & Plugins
	toolReg := toolchains.NewRegistry()
	toolReg.Register(iverilog.New())
	toolReg.Register(vvp.New())
	toolReg.Register(yosys.New())
	toolReg.Register(nextpnr.New())
	toolReg.Register(openfpgaloader.New())

	// 5. Initialize Board specification registry
	boardReg := boards.NewRegistry()

	// 6. Initialize WebSocket Hub
	hub := websocket.NewHub(log)
	go hub.Run()

	// Subscribe WebSockets to Event Bus JobUpdated events
	eb.Subscribe(events.EventJobUpdated, func(payload interface{}) {
		hub.Broadcast("JobUpdated", payload)
	})

	// 7. Initialize scheduler (Limit concurrency to 4 jobs)
	sched := scheduler.New(4)

	// 8. Initialize Application Services
	ps := projectService.NewService(projectRepo, eb)
	js := jobService.NewService(jobRepo, artifactRepo, eb, sched, toolReg, sb)

	// 9. Startup checks
	log.Info("fpga toolchains registered successfully",
		"iverilog", iverilog.New().CheckAvailability(),
		"vvp", vvp.New().CheckAvailability(),
		"yosys", yosys.New().CheckAvailability(),
		"nextpnr", nextpnr.New().CheckAvailability(),
		"openFPGALoader", openfpgaloader.New().CheckAvailability(),
	)

	// 10. Start cleanups worker (Checks hourly for workspaces older than 24h)
	cleanup.StartWorker(cfg.WorkspaceRoot, 1*time.Hour, 24*time.Hour, log, rootCtx)

	// 11. Configure Gin engine
	if cfg.Env == "production" {
		gin.SetMode(gin.ReleaseMode)
	} else {
		gin.SetMode(gin.DebugMode)
	}
	router := gin.New()

	// Setup middleware stack
	router.Use(middleware.RequestID())
	router.Use(middleware.StructuredLogger(log))
	router.Use(middleware.Recovery(log))
	router.Use(middleware.CORS(cfg.AllowedOrigins))
	router.Use(middleware.Timeout(2 * time.Minute))

	// Register REST API routers
	api.RegisterRoutes(router, ps, js, artifactRepo, boardReg, hub, log)

	// 12. Create HTTP Server
	srv := &http.Server{
		Addr:         ":" + cfg.Port,
		Handler:      router,
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 120 * time.Second,
		IdleTimeout:  120 * time.Second,
	}

	// Boot Server
	log.Info("starting engineering kernel server", "addr", srv.Addr, "env", cfg.Env)
	go func() {
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Error("listen and serve error", "error", err)
		}
	}()

	// Graceful shutdown loop
	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit

	log.Info("initiating graceful shutdown...")
	rootCancel()

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	if err := srv.Shutdown(ctx); err != nil {
		return fmt.Errorf("server forced to shutdown: %w", err)
	}

	log.Info("engineering kernel server exited")
	return nil
}
