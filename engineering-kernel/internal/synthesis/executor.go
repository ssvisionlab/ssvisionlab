package synthesis

import (
	"bytes"
	"context"
	"fmt"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"

	"ssvisionlab/engineering-kernel/internal/config"
	"ssvisionlab/engineering-kernel/internal/domain"
)

// Executor runs the Yosys synthesis tool.
type Executor struct {
	log *slog.Logger
}

// NewExecutor creates a new synthesis Executor.
func NewExecutor(log *slog.Logger) *Executor {
	return &Executor{log: log}
}

// Run executes the synthesis process.
func (e *Executor) Run(ctx context.Context, projectID string, files []domain.File, workspaceRoot string) (*domain.SynthesizeResult, error) {
	// First check tool availability
	if !config.GetToolStatus().Yosys {
		e.log.Error("yosys tool is not available in the path")
		return &domain.SynthesizeResult{
			Success:  false,
			Console:  "yosys synthesis tool is not installed on the server",
			ExitCode: 127,
		}, fmt.Errorf("yosys synthesis tool is not installed on this server")
	}

	projectPath := filepath.Join(workspaceRoot, projectID)
	netlistPath := filepath.Join(projectPath, "netlist.json")
	scriptPath := filepath.Join(projectPath, "synth.ys")

	// Collect Verilog files
	var verilogFiles []string
	for _, file := range files {
		if strings.HasSuffix(file.Path, ".v") {
			verilogFiles = append(verilogFiles, filepath.Join(projectPath, file.Path))
		}
	}

	if len(verilogFiles) == 0 {
		return &domain.SynthesizeResult{
			Success:  false,
			Console:  "no Verilog (.v) files found to synthesize",
			ExitCode: 1,
		}, fmt.Errorf("no Verilog (.v) files found to synthesize")
	}

	// Build the yosys script content
	var ysCmds []string
	for _, vf := range verilogFiles {
		ysCmds = append(ysCmds, fmt.Sprintf("read_verilog %s", vf))
	}
	ysCmds = append(ysCmds, "hierarchy -check -top top")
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
	ysCmds = append(ysCmds, fmt.Sprintf("write_json %s", netlistPath))

	scriptContent := strings.Join(ysCmds, "\n") + "\n"
	if err := os.WriteFile(scriptPath, []byte(scriptContent), 0644); err != nil {
		e.log.Error("failed to write yosys script", "error", err, "project_id", projectID)
		return nil, fmt.Errorf("failed to write yosys script: %w", err)
	}

	cmd := exec.CommandContext(ctx, "yosys", scriptPath)
	cmd.Dir = projectPath

	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	e.log.Info("executing yosys", "command", cmd.String(), "project_id", projectID)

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
		e.log.Error("yosys synthesis failed", "error", err, "stderr", stderr.String(), "project_id", projectID)
		return &domain.SynthesizeResult{
			Success:  false,
			Console:  consoleOutput,
			ExitCode: exitCode,
		}, fmt.Errorf("yosys synthesis failed: %w", err)
	}

	// Parse statistics from the console output
	report := parseResourceReport(consoleOutput)

	result := &domain.SynthesizeResult{
		Success:        true,
		NetlistPath:    netlistPath,
		ResourceReport: report,
		Console:        consoleOutput,
		ExitCode:       exitCode,
	}

	e.log.Info("yosys synthesis completed", "result", result, "project_id", projectID)
	return result, nil
}

// parseResourceReport scans Yosys output and extracts counts of LUT, FF, BRAM, DSP, and IO.
func parseResourceReport(output string) domain.ResourceReport {
	var report domain.ResourceReport
	lines := strings.Split(output, "\n")

	// Find the design statistics block
	inStats := false
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if strings.Contains(trimmed, "=== design statistics ===") || strings.Contains(trimmed, "=== design hierarchy ===") {
			inStats = true
			continue
		}
		if inStats && strings.HasPrefix(trimmed, "=== ") {
			// Done with stats block
			inStats = false
		}

		if inStats {
			// Line format is typically: <cell_name> <count>
			// e.g. "Number of cells: 15" or "$_AND_ 4"
			parts := strings.Fields(trimmed)
			if len(parts) >= 2 {
				cellName := parts[0]
				countStr := parts[len(parts)-1]
				count, err := strconv.Atoi(countStr)
				if err != nil {
					// Sometimes Yosys prints it as key: value
					if strings.Contains(trimmed, ":") {
						subparts := strings.Split(trimmed, ":")
						if len(subparts) == 2 {
							cellName = strings.TrimSpace(subparts[0])
							count, _ = strconv.Atoi(strings.TrimSpace(subparts[1]))
						}
					}
				}

				cellLower := strings.ToLower(cellName)
				// Classify cells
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
