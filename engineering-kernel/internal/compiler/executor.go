package compiler

import (
	"bytes"
	"context"
	"fmt"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	"ssvisionlab/engineering-kernel/internal/config"
	"ssvisionlab/engineering-kernel/internal/domain"
)

// Executor handles the compilation of Verilog files using iverilog.
type Executor struct {
	log *slog.Logger
}

// NewExecutor creates a new compiler Executor.
func NewExecutor(log *slog.Logger) *Executor {
	return &Executor{log: log}
}

// Run executes the compilation process.
func (e *Executor) Run(ctx context.Context, projectID string, files []domain.File, workspaceRoot string) (*domain.CompileResult, error) {
	// First check tool availability
	if !config.GetToolStatus().Iverilog {
		e.log.Error("iverilog tool is not available in the path")
		return &domain.CompileResult{
			Success:  false,
			Errors:   []string{"iverilog is not installed on the server"},
			ExitCode: 127,
		}, fmt.Errorf("iverilog tool is not installed on this server")
	}

	projectPath := filepath.Join(workspaceRoot, projectID)
	outputExePath := filepath.Join(projectPath, "output.vvp")

	// Collect all Verilog file paths to pass to the compiler
	var verilogFilePaths []string
	for _, file := range files {
		if strings.HasSuffix(file.Path, ".v") {
			verilogFilePaths = append(verilogFilePaths, filepath.Join(projectPath, file.Path))
		}
	}

	if len(verilogFilePaths) == 0 {
		return &domain.CompileResult{
			Success:  false,
			Errors:   []string{"no Verilog (.v) files found to compile"},
			ExitCode: 1,
		}, fmt.Errorf("no Verilog (.v) files found to compile")
	}

	// Command and arguments for iverilog
	args := []string{"-g2012", "-o", outputExePath}
	args = append(args, verilogFilePaths...)

	cmd := exec.CommandContext(ctx, "iverilog", args...)
	cmd.Dir = projectPath

	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	e.log.Info("executing iverilog", "command", cmd.String(), "project_id", projectID)

	err := cmd.Run()
	exitCode := 0

	if err != nil {
		exitCode = 1
		if exitErr, ok := err.(*exec.ExitError); ok {
			exitCode = exitErr.ExitCode()
		}

		e.log.Error("iverilog execution failed", "error", err, "stderr", stderr.String(), "project_id", projectID)
		return &domain.CompileResult{
			Success:  false,
			Errors:   parseCompilerOutput(stderr.String()),
			ExitCode: exitCode,
		}, fmt.Errorf("iverilog compilation failed: %w", err)
	}

	result := &domain.CompileResult{
		Success:           true,
		Warnings:          parseCompilerOutput(stderr.String()), // Warnings go to stderr
		Errors:            []string{},
		GeneratedFilePath: outputExePath,
		ExitCode:          exitCode,
	}

	// Check if the output file was actually created
	if _, statErr := os.Stat(outputExePath); os.IsNotExist(statErr) {
		result.Success = false
		result.Errors = append(result.Errors, "Compiler finished without errors, but the output file was not generated.")
		e.log.Warn("iverilog finished successfully but no output file was created", "path", outputExePath)
	}

	e.log.Info("iverilog execution completed", "result", result, "project_id", projectID)
	return result, nil
}

// parseCompilerOutput splits the raw output from the compiler into a slice of strings.
func parseCompilerOutput(output string) []string {
	if output == "" {
		return []string{}
	}
	lines := strings.Split(strings.TrimSpace(output), "\n")
	var cleanedLines []string
	for _, line := range lines {
		if trimmed := strings.TrimSpace(line); trimmed != "" {
			cleanedLines = append(cleanedLines, trimmed)
		}
	}
	return cleanedLines
}
