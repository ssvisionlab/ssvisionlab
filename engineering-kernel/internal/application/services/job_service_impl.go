package services

import (
	"context"
	"fmt"
	"path/filepath"
	"ssvisionlab/engineering-kernel/internal/application/repositories"
	"ssvisionlab/engineering-kernel/internal/domain"
	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"

	"github.com/google/uuid"
)

type jobService struct {
	jobRepo         repositories.JobRepository
	workspaceRepo   repositories.WorkspaceRepository
	hdlParser       HDLParserService
	pipelineService PipelineService
	toolchainService ToolchainService
	sandbox         *filesystem.Sandbox
}

func NewJobService(
	jobRepo repositories.JobRepository,
	workspaceRepo repositories.WorkspaceRepository,
	hdlParser HDLParserService,
	pipelineService PipelineService,
	toolchainService ToolchainService,
	sandbox *filesystem.Sandbox,
) JobService {
	return &jobService{
		jobRepo:         jobRepo,
		workspaceRepo:   workspaceRepo,
		hdlParser:       hdlParser,
		pipelineService: pipelineService,
		toolchainService: toolchainService,
		sandbox:         sandbox,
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

	go s.runJob(job)

	return job, nil
}

func (s *jobService) runJob(job *domain.Job) {
	job.Status = domain.StatusRunning
	s.jobRepo.Save(job)

	pipeline, err := s.pipelineService.GetPipeline(job.PipelineID)
	if err != nil {
		job.Status = domain.StatusFailed
		s.jobRepo.Save(job)
		return
	}

	workspace, err := s.workspaceRepo.GetWorkspace(job.ProjectID)
	if err != nil {
		job.Status = domain.StatusFailed
		s.jobRepo.Save(job)
		return
	}

	workDir, err := s.sandbox.ResolvePath(filepath.Join("projects", job.ProjectID, "workspace"))
	if err != nil {
		job.Status = domain.StatusFailed
		s.jobRepo.Save(job)
		return
	}

	for _, stage := range pipeline.Stages {
		fmt.Printf("Executing stage: %s, tool: %s\n", stage.Name, stage.Tool)

		var filesToCompile []string
		for _, f := range workspace.Files {
			filesToCompile = append(filesToCompile, f.Path)
		}

		_, _, err := s.toolchainService.Execute(context.Background(), workDir, stage.Tool, filesToCompile...)
		if err != nil {
			job.Status = domain.StatusFailed
			s.jobRepo.Save(job)
			return
		}
	}

	job.Status = domain.StatusCompleted
	s.jobRepo.Save(job)
}

func (s *jobService) GetJobStatus(id string) (*domain.Job, error) {
	return s.jobRepo.FindByID(id)
}

func (s *jobService) CancelJob(id string) error {
	job, err := s.jobRepo.FindByID(id)
	if err != nil {
		return err
	}
	job.Status = domain.StatusFailed // Simplified for now
	return s.jobRepo.Save(job)
}
