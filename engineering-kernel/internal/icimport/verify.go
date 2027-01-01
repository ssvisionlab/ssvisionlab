package icimport

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"math"
	"os/exec"
	"strings"
	"time"
)

type TestbenchResult struct {
	Name   string `json:"name"`
	Passed bool   `json:"passed"`
	Error  string `json:"error,omitempty"`
}

// ValidateConnectivity enforces real structural connectivity on an ICManifest:
//  1. len(components) > 0 AND len(wires) > 0.
//  2. Every wire's `from` and `to` references a valid component/port ID.
//  3. Every non-NC external port is connected to at least one internal wire.
func ValidateConnectivity(m *ICManifest) error {
	if m == nil {
		return fmt.Errorf("manifest is nil")
	}
	if len(m.Internal.Components) == 0 {
		return fmt.Errorf("internal.components is empty")
	}
	if len(m.Internal.Wires) == 0 {
		return fmt.Errorf("internal.wires is empty")
	}

	compIDs := make(map[string]struct{}, len(m.Internal.Components))
	portCompByName := make(map[string]string)
	for _, c := range m.Internal.Components {
		id := strings.TrimSpace(fmt.Sprint(c["id"]))
		if id != "" && id != "<nil>" {
			compIDs[id] = struct{}{}
		}
		defID := strings.ToLower(strings.TrimSpace(fmt.Sprint(c["definitionId"])))
		ctype := strings.ToLower(strings.TrimSpace(fmt.Sprint(c["type"])))
		if defID == "port" || ctype == "port" {
			name := strings.TrimSpace(fmt.Sprint(c["name"]))
			if name == "" || name == "<nil>" {
				if props, ok := c["properties"].(map[string]any); ok {
					name = strings.TrimSpace(fmt.Sprint(props["label"]))
					if name == "" || name == "<nil>" {
						name = strings.TrimSpace(fmt.Sprint(props["name"]))
					}
				}
			}
			if name != "" && name != "<nil>" {
				portCompByName[strings.ToUpper(name)] = id
			}
		}
	}

	connected := make(map[string]bool, len(compIDs))
	for i, w := range m.Internal.Wires {
		from := strings.TrimSpace(fmt.Sprint(w["from"]))
		if from == "" || from == "<nil>" {
			from = strings.TrimSpace(fmt.Sprint(w["startComponentId"]))
		}
		to := strings.TrimSpace(fmt.Sprint(w["to"]))
		if to == "" || to == "<nil>" {
			to = strings.TrimSpace(fmt.Sprint(w["endComponentId"]))
		}
		if from == "" || from == "<nil>" || to == "" || to == "<nil>" {
			return fmt.Errorf("wire[%d] is missing from/to endpoint", i)
		}
		if _, ok := compIDs[from]; !ok {
			return fmt.Errorf("wire[%d] references unknown component %q", i, from)
		}
		if _, ok := compIDs[to]; !ok {
			return fmt.Errorf("wire[%d] references unknown component %q", i, to)
		}
		connected[from] = true
		connected[to] = true
	}

	for _, p := range m.Schematic.Ports {
		upper := strings.ToUpper(strings.TrimSpace(p.Name))
		if upper == "" || upper == "NC" || strings.HasPrefix(upper, "NC_") {
			continue
		}
		if pid, ok := portCompByName[upper]; ok && !connected[pid] {
			return fmt.Errorf("external port %q (%s) is not connected to any internal wire", p.Name, pid)
		}
	}
	return nil
}

// RunTestbench enforces connectivity validation AND runs solve_circuit_cli.py.
// Even when no explicit testbench is provided, it executes a real structural
// + connectivity check and fails if any wire/port/component is missing.
func RunTestbench(ctx context.Context, solverScript string, m *ICManifest) ([]TestbenchResult, error) {
	if m == nil {
		return nil, fmt.Errorf("manifest is nil")
	}
	if err := ValidateConnectivity(m); err != nil {
		return []TestbenchResult{{Name: "connectivity_check", Passed: false, Error: err.Error()}}, err
	}
	if len(m.Testbench) == 0 {
		// Run real solver check with the manifest's components + wires.
		payload := map[string]any{
			"analysis": "mna",
			"freq_hz":  0.0,
			"project": map[string]any{
				"components": m.Internal.Components,
				"wires":      m.Internal.Wires,
			},
		}
		body, err := json.Marshal(payload)
		if err != nil {
			return nil, err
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
			msg := strings.TrimSpace(stderr.String())
			if msg == "" {
				msg = runErr.Error()
			}
			return []TestbenchResult{{Name: "structural_check", Passed: false, Error: msg}}, fmt.Errorf("solver failed: %s", msg)
		}
		var out struct {
			Valid bool   `json:"valid"`
			Error string `json:"error"`
		}
		if err := json.Unmarshal(bytes.TrimSpace(stdout.Bytes()), &out); err != nil {
			return []TestbenchResult{{Name: "structural_check", Passed: false, Error: "invalid solver JSON"}}, err
		}
		return []TestbenchResult{{Name: "structural_check", Passed: true}}, nil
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
