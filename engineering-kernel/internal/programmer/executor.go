package programmer

import (
	"bytes"
	"context"
	"fmt"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"

	"ssvisionlab/engineering-kernel/internal/config"
	"ssvisionlab/engineering-kernel/internal/domain"
)

// Executor runs the openFPGALoader tool when available.
type Executor struct {
	log *slog.Logger
}

// NewExecutor creates a new programmer Executor.
func NewExecutor(log *slog.Logger) *Executor {
	return &Executor{log: log}
}

// Run flashes a bitstream using openFPGALoader.
func (e *Executor) Run(ctx context.Context, projectID string, bitstreamPath string, workspaceRoot string) (*domain.ProgramResult, error) {
	// First check tool availability
	if !config.GetToolStatus().OpenFPGALoader {
		e.log.Error("openFPGALoader tool is not available in the path")
		return &domain.ProgramResult{
			Success:  false,
			Log:      "openFPGALoader programming tool is not installed on the server",
			ExitCode: 127,
		}, fmt.Errorf("openFPGALoader tool is not installed on this server")
	}

	projectPath := filepath.Join(workspaceRoot, projectID)

	// Resolve absolute bitstream path
	absBitstreamPath := bitstreamPath
	if !filepath.IsAbs(absBitstreamPath) {
		absBitstreamPath = filepath.Join(projectPath, bitstreamPath)
	}

	if _, err := os.Stat(absBitstreamPath); os.IsNotExist(err) {
		return &domain.ProgramResult{
			Success:  false,
			Log:      fmt.Sprintf("bitstream file not found: %s", bitstreamPath),
			ExitCode: 1,
		}, fmt.Errorf("bitstream file not found: %s", bitstreamPath)
	}

	// We run openFPGALoader. It will auto-detect cable and chip in most settings,
	// or we can fallback to Arty if auto-detect fails, or just execute directly.
	cmd := exec.CommandContext(ctx, "openFPGALoader", absBitstreamPath)
	cmd.Dir = projectPath

	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	e.log.Info("executing openFPGALoader", "command", cmd.String(), "project_id", projectID)

	err := cmd.Run()
	exitCode := 0
	logOutput := stdout.String()
	if stderr.Len() > 0 {
		if logOutput != "" {
			logOutput += "\n"
		}
		logOutput += stderr.String()
	}

	if err != nil {
		exitCode = 1
		if exitErr, ok := err.(*exec.ExitError); ok {
			exitCode = exitErr.ExitCode()
		}
		e.log.Error("openFPGALoader execution failed", "error", err, "stderr", stderr.String(), "project_id", projectID)
		return &domain.ProgramResult{
			Success:  false,
			Log:      logOutput,
			ExitCode: exitCode,
		}, fmt.Errorf("openFPGALoader failed: %w", err)
	}

	result := &domain.ProgramResult{
		Success:  true,
		Log:      logOutput,
		ExitCode: exitCode,
	}

	e.log.Info("openFPGALoader execution completed", "result", result, "project_id", projectID)
	return result, nil
}
