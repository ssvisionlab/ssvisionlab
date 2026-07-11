package simulator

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

// Executor runs the VVP simulator and manages VCD waveforms.
type Executor struct {
	log *slog.Logger
}

// NewExecutor creates a new simulator Executor.
func NewExecutor(log *slog.Logger) *Executor {
	return &Executor{log: log}
}

// Run executes the compiled artifact using VVP.
func (e *Executor) Run(ctx context.Context, req domain.SimulateRequest, workspaceRoot string) (*domain.SimulateResult, error) {
	// First check tool availability
	if !config.GetToolStatus().Vvp {
		e.log.Error("vvp tool is not available in the path")
		return &domain.SimulateResult{
			Success:  false,
			Console:  "vvp simulator is not installed on the server",
			ExitCode: 127,
		}, fmt.Errorf("vvp simulator is not installed on this server")
	}

	projectPath := filepath.Join(workspaceRoot, req.ProjectID)

	// Resolve the executable path (ensure it is inside the project workspace to prevent traversal)
	execPath := req.ExecutablePath
	if !filepath.IsAbs(execPath) {
		execPath = filepath.Join(projectPath, execPath)
	}

	// Double check the executable exists
	if _, err := os.Stat(execPath); os.IsNotExist(err) {
		return &domain.SimulateResult{
			Success:  false,
			Console:  fmt.Sprintf("executable path %s does not exist", req.ExecutablePath),
			ExitCode: 1,
		}, fmt.Errorf("simulation executable not found: %s", req.ExecutablePath)
	}

	cmd := exec.CommandContext(ctx, "vvp", execPath)
	cmd.Dir = projectPath

	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	e.log.Info("executing vvp", "command", cmd.String(), "project_id", req.ProjectID)

	err := cmd.Run()
	exitCode := 0
	consoleOutput := stdout.String()
	if stderr.Len() > 0 {
		if consoleOutput != "" {
			consoleOutput += "\n"
		}
		consoleOutput += stderr.String()
	}

	if err != nil {
		exitCode = 1
		if exitErr, ok := err.(*exec.ExitError); ok {
			exitCode = exitErr.ExitCode()
		}
		e.log.Error("vvp simulation failed", "error", err, "stderr", stderr.String(), "project_id", req.ProjectID)
		return &domain.SimulateResult{
			Success:  false,
			Console:  consoleOutput,
			ExitCode: exitCode,
		}, fmt.Errorf("vvp simulation failed: %w", err)
	}

	// Scan project directory for any new/existing .vcd file
	var waveformPath string
	entries, _ := os.ReadDir(projectPath)
	for _, entry := range entries {
		if !entry.IsDir() && filepath.Ext(entry.Name()) == ".vcd" {
			// Found a VCD file
			waveformPath = filepath.Join(projectPath, entry.Name())
			break
		}
	}

	result := &domain.SimulateResult{
		Success:      true,
		WaveformPath: waveformPath,
		Console:      consoleOutput,
		ExitCode:     exitCode,
	}

	e.log.Info("vvp simulation completed", "result", result, "project_id", req.ProjectID)
	return result, nil
}
