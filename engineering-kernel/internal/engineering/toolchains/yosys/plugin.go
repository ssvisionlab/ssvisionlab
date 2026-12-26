// Package yosys provides the toolchain plugin adapter for Yosys FPGA synthesis.
package yosys

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"

	"ssvisionlab/engineering-kernel/internal/domain/errors"
)

// Plugin implements domain/interfaces.ToolchainPlugin for Yosys.
type Plugin struct{}

// New creates a new Plugin instance.
func New() *Plugin {
	return &Plugin{}
}

// Name returns the identifier of the toolchain.
func (p *Plugin) Name() string {
	return "yosys"
}

// CheckAvailability checks if the yosys binary is available in the environment path.
func (p *Plugin) CheckAvailability() bool {
	_, err := exec.LookPath("yosys")
	return err == nil
}

// Execute runs yosys to synthesize verilog code.
// Expected inputs:
// - "sourceFiles": []string
// - "topModule": string (defaults to "top")
// - "outputPath": string (defaults to "netlist.json")
func (p *Plugin) Execute(ctx context.Context, workingDir string, inputs map[string]interface{}) (interface{}, string, error) {
	if !p.CheckAvailability() {
		return nil, "", errors.NewServiceUnavailable("yosys synthesis tool is not installed on this server", nil)
	}

	sourceFilesVal, ok := inputs["sourceFiles"]
	if !ok {
		return nil, "", errors.NewValidation("missing required input: sourceFiles", nil)
	}
	sourceFiles, ok := sourceFilesVal.([]string)
	if !ok {
		return nil, "", errors.NewValidation("invalid sourceFiles format, must be []string", nil)
	}

	topModule := "top"
	if topVal, ok := inputs["topModule"]; ok {
		if tStr, ok := topVal.(string); ok {
			topModule = tStr
		}
	}

	outputPath := "netlist.json"
	if outVal, ok := inputs["outputPath"]; ok {
		if oStr, ok := outVal.(string); ok {
			outputPath = oStr
		}
	}

	if len(sourceFiles) == 0 {
		return nil, "", errors.NewValidation("no source files provided for synthesis", nil)
	}

	scriptPath := filepath.Join(workingDir, "synth.ys")
	absOutput := filepath.Join(workingDir, outputPath)

	var ysCmds []string
	for _, sf := range sourceFiles {
		fullPath := filepath.Join(workingDir, sf)
		if strings.HasSuffix(strings.ToLower(sf), ".sv") {
			ysCmds = append(ysCmds, fmt.Sprintf("read_verilog -sv %s", fullPath))
		} else {
			ysCmds = append(ysCmds, fmt.Sprintf("read_verilog %s", fullPath))
		}
	}
	ysCmds = append(ysCmds, fmt.Sprintf("hierarchy -check -top %s", topModule))
	ysCmds = append(ysCmds, "proc")
	ysCmds = append(ysCmds, "opt")
	ysCmds = append(ysCmds, "fsm")
	ysCmds = append(ysCmds, "opt")
	ysCmds = append(ysCmds, "memory")
	ysCmds = append(ysCmds, "opt")
	ysCmds = append(ysCmds, "techmap")
	ysCmds = append(ysCmds, "opt")
	ysCmds = append(ysCmds, "abc")
	ysCmds = append(ysCmds, "opt")
	ysCmds = append(ysCmds, "clean")
	ysCmds = append(ysCmds, fmt.Sprintf("write_json %s", absOutput))

	scriptContent := strings.Join(ysCmds, "\n") + "\n"
	if err := os.WriteFile(scriptPath, []byte(scriptContent), 0644); err != nil {
		return nil, "", errors.NewInternal("failed to write yosys script", err)
	}
	defer os.Remove(scriptPath)

	cmd := exec.CommandContext(ctx, "yosys", scriptPath)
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

	// Write yosys.log to workspace
	_ = os.WriteFile(filepath.Join(workingDir, "yosys.log"), []byte(logs), 0644)

	exitCode := 0
	if err != nil {
		exitCode = 1
		if exitErr, ok := err.(*exec.ExitError); ok {
			exitCode = exitErr.ExitCode()
		}

		result := map[string]interface{}{
			"success":     false,
			"netlistPath": "",
			"console":     logs,
			"exitCode":    exitCode,
		}

		return result, logs, errors.NewValidation(fmt.Sprintf("yosys synthesis failed with exit code %d", exitCode), err)
	}

	// Parse statistics
	report := parseResourceReport(logs)

	result := map[string]interface{}{
		"success":        true,
		"netlistPath":    outputPath,
		"resourceReport": report,
		"console":        logs,
		"exitCode":       0,
	}

	return result, logs, nil
}

type ResourceReport struct {
	LUTs  int `json:"luts"`
	FFs   int `json:"ffs"`
	BRAM  int `json:"bram"`
	DSPs  int `json:"dsps"`
	IOs   int `json:"ios"`
}

func parseResourceReport(output string) ResourceReport {
	var report ResourceReport
	lines := strings.Split(output, "\n")
	inStats := false

	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if strings.Contains(trimmed, "=== design statistics ===") || strings.Contains(trimmed, "=== design hierarchy ===") {
			inStats = true
			continue
		}
		if inStats && strings.HasPrefix(trimmed, "=== ") {
			inStats = false
		}

		if inStats {
			parts := strings.Fields(trimmed)
			if len(parts) >= 2 {
				cellName := parts[0]
				countStr := parts[len(parts)-1]
				count, err := strconv.Atoi(countStr)
				if err != nil {
					if strings.Contains(trimmed, ":") {
						subparts := strings.Split(trimmed, ":")
						if len(subparts) == 2 {
							cellName = strings.TrimSpace(subparts[0])
							count, _ = strconv.Atoi(strings.TrimSpace(subparts[1]))
						}
					}
				}

				cellLower := strings.ToLower(cellName)
				if isLUT(cellLower) {
					report.LUTs += count
				} else if isFF(cellLower) {
					report.FFs += count
				} else if isBRAM(cellLower) {
					report.BRAM += count
				} else if isDSP(cellLower) {
					report.DSPs += count
				} else if isIO(cellLower) {
					report.IOs += count
				}
			}
		}
	}
	return report
}

func isLUT(name string) bool {
	return strings.Contains(name, "lut") ||
		strings.Contains(name, "and") ||
		strings.Contains(name, "or") ||
		strings.Contains(name, "xor") ||
		strings.Contains(name, "not") ||
		strings.Contains(name, "nand") ||
		strings.Contains(name, "nor") ||
		strings.Contains(name, "mux")
}

func isFF(name string) bool {
	return strings.Contains(name, "dff") ||
		strings.Contains(name, "fdre") ||
		strings.Contains(name, "fdse") ||
		strings.Contains(name, "latch")
}

func isBRAM(name string) bool {
	return strings.Contains(name, "ram4k") ||
		strings.Contains(name, "ram16k") ||
		strings.Contains(name, "ramb") ||
		strings.Contains(name, "mem")
}

func isDSP(name string) bool {
	return strings.Contains(name, "dsp") ||
		strings.Contains(name, "mac16") ||
		strings.Contains(name, "mul")
}

func isIO(name string) bool {
	return strings.Contains(name, "io") ||
		strings.Contains(name, "ibuf") ||
		strings.Contains(name, "obuf") ||
		strings.Contains(name, "pad")
}
