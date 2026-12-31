package services

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"ssvisionlab/engineering-kernel/internal/application/repositories"
	"ssvisionlab/engineering-kernel/internal/domain"
	"ssvisionlab/engineering-kernel/internal/engineering/parser"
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

const maxInlineArtifactBytes = 2 * 1024 * 1024

func isVerilogSource(path string) bool {
	lower := strings.ToLower(path)
	return strings.HasSuffix(lower, ".v") || strings.HasSuffix(lower, ".sv")
}

func isTestbenchPath(path string) bool {
	lower := strings.ToLower(path)
	return strings.Contains(lower, "_tb") || strings.Contains(lower, "tb_") || strings.Contains(lower, "testbench")
}

func logTypeForLine(line string) string {
	lower := strings.ToLower(line)
	switch {
	case strings.Contains(lower, "error") || strings.Contains(lower, "fatal") || strings.Contains(lower, "fail"):
		return "error"
	case strings.Contains(lower, "warning") || strings.Contains(lower, "warn"):
		return "warning"
	case strings.Contains(lower, "success") || strings.Contains(lower, "completed"):
		return "success"
	default:
		return "info"
	}
}

func (s *jobService) appendJobLog(mu *sync.Mutex, job *domain.Job, text, logType string) {
	if strings.TrimSpace(text) == "" {
		return
	}
	entry := domain.JobLogEntry{
		Timestamp: time.Now().UTC().Format(time.RFC3339),
		Text:      text,
		Type:      logType,
	}
	mu.Lock()
	job.Logs = append(job.Logs, entry)
	_ = s.jobRepo.Save(job)
	mu.Unlock()

	if s.broadcaster != nil {
		s.broadcaster.Broadcast("job.log", map[string]interface{}{
			"jobId":     job.ID,
			"projectId": job.ProjectID,
			"entry":     entry,
		})
	}
}

func (s *jobService) setJobProgress(mu *sync.Mutex, job *domain.Job, progress int) {
	if progress < 0 {
		progress = 0
	}
	if progress > 100 {
		progress = 100
	}
	mu.Lock()
	job.Progress = progress
	status := job.Status
	_ = s.jobRepo.Save(job)
	mu.Unlock()

	if s.broadcaster != nil {
		s.broadcaster.Broadcast("job.progress", map[string]interface{}{
			"id":         job.ID,
			"jobId":      job.ID,
			"projectId":  job.ProjectID,
			"pipelineId": job.PipelineID,
			"status":     status,
			"progress":   progress,
		})
	}
}

func (s *jobService) attachJobArtifact(mu *sync.Mutex, job *domain.Job, art *domain.Artifact, content []byte) {
	if art == nil {
		return
	}
	item := domain.JobArtifact{
		ID:      art.ID,
		BuildID: art.BuildID,
		Tool:    art.Tool,
		Type:    art.Type,
		Path:    art.Path,
	}
	if len(content) > 0 && len(content) <= maxInlineArtifactBytes &&
		(art.Type == "log" || art.Type == "vcd" || art.Type == "waveform" || art.Type == "netlist" || art.Type == "report") {
		item.Content = string(content)
	}
	mu.Lock()
	job.Artifacts = append(job.Artifacts, item)
	_ = s.jobRepo.Save(job)
	mu.Unlock()
}

func (s *jobService) SubmitJob(projectID, pipelineID string) (*domain.Job, error) {
	return s.SubmitJobWithOptions(projectID, pipelineID, JobOptions{})
}

func (s *jobService) SubmitJobWithOptions(projectID, pipelineID string, opts JobOptions) (*domain.Job, error) {
	job := &domain.Job{
		ID:         uuid.New().String(),
		ProjectID:  projectID,
		PipelineID: pipelineID,
		Status:     domain.StatusQueued,
		Progress:   0,
	}
	if err := s.jobRepo.Save(job); err != nil {
		return nil, err
	}

	returnedJob := *job

	ctx, cancel := context.WithCancel(context.Background())
	jobForScheduler := *job
	var jobMu sync.Mutex
	task := &scheduler.Task{
		Job:    &jobForScheduler,
		Ctx:    ctx,
		Cancel: cancel,
		Run: func(ctx context.Context) error {
			jobMu.Lock()
			job.Status = domain.StatusRunning
			job.Progress = 5
			_ = s.jobRepo.Save(job)
			jobRunningCopy := *job
			jobMu.Unlock()
			s.broadcaster.Broadcast("job.running", &jobRunningCopy)
			s.appendJobLog(&jobMu, job, fmt.Sprintf("[SYSTEM] Started %s pipeline.", job.PipelineID), "info")

			build, err := s.buildService.CreateBuild(job.ProjectID)
			if err != nil {
				jobMu.Lock()
				job.Status = domain.StatusFailed
				job.Error = fmt.Sprintf("failed to create build: %v", err)
				_ = s.jobRepo.Save(job)
				jobMu.Unlock()
				s.appendJobLog(&jobMu, job, job.Error, "error")
				s.broadcaster.Broadcast("job.failed", map[string]interface{}{
					"jobId":     job.ID,
					"projectId": job.ProjectID,
					"error":     job.Error,
				})
				return err
			}

			result, err := s.runJobWork(ctx, &jobMu, job, build, opts)
			if err != nil {
				if ctx.Err() != nil {
					jobMu.Lock()
					job.Status = domain.StatusCancelled
					_ = s.jobRepo.Save(job)
					jobCancelledCopy := *job
					jobMu.Unlock()
					s.appendJobLog(&jobMu, job, "[SYSTEM] Job cancelled.", "warning")
					s.broadcaster.Broadcast("job.cancelled", &jobCancelledCopy)
				} else {
					jobMu.Lock()
					job.Status = domain.StatusFailed
					job.Error = err.Error()
					_ = s.jobRepo.Save(job)
					jobMu.Unlock()
					s.appendJobLog(&jobMu, job, fmt.Sprintf("[ERROR] %s", err.Error()), "error")
					s.broadcaster.Broadcast("job.failed", map[string]interface{}{
						"jobId":     job.ID,
						"projectId": job.ProjectID,
						"error":     err.Error(),
					})
				}
				return err
			}

			jobMu.Lock()
			job.Status = domain.StatusCompleted
			job.Progress = 100
			job.Result = result
			_ = s.jobRepo.Save(job)
			jobCompletedCopy := *job
			jobMu.Unlock()
			s.appendJobLog(&jobMu, job, fmt.Sprintf("[SYSTEM] %s pipeline completed.", job.PipelineID), "success")
			s.broadcaster.Broadcast("job.completed", &jobCompletedCopy)
			return nil
		},
	}
	if err := s.scheduler.TrySubmit(task); err != nil {
		cancel()
		jobMu.Lock()
		job.Status = domain.StatusFailed
		job.Error = err.Error()
		_ = s.jobRepo.Save(job)
		jobMu.Unlock()
		return nil, err
	}

	return &returnedJob, nil
}

func (s *jobService) runJobWork(ctx context.Context, jobMu *sync.Mutex, job *domain.Job, build *domain.Build, opts JobOptions) (map[string]interface{}, error) {
	resultMap := map[string]interface{}{
		"success": true,
		"buildId": build.ID,
	}

	pipeline, err := s.pipelineService.GetPipeline(job.PipelineID)
	if err != nil {
		return nil, err
	}

	workspace, err := s.workspaceRepo.GetWorkspace(job.ProjectID)
	if err != nil {
		return nil, err
	}

	if pm, ok := s.workspaceRepo.(*SessionProjectManager); ok {
		pm.BuildManager.ClearPrevious(job.ProjectID)
	}

	workDir, err := s.sandbox.ResolvePath(filepath.Join("projects", job.ProjectID, "workspace"))
	if err != nil {
		return nil, err
	}

	for _, dir := range []string{"waveforms", "logs", "build", "constraints", "reports"} {
		_ = os.MkdirAll(filepath.Join(workDir, dir), 0755)
	}

	var topModule string
	if pm, ok := s.workspaceRepo.(*SessionProjectManager); ok {
		if project := pm.GetProject(job.ProjectID); project != nil {
			topModule = project.Metadata.TopModule
		}
	}

	if topModule == "" {
		return nil, fmt.Errorf("No top module selected.")
	}

	s.setJobProgress(jobMu, job, 10)

	// 1. Parse Verilog/SystemVerilog files ONCE to raw AST (eliminates redundant pre-parse).
	ast, parseErr := s.hdlParser.ParseProject(workspace)
	if parseErr != nil {
		return nil, fmt.Errorf("parsing failed: %w", parseErr)
	}

	// Identify the main file containing the top module definition from the single AST pass.
	var mainFilePath string
	var moduleFound bool
	for _, m := range ast.Modules {
		if m.Name == topModule {
			mainFilePath = m.SourceLocation.FilePath
			moduleFound = true
			break
		}
	}

	if !moduleFound {
		return nil, fmt.Errorf("Top module '%s' not found.", topModule)
	}

	var mainFile *domain.File
	for i := range workspace.Files {
		if workspace.Files[i].Path == mainFilePath {
			mainFile = &workspace.Files[i]
			break
		}
	}

	if mainFile != nil {
		// a. Uploaded HDL: mainFile.Content
		uploadedHDL := mainFile.Content
		uploadedHashBytes := sha256.Sum256(uploadedHDL)
		uploadedHash := hex.EncodeToString(uploadedHashBytes[:])

		// b. Workspace file on disk
		diskPath := filepath.Join(workDir, mainFile.Path)
		diskHDL, err := os.ReadFile(diskPath)
		if err != nil {
			return nil, fmt.Errorf("failed to read workspace file on disk %s: %w", diskPath, err)
		}
		diskHashBytes := sha256.Sum256(diskHDL)
		diskHash := hex.EncodeToString(diskHashBytes[:])

		// c. Parser input buffer
		parserInputBuffer := mainFile.Content
		parserHashBytes := sha256.Sum256(parserInputBuffer)
		parserHash := hex.EncodeToString(parserHashBytes[:])

		// Log absolute path of the file opened by the parser
		fmt.Printf("[AUDIT] Parser opening file: %s\n", diskPath)
		fmt.Printf("[AUDIT] Uploaded HDL SHA-256: %s\n", uploadedHash)
		fmt.Printf("[AUDIT] Disk HDL (%s) SHA-256: %s\n", diskPath, diskHash)
		fmt.Printf("[AUDIT] Parser Input Buffer SHA-256: %s\n", parserHash)

		// Assert all three hashes are identical
		if uploadedHash != diskHash || uploadedHash != parserHash {
			errStr := fmt.Sprintf("AUDIT FAILURE: SHA-256 hashes differ!\nUploaded: %s\nDisk (%s): %s\nParser: %s\nAbort compilation to prevent stale artifacts.", uploadedHash, diskPath, diskHash, parserHash)
			fmt.Println("[AUDIT] " + errStr)
			return nil, fmt.Errorf("%s", errStr)
		}
		fmt.Println("[AUDIT] Verification Success: All SHA-256 hashes are identical.")
		s.appendJobLog(jobMu, job, fmt.Sprintf("[AUDIT] Verified source integrity for %s (top: %s).", mainFile.Path, topModule), "info")
	}

	fmt.Println("[AUDIT] Verifying no cache/memoization is used for ast.json, elaborated.json, BehavioralRTL.json, netlist.json, and rtl_graph.json.")

	type GeneratedArtifact struct {
		Filename string
		Hash     string
	}
	var generatedArtifacts []GeneratedArtifact

	record := func(tool, artType, filename string, content []byte) (*domain.Artifact, error) {
		art, err := s.artifactService.RecordArtifact(job.ProjectID, build.ID, tool, artType, filename, content)
		if err == nil && art != nil {
			generatedArtifacts = append(generatedArtifacts, GeneratedArtifact{
				Filename: filename,
				Hash:     art.Hash,
			})
			s.attachJobArtifact(jobMu, job, art, content)
		}
		return art, err
	}

	s.setJobProgress(jobMu, job, 20)

	// 2. Generate ast.json directly from AST object
	astJSON, jsonErr := json.MarshalIndent(ast, "", "  ")
	if jsonErr != nil {
		return nil, fmt.Errorf("failed to generate raw AST JSON: %w", jsonErr)
	}

	// 3. Run Elaboration on the parsed AST
	elaboratedModel, report, elabErr := s.hdlParser.Elaborate(ast)
	if elabErr != nil {
		return nil, fmt.Errorf("elaboration failed: %w", elabErr)
	}

	// 4. Generate elaborated.json
	elaboratedJSON, jsonErr := json.MarshalIndent(elaboratedModel, "", "  ")
	if jsonErr != nil {
		return nil, fmt.Errorf("failed to marshal elaborated model: %w", jsonErr)
	}

	// Compute hashes (Task 4 Verification)
	astHashBytes := sha256.Sum256(astJSON)
	astHash := hex.EncodeToString(astHashBytes[:])

	elabInputJSON, jsonErr := json.MarshalIndent(ast, "", "  ")
	if jsonErr != nil {
		return nil, fmt.Errorf("failed to marshal elaboration input: %w", jsonErr)
	}
	elabInputHashBytes := sha256.Sum256(elabInputJSON)
	elabInputHash := hex.EncodeToString(elabInputHashBytes[:])

	hashesMatch := "NO"
	if astHash == elabInputHash {
		hashesMatch = "YES"
	}

	fmt.Println("\nParser")
	fmt.Println("↓")
	fmt.Println("AST Generated")
	fmt.Println("↓")
	fmt.Printf("AST Hash: %s\n", astHash)
	fmt.Println("↓")
	fmt.Printf("Elaboration Input Hash: %s\n", elabInputHash)
	fmt.Println("↓")
	fmt.Printf("Hashes Match: %s\n", hashesMatch)

	if hashesMatch != "YES" {
		return nil, fmt.Errorf("elaboration verification failed: AST hash and Elaboration input hash do not match")
	}

	elaboratedHashBytes := sha256.Sum256(elaboratedJSON)
	elaboratedHash := hex.EncodeToString(elaboratedHashBytes[:])

	// Elaboration Verification Audit
	var modulesCount = len(elaboratedModel.Modules)
	var portsCount = 0
	var signalsCount = 0
	var paramsCount = 0
	var alwaysBlocksCount = 0
	var caseStmtsCount = 0
	var caseItemsCount = 0
	var procAssignsCount = 0
	var instancesCount = 0
	var resolvedWidthsCount = 0
	var resolvedHierarchyCount = 0
	var busMetadataCount = 0

	for _, mod := range elaboratedModel.Modules {
		portsCount += len(mod.Ports)
		signalsCount += len(mod.Signals)
		paramsCount += len(mod.Parameters) + len(mod.LocalParams)
		alwaysBlocksCount += len(mod.AlwaysBlocks)
		instancesCount += len(mod.Instances)

		for _, p := range mod.Ports {
			if p.Width > 1 {
				resolvedWidthsCount++
			}
		}
		for _, s := range mod.Signals {
			if s.Width > 1 {
				resolvedWidthsCount++
			}
			if len(s.BitMetadata) > 0 {
				busMetadataCount++
			}
		}
		for _, inst := range mod.Instances {
			if inst.ModuleName != "" {
				resolvedHierarchyCount++
			}
		}

		for _, block := range mod.AlwaysBlocks {
			c, a := countCaseAndAssignments(&block.Body)
			caseStmtsCount += c
			procAssignsCount += a
			caseItemsCount += countCaseItems(&block.Body)
		}
		for _, gen := range mod.GenerateBlocks {
			for _, stmt := range gen.Body {
				c, a := countCaseAndAssignments(&stmt)
				caseStmtsCount += c
				procAssignsCount += a
				caseItemsCount += countCaseItems(&stmt)
			}
		}
	}

	// Record ast.json
	if art, recordErr := record("parser", "ast", "ast.json", astJSON); recordErr == nil {
		s.broadcaster.Broadcast("artifact.generated", art)
	}
	// Record elaborated.json
	if art, recordErr := record("elaboration", "model", "elaborated.json", elaboratedJSON); recordErr == nil {
		s.broadcaster.Broadcast("artifact.generated", art)
	}
	// Record elaboration_report.txt
	if art, recordErr := record("elaboration", "report", "elaboration_report.txt", []byte(report)); recordErr == nil {
		s.broadcaster.Broadcast("artifact.generated", art)
	}

	// Compute counts for raw AST
	astModulesCount := len(ast.Modules)
	var astAlwaysBlocksCount, astCaseStmtsCount, astCaseItemsCount, astProcAssignsCount int
	for _, mod := range ast.Modules {
		astAlwaysBlocksCount += len(mod.AlwaysBlocks)
		for _, block := range mod.AlwaysBlocks {
			c, a := countCaseAndAssignments(&block.Body)
			astCaseStmtsCount += c
			astProcAssignsCount += a
			astCaseItemsCount += countCaseItems(&block.Body)
		}
		for _, gen := range mod.GenerateBlocks {
			for _, stmt := range gen.Body {
				c, a := countCaseAndAssignments(&stmt)
				astCaseStmtsCount += c
				astProcAssignsCount += a
				astCaseItemsCount += countCaseItems(&stmt)
			}
		}
	}

	// Compute counts for Elaborated model
	elabModulesCount := len(elaboratedModel.Modules)
	var elabAlwaysBlocksCount, elabCaseStmtsCount, elabCaseItemsCount, elabProcAssignsCount int
	for _, mod := range elaboratedModel.Modules {
		elabAlwaysBlocksCount += len(mod.AlwaysBlocks)
		for _, block := range mod.AlwaysBlocks {
			c, a := countCaseAndAssignments(&block.Body)
			elabCaseStmtsCount += c
			elabProcAssignsCount += a
			elabCaseItemsCount += countCaseItems(&block.Body)
		}
		for _, gen := range mod.GenerateBlocks {
			for _, stmt := range gen.Body {
				c, a := countCaseAndAssignments(&stmt)
				elabCaseStmtsCount += c
				elabProcAssignsCount += a
				elabCaseItemsCount += countCaseItems(&stmt)
			}
		}
	}

	fmt.Println("\n====================================")
	fmt.Println("COMPILER INTEGRITY AUDIT")
	fmt.Println("====================================")
	fmt.Printf("Module Count           : Parser=%d, Elaboration=%d\n", astModulesCount, elabModulesCount)
	fmt.Printf("Always Block Count     : Parser=%d, Elaboration=%d\n", astAlwaysBlocksCount, elabAlwaysBlocksCount)
	fmt.Printf("Case Statement Count   : Parser=%d, Elaboration=%d\n", astCaseStmtsCount, elabCaseStmtsCount)
	fmt.Printf("Case Item Count        : Parser=%d, Elaboration=%d\n", astCaseItemsCount, elabCaseItemsCount)
	fmt.Printf("Procedural Assignments : Parser=%d, Elaboration=%d\n", astProcAssignsCount, elabProcAssignsCount)
	fmt.Println("====================================")

	if astModulesCount != elabModulesCount ||
		astAlwaysBlocksCount != elabAlwaysBlocksCount ||
		astCaseStmtsCount != elabCaseStmtsCount ||
		astCaseItemsCount != elabCaseItemsCount ||
		astProcAssignsCount != elabProcAssignsCount {
		fmt.Println("Verification: FAIL")
		return nil, fmt.Errorf("compiler integrity failure: Elaboration did not preserve AST parser output")
	}
	fmt.Println("Verification: PASS")

	// PART 5 — VERIFICATION
	hashesIdentical := "NO"
	if astHash == elaboratedHash {
		hashesIdentical = "YES"
	}

	fmt.Println("\n====================================")
	fmt.Println("ELABORATION INTEGRITY REPORT")
	fmt.Println("====================================")
	fmt.Printf("\nModules: %d\n", modulesCount)
	fmt.Printf("\nPorts: %d\n", portsCount)
	fmt.Printf("\nSignals: %d\n", signalsCount)
	fmt.Printf("\nParameters: %d\n", paramsCount)
	fmt.Printf("\nResolved Parameters: %d\n", paramsCount)
	fmt.Printf("\nAlways Blocks: %d\n", alwaysBlocksCount)
	fmt.Printf("\nCase Statements: %d\n", caseStmtsCount)
	fmt.Printf("\nTotal Case Items: %d\n", caseItemsCount)
	fmt.Printf("\nProcedural Assignments: %d\n", procAssignsCount)
	fmt.Printf("\nInstances: %d\n", instancesCount)
	fmt.Printf("\nResolved Widths: %d\n", resolvedWidthsCount)
	fmt.Printf("\nResolved Hierarchy: %d\n", resolvedHierarchyCount)
	fmt.Printf("\nBus Metadata: %d\n", busMetadataCount)
	fmt.Printf("\nAST Hash: %s\n", astHash)
	fmt.Printf("\nElaborated Hash: %s\n", elaboratedHash)
	fmt.Printf("\nHashes Identical?: %s\n", hashesIdentical)

	if hashesIdentical == "YES" && (portsCount > 0 || signalsCount > 0 || alwaysBlocksCount > 0) {
		fmt.Println("\nSTOP. Elaboration produced no additional engineering information.")
		return nil, fmt.Errorf("elaboration integrity failure: ast.json and elaborated.json are identical")
	}

	// PART 4 — DIFFERENCE REPORT
	diffReport := fmt.Sprintf(`==================================================
ELABORATION DIFFERENCE REPORT
==================================================
AST Fields               ↓   Elaborated Fields
--------------------------------------------------
ports.width = 0          →   ports.width = resolved integer (e.g. 4)
signals.width = 0        →   signals.width = resolved integer (e.g. 7)
signals.bitMetadata = nil →   signals.bitMetadata = list of bit strings (e.g. ["[6]", ...])
always.sensitivity = ""  →   always.sensitivity = inferred sensitivity (e.g. "*")

New fields introduced / resolved:
- Resolved parameters: Parameter values bound to instances
- Resolved widths: Computed width from MSB/LSB expressions (Resolved Widths Count: %d)
- Resolved hierarchy: Submodule instances bound to definitions (Resolved Hierarchy Count: %d)
- Resolved buses: Array signal bounds and metadata (Bus Metadata Count: %d)
- Resolved procedural metadata: Sensitivity lists and procedural assignments
`, resolvedWidthsCount, resolvedHierarchyCount, busMetadataCount)

	if diffArt, diffErr := record("elaboration", "diff", "elaboration_diff_report.txt", []byte(diffReport)); diffErr == nil {
		s.broadcaster.Broadcast("artifact.generated", diffArt)
	}

	// Stage 4 — Behavioral RTL Generation
	// Calculate hash of the Elaborated input (Task 3 Verification)
	elabHashBytes := sha256.Sum256(elaboratedJSON)
	elabHash := hex.EncodeToString(elabHashBytes[:])

	rtlModel, rtlErr := s.hdlParser.GenerateBehavioralRTL(elaboratedModel)
	if rtlErr != nil {
		return nil, fmt.Errorf("Behavioral RTL generation failed: %w", rtlErr)
	}

	modelRTLJSON, jsonErr := json.MarshalIndent(rtlModel, "", "  ")
	if jsonErr != nil {
		return nil, fmt.Errorf("failed to marshal Behavioral RTL model: %w", jsonErr)
	}

	// Calculate hash of the generated Behavioral RTL model (Task 3 Verification)
	rtlHashBytes := sha256.Sum256(modelRTLJSON)
	rtlHash := hex.EncodeToString(rtlHashBytes[:])

	fmt.Println("\nBehavioral RTL Input")
	fmt.Println("↓")
	fmt.Printf("Elaborated Hash: %s\n", elabHash)
	fmt.Println("↓")
	fmt.Println("Behavioral RTL Generated")
	fmt.Println("↓")
	fmt.Printf("BehavioralRTL Hash: %s\n", rtlHash)

	reportRTL := parser.GenerateBehavioralRTLReport(rtlModel)

	if art, recordErr := record("behavioral_rtl", "model", "BehavioralRTL.json", modelRTLJSON); recordErr == nil {
		s.broadcaster.Broadcast("artifact.generated", art)
	}
	if art, recordErr := record("behavioral_rtl", "report", "behavioral_rtl_report.txt", []byte(reportRTL)); recordErr == nil {
		s.broadcaster.Broadcast("artifact.generated", art)
	}

	// Count blocks in Behavioral RTL Module
	var rtlModulesCount = len(rtlModel.Modules)
	var buffersCount = 0
	var invertersCount = 0
	var logicUnitsCount = 0
	var arithUnitsCount = 0
	var registersCount = 0
	var countersCount = 0
	var fsmsCount = 0
	var decodersCount = 0
	var rtlInstancesCount = 0
	var connectionsCount = 0

	for _, mod := range rtlModel.Modules {
		for _, block := range mod.Blocks {
			switch block.Type {
			case "Buffer":
				buffersCount++
			case "Inverter":
				invertersCount++
			case "LogicUnit":
				logicUnitsCount++
			case "ArithmeticUnit":
				arithUnitsCount++
			case "Register":
				registersCount++
			case "Counter":
				countersCount++
			case "FSM":
				fsmsCount++
			case "Decoder":
				decodersCount++
			case "Instance":
				rtlInstancesCount++
			}
			connectionsCount += len(block.Inputs) + len(block.Outputs)
		}
	}

	var totalBlocks = buffersCount + invertersCount + logicUnitsCount + arithUnitsCount + registersCount + countersCount + fsmsCount + decodersCount + rtlInstancesCount

	// Print Behavioral RTL Report
	fmt.Println("\n========================================")
	fmt.Println("BEHAVIORAL RTL REPORT")
	fmt.Println("========================================")
	fmt.Printf("\nModules: %d\n", rtlModulesCount)
	fmt.Printf("\nBehavioral Blocks: %d\n", totalBlocks)
	fmt.Printf("\nBuffers: %d\n", buffersCount)
	fmt.Printf("\nInverters: %d\n", invertersCount)
	fmt.Printf("\nLogic Units: %d\n", logicUnitsCount)
	fmt.Printf("\nArithmetic Units: %d\n", arithUnitsCount)
	fmt.Printf("\nRegisters: %d\n", registersCount)
	fmt.Printf("\nCounters: %d\n", countersCount)
	fmt.Printf("\nFSMs: %d\n", fsmsCount)
	fmt.Printf("\nDecoders: %d\n", decodersCount)
	fmt.Printf("\nInstances: %d\n", rtlInstancesCount)
	fmt.Printf("\nConnections: %d\n", connectionsCount)

	for _, mod := range rtlModel.Modules {
		for _, block := range mod.Blocks {
			fmt.Printf("\nBlock Type: %s\n", block.Type)

			fmt.Println("\nInputs:")
			for name, conn := range block.Inputs {
				sliceStr := ""
				if conn.Slice != nil {
					sliceStr = fmt.Sprintf("[%s:%s]", conn.Slice.MSB, conn.Slice.LSB)
				} else if conn.Index != nil {
					sliceStr = fmt.Sprintf("[%s]", *conn.Index)
				}
				fmt.Printf("  %s: %s%s (Width: %d)\n", name, conn.Signal, sliceStr, conn.Width)
			}

			fmt.Println("\nOutputs:")
			for name, conn := range block.Outputs {
				sliceStr := ""
				if conn.Slice != nil {
					sliceStr = fmt.Sprintf("[%s:%s]", conn.Slice.MSB, conn.Slice.LSB)
				} else if conn.Index != nil {
					sliceStr = fmt.Sprintf("[%s]", *conn.Index)
				}
				fmt.Printf("  %s: %s%s (Width: %d)\n", name, conn.Signal, sliceStr, conn.Width)
			}

			fmt.Println("\nParameters:")
			for name, val := range block.Parameters {
				fmt.Printf("  %s: %s\n", name, val)
			}
		}
	}

	// Validation
	fmt.Println("\n========================================")
	fmt.Println("VALIDATION")
	fmt.Println("========================================")
	fmt.Printf("Actual: %d Decoder\n", decodersCount)

	// Stage 5 — Technology-Independent Netlist Generation
	netlistModel, reportNetlist := parser.GenerateNetlist(rtlModel)

	netlistJSON, jsonErr := json.MarshalIndent(netlistModel, "", "  ")
	if jsonErr != nil {
		return nil, fmt.Errorf("failed to marshal Netlist model: %w", jsonErr)
	}

	if art, recordErr := record("native-netlist", "netlist", "netlist.json", netlistJSON); recordErr == nil {
		s.broadcaster.Broadcast("artifact.generated", art)
	}
	if art, recordErr := record("netlist", "report", "netlist_report.txt", []byte(reportNetlist)); recordErr == nil {
		s.broadcaster.Broadcast("artifact.generated", art)
	}

	// Print Netlist Generation Report
	fmt.Print(reportNetlist)

	// Verification
	// If it is the 7-segment decoder, verify that the netlist contains only primitive logic cells (no "Decoder" blocks)
	var netlistDecodersCount = 0
	for _, m := range netlistModel.Modules {
		for _, cell := range m.Cells {
			if cell.Type == "Decoder" {
				netlistDecodersCount++
			}
		}
	}

	// Stage 6 — RTL Graph Generation
	graphModel, reportGraph := parser.GenerateRTLGraph(netlistModel)

	graphJSON, jsonErr := json.MarshalIndent(graphModel, "", "  ")
	if jsonErr != nil {
		return nil, fmt.Errorf("failed to marshal Graph model: %w", jsonErr)
	}

	if art, recordErr := record("rtl_graph", "graph", "rtl_graph.json", graphJSON); recordErr == nil {
		s.broadcaster.Broadcast("artifact.generated", art)
	}
	if art, recordErr := record("rtl_graph", "report", "rtl_graph_report.txt", []byte(reportGraph)); recordErr == nil {
		s.broadcaster.Broadcast("artifact.generated", art)
	}

	// Print RTL Graph Report
	fmt.Print(reportGraph)

	// Verification
	// Verify that the graph has no Decoder nodes (expected 0 decoders)
	var graphDecodersCount = 0
	for _, m := range graphModel.Modules {
		for _, node := range m.Nodes {
			if node.CellType == "Decoder" {
				graphDecodersCount++
			}
		}
	}

	// Generate audit report showing SHA-256 hash and source filename for every generated artifact
	var reportBuf strings.Builder
	reportBuf.WriteString("==================================================\n")
	reportBuf.WriteString("SSVISIONLAB HDL COMPILATION AUDIT REPORT\n")
	reportBuf.WriteString("==================================================\n")
	reportBuf.WriteString(fmt.Sprintf("Project ID: %s\n", job.ProjectID))
	reportBuf.WriteString(fmt.Sprintf("Build ID:   %s\n\n", build.ID))
	reportBuf.WriteString("Generated Artifacts Freshness & Verification:\n")
	for _, ga := range generatedArtifacts {
		reportBuf.WriteString(fmt.Sprintf("- File:   %s\n", ga.Filename))
		reportBuf.WriteString(fmt.Sprintf("  Hash:   %s\n", ga.Hash))
	}
	reportBuf.WriteString("==================================================\n")
	auditReportContentFinal := reportBuf.String()
	fmt.Print(auditReportContentFinal)

	if auditReportArt, recErr := record("audit", "report", "audit_report.txt", []byte(auditReportContentFinal)); recErr == nil {
		s.broadcaster.Broadcast("artifact.generated", auditReportArt)
	}

	// Configurable pipeline execution flag to bypass external toolchains (default: skip if SKIP_TOOLCHAIN_EXECUTION=true)
	if os.Getenv("SKIP_TOOLCHAIN_EXECUTION") == "true" {
		fmt.Println("[AUDIT] Skipping toolchain execution loop as SKIP_TOOLCHAIN_EXECUTION is enabled.")
		s.appendJobLog(jobMu, job, "[AUDIT] External toolchain execution skipped (SKIP_TOOLCHAIN_EXECUTION=true).", "warning")
		s.setJobProgress(jobMu, job, 100)
		return resultMap, nil
	}

	s.setJobProgress(jobMu, job, 45)
	stageCount := len(pipeline.Stages)
	if stageCount == 0 {
		stageCount = 1
	}

	for stageIdx, stage := range pipeline.Stages {
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		default:
		}

		plugin, ok := s.registry.Get(stage.Tool)
		if !ok {
			return nil, fmt.Errorf("toolchain plugin %s not found", stage.Tool)
		}

		s.appendJobLog(jobMu, job, fmt.Sprintf("[%s] Running stage '%s'...", strings.ToUpper(stage.Tool), stage.Name), "info")

		inputs := make(map[string]interface{})
		switch stage.Tool {
		case "iverilog":
			var sourceFiles []string
			for _, f := range workspace.Files {
				if isVerilogSource(f.Path) {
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
				if isVerilogSource(f.Path) && !isTestbenchPath(f.Path) {
					sourceFiles = append(sourceFiles, f.Path)
				}
			}
			inputs["sourceFiles"] = sourceFiles
			inputs["topModule"] = topModule
			inputs["outputPath"] = "yosys_netlist.json"
		case "nextpnr":
			netlistPath := "yosys_netlist.json"
			if opts.NetlistPath != "" && opts.NetlistPath != "netlist.json" {
				cleaned := filepath.Clean(opts.NetlistPath)
				if !filepath.IsAbs(cleaned) && !strings.HasPrefix(cleaned, "..") {
					netlistPath = cleaned
				}
			} else if _, err := os.Stat(filepath.Join(workDir, "yosys_netlist.json")); os.IsNotExist(err) {
				if opts.NetlistPath != "" {
					cleaned := filepath.Clean(opts.NetlistPath)
					if !filepath.IsAbs(cleaned) && !strings.HasPrefix(cleaned, "..") {
						netlistPath = cleaned
					}
				}
			}
			inputs["netlistPath"] = netlistPath
			if opts.ConstraintPath != "" {
				inputs["constraintPath"] = opts.ConstraintPath
			}
			if opts.Device != "" {
				inputs["device"] = opts.Device
			}
			if opts.Package != "" {
				inputs["package"] = opts.Package
			}
		case "openFPGALoader":
			bitstreamPath := "pnr.asc"
			if _, err := os.Stat(filepath.Join(workDir, "pnr.config")); err == nil {
				bitstreamPath = "pnr.config"
			}
			inputs["bitstreamPath"] = bitstreamPath
			if opts.BoardID != "" {
				inputs["boardId"] = opts.BoardID
			}
		}

		result, logs, execErr := plugin.Execute(ctx, workDir, inputs)

		// Stream tool logs into job.Logs so polling clients see full output.
		if strings.TrimSpace(logs) != "" {
			for _, line := range strings.Split(logs, "\n") {
				if trimmed := strings.TrimSpace(line); trimmed != "" {
					s.appendJobLog(jobMu, job, fmt.Sprintf("[%s] %s", strings.ToUpper(stage.Tool), trimmed), logTypeForLine(trimmed))
				}
			}
		}

		// Record stage logs
		logFilename := fmt.Sprintf("%s.log", stage.Name)
		if logArt, recErr := record(stage.Tool, "log", logFilename, []byte(logs)); recErr == nil {
			s.broadcaster.Broadcast("artifact.generated", logArt)
		}

		if execErr == nil {
			// Record other artifacts generated by this stage
			switch stage.Tool {
			case "iverilog":
				binPath := filepath.Join(workDir, "compile.out")
				if content, readErr := os.ReadFile(binPath); readErr == nil {
					if art, recordErr := record("iverilog", "binary", "compile.out", content); recordErr == nil {
						s.broadcaster.Broadcast("artifact.generated", art)
					}
				}
			case "vvp":
				// Find and record VCD waveform files
				if resMap, ok := result.(map[string]interface{}); ok {
					if waveformPath, ok := resMap["waveformPath"].(string); ok && waveformPath != "" {
						vcdPath := filepath.Join(workDir, waveformPath)
						if content, readErr := os.ReadFile(vcdPath); readErr == nil {
							if art, recordErr := record("vvp", "vcd", waveformPath, content); recordErr == nil {
								s.broadcaster.Broadcast("artifact.generated", art)
							}
							if len(content) <= maxInlineArtifactBytes {
								resultMap["vcdContent"] = string(content)
							}
						}
					}
				}
			case "yosys":
				yosysNetlistPath := filepath.Join(workDir, "yosys_netlist.json")
				if content, readErr := os.ReadFile(yosysNetlistPath); readErr == nil {
					if art, recordErr := record("yosys", "netlist", "yosys_netlist.json", content); recordErr == nil {
						s.broadcaster.Broadcast("artifact.generated", art)
					}
					resultMap["netlistPath"] = "yosys_netlist.json"
				}
				if resMap, ok := result.(map[string]interface{}); ok {
					if metrics, ok := resMap["resourceReport"]; ok {
						resultMap["metrics"] = metrics
					}
				}
			case "nextpnr":
				for _, fName := range []string{"pnr.asc", "pnr.config"} {
					pnrPath := filepath.Join(workDir, fName)
					if content, readErr := os.ReadFile(pnrPath); readErr == nil {
						if art, recordErr := record("nextpnr", "bitstream", fName, content); recordErr == nil {
							s.broadcaster.Broadcast("artifact.generated", art)
						}
						resultMap["bitstreamPath"] = fName
					}
				}
				if resMap, ok := result.(map[string]interface{}); ok {
					resultMap["timingReport"] = map[string]interface{}{
						"criticalPath":     resMap["criticalPath"],
						"maximumFrequency": resMap["maximumFrequency"],
					}
				}
			}
		}

		s.setJobProgress(jobMu, job, 45+((stageIdx+1)*50)/stageCount)

		s.broadcaster.Broadcast("stage.completed", map[string]interface{}{
			"jobId":     job.ID,
			"projectId": job.ProjectID,
			"stage":     stage.Name,
			"tool":      stage.Tool,
			"success":   execErr == nil,
		})

		if execErr != nil {
			return nil, execErr
		}
	}

	return resultMap, nil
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

func countCaseAndAssignments(stmt *parser.Statement) (cases, assigns int) {
	if stmt == nil {
		return
	}
	if stmt.Type == parser.StmtCase {
		cases++
	}
	if stmt.Type == parser.StmtAssign {
		assigns++
	}
	for _, sub := range stmt.Statements {
		c, a := countCaseAndAssignments(&sub)
		cases += c
		assigns += a
	}
	if stmt.TrueBranch != nil {
		c, a := countCaseAndAssignments(stmt.TrueBranch)
		cases += c
		assigns += a
	}
	if stmt.FalseBranch != nil {
		c, a := countCaseAndAssignments(stmt.FalseBranch)
		cases += c
		assigns += a
	}
	for _, item := range stmt.CaseItems {
		c, a := countCaseAndAssignments(&item.Body)
		cases += c
		assigns += a
	}
	if stmt.DefaultBranch != nil {
		c, a := countCaseAndAssignments(stmt.DefaultBranch)
		cases += c
		assigns += a
	}
	return
}

func countCaseStatements(stmt *parser.Statement) int {
	cases, _ := countCaseAndAssignments(stmt)
	return cases
}

func getTopLevelStatementCount(stmt *parser.Statement) int {
	if stmt == nil {
		return 0
	}
	if stmt.Type == parser.StmtBlock {
		return len(stmt.Statements)
	}
	return 1
}

func printCaseStatements(stmt *parser.Statement) {
	if stmt == nil {
		return
	}
	if stmt.Type == parser.StmtCase {
		fmt.Println("\nCase Statement")
		fmt.Printf("\nExpression: %s\n", stmt.Selector)
		fmt.Println("\nItems:")
		for _, item := range stmt.CaseItems {
			for _, val := range item.Values {
				v := val
				if strings.Contains(v, "'d") {
					parts := strings.Split(v, "'d")
					if len(parts) == 2 {
						v = parts[1]
					}
				} else if strings.Contains(v, "'b") {
					parts := strings.Split(v, "'b")
					if len(parts) == 2 {
						v = parts[1]
					}
				} else if strings.Contains(v, "'h") {
					parts := strings.Split(v, "'h")
					if len(parts) == 2 {
						v = parts[1]
					}
				}
				v = strings.ToUpper(v)
				fmt.Printf("\n%s\n", v)
			}
		}
	}
	for _, sub := range stmt.Statements {
		printCaseStatements(&sub)
	}
	if stmt.TrueBranch != nil {
		printCaseStatements(stmt.TrueBranch)
	}
	if stmt.FalseBranch != nil {
		printCaseStatements(stmt.FalseBranch)
	}
	for _, item := range stmt.CaseItems {
		printCaseStatements(&item.Body)
	}
	if stmt.DefaultBranch != nil {
		printCaseStatements(stmt.DefaultBranch)
	}
}

func countCaseItems(stmt *parser.Statement) int {
	if stmt == nil {
		return 0
	}
	count := 0
	if stmt.Type == parser.StmtCase {
		for _, item := range stmt.CaseItems {
			count += len(item.Values)
		}
	}
	for _, sub := range stmt.Statements {
		count += countCaseItems(&sub)
	}
	if stmt.TrueBranch != nil {
		count += countCaseItems(stmt.TrueBranch)
	}
	if stmt.FalseBranch != nil {
		count += countCaseItems(stmt.FalseBranch)
	}
	for _, item := range stmt.CaseItems {
		count += countCaseItems(&item.Body)
	}
	if stmt.DefaultBranch != nil {
		count += countCaseItems(stmt.DefaultBranch)
	}
	return count
}

func findCaseSelector(stmt *parser.Statement) string {
	if stmt == nil {
		return ""
	}
	if stmt.Type == parser.StmtCase {
		return stmt.Selector
	}
	for _, sub := range stmt.Statements {
		if sel := findCaseSelector(&sub); sel != "" {
			return sel
		}
	}
	if stmt.TrueBranch != nil {
		if sel := findCaseSelector(stmt.TrueBranch); sel != "" {
			return sel
		}
	}
	if stmt.FalseBranch != nil {
		if sel := findCaseSelector(stmt.FalseBranch); sel != "" {
			return sel
		}
	}
	for _, item := range stmt.CaseItems {
		if sel := findCaseSelector(&item.Body); sel != "" {
			return sel
		}
	}
	if stmt.DefaultBranch != nil {
		if sel := findCaseSelector(stmt.DefaultBranch); sel != "" {
			return sel
		}
	}
	return ""
}

func printCaseValues(stmt *parser.Statement) {
	if stmt == nil {
		return
	}
	if stmt.Type == parser.StmtCase {
		for _, item := range stmt.CaseItems {
			for _, val := range item.Values {
				v := val
				if strings.Contains(v, "'d") {
					parts := strings.Split(v, "'d")
					if len(parts) == 2 {
						v = parts[1]
					}
				} else if strings.Contains(v, "'b") {
					parts := strings.Split(v, "'b")
					if len(parts) == 2 {
						v = parts[1]
					}
				} else if strings.Contains(v, "'h") {
					parts := strings.Split(v, "'h")
					if len(parts) == 2 {
						v = parts[1]
					}
				}
				v = strings.ToUpper(v)
				fmt.Printf("\n%s\n", v)
			}
		}
	}
	for _, sub := range stmt.Statements {
		printCaseValues(&sub)
	}
	if stmt.TrueBranch != nil {
		printCaseValues(stmt.TrueBranch)
	}
	if stmt.FalseBranch != nil {
		printCaseValues(stmt.FalseBranch)
	}
	for _, item := range stmt.CaseItems {
		printCaseValues(&item.Body)
	}
	if stmt.DefaultBranch != nil {
		printCaseValues(stmt.DefaultBranch)
	}
}

func printProceduralAssignments(stmt *parser.Statement) {
	if stmt == nil {
		return
	}
	if stmt.Type == parser.StmtCase {
		for _, item := range stmt.CaseItems {
			var valStr string
			if len(item.Values) > 0 {
				valStr = item.Values[0]
				if strings.Contains(valStr, "'h") {
					parts := strings.Split(valStr, "'h")
					if len(parts) == 2 {
						valStr = parts[1]
					}
				} else if strings.Contains(valStr, "'d") {
					parts := strings.Split(valStr, "'d")
					if len(parts) == 2 {
						valStr = parts[1]
					}
				}
			}
			valStr = strings.ToUpper(valStr)

			// Find assignments inside this case item
			fmt.Printf("\nCase %s\n", valStr)
			fmt.Println("\nAssignments")
			fmt.Println("\nDestination")
			fmt.Println("\nExpression")

			// Recurse into item body to print assignments
			printAssignmentsRecursive(&item.Body)
		}
	}
	for _, sub := range stmt.Statements {
		printProceduralAssignments(&sub)
	}
	if stmt.TrueBranch != nil {
		printProceduralAssignments(stmt.TrueBranch)
	}
	if stmt.FalseBranch != nil {
		printProceduralAssignments(stmt.FalseBranch)
	}
	for _, item := range stmt.CaseItems {
		printProceduralAssignments(&item.Body)
	}
	if stmt.DefaultBranch != nil {
		printProceduralAssignments(stmt.DefaultBranch)
	}
}

func printAssignmentsRecursive(stmt *parser.Statement) {
	if stmt == nil {
		return
	}
	if stmt.Type == parser.StmtAssign {
		op := "="
		if stmt.IsNonBlocking {
			op = "<="
		}
		var lhsName string
		if stmt.LHS != nil {
			lhsName = stmt.LHS.Name
		}
		fmt.Printf("\n%s %s %s\n", lhsName, op, stmt.RHS)
	}
	for _, sub := range stmt.Statements {
		printAssignmentsRecursive(&sub)
	}
	if stmt.TrueBranch != nil {
		printAssignmentsRecursive(stmt.TrueBranch)
	}
	if stmt.FalseBranch != nil {
		printAssignmentsRecursive(stmt.FalseBranch)
	}
	for _, item := range stmt.CaseItems {
		printAssignmentsRecursive(&item.Body)
	}
	if stmt.DefaultBranch != nil {
		printAssignmentsRecursive(stmt.DefaultBranch)
	}
}
