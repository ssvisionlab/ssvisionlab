// Package iverilog provides the toolchain plugin adapter for the Icarus Verilog compiler.
package iverilog

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	"ssvisionlab/engineering-kernel/internal/domain/errors"
	"ssvisionlab/engineering-kernel/internal/engineering/parser"
)

// Plugin implements domain/interfaces.ToolchainPlugin for Icarus Verilog.
type Plugin struct{}

// New creates a new Plugin instance.
func New() *Plugin {
	return &Plugin{}
}

// Name returns the identifier of the toolchain.
func (p *Plugin) Name() string {
	return "iverilog"
}

// CheckAvailability checks if the iverilog binary is available in the environment path.
func (p *Plugin) CheckAvailability() bool {
	_, err := exec.LookPath("iverilog")
	return err == nil
}

// Execute compiles the given Verilog source files.
// Expected inputs:
// - "sourceFiles": []string (relative paths of files to compile)
// - "outputPath": string (relative path of compilation output artifact)
func (p *Plugin) Execute(ctx context.Context, workingDir string, inputs map[string]interface{}) (interface{}, string, error) {
	if !p.CheckAvailability() {
		return nil, "", errors.NewServiceUnavailable("iverilog compiler is not installed on this server", nil)
	}

	sourceFilesVal, ok := inputs["sourceFiles"]
	if !ok {
		return nil, "", errors.NewValidation("missing required input: sourceFiles", nil)
	}
	sourceFiles, ok := sourceFilesVal.([]string)
	if !ok {
		return nil, "", errors.NewValidation("invalid sourceFiles format, must be []string", nil)
	}

	outputPathVal, ok := inputs["outputPath"]
	if !ok {
		return nil, "", errors.NewValidation("missing required input: outputPath", nil)
	}
	outputPath, ok := outputPathVal.(string)
	if !ok {
		return nil, "", errors.NewValidation("invalid outputPath format, must be string", nil)
	}

	if len(sourceFiles) == 0 {
		return nil, "", errors.NewValidation("no source files provided for compilation", nil)
	}

	// Prepare absolute paths for files
	var absFiles []string
	for _, f := range sourceFiles {
		absFiles = append(absFiles, filepath.Join(workingDir, f))
	}
	absOutput := filepath.Join(workingDir, outputPath)

	args := []string{"-g2012", "-o", absOutput}
	args = append(args, absFiles...)

	cmd := exec.CommandContext(ctx, "iverilog", args...)
	cmd.Dir = workingDir

	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	err := cmd.Run()
	logs := stdout.String()
	if stderr.Len() > 0 {
		if logs != "" {
			logs += "\n"
		}
		logs += stderr.String()
	}

	// Write compile.log to the workspace
	_ = os.WriteFile(filepath.Join(workingDir, "compile.log"), []byte(logs), 0644)

	exitCode := 0
	if err != nil {
		exitCode = 1
		if exitErr, ok := err.(*exec.ExitError); ok {
			exitCode = exitErr.ExitCode()
		}

		result := map[string]interface{}{
			"success":           false,
			"errors":            parseDiagnostics(logs),
			"diagnostics":       parser.ParseCompilerDiagnostics(logs),
			"warnings":          []string{},
			"generatedFilePath": "",
			"exitCode":          exitCode,
		}

		return result, logs, errors.NewValidation(fmt.Sprintf("iverilog compilation failed with exit code %d", exitCode), err)
	}

	result := map[string]interface{}{
		"success":           true,
		"errors":            []string{},
		"diagnostics":       parser.ParseCompilerDiagnostics(logs),
		"warnings":          parseDiagnostics(logs),
		"generatedFilePath": outputPath,
		"exitCode":          0,
	}

	return result, logs, nil
}

func parseDiagnostics(logs string) []string {
	var lines []string
	for _, line := range strings.Split(logs, "\n") {
		if trimmed := strings.TrimSpace(line); trimmed != "" {
			lines = append(lines, trimmed)
		}
	}
	return lines
}
