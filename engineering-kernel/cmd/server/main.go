package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"ssvisionlab/engineering-kernel/internal/api"
	"ssvisionlab/engineering-kernel/internal/application/services"
	"ssvisionlab/engineering-kernel/internal/config"
	"ssvisionlab/engineering-kernel/internal/crypto"
	"ssvisionlab/engineering-kernel/internal/engineering/toolchains"
	"ssvisionlab/engineering-kernel/internal/infrastructure/cleanup"
	"ssvisionlab/engineering-kernel/internal/infrastructure/db"
	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"
	"ssvisionlab/engineering-kernel/internal/infrastructure/repositories"
	"ssvisionlab/engineering-kernel/internal/infrastructure/scheduler"
	"ssvisionlab/engineering-kernel/internal/infrastructure/websocket"
	"ssvisionlab/engineering-kernel/internal/logger"
	"ssvisionlab/engineering-kernel/internal/middleware"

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
	hub := websocket.NewHub(log, cfg.AllowedOrigins...)
	go hub.Run()

	// 2. Database (Supabase PostgreSQL via pgxpool) & AES-256-GCM IC cipher
	// Fail-fast in production when DATABASE_URL is missing or PostgreSQL ping fails.
	if cfg.Env == "production" && cfg.DatabaseURL == "" {
		return fmt.Errorf("DATABASE_URL is required in production; refusing to start with in-memory stores")
	}
	pgPool, err := db.ConnectPool(rootCtx, cfg.DatabaseURL)
	if err != nil {
		if cfg.Env == "production" {
			return fmt.Errorf("production startup aborted: failed to connect to PostgreSQL: %w", err)
		}
		return fmt.Errorf("failed to connect to PostgreSQL: %w", err)
	}
	if pgPool != nil {
		defer pgPool.Close()
		log.Info("connected to PostgreSQL database pool")
	} else {
		log.Warn("DATABASE_URL not set outside production; running quota, project metadata, and custom IC stores in memory/local manifest")
	}

	var icCipher *crypto.Cipher
	if cfg.ICEncryptionKey != "" {
		icCipher, err = crypto.NewCipher(cfg.ICEncryptionKey)
		if err != nil {
			return fmt.Errorf("invalid IC_ENCRYPTION_KEY: %w", err)
		}
	} else if cfg.Env == "production" {
		return fmt.Errorf("IC_ENCRYPTION_KEY is required in production")
	} else {
		icCipher, err = crypto.NewDevFallbackCipher(cfg.WorkspaceRoot)
		if err != nil {
			return fmt.Errorf("failed to initialize dev IC cipher: %w", err)
		}
		log.Warn("IC_ENCRYPTION_KEY not set; using deterministic dev encryption key")
	}

	quotaStore := api.NewQuotaStore(pgPool, api.MaxDailyFreePrompts)
	customICStore := api.NewCustomICStore(pgPool, icCipher)
	defStore := api.NewComponentDefinitionStore(pgPool)
	if err := defStore.Reload(rootCtx); err != nil {
		log.Warn("component_definitions reload failed; using built-in Level 0 defaults", "error", err)
	} else if pgPool != nil {
		log.Info("loaded component_definitions cache from PostgreSQL")
	}

	// 2b. Repositories
	buildRepo := repositories.NewFilesystemBuildRepository(sb)
	artifactRepo := repositories.NewFilesystemArtifactRepository(sb)

	// 3. Toolchain Plugins & Registry
	toolchainRegistry := toolchains.NewRegistry()
	if err := toolchainRegistry.Discover(log); err != nil {
		return fmt.Errorf("failed to discover toolchains: %w", err)
	}

	// 4. Core Application Services
	pm := services.NewSessionProjectManager(sb, hub)
	projectMetaStore := services.NewProjectMetadataStore(pgPool, cfg.WorkspaceRoot)
	pm.AttachMetadataStore(projectMetaStore)
	if err := pm.Rehydrate(rootCtx); err != nil {
		if cfg.Env == "production" {
			return fmt.Errorf("production startup aborted: failed to rehydrate project metadata: %w", err)
		}
		log.Warn("project metadata rehydration failed", "error", err)
	} else {
		log.Info("rehydrated project metadata and ownership cache")
	}
	buildService := services.NewBuildService(buildRepo)
	artifactService := services.NewArtifactService(artifactRepo, pm)
	toolchainService := services.NewToolchainService()
	hdlParserService := services.NewHDLParserService()
	pipelineService := services.NewPipelineService()
	sessionService := services.NewSessionService()

	// 5. Asynchronous Job System (validated worker count >= 1 & bounded queue size)
	concurrencyVal := 4
	if envVal, exists := os.LookupEnv("WORKER_CONCURRENCY"); exists {
		if val, err := strconv.Atoi(envVal); err == nil {
			concurrencyVal = val
		}
	}
	if concurrencyVal <= 0 {
		log.Warn("WORKER_CONCURRENCY <= 0; defaulting to 1", "configured", concurrencyVal)
		concurrencyVal = 1
	}
	maxQueuedJobs := scheduler.DefaultMaxQueuedJobs
	if envVal, exists := os.LookupEnv("MAX_QUEUED_JOBS"); exists {
		if val, err := strconv.Atoi(envVal); err == nil && val > 0 {
			maxQueuedJobs = val
		}
	}
	jobScheduler := scheduler.NewWithQueueLimit(concurrencyVal, maxQueuedJobs)
	jobRepo := repositories.NewInMemoryJobRepository()
	if pgPool != nil {
		jobRepo = repositories.NewPostgresJobRepository(pgPool)
		log.Info("using PostgreSQL job repository")
	}
	jobService := services.NewJobService(
		jobRepo,
		pm,
		hdlParserService,
		pipelineService,
		toolchainService,
		sb,
		jobScheduler,
		toolchainRegistry,
		buildService,
		artifactService,
		hub,
	)

	// 6. Start background services (reconciling metadata when expired projects are purged)
	cleanup.StartWorkerWithCallback(sb.GetRootPath(), 1*time.Hour, 72*time.Hour, log, rootCtx, func(projectID string) {
		if err := projectMetaStore.Delete(context.Background(), projectID); err != nil {
			log.Warn("cleanup failed to remove expired project metadata", "project_id", projectID, "error", err)
		}
	})

	// 7. Configure Gin engine
	router := gin.New()
	router.Use(middleware.RequestID())
	router.Use(middleware.StructuredLogger(log))
	router.Use(middleware.Recovery(log))
	router.Use(middleware.CORS(cfg.AllowedOrigins))
	router.Use(middleware.DeviceID(cfg.Env == "production"))
	if cfg.FirebaseProjectID != "" || cfg.FirebaseServiceAccountJSON != "" {
		firebaseVerifier, err := middleware.NewFirebaseIDTokenVerifier(
			rootCtx,
			cfg.FirebaseProjectID,
			cfg.FirebaseServiceAccountJSON,
		)
		if err != nil {
			return fmt.Errorf("failed to configure Firebase authentication: %w", err)
		}
		router.Use(middleware.FirebaseAuthentication(firebaseVerifier))
	} else if cfg.Env == "production" {
		return fmt.Errorf("FIREBASE_PROJECT_ID and FIREBASE_SERVICE_ACCOUNT_JSON are required in production")
	} else {
		log.Warn("Firebase authentication is disabled outside production")
	}
	router.Use(middleware.VersionHeader("1.0.0", "release-build-1", "a1b2c3d4", "iverilog-11.0"))

	// 8. Register REST API routers
	api.RegisterRoutes(
		router,
		pm,
		jobService,
		buildService,
		artifactService,
		toolchainService,
		hdlParserService,
		sessionService,
		sb,
		hub,
		log,
		toolchainRegistry,
	)
	api.RegisterBackendV2Routes(router, log, quotaStore, customICStore, defStore, cfg.Env == "production")

	// 9. Create HTTP Server with safe timeouts (no short global WriteTimeout so
	// long-lived WebSocket streams remain open; REST routes use context deadlines).
	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           router,
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       120 * time.Second,
		MaxHeaderBytes:    1 << 20, // 1 MB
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
