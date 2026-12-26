// Package openfpgaloader provides the toolchain plugin adapter for openFPGALoader programming.
package openfpgaloader

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"

	"ssvisionlab/engineering-kernel/internal/domain/errors"
)

var safeBoardPattern = regexp.MustCompile(`^[a-zA-Z0-9_-]+$`)

var boardAliases = map[string]string{
	"upduino_v3": "upduino3",
	"arty_a7":    "arty_a7_35t",
	"ice40_hx8k": "ice40_hx8k",
	"basys3":     "basys3",
}

// Plugin implements domain/interfaces.ToolchainPlugin for openFPGALoader.
type Plugin struct{}

// New creates a new Plugin instance.
func New() *Plugin {
	return &Plugin{}
}

// Name returns the identifier of the toolchain.
func (p *Plugin) Name() string {
	return "openFPGALoader"
}

// CheckAvailability checks if openFPGALoader is installed in the environment path.
func (p *Plugin) CheckAvailability() bool {
	_, err := exec.LookPath("openFPGALoader")
	return err == nil
}

// Execute flashes a bitstream file to connected hardware.
// Expected inputs:
// - "bitstreamPath": string (relative path of bitstream file, e.g. "pnr.asc")
func (p *Plugin) Execute(ctx context.Context, workingDir string, inputs map[string]interface{}) (interface{}, string, error) {
	if !p.CheckAvailability() {
		return nil, "", errors.NewServiceUnavailable("openFPGALoader programmer is not installed on this server", nil)
	}

	bitstreamPathVal, ok := inputs["bitstreamPath"]
	if !ok {
		return nil, "", errors.NewValidation("missing required input: bitstreamPath", nil)
	}
	bitstreamPath, ok := bitstreamPathVal.(string)
	if !ok {
		return nil, "", errors.NewValidation("invalid bitstreamPath format, must be string", nil)
	}

	absBitstreamPath := filepath.Join(workingDir, bitstreamPath)
	if _, err := os.Stat(absBitstreamPath); os.IsNotExist(err) {
		return nil, "", errors.NewNotFound(fmt.Sprintf("bitstream file %s not found", bitstreamPath), err)
	}

	args := []string{}
	if boardVal, ok := inputs["boardId"]; ok {
		if boardStr, ok := boardVal.(string); ok {
			boardStr = strings.TrimSpace(boardStr)
			if boardStr != "" && safeBoardPattern.MatchString(boardStr) {
				if mapped, exists := boardAliases[strings.ToLower(boardStr)]; exists {
					boardStr = mapped
				}
				args = append(args, "-b", boardStr)
			}
		}
	}
	args = append(args, absBitstreamPath)

	cmd := exec.CommandContext(ctx, "openFPGALoader", args...)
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
			"success":  false,
			"log":      logs,
			"exitCode": exitCode,
		}

		return result, logs, errors.NewValidation(fmt.Sprintf("openFPGALoader failed with exit code %d", exitCode), err)
	}

	result := map[string]interface{}{
		"success":  true,
		"log":      logs,
		"exitCode": 0,
	}

	return result, logs, nil
}
