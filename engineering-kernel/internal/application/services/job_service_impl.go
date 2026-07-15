package services

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"ssvisionlab/engineering-kernel/internal/application/repositories"
	"ssvisionlab/engineering-kernel/internal/domain"
	"ssvisionlab/engineering-kernel/internal/engineering/toolchains"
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
	registry         *toolchains.Registry
	buildService     BuildService
	artifactService  ArtifactService
	broadcaster      Broadcaster
}

func NewJobService(
	jobRepo repositories.JobRepository,
	workspaceRepo repositories.WorkspaceRepository,
	hdlParser HDLParserService,
	pipelineService PipelineService,
	toolchainService ToolchainService,
	sandbox *filesystem.Sandbox,
	scheduler *scheduler.Scheduler,
	registry *toolchains.Registry,
	buildService BuildService,
	artifactService ArtifactService,
	broadcaster Broadcaster,
) JobService {
	return &jobService{
		jobRepo:          jobRepo,
		workspaceRepo:    workspaceRepo,
		hdlParser:        hdlParser,
		pipelineService:  pipelineService,
		toolchainService: toolchainService,
		sandbox:          sandbox,
		scheduler:        scheduler,
		registry:         registry,
		buildService:     buildService,
		artifactService:  artifactService,
		broadcaster:      broadcaster,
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
	jobForScheduler := *job
	task := &scheduler.Task{
		Job:    &jobForScheduler,
		Ctx:    ctx,
		Cancel: cancel,
		Run: func(ctx context.Context) error {
			job.Status = domain.StatusRunning
			s.jobRepo.Save(job)
			jobRunningCopy := *job
			s.broadcaster.Broadcast("job.running", &jobRunningCopy)

			build, err := s.buildService.CreateBuild(job.ProjectID)
			if err != nil {
				job.Status = domain.StatusFailed
				s.jobRepo.Save(job)
				s.broadcaster.Broadcast("job.failed", map[string]interface{}{
					"jobId": job.ID,
					"error": fmt.Sprintf("failed to create build: %v", err),
				})
				return err
			}

			err = s.runJobWork(ctx, job, build)
			if err != nil {
				if ctx.Err() != nil {
					job.Status = domain.StatusCancelled
					s.jobRepo.Save(job)
					jobCancelledCopy := *job
					s.broadcaster.Broadcast("job.cancelled", &jobCancelledCopy)
				} else {
					job.Status = domain.StatusFailed
					s.jobRepo.Save(job)
					s.broadcaster.Broadcast("job.failed", map[string]interface{}{
						"jobId": job.ID,
						"error": err.Error(),
					})
				}
				return err
			}

			job.Status = domain.StatusCompleted
			s.jobRepo.Save(job)
			jobCompletedCopy := *job
			s.broadcaster.Broadcast("job.completed", &jobCompletedCopy)
			return nil
		},
	}
	s.scheduler.Submit(task)

	return &returnedJob, nil
}

func (s *jobService) runJobWork(ctx context.Context, job *domain.Job, build *domain.Build) error {
	pipeline, err := s.pipelineService.GetPipeline(job.PipelineID)
	if err != nil {
		return err
	}

	workspace, err := s.workspaceRepo.GetWorkspace(job.ProjectID)
	if err != nil {
		return err
	}

	if pm, ok := s.workspaceRepo.(*SessionProjectManager); ok {
		pm.BuildManager.ClearPrevious(job.ProjectID)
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

		plugin, ok := s.registry.Get(stage.Tool)
		if !ok {
			return fmt.Errorf("toolchain plugin %s not found", stage.Tool)
		}

		inputs := make(map[string]interface{})
		switch stage.Tool {
		case "iverilog":
			var sourceFiles []string
			for _, f := range workspace.Files {
				if strings.HasSuffix(f.Path, ".v") {
					sourceFiles = append(sourceFiles, f.Path)
				}
			}
			inputs["sourceFiles"] = sourceFiles
			inputs["outputPath"] = "compile.out"
		case "vvp":
			inputs["executablePath"] = "compile.out"
		case "yosys":
			var sourceFiles []string
			for _, f := range workspace.Files {
				if strings.HasSuffix(f.Path, ".v") {
					sourceFiles = append(sourceFiles, f.Path)
				}
			}
			inputs["sourceFiles"] = sourceFiles
			analysis, err := s.hdlParser.AnalyzeProject(workspace)
			topModule := "top"
			if err == nil && len(analysis.TopModules) > 0 {
				topModule = analysis.TopModules[0].Name
			}
			inputs["topModule"] = topModule
			inputs["outputPath"] = "netlist.json"
		case "nextpnr":
			inputs["netlistPath"] = "netlist.json"
		case "openFPGALoader":
			bitstreamPath := "pnr.asc"
			if _, err := os.Stat(filepath.Join(workDir, "pnr.config")); err == nil {
				bitstreamPath = "pnr.config"
			}
			inputs["bitstreamPath"] = bitstreamPath
		}

		result, logs, execErr := plugin.Execute(ctx, workDir, inputs)

		// Record stage logs
		logFilename := fmt.Sprintf("%s.log", stage.Name)
		if logArt, recErr := s.artifactService.RecordArtifact(build.ID, stage.Tool, "log", logFilename, []byte(logs)); recErr == nil {
			s.broadcaster.Broadcast("artifact.generated", logArt)
		}

		if execErr == nil {
			// Record other artifacts generated by this stage
			switch stage.Tool {
			case "iverilog":
				binPath := filepath.Join(workDir, "compile.out")
				if content, readErr := os.ReadFile(binPath); readErr == nil {
					if art, recordErr := s.artifactService.RecordArtifact(build.ID, "iverilog", "binary", "compile.out", content); recordErr == nil {
						s.broadcaster.Broadcast("artifact.generated", art)
					}
				}
				// Run Elaboration Engine
				if elaboratedModel, report, elabErr := s.hdlParser.ElaborateProject(workspace); elabErr == nil {
					if modelJSON, jsonErr := json.MarshalIndent(elaboratedModel, "", "  "); jsonErr == nil {
						if art, recordErr := s.artifactService.RecordArtifact(build.ID, "elaboration", "model", "elaborated.json", modelJSON); recordErr == nil {
							s.broadcaster.Broadcast("artifact.generated", art)
						}
					}
					if art, recordErr := s.artifactService.RecordArtifact(build.ID, "elaboration", "report", "elaboration_report.txt", []byte(report)); recordErr == nil {
						s.broadcaster.Broadcast("artifact.generated", art)
					}
				}
				// Run Behavioral RTL Generation
				if rtlModel, report, rtlErr := s.hdlParser.GenerateBehavioralRTL(workspace); rtlErr == nil {
					if modelJSON, jsonErr := json.MarshalIndent(rtlModel, "", "  "); jsonErr == nil {
						if art, recordErr := s.artifactService.RecordArtifact(build.ID, "behavioral_rtl", "model", "BehavioralRTL.json", modelJSON); recordErr == nil {
							s.broadcaster.Broadcast("artifact.generated", art)
						}
					}
					if art, recordErr := s.artifactService.RecordArtifact(build.ID, "behavioral_rtl", "report", "behavioral_rtl_report.txt", []byte(report)); recordErr == nil {
						s.broadcaster.Broadcast("artifact.generated", art)
					}
				}
			case "vvp":
				// Find and record VCD waveform files
				if resMap, ok := result.(map[string]interface{}); ok {
					if waveformPath, ok := resMap["waveformPath"].(string); ok && waveformPath != "" {
						vcdPath := filepath.Join(workDir, waveformPath)
						if content, readErr := os.ReadFile(vcdPath); readErr == nil {
							if art, recordErr := s.artifactService.RecordArtifact(build.ID, "vvp", "waveform", waveformPath, content); recordErr == nil {
								s.broadcaster.Broadcast("artifact.generated", art)
							}
						}
					}
				}
			case "yosys":
				netlistPath := filepath.Join(workDir, "netlist.json")
				if content, readErr := os.ReadFile(netlistPath); readErr == nil {
					if art, recordErr := s.artifactService.RecordArtifact(build.ID, "yosys", "netlist", "netlist.json", content); recordErr == nil {
						s.broadcaster.Broadcast("artifact.generated", art)
					}
				}
			case "nextpnr":
				for _, fName := range []string{"pnr.asc", "pnr.config"} {
					pnrPath := filepath.Join(workDir, fName)
					if content, readErr := os.ReadFile(pnrPath); readErr == nil {
						if art, recordErr := s.artifactService.RecordArtifact(build.ID, "nextpnr", "bitstream", fName, content); recordErr == nil {
							s.broadcaster.Broadcast("artifact.generated", art)
						}
					}
				}
			}
		}

		s.broadcaster.Broadcast("stage.completed", map[string]interface{}{
			"jobId":     job.ID,
			"projectId": job.ProjectID,
			"stage":     stage.Name,
			"tool":      stage.Tool,
			"success":   execErr == nil,
		})

		if execErr != nil {
			return execErr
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
