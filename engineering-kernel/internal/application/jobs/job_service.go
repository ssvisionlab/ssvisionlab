// Package jobs implements the job orchestrator service that coordinates task submission, scheduling, and logging.
package jobs

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"github.com/google/uuid"
	"ssvisionlab/engineering-kernel/internal/domain/entities"
	"ssvisionlab/engineering-kernel/internal/domain/errors"
	"ssvisionlab/engineering-kernel/internal/domain/events"
	"ssvisionlab/engineering-kernel/internal/domain/interfaces"
	"ssvisionlab/engineering-kernel/internal/engineering/toolchains"
	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"
	"ssvisionlab/engineering-kernel/internal/infrastructure/scheduler"
)

// Service coordinates job life cycle events, scheduling them on the thread-limited queue.
type Service struct {
	jobRepo      interfaces.JobRepository
	artifactRepo interfaces.ArtifactRepository
	eventBus     interfaces.EventBus
	sched        *scheduler.Scheduler
	registry     *toolchains.Registry
	sandbox      *filesystem.Sandbox
}

// NewService creates a new Service instance.
func NewService(
	jobRepo interfaces.JobRepository,
	artifactRepo interfaces.ArtifactRepository,
	eventBus interfaces.EventBus,
	sched *scheduler.Scheduler,
	registry *toolchains.Registry,
	sandbox *filesystem.Sandbox,
) *Service {
	return &Service{
		jobRepo:      jobRepo,
		artifactRepo: artifactRepo,
		eventBus:     eventBus,
		sched:        sched,
		registry:     registry,
		sandbox:      sandbox,
	}
}

// SubmitJob creates a job task, persists it, and schedules it.
func (s *Service) SubmitJob(projectID string, jobType string, inputs map[string]interface{}) (*entities.Job, error) {
	// Verify tool presence before queueing
	plugin, exists := s.registry.Get(jobType)
	if !exists {
		return nil, errors.NewValidation(fmt.Sprintf("toolchain plugin %q is not registered", jobType), nil)
	}

	if !plugin.CheckAvailability() {
		return nil, errors.NewServiceUnavailable(fmt.Sprintf("toolchain %q is not installed on this server", jobType), nil)
	}

	job := &entities.Job{
		ID:        uuid.New().String(),
		ProjectID: projectID,
		Type:      jobType,
		Status:    entities.StatusQueued,
		Progress:  0,
		CreatedAt: time.Now(),
		UpdatedAt: time.Now(),
	}

	if err := s.jobRepo.Save(job); err != nil {
		return nil, err
	}

	// Publish initial job update
	s.publishJobUpdate(job)

	// Create cancellable context for execution
	ctx, cancel := context.WithCancel(context.Background())

	task := &scheduler.Task{
		Job:    job,
		Ctx:    ctx,
		Cancel: cancel,
		Run: func(runCtx context.Context) error {
			return s.runTask(runCtx, job, plugin, inputs)
		},
	}

	s.sched.Submit(task)
	return job, nil
}

// GetJob returns job details.
func (s *Service) GetJob(id string) (*entities.Job, error) {
	return s.jobRepo.Get(id)
}

// CancelJob cancels a running or queued job.
func (s *Service) CancelJob(id string) (bool, error) {
	job, err := s.jobRepo.Get(id)
	if err != nil {
		return false, err
	}

	cancelled := s.sched.Cancel(id)
	if cancelled {
		job.Status = entities.StatusCancelled
		job.UpdatedAt = time.Now()
		_ = s.jobRepo.Save(job)
		s.publishJobUpdate(job)
	}

	return cancelled, nil
}

func (s *Service) runTask(ctx context.Context, job *entities.Job, plugin interfaces.ToolchainPlugin, inputs map[string]interface{}) error {
	// Switch status to Running
	job.Status = entities.StatusRunning
	job.Progress = 20
	job.UpdatedAt = time.Now()
	_ = s.jobRepo.Save(job)
	s.publishJobUpdate(job)

	// Resolve the absolute project directory workspace path
	projectPath := filepath.Join("projects", job.ProjectID, "workspace")
	absWorkDir, err := s.sandbox.ResolvePath(projectPath)
	if err != nil {
		return s.failJob(job, fmt.Errorf("failed to resolve project workspace path: %w", err))
	}

	// Trigger execution on the plugin
	res, logs, err := plugin.Execute(ctx, absWorkDir, inputs)
	job.Logs = logs
	job.Progress = 80

	if err != nil {
		return s.failJob(job, err)
	}

	job.Result = res

	// Extract generated outputs and save them as immutable artifacts
	if err := s.collectArtifacts(job, absWorkDir, inputs); err != nil {
		return s.failJob(job, fmt.Errorf("failed to process job artifacts: %w", err))
	}

	// Complete Job successfully
	job.Status = entities.StatusCompleted
	job.Progress = 100
	job.UpdatedAt = time.Now()
	_ = s.jobRepo.Save(job)
	s.publishJobUpdate(job)

	return nil
}

func (s *Service) collectArtifacts(job *entities.Job, absWorkDir string, inputs map[string]interface{}) error {
	// Look for generated files specified in inputs. E.g. "outputPath", "waveformPath", "netlistPath", "timingPath"
	outputKeys := []string{"outputPath", "waveformPath", "netlistPath", "timingPath"}
	var filesToProcess []string

	for _, key := range outputKeys {
		if val, exists := inputs[key]; exists {
			if relPath, ok := val.(string); ok && relPath != "" {
				filesToProcess = append(filesToProcess, relPath)
			}
		}
	}

	// Also implicitly collect standard files if they exist in the workspace root
	standardFiles := []string{
		"output.vvp", "dump.vcd", "netlist.json", "pnr.asc", "pnr.config",
		"resource_report.txt", "routing.rpt", "timing.rpt", "compile.log", "synth.ys",
	}
	for _, sf := range standardFiles {
		absPath := filepath.Join(absWorkDir, sf)
		if _, err := os.Stat(absPath); err == nil {
			filesToProcess = append(filesToProcess, sf)
		}
	}

	for _, relPath := range filesToProcess {
		absPath := filepath.Join(absWorkDir, relPath)
		data, err := os.ReadFile(absPath)
		if err != nil {
			// Skip files that were not actually generated
			continue
		}

		artifact := &entities.Artifact{
			ID:        uuid.New().String(),
			ProjectID: job.ProjectID,
			Type:      filepath.Base(relPath),
			FilePath:  relPath,
			SizeBytes: int64(len(data)),
			CreatedAt: time.Now(),
		}

		if err := s.artifactRepo.Save(artifact, data); err != nil {
			return fmt.Errorf("failed to save artifact %s: %w", relPath, err)
		}

		job.Artifacts = append(job.Artifacts, *artifact)

		// Publish event
		s.eventBus.Publish(events.EventArtifactGenerated, events.ArtifactGeneratedPayload{
			ArtifactID: artifact.ID,
			ProjectID:  job.ProjectID,
			Type:       artifact.Type,
			Timestamp:  artifact.CreatedAt,
		})
	}

	return nil
}

func (s *Service) failJob(job *entities.Job, err error) error {
	job.Status = entities.StatusFailed
	job.Progress = 100
	job.UpdatedAt = time.Now()
	_ = s.jobRepo.Save(job)
	s.publishJobUpdate(job)
	return err
}

func (s *Service) publishJobUpdate(job *entities.Job) {
	s.eventBus.Publish(events.EventJobUpdated, events.JobUpdatedPayload{
		JobID:     job.ID,
		Status:    string(job.Status),
		Progress:  job.Progress,
		Type:      job.Type,
		Timestamp: job.UpdatedAt,
	})
}
