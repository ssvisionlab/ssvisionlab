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

	"ssvisionlab/engineering-kernel/internal/api"
	"ssvisionlab/engineering-kernel/internal/application/services"
	"ssvisionlab/engineering-kernel/internal/config"
	"ssvisionlab/engineering-kernel/internal/infrastructure/cleanup"
	"ssvisionlab/engineering-kernel/internal/infrastructure/eventbus"
	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"
	"ssvisionlab/engineering-kernel/internal/infrastructure/scheduler"
	"ssvisionlab/engineering-kernel/internal/infrastructure/toolchains"
	"ssvisionlab/engineering-kernel/internal/infrastructure/websocket"
	"ssvisionlab/engineering-kernel/internal/logger"
	"ssvisionlab/engineering-kernel/internal/middleware"
	"ssvisionlab/engineering-kernel/internal/storage/artifacts"
	"ssvisionlab/engineering-kernel/internal/storage/builds"
	"ssvisionlab/engineering-kernel/internal/storage/projects"

	"github.com/gin-gonic/gin"
)

func main() {
	cfg := config.New()
	log := logger.New(cfg.Env)

	if err := run(cfg, log); err != nil {
		log.Error("server startup failed", "error", err)
		os.Exit(1)
	}
}

func run(cfg *config.Config, log *slog.Logger) error {
	rootCtx, rootCancel := context.WithCancel(context.Background())
	defer rootCancel()

	// 1. Core Infrastructure
	sb, err := filesystem.NewSandbox(cfg.WorkspaceRoot)
	if err != nil {
		return fmt.Errorf("failed to initialize sandbox directory: %w", err)
	}
	hub := websocket.NewHub(log)
	go hub.Run()
	bus := eventbus.New()

	// 2. Repositories
	projectRepo := projects.NewFileRepository(sb)
	buildRepo := builds.NewFileRepository(sb)
	artifactRepo := artifacts.NewFileRepository(sb)
	workspaceRepo := projects.NewFileRepository(sb) // Assuming workspace logic is in projects repo

	// 3. Toolchain Plugins & Registry
	toolchainRegistry := toolchains.NewRegistry()
	if err := toolchainRegistry.Discover(log); err != nil {
		return fmt.Errorf("failed to discover toolchains: %w", err)
	}

	// 4. Core Application Services
	hdlParser := services.NewHDLParserService()
	pipelineService := services.NewPipelineService()
	projectService := services.NewProjectService(projectRepo)
	buildService := services.NewBuildService(buildRepo, bus)
	artifactService := services.NewArtifactService(artifactRepo, sb)

	// 5. Asynchronous Job System
	jobScheduler := scheduler.New(cfg.WorkerConcurrency, log, bus, toolchainRegistry, buildService, artifactService, workspaceRepo, sb)
	jobService := services.NewJobService(jobScheduler)

	// 6. Start background services
	go jobScheduler.Start(rootCtx)
	cleanup.StartWorker(sb.GetWorkspaceRoot(), 1*time.Hour, 72*time.Hour, log, rootCtx)

	// 7. Configure Gin engine
	router := gin.New()
	router.Use(middleware.RequestID())
	router.Use(middleware.StructuredLogger(log))
	router.Use(middleware.Recovery(log))
	router.Use(middleware.CORS(cfg.AllowedOrigins))

	// 8. Register REST API routers
	api.RegisterRoutes(router, projectService, jobService, buildService, artifactService, hub, log)

	// 9. Create HTTP Server
	srv := &http.Server{
		Addr:    ":" + cfg.Port,
		Handler: router,
	}

	// 10. Boot Server
	log.Info("starting engineering kernel server", "addr", srv.Addr, "env", cfg.Env)
	go func() {
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Error("listen and serve error", "error", err)
		}
	}()

	// 11. Graceful shutdown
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
