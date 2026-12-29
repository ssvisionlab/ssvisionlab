package api

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"math"
	"net/http"
	"sort"
	"strings"

	"github.com/gin-gonic/gin"
)

const maxExplainCircuitBodyBytes = 4 << 20 // 4 MiB

type explainCircuitRequest struct {
	Analysis        string          `json:"analysis"`
	Project         json.RawMessage `json:"project"`
	SolverOutput    json.RawMessage `json:"solverOutput"`
	StudentQuestion string          `json:"studentQuestion"`
}

type explainCircuitResponse struct {
	Explanation  string   `json:"explanation"`
	Provider     string   `json:"provider"`
	KeyTakeaways []string `json:"keyTakeaways"`
}

type mnaBranch struct {
	Type           string `json:"type"`
	VDrop          any    `json:"v_drop"`
	CurrentN1ToN2  any    `json:"current_n1_to_n2"`
	PowerW         float64 `json:"power_w"`
}

type mnaPayload struct {
	Valid           bool                 `json:"valid"`
	Error           string               `json:"error"`
	Mode            string               `json:"mode"`
	FreqHz          float64              `json:"freq_hz"`
	NodeVoltages    map[string]any       `json:"nodeVoltages"`
	BranchCurrents  map[string]any       `json:"branchCurrents"`
	Powers          map[string]float64   `json:"powers"`
	Branches        map[string]mnaBranch `json:"branches"`
	KCLMaxResidualA float64              `json:"kcl_max_residual_a"`
}

type fullSolverOutput struct {
	Valid           bool                 `json:"valid"`
	Error           string               `json:"error"`
	Mode            string               `json:"mode"`
	FreqHz          float64              `json:"freq_hz"`
	NodeVoltages    map[string]any       `json:"nodeVoltages"`
	BranchCurrents  map[string]any       `json:"branchCurrents"`
	Powers          map[string]float64   `json:"powers"`
	Branches        map[string]mnaBranch `json:"branches"`
	KCLMaxResidualA float64              `json:"kcl_max_residual_a"`
	Ideal           *mnaPayload          `json:"ideal"`
	RealWorld       *mnaPayload          `json:"realWorld"`
	Port            []string             `json:"port"`
	VTh             any                  `json:"v_th"`
	ZTh             any                  `json:"z_th"`
	INorton         any                  `json:"i_norton"`
	ZLoadMPT        any                  `json:"z_load_mpt"`
	PMaxW           *float64             `json:"p_max_w"`
	Contributions   []struct {
		ActiveSource string         `json:"active_source"`
		NodeVoltages map[string]any `json:"nodeVoltages"`
		Valid        bool           `json:"valid"`
	} `json:"contributions"`
	Total  *mnaPayload    `json:"total"`
	Values map[string]int `json:"values"`
	Steps  []string       `json:"steps"`
}

func registerExplainCircuitRoute(router *gin.Engine, log *slog.Logger) {
	router.POST("/api/explain-circuit", explainCircuitHandler(log))
}

// explainCircuitHandler generates a deterministic, zero-key, plain-English
// explanation strictly from the exact numbers inside solverOutput.
func explainCircuitHandler(log *slog.Logger) gin.HandlerFunc {
	return func(c *gin.Context) {
		body, err := io.ReadAll(io.LimitReader(c.Request.Body, maxExplainCircuitBodyBytes+1))
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "failed to read request body"})
			return
		}
		if len(body) > maxExplainCircuitBodyBytes {
			c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": "request body too large"})
			return
		}

		var req explainCircuitRequest
		if err := json.Unmarshal(body, &req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid JSON payload"})
			return
		}
		if len(bytes.TrimSpace(req.SolverOutput)) == 0 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "solverOutput is required"})
			return
		}

		var out fullSolverOutput
		if err := json.Unmarshal(req.SolverOutput, &out); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid solverOutput JSON"})
			return
		}

		analysis := strings.ToLower(strings.TrimSpace(req.Analysis))
		if analysis == "" {
			if out.Ideal != nil && out.RealWorld != nil {
				analysis = "diff"
			} else if out.VTh != nil {
				analysis = "thevenin"
			} else if len(out.Contributions) > 0 {
				analysis = "superposition"
			} else if len(out.Values) > 0 {
				analysis = "logic"
			} else {
				analysis = "mna"
			}
		}

		explanation, takeaways := buildDeterministicExplanation(analysis, out, req.StudentQuestion)
		if log != nil {
			log.Info("explain-circuit served (key-free deterministic tutor)", "analysis", analysis)
		}

		c.JSON(http.StatusOK, explainCircuitResponse{
			Explanation:  explanation,
			Provider:     "deterministic-tutor",
			KeyTakeaways: takeaways,
		})
	}
}

func fmtAny(v any, unit string) string {
	switch x := v.(type) {
	case float64:
		if unit == "A" {
			abs := math.Abs(x)
			if abs >= 1 {
				return fmt.Sprintf("%.4f A", x)
			}
			if abs >= 1e-3 {
				return fmt.Sprintf("%.3f mA", x*1e3)
			}
			return fmt.Sprintf("%.2f µA", x*1e6)
		}
		if unit == "W" {
			abs := math.Abs(x)
			if abs >= 1 {
				return fmt.Sprintf("%.4f W", x)
			}
			if abs >= 1e-3 {
				return fmt.Sprintf("%.3f mW", x*1e3)
			}
			return fmt.Sprintf("%.2f µW", x*1e6)
		}
		if unit == "V" {
			return fmt.Sprintf("%.6g V", x)
		}
		if unit == "Ω" {
			return fmt.Sprintf("%.6g Ω", x)
		}
		return fmt.Sprintf("%.6g", x)
	case map[string]any:
		mag, _ := x["mag"].(float64)
		deg, _ := x["deg"].(float64)
		if unit != "" {
			return fmt.Sprintf("%.4f %s ∠ %.2f°", mag, unit, deg)
		}
		return fmt.Sprintf("%.4f ∠ %.2f°", mag, deg)
	default:
		return fmt.Sprintf("%v", v)
	}
}

func sortedKeys[V any](m map[string]V) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}

func asFloat(v any) (float64, bool) {
	if f, ok := v.(float64); ok {
		return f, true
	}
	if m, ok := v.(map[string]any); ok {
		if mag, ok := m["mag"].(float64); ok {
			return mag, true
		}
	}
	return 0, false
}

func buildDeterministicExplanation(analysis string, out fullSolverOutput, question string) (string, []string) {
	var b strings.Builder
	takeaways := []string{}

	if !out.Valid && out.Error != "" {
		return fmt.Sprintf("The solver could not complete this circuit: %s. Fix the reported topology issue (for example, add a ground reference node or break a shorted voltage loop) and re-run Solve.", out.Error),
			[]string{"Solver reported: " + out.Error}
	}

	switch analysis {
	case "diff":
		b.WriteString("(a) Governing Laws: Ohm's Law (V = I·R), Kirchhoff's Voltage Law (KVL), and Kirchhoff's Current Law (KCL) solved via Modified Nodal Analysis (MNA).\n\n")
		if out.Ideal != nil && out.Ideal.Valid {
			b.WriteString("(b) Ideal Pass (zero-ohm wires, zero internal resistance / ESR / DCR):\n")
			for _, n := range sortedKeys(out.Ideal.NodeVoltages) {
				b.WriteString(fmt.Sprintf("  • Node %s = %s\n", n, fmtAny(out.Ideal.NodeVoltages[n], "V")))
			}
			for _, id := range sortedKeys(out.Ideal.BranchCurrents) {
				p := out.Ideal.Powers[id]
				b.WriteString(fmt.Sprintf("  • %s: I = %s, P = %s\n", id, fmtAny(out.Ideal.BranchCurrents[id], "A"), fmtAny(p, "W")))
			}
			b.WriteString(fmt.Sprintf("  • KCL max residual = %.2e A\n\n", out.Ideal.KCLMaxResidualA))
			takeaways = append(takeaways, fmt.Sprintf("Ideal KCL residual: %.2e A", out.Ideal.KCLMaxResidualA))
		}
		if out.RealWorld != nil && out.RealWorld.Valid {
			b.WriteString("(c) Ideal vs Real-World Difference (including R_int, ESR, DCR, and AWG22 wire resistance):\n")
			var lossLines []string
			for _, id := range sortedKeys(out.RealWorld.Branches) {
				br := out.RealWorld.Branches[id]
				if strings.HasSuffix(id, "_RINT") {
					vdrop := fmtAny(br.VDrop, "V")
					if vf, ok := asFloat(br.VDrop); ok && math.Abs(vf) < 1 {
						vdrop = fmt.Sprintf("%.3f mV", math.Abs(vf)*1e3)
					}
					lossLines = append(lossLines, fmt.Sprintf("  • Internal source drop (%s): %s, P = %s", id, vdrop, fmtAny(br.PowerW, "W")))
				} else if strings.HasSuffix(id, "_ESR") {
					lossLines = append(lossLines, fmt.Sprintf("  • Capacitor ESR drop (%s): %s, P = %s", id, fmtAny(br.VDrop, "V"), fmtAny(br.PowerW, "W")))
				} else if strings.HasSuffix(id, "_DCR") {
					lossLines = append(lossLines, fmt.Sprintf("  • Inductor DCR drop (%s): %s, P = %s", id, fmtAny(br.VDrop, "V"), fmtAny(br.PowerW, "W")))
				} else if strings.HasPrefix(id, "W_") {
					if vf, ok := asFloat(br.VDrop); ok && math.Abs(vf) > 0 {
						lossLines = append(lossLines, fmt.Sprintf("  • AWG22 wire drop (%s): %.3f mV, P = %s", id, math.Abs(vf)*1e3, fmtAny(br.PowerW, "W")))
					}
				}
			}
			if out.Ideal != nil && out.Ideal.Valid {
				for _, id := range sortedKeys(out.Ideal.BranchCurrents) {
					rb, hasReal := out.RealWorld.BranchCurrents[id]
					if !hasReal {
						continue
					}
					b.WriteString(fmt.Sprintf("  • %s current: %s (ideal) vs %s (real-world)\n", id, fmtAny(out.Ideal.BranchCurrents[id], "A"), fmtAny(rb, "A")))
					if !strings.HasPrefix(id, "B") && !strings.HasPrefix(id, "V") {
						takeaways = append(takeaways, fmt.Sprintf("%s: %s ideal vs %s real-world", id, fmtAny(out.Ideal.BranchCurrents[id], "A"), fmtAny(rb, "A")))
					}
				}
			}
			for _, line := range lossLines {
				b.WriteString(line + "\n")
			}
			b.WriteString(fmt.Sprintf("  • Real-World KCL max residual = %.2e A\n", out.RealWorld.KCLMaxResidualA))
			for _, id := range sortedKeys(out.RealWorld.Powers) {
				p := math.Abs(out.RealWorld.Powers[id])
				if p > 0.25 {
					b.WriteString(fmt.Sprintf("  • Power warning: %s dissipates %s (> 0.25 W standard 1/4W resistor limit)\n", id, fmtAny(p, "W")))
					takeaways = append(takeaways, fmt.Sprintf("%s exceeds 1/4W rating (%s)", id, fmtAny(p, "W")))
				}
			}
			b.WriteString("\n")
		}
		b.WriteString("(d) Practical Hardware Tip: Keep standard 1/4W (250 mW) resistors under ~125 mW for safe thermal margin, and keep high-current wires short or thicker than 22 AWG to minimize IR drops.")

	case "thevenin":
		portStr := "A, B"
		if len(out.Port) == 2 {
			portStr = out.Port[0] + ", " + out.Port[1]
		}
		b.WriteString("(a) Governing Laws: Thevenin's Theorem, Norton's Theorem, and the Maximum Power Transfer (MPT) Theorem.\n\n")
		b.WriteString(fmt.Sprintf("(b) Step-by-Step Results at port (%s):\n", portStr))
		if len(out.Steps) > 0 {
			for _, s := range out.Steps {
				b.WriteString("  • " + s + "\n")
			}
		} else {
			b.WriteString(fmt.Sprintf("  • V_th = %s, Z_th = %s, I_N = %s\n", fmtAny(out.VTh, "V"), fmtAny(out.ZTh, "Ω"), fmtAny(out.INorton, "A")))
		}
		if out.PMaxW != nil {
			b.WriteString(fmt.Sprintf("\n(c) Maximum Power Transfer: Match your load to Z_load = %s to deliver P_max = %s.\n\n", fmtAny(out.ZLoadMPT, "Ω"), fmtAny(*out.PMaxW, "W")))
			takeaways = append(takeaways, fmt.Sprintf("V_th = %s, Z_th = %s, P_max = %s", fmtAny(out.VTh, "V"), fmtAny(out.ZTh, "Ω"), fmtAny(*out.PMaxW, "W")))
		} else {
			takeaways = append(takeaways, fmt.Sprintf("V_th = %s, Z_th = %s", fmtAny(out.VTh, "V"), fmtAny(out.ZTh, "Ω")))
		}
		b.WriteString("(d) Practical Hardware Tip: At MPT (Z_load = Z_th*), efficiency is 50%—great for RF/sensor signal transfer, whereas power supplies intentionally keep source impedance much lower than the load.")

	case "superposition":
		b.WriteString("(a) Governing Law: Superposition Theorem for linear circuits (each independent source acts alone while other independent voltage sources are shorted and current sources are opened).\n\n")
		b.WriteString("(b) Individual Source Contributions:\n")
		for _, c := range out.Contributions {
			var parts []string
			for _, n := range sortedKeys(c.NodeVoltages) {
				if n == "0" {
					continue
				}
				parts = append(parts, fmt.Sprintf("%s=%s", n, fmtAny(c.NodeVoltages[n], "V")))
			}
			b.WriteString(fmt.Sprintf("  • %s alone: %s\n", c.ActiveSource, strings.Join(parts, ", ")))
		}
		if out.Total != nil && out.Total.Valid {
			b.WriteString("\n(c) Combined Total Response:\n")
			for _, n := range sortedKeys(out.Total.NodeVoltages) {
				b.WriteString(fmt.Sprintf("  • Node %s = %s\n", n, fmtAny(out.Total.NodeVoltages[n], "V")))
			}
			takeaways = append(takeaways, fmt.Sprintf("%d independent source(s) superposed; KCL residual %.2e A", len(out.Contributions), out.Total.KCLMaxResidualA))
		}
		b.WriteString("\n(d) Practical Hardware Tip: Superposition applies directly to voltages and currents, NEVER to power (because P = I²R is nonlinear).")

	case "logic":
		b.WriteString("(a) Governing Law: Boolean Algebra and Combinational Logic Gate Evaluation.\n\n")
		b.WriteString("(b) Step-by-Step Gate Evaluation:\n")
		for _, s := range out.Steps {
			b.WriteString("  • " + s + "\n")
		}
		b.WriteString("\n(c) Final Node Logic States: ")
		var states []string
		for _, k := range sortedKeys(out.Values) {
			states = append(states, fmt.Sprintf("%s=%d", k, out.Values[k]))
		}
		b.WriteString(strings.Join(states, ", ") + "\n\n")
		takeaways = append(takeaways, "Logic states: "+strings.Join(states, ", "))
		b.WriteString("(d) Practical Hardware Tip: Always tie unused CMOS logic inputs to VCC or GND—never leave them floating, or switching noise can cause random outputs and wasted current.")

	default: // mna
		if out.Mode == "AC" {
			b.WriteString(fmt.Sprintf("(a) Governing Laws: Complex Phasor Modified Nodal Analysis (MNA) at %.4g Hz using impedances Z_R = R, Z_L = j·2πfL, Z_C = 1/(j·2πfC).\n\n", out.FreqHz))
		} else {
			b.WriteString("(a) Governing Laws: Ohm's Law (V = I·R), KVL, and KCL solved via Modified Nodal Analysis (MNA).\n\n")
		}
		b.WriteString("(b) Node Voltages & Branch Results:\n")
		for _, n := range sortedKeys(out.NodeVoltages) {
			b.WriteString(fmt.Sprintf("  • Node %s = %s\n", n, fmtAny(out.NodeVoltages[n], "V")))
		}
		for _, id := range sortedKeys(out.BranchCurrents) {
			p := out.Powers[id]
			b.WriteString(fmt.Sprintf("  • %s: I = %s, P = %s\n", id, fmtAny(out.BranchCurrents[id], "A"), fmtAny(p, "W")))
		}
		b.WriteString(fmt.Sprintf("  • KCL max residual = %.2e A\n\n", out.KCLMaxResidualA))
		takeaways = append(takeaways, fmt.Sprintf("Mode: %s | KCL max residual: %.2e A", out.Mode, out.KCLMaxResidualA))
		b.WriteString("(d) Practical Hardware Tip: Verify that the real power dissipated in every resistor stays below its package rating (typically 0.25 W for axial carbon/metal-film parts).")
	}

	if q := strings.TrimSpace(question); q != "" {
		ql := strings.ToLower(q)
		b.WriteString("\n\nAnswer to your question (\"" + q + "\"): ")
		switch {
		case strings.Contains(ql, "why") && (strings.Contains(ql, "diff") || strings.Contains(ql, "drop") || strings.Contains(ql, "loss") || strings.Contains(ql, "real")):
			b.WriteString("Real-world currents are slightly lower than ideal because real batteries/sources have internal resistance (R_int), capacitors have ESR, inductors have DCR, and physical copper wires have resistance R = ρ·L/A that consumes a small voltage drop.")
		case strings.Contains(ql, "watt") || strings.Contains(ql, "power") || strings.Contains(ql, "heat") || strings.Contains(ql, "burn"):
			b.WriteString("Power equals V × I. Keep each standard 1/4W (250 mW) resistor well below 0.25 W (ideally ≤ 125 mW) to avoid overheating.")
		case strings.Contains(ql, "kcl"):
			b.WriteString("KCL says the sum of currents entering every node equals the sum leaving it. A tiny max residual (near 0 A or 1e-13 A floating-point noise) confirms the solution obeys conservation of charge.")
		case strings.Contains(ql, "ground") || strings.Contains(ql, "gnd"):
			b.WriteString("Ground (node 0) is the 0 V reference point that makes every node voltage uniquely defined. Every circuit needs at least one ground node for MNA to solve.")
		default:
			b.WriteString("All numbers above come directly from the deterministic MNA solver—try switching to Ideal vs Real-World Diff or Superposition to inspect each contribution separately.")
		}
	}

	return b.String(), takeaways
}
