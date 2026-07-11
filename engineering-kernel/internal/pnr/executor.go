package pnr

import (
	"bytes"
	"context"
	"fmt"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"ssvisionlab/engineering-kernel/internal/config"
	"ssvisionlab/engineering-kernel/internal/domain"
)

// Executor runs the nextpnr place-and-route tool.
type Executor struct {
	log *slog.Logger
}

// NewExecutor creates a new pnr Executor.
func NewExecutor(log *slog.Logger) *Executor {
	return &Executor{log: log}
}

// Run executes place-and-route.
func (e *Executor) Run(ctx context.Context, projectID string, netlistPath string, workspaceRoot string) (*domain.PlaceAndRouteResult, error) {
	// First check tool availability
	if !config.GetToolStatus().Nextpnr {
		e.log.Error("nextpnr tool is not available in the path")
		return &domain.PlaceAndRouteResult{
			Success:  false,
			ExitCode: 127,
		}, fmt.Errorf("nextpnr tool is not installed on this server")
	}

	projectPath := filepath.Join(workspaceRoot, projectID)

	// Resolve absolute netlist path
	absNetlistPath := netlistPath
	if !filepath.IsAbs(absNetlistPath) {
		absNetlistPath = filepath.Join(projectPath, netlistPath)
	}

	if _, err := os.Stat(absNetlistPath); os.IsNotExist(err) {
		return &domain.PlaceAndRouteResult{
			Success:  false,
			ExitCode: 1,
		}, fmt.Errorf("netlist file not found: %s", netlistPath)
	}

	// Detect which nextpnr binary is available and define appropriate parameters
	var binary string
	var args []string

	ascPath := filepath.Join(projectPath, "pnr.asc")
	configPath := filepath.Join(projectPath, "pnr.config")

	if _, err := exec.LookPath("nextpnr-ice40"); err == nil {
		binary = "nextpnr-ice40"
		args = []string{"--json", absNetlistPath, "--up5k", "--package", "sg48", "--asc", ascPath}
	} else if _, err = exec.LookPath("nextpnr-ecp5"); err == nil {
		binary = "nextpnr-ecp5"
		args = []string{"--json", absNetlistPath, "--um5g-85k", "--package", "CABGA381", "--textcfg", configPath}
	} else if _, err = exec.LookPath("nextpnr-generic"); err == nil {
		binary = "nextpnr-generic"
		args = []string{"--json", absNetlistPath}
	} else if _, err = exec.LookPath("nextpnr"); err == nil {
		binary = "nextpnr"
		args = []string{"--json", absNetlistPath}
	} else {
		return &domain.PlaceAndRouteResult{
			Success:  false,
			ExitCode: 127,
		}, fmt.Errorf("no nextpnr installation found in PATH")
	}

	cmd := exec.CommandContext(ctx, binary, args...)
	cmd.Dir = projectPath

	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	e.log.Info("executing nextpnr", "binary", binary, "command", cmd.String(), "project_id", projectID)

	err := cmd.Run()
	exitCode := 0
	
	// nextpnr prints almost everything to stderr, so combine them or treat stderr as routing report
	routingReport := stdout.String()
	timingReport := stderr.String()
	if routingReport == "" {
		routingReport = timingReport
	}

	if err != nil {
		exitCode = 1
		if exitErr, ok := err.(*exec.ExitError); ok {
			exitCode = exitErr.ExitCode()
		}
		e.log.Error("nextpnr failed", "error", err, "stderr", stderr.String(), "project_id", projectID)
		return &domain.PlaceAndRouteResult{
			Success:       false,
			RoutingReport: routingReport,
			TimingReport:  timingReport,
			ExitCode:      exitCode,
		}, fmt.Errorf("nextpnr place-and-route failed: %w", err)
	}

	// Parse reports for critical path and max frequency
	maxFreq := parseMaxFrequency(timingReport)
	critPath := parseCriticalPath(timingReport)

	result := &domain.PlaceAndRouteResult{
		Success:          true,
		RoutingReport:    routingReport,
		TimingReport:     timingReport,
		CriticalPath:     critPath,
		MaximumFrequency: maxFreq,
		ExitCode:         exitCode,
	}

	e.log.Info("nextpnr place-and-route completed", "result", result, "project_id", projectID)
	return result, nil
}

// parseMaxFrequency extracts the maximum clock frequency in MHz from nextpnr stderr output.
func parseMaxFrequency(report string) float64 {
	// Match pattern: "Max frequency for clock 'clk': 48.20 MHz" or similar
	re := regexp.MustCompile(`(?i)Max frequency(?:\s+for\s+clock\s+'[^']+')?:\s*([0-9.]+)\s*MHz`)
	matches := re.FindStringSubmatch(report)
	if len(matches) >= 2 {
		val, err := strconv.ParseFloat(matches[1], 64)
		if err == nil {
			return val
		}
	}
	return 0.0
}

// parseCriticalPath extracts the critical path details from nextpnr stderr output.
func parseCriticalPath(report string) string {
	lines := strings.Split(report, "\n")
	var pathLines []string
	capture := false

	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if strings.Contains(trimmed, "Critical path report:") {
			capture = true
			pathLines = append(pathLines, line)
			continue
		}
		if capture {
			// Stop capturing at next major section header or empty line with other info
			if trimmed == "" || strings.HasPrefix(trimmed, "Info:") && !strings.Contains(trimmed, "curr") && !strings.Contains(trimmed, "gate") {
				// but keep capturing if it lists path elements
				if len(pathLines) > 1 && !strings.Contains(trimmed, "curr") && !strings.Contains(trimmed, "gate") {
					break
				}
			}
			pathLines = append(pathLines, line)
		}
	}

	if len(pathLines) > 0 {
		return strings.Join(pathLines, "\n")
	}
	return "No critical path details found in timing report"
}
