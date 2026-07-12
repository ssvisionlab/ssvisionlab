package services

import (
	"context"
	"fmt"
	"path/filepath"
	"ssvisionlab/engineering-kernel/internal/application/repositories"
	"ssvisionlab/engineering-kernel/internal/domain"
	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"
	"ssvisionlab/engineering-kernel/internal/infrastructure/scheduler"

	"github.com/google/uuid"
)

type jobService struct {
	jobRepo          repositories.JobRepository
	workspaceRepo    repositories.WorkspaceRepository
	hdlParser        HDLParserService
	pipelineService  PipelineService
	toolchainService ToolchainService
	sandbox          *filesystem.Sandbox
	scheduler        *scheduler.Scheduler
}

func NewJobService(
	jobRepo repositories.JobRepository,
	workspaceRepo repositories.WorkspaceRepository,
	hdlParser HDLParserService,
	pipelineService PipelineService,
	toolchainService ToolchainService,
	sandbox *filesystem.Sandbox,
	scheduler *scheduler.Scheduler,
) JobService {
	return &jobService{
		jobRepo:          jobRepo,
		workspaceRepo:    workspaceRepo,
		hdlParser:        hdlParser,
		pipelineService:  pipelineService,
		toolchainService: toolchainService,
		sandbox:          sandbox,
		scheduler:        scheduler,
	}
}

func (s *jobService) SubmitJob(projectID, pipelineID string) (*domain.Job, error) {
	job := &domain.Job{
		ID:         uuid.New().String(),
		ProjectID:  projectID,
		PipelineID: pipelineID,
		Status:     domain.StatusQueued,
	}
	if err := s.jobRepo.Save(job); err != nil {
		return nil, err
	}

	returnedJob := *job

	ctx, cancel := context.WithCancel(context.Background())
	task := &scheduler.Task{
		Job:    job,
		Ctx:    ctx,
		Cancel: cancel,
		Run: func(ctx context.Context) error {
			job.Status = domain.StatusRunning
			s.jobRepo.Save(job)

			err := s.runJobWork(ctx, job)
			if err != nil {
				if ctx.Err() != nil {
					job.Status = domain.StatusCancelled
				} else {
					job.Status = domain.StatusFailed
				}
				s.jobRepo.Save(job)
				return err
			}

			job.Status = domain.StatusCompleted
			s.jobRepo.Save(job)
			return nil
		},
	}
	s.scheduler.Submit(task)

	return &returnedJob, nil
}

func (s *jobService) runJobWork(ctx context.Context, job *domain.Job) error {
	pipeline, err := s.pipelineService.GetPipeline(job.PipelineID)
	if err != nil {
		return err
	}

	workspace, err := s.workspaceRepo.GetWorkspace(job.ProjectID)
	if err != nil {
		return err
	}

	workDir, err := s.sandbox.ResolvePath(filepath.Join("projects", job.ProjectID, "workspace"))
	if err != nil {
		return err
	}

	for _, stage := range pipeline.Stages {
		select {
		case <-ctx.Done():
			return ctx.Err()
		default:
		}

		fmt.Printf("Executing stage: %s, tool: %s\n", stage.Name, stage.Tool)

		var filesToCompile []string
		for _, f := range workspace.Files {
			filesToCompile = append(filesToCompile, f.Path)
		}

		_, _, err := s.toolchainService.Execute(ctx, workDir, stage.Tool, filesToCompile...)
		if err != nil {
			return err
		}
	}

	return nil
}

func (s *jobService) GetJobStatus(id string) (*domain.Job, error) {
	return s.jobRepo.FindByID(id)
}

func (s *jobService) CancelJob(id string) error {
	job, err := s.jobRepo.FindByID(id)
	if err != nil {
		return err
	}
	s.scheduler.Cancel(id)
	job.Status = domain.StatusCancelled
	return s.jobRepo.Save(job)
}

func (s *jobService) GetSchedulerStatus() (active int, queued int) {
	return s.scheduler.GetQueueMetrics()
}
