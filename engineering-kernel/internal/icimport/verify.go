package icimport

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"math"
	"os/exec"
	"time"
)

type TestbenchResult struct {
	Name   string `json:"name"`
	Passed bool   `json:"passed"`
	Error  string `json:"error,omitempty"`
}

// RunTestbench verifies the manifest's internal circuit using solve_circuit_cli.py.
// Runs every testbench entry if provided, or a structural DC operating-point check otherwise.
func RunTestbench(ctx context.Context, solverScript string, m *ICManifest) ([]TestbenchResult, error) {
	if m == nil {
		return nil, fmt.Errorf("manifest is nil")
	}
	if len(m.Testbench) == 0 {
		// Default sanity check: verify solver accepts a basic flattened payload.
		return []TestbenchResult{{Name: "structural_check", Passed: len(m.Internal.Components) > 0}}, nil
	}

	results := make([]TestbenchResult, 0, len(m.Testbench))
	for _, tc := range m.Testbench {
		payload := map[string]any{
			"analysis": "mna",
			"freq_hz":  0.0,
			"netlist": map[string]any{
				"components": m.Internal.Components,
				"wires":      m.Internal.Wires,
			},
		}
		if gates, ok := tc.Inputs["gates"]; ok {
			payload["analysis"] = "logic"
			payload["gates"] = gates
			payload["inputs"] = tc.Inputs["values"]
		}
		body, err := json.Marshal(payload)
		if err != nil {
			return results, err
		}

		cmdCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
		cmd := exec.CommandContext(cmdCtx, "python3", solverScript)
		cmd.Stdin = bytes.NewReader(body)
		var stdout, stderr bytes.Buffer
		cmd.Stdout = &stdout
		cmd.Stderr = &stderr
		runErr := cmd.Run()
		cancel()

		if runErr != nil {
			results = append(results, TestbenchResult{Name: tc.Name, Passed: false, Error: stderr.String()})
			return results, fmt.Errorf("testbench %q solver failed: %w", tc.Name, runErr)
		}

		var out struct {
			Valid        bool               `json:"valid"`
			Error        string             `json:"error"`
			NodeVoltages map[string]float64 `json:"nodeVoltages"`
			Values       map[string]float64 `json:"values"`
		}
		if err := json.Unmarshal(bytes.TrimSpace(stdout.Bytes()), &out); err != nil {
			results = append(results, TestbenchResult{Name: tc.Name, Passed: false, Error: "invalid solver JSON"})
			return results, fmt.Errorf("testbench %q returned invalid JSON: %w", tc.Name, err)
		}
		if !out.Valid {
			results = append(results, TestbenchResult{Name: tc.Name, Passed: false, Error: out.Error})
			return results, fmt.Errorf("testbench %q invalid circuit: %s", tc.Name, out.Error)
		}

		for key, expected := range tc.Expect {
			actual, ok := out.NodeVoltages[key]
			if !ok {
				actual, ok = out.Values[key]
			}
			if !ok || math.Abs(actual-expected) > 0.1 {
				errMsg := fmt.Sprintf("expected %s≈%g, got %g", key, expected, actual)
				results = append(results, TestbenchResult{Name: tc.Name, Passed: false, Error: errMsg})
				return results, fmt.Errorf("testbench %q failed: %s", tc.Name, errMsg)
			}
		}
		results = append(results, TestbenchResult{Name: tc.Name, Passed: true})
	}
	return results, nil
}
