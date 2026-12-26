// Package nextpnr provides the toolchain plugin adapter for nextpnr placement and routing.
package nextpnr

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"ssvisionlab/engineering-kernel/internal/domain/errors"
)

// Plugin implements domain/interfaces.ToolchainPlugin for nextpnr.
type Plugin struct{}

// New creates a new Plugin instance.
func New() *Plugin {
	return &Plugin{}
}

// Name returns the identifier of the toolchain.
func (p *Plugin) Name() string {
	return "nextpnr"
}

// CheckAvailability checks if nextpnr or any nextpnr architecture binary is installed.
func (p *Plugin) CheckAvailability() bool {
	binaries := []string{"nextpnr-ice40", "nextpnr-ecp5", "nextpnr-generic", "nextpnr"}
	for _, bin := range binaries {
		if _, err := exec.LookPath(bin); err == nil {
			return true
		}
	}
	return false
}

// Execute runs place-and-route on the given netlist file.
// Expected inputs:
// - "netlistPath": string (relative path of netlist JSON)
func (p *Plugin) Execute(ctx context.Context, workingDir string, inputs map[string]interface{}) (interface{}, string, error) {
	if !p.CheckAvailability() {
		return nil, "", errors.NewServiceUnavailable("nextpnr place-and-route tool is not installed on this server", nil)
	}

	netlistPathVal, ok := inputs["netlistPath"]
	if !ok {
		return nil, "", errors.NewValidation("missing required input: netlistPath", nil)
	}
	netlistPath, ok := netlistPathVal.(string)
	if !ok {
		return nil, "", errors.NewValidation("invalid netlistPath format, must be string", nil)
	}

	absNetlistPath := filepath.Join(workingDir, netlistPath)
	if _, err := os.Stat(absNetlistPath); os.IsNotExist(err) {
		return nil, "", errors.NewNotFound(fmt.Sprintf("synthesis netlist %s not found", netlistPath), err)
	}

	// Detect which binary is installed and prepare parameters
	var binary string
	var args []string
	var warnings []string

	ascPath := filepath.Join(workingDir, "pnr.asc")
	configPath := filepath.Join(workingDir, "pnr.config")

	// Resolve optional constraint file (.pcf for iCE40, .lpf for ECP5)
	constraintOverride := ""
	if cVal, ok := inputs["constraintPath"]; ok {
		if cStr, ok := cVal.(string); ok && strings.TrimSpace(cStr) != "" {
			cleaned := filepath.Clean(cStr)
			if !filepath.IsAbs(cleaned) && !strings.HasPrefix(cleaned, "..") {
				candidate := filepath.Join(workingDir, cleaned)
				if _, statErr := os.Stat(candidate); statErr == nil {
					constraintOverride = candidate
				}
			}
		}
	}

	if _, err := exec.LookPath("nextpnr-ice40"); err == nil {
		binary = "nextpnr-ice40"
		device := "--up5k"
		if dVal, ok := inputs["device"].(string); ok && dVal != "" {
			if strings.HasPrefix(dVal, "--") {
				device = dVal
			} else {
				device = "--" + dVal
			}
		}
		pkg := "sg48"
		if pVal, ok := inputs["package"].(string); ok && pVal != "" {
			pkg = pVal
		}
		args = []string{"--json", absNetlistPath, device, "--package", pkg}
		pcfPath := constraintOverride
		if pcfPath != "" && !strings.HasSuffix(strings.ToLower(pcfPath), ".pcf") {
			warnings = append(warnings, fmt.Sprintf("Warning: ignoring non-PCF constraint file %s for nextpnr-ice40", filepath.Base(pcfPath)))
			pcfPath = ""
		}
		if pcfPath == "" {
			pcfPath = findConstraintFile(workingDir, ".pcf")
		}
		if pcfPath != "" {
			args = append(args, "--pcf", pcfPath)
		} else if xdcPath := findConstraintFile(workingDir, ".xdc"); xdcPath != "" {
			warnings = append(warnings, fmt.Sprintf("Warning: found Xilinx constraint file %s, which nextpnr-ice40 cannot read; provide a .pcf file for iCE40 pin constraints", filepath.Base(xdcPath)))
		}
		args = append(args, "--asc", ascPath)
	} else if _, err = exec.LookPath("nextpnr-ecp5"); err == nil {
		binary = "nextpnr-ecp5"
		args = []string{"--json", absNetlistPath, "--um5g-85k", "--package", "CABGA381"}
		lpfPath := constraintOverride
		if lpfPath != "" && !strings.HasSuffix(strings.ToLower(lpfPath), ".lpf") {
			warnings = append(warnings, fmt.Sprintf("Warning: ignoring non-LPF constraint file %s for nextpnr-ecp5", filepath.Base(lpfPath)))
			lpfPath = ""
		}
		if lpfPath == "" {
			lpfPath = findConstraintFile(workingDir, ".lpf")
		}
		if lpfPath != "" {
			args = append(args, "--lpf", lpfPath)
		}
		args = append(args, "--textcfg", configPath)
	} else if _, err = exec.LookPath("nextpnr-generic"); err == nil {
		binary = "nextpnr-generic"
		args = []string{"--json", absNetlistPath}
	} else if _, err = exec.LookPath("nextpnr"); err == nil {
		binary = "nextpnr"
		args = []string{"--json", absNetlistPath}
	} else {
		return nil, "", errors.NewServiceUnavailable("no nextpnr installation found in PATH", nil)
	}

	cmd := exec.CommandContext(ctx, binary, args...)
	cmd.Dir = workingDir

	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	err := cmd.Run()
	routingReport := stdout.String()
	timingReport := stderr.String()
	logs := routingReport
	if timingReport != "" {
		if logs != "" {
			logs += "\n"
		}
		logs += timingReport
	}
	if len(warnings) > 0 {
		prefix := strings.Join(warnings, "\n")
		if logs != "" {
			logs = prefix + "\n" + logs
		} else {
			logs = prefix
		}
	}

	// Write nextpnr.log to workspace
	_ = os.WriteFile(filepath.Join(workingDir, "nextpnr.log"), []byte(logs), 0644)

	exitCode := 0
	if err != nil {
		exitCode = 1
		if exitErr, ok := err.(*exec.ExitError); ok {
			exitCode = exitErr.ExitCode()
		}

		result := map[string]interface{}{
			"success":       false,
			"routingReport": routingReport,
			"timingReport":  timingReport,
			"exitCode":      exitCode,
		}

		return result, logs, errors.NewValidation(fmt.Sprintf("nextpnr failed with exit code %d", exitCode), err)
	}

	maxFreq := parseMaxFrequency(logs)
	critPath := parseCriticalPath(logs)

	result := map[string]interface{}{
		"success":          true,
		"routingReport":    routingReport,
		"timingReport":     timingReport,
		"criticalPath":     critPath,
		"maximumFrequency": maxFreq,
		"exitCode":         0,
	}

	return result, logs, nil
}

func parseMaxFrequency(report string) float64 {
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
			if trimmed == "" || strings.HasPrefix(trimmed, "Info:") && !strings.Contains(trimmed, "curr") && !strings.Contains(trimmed, "gate") {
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
	return "No critical path details found"
}

func findConstraintFile(workingDir, ext string) string {
	var match string
	_ = filepath.Walk(workingDir, func(path string, info os.FileInfo, err error) error {
		if err != nil || info.IsDir() || match != "" {
			return nil
		}
		if strings.EqualFold(filepath.Ext(path), ext) {
			match = path
		}
		return nil
	})
	return match
}
