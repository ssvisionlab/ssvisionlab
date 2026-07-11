// Package parser implements parsing utilities for VCD simulation outputs and compiler diagnostics logs.
package parser

import (
	"regexp"
	"strconv"
	"strings"
)

// MonacoDiagnostic represents a compilation error/warning formatted for Monaco Editor.
type MonacoDiagnostic struct {
	Line      int    `json:"line"`
	Column    int    `json:"column"`
	EndLine   int    `json:"endLine"`
	EndColumn int    `json:"endColumn"`
	Severity  string `json:"severity"` // "error" | "warning" | "info"
	Message   string `json:"message"`
	Code      string `json:"code"`
}

// ParseCompilerDiagnostics extracts structured error markers from compiler log outputs.
func ParseCompilerDiagnostics(logs string) []MonacoDiagnostic {
	var diagnostics []MonacoDiagnostic

	// Matches typical iverilog outputs: "file.v:12: error: message" or "file.v:15: warning: message"
	// Also handles line/col variants: "file.v:12:3: error: message"
	re := regexp.MustCompile(`(?i)(?:^|\n)([^:\n]+):([0-9]+):(?:([0-9]+):)?\s*(error|warning|info)?\s*:\s*(.*)`)

	matches := re.FindAllStringSubmatch(logs, -1)
	for _, match := range matches {
		if len(match) < 6 {
			continue
		}

		line, _ := strconv.Atoi(match[2])
		col, _ := strconv.Atoi(match[3])
		if col == 0 {
			col = 1 // Default column
		}

		severity := strings.ToLower(match[4])
		if severity == "" {
			severity = "error" // Default fallback
		}

		message := strings.TrimSpace(match[5])

		diagnostics = append(diagnostics, MonacoDiagnostic{
			Line:      line,
			Column:    col,
			EndLine:   line,
			EndColumn: col + 5, // Simple estimate of error length
			Severity:  severity,
			Message:   message,
			Code:      "HDL_COMPILER",
		})
	}

	return diagnostics
}

// VcdSignal represents a signal variable parsed from VCD header scope.
type VcdSignal struct {
	Name string `json:"name"`
	Type string `json:"type"` // e.g. "wire", "reg"
	Size int    `json:"size"`
	Code string `json:"code"` // VCD code representation e.g. "!"
}

// VcdMetadata represents the VCD file structure header.
type VcdMetadata struct {
	Date      string      `json:"date"`
	Version   string      `json:"version"`
	Timescale string      `json:"timescale"`
	Signals   []VcdSignal `json:"signals"`
}

// ParseVcdHeader extracts VCD metadata including date, version, timescale, and registered signals.
func ParseVcdHeader(vcdContent string) VcdMetadata {
	var meta VcdMetadata
	meta.Signals = []VcdSignal{}

	lines := strings.Split(vcdContent, "\n")
	var section string

	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" {
			continue
		}

		// Detect section headers
		if strings.HasPrefix(trimmed, "$date") {
			section = "date"
			continue
		} else if strings.HasPrefix(trimmed, "$version") {
			section = "version"
			continue
		} else if strings.HasPrefix(trimmed, "$timescale") {
			section = "timescale"
			continue
		} else if strings.HasPrefix(trimmed, "$end") {
			section = ""
			continue
		}

		// Parse inside sections
		switch section {
		case "date":
			meta.Date = trimmed
		case "version":
			meta.Version = trimmed
		case "timescale":
			meta.Timescale = trimmed
		}

		// Parse variable definitions ($var <type> <size> <code> <name> $end)
		if strings.HasPrefix(trimmed, "$var") {
			parts := strings.Fields(trimmed)
			if len(parts) >= 6 {
				size, _ := strconv.Atoi(parts[2])
				meta.Signals = append(meta.Signals, VcdSignal{
					Type: parts[1],
					Size: size,
					Code: parts[3],
					Name: parts[4],
				})
			}
		}
	}

	return meta
}
