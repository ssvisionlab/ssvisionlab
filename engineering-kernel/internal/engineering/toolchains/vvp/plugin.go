// Package vvp provides the toolchain plugin adapter for the VVP simulation execution engine.
package vvp

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"time"

	"ssvisionlab/engineering-kernel/internal/domain/errors"
)

// Plugin implements domain/interfaces.ToolchainPlugin for VVP.
type Plugin struct{}

// New creates a new Plugin instance.
func New() *Plugin {
	return &Plugin{}
}

// Name returns the identifier of the toolchain.
func (p *Plugin) Name() string {
	return "vvp"
}

// CheckAvailability checks if the vvp binary is available in the environment path.
func (p *Plugin) CheckAvailability() bool {
	_, err := exec.LookPath("vvp")
	return err == nil
}

// Execute runs the compilation output binary in VVP.
// Expected inputs:
// - "executablePath": string (relative path of the compiled artifact, e.g. "output.vvp")
func (p *Plugin) Execute(ctx context.Context, workingDir string, inputs map[string]interface{}) (interface{}, string, error) {
	if !p.CheckAvailability() {
		return nil, "", errors.NewServiceUnavailable("vvp simulator is not installed on this server", nil)
	}

	execPathVal, ok := inputs["executablePath"]
	if !ok {
		return nil, "", errors.NewValidation("missing required input: executablePath", nil)
	}
	execPath, ok := execPathVal.(string)
	if !ok {
		return nil, "", errors.NewValidation("invalid executablePath format, must be string", nil)
	}

	absExecPath := filepath.Join(workingDir, execPath)
	if _, err := os.Stat(absExecPath); os.IsNotExist(err) {
		return nil, "", errors.NewNotFound(fmt.Sprintf("compiled simulation binary %s not found", execPath), err)
	}

	cmd := exec.CommandContext(ctx, "vvp", absExecPath)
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

	exitCode := 0
	if err != nil {
		exitCode = 1
		if exitErr, ok := err.(*exec.ExitError); ok {
			exitCode = exitErr.ExitCode()
		}

		result := map[string]interface{}{
			"success":      false,
			"waveformPath": "",
			"console":      logs,
			"exitCode":     exitCode,
		}

		return result, logs, errors.NewValidation(fmt.Sprintf("vvp simulation failed with exit code %d", exitCode), err)
	}

	// Locate generated .vcd files recursively in workspace, selecting the most recently modified one
	var relVcdPath string
	var mostRecentModTime time.Time
	_ = filepath.Walk(workingDir, func(path string, info os.FileInfo, err error) error {
		if err == nil && !info.IsDir() && filepath.Ext(path) == ".vcd" {
			rel, walkErr := filepath.Rel(workingDir, path)
			if walkErr == nil {
				if relVcdPath == "" || info.ModTime().After(mostRecentModTime) {
					relVcdPath = rel
					mostRecentModTime = info.ModTime()
				}
			}
		}
		return nil
	})

	result := map[string]interface{}{
		"success":      true,
		"waveformPath": relVcdPath,
		"console":      logs,
		"exitCode":     0,
	}

	return result, logs, nil
}
