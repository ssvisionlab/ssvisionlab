package icimport

import (
	"bufio"
	"fmt"
	"math"
	"strconv"
	"strings"
)

// ParseSpiceSubckt parses a standard SPICE .SUBCKT netlist (R, C, L, D, Q, M, X lines)
// into manifest.Internal.Components using Level-0 component_definitions slugs.
func ParseSpiceSubckt(spiceText string, meta *ICManifest) (*ICManifest, error) {
	if meta == nil {
		return nil, fmt.Errorf("meta manifest is required with --spice")
	}

	scanner := bufio.NewScanner(strings.NewReader(spiceText))
	inSubckt := false
	comps := make([]map[string]any, 0)
	wires := make([]map[string]any, 0)
	idx := 0

	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "*") || strings.HasPrefix(line, ";") {
			continue
		}
		upper := strings.ToUpper(line)
		if strings.HasPrefix(upper, ".SUBCKT ") {
			inSubckt = true
			continue
		}
		if strings.HasPrefix(upper, ".ENDS") {
			break
		}
		if !inSubckt || strings.HasPrefix(line, ".") {
			continue
		}

		fields := strings.Fields(line)
		if len(fields) < 4 {
			continue
		}
		ref := fields[0]
		prefix := strings.ToUpper(ref[:1])
		x := 100 + (idx%4)*140
		y := 100 + (idx/4)*100
		idx++

		switch prefix {
		case "R":
			val := parseSpiceValue(fields[3], 1000.0)
			comps = append(comps, map[string]any{
				"id": ref, "componentId": "resistor", "definitionId": "resistor", "type": "resistor",
				"n1": fields[1], "n2": fields[2], "x": x, "y": y, "rotation": 0,
				"paramOverrides": map[string]any{"resistance": val},
			})
		case "C":
			val := parseSpiceValue(fields[3], 100e-9)
			comps = append(comps, map[string]any{
				"id": ref, "componentId": "capacitor", "definitionId": "capacitor", "type": "capacitor",
				"n1": fields[1], "n2": fields[2], "x": x, "y": y, "rotation": 0,
				"paramOverrides": map[string]any{"capacitance": val},
			})
		case "L":
			val := parseSpiceValue(fields[3], 1e-3)
			comps = append(comps, map[string]any{
				"id": ref, "componentId": "inductor", "definitionId": "inductor", "type": "inductor",
				"n1": fields[1], "n2": fields[2], "x": x, "y": y, "rotation": 0,
				"paramOverrides": map[string]any{"inductance": val},
			})
		case "D":
			model := strings.ToUpper(fields[3])
			slug := "diode"
			if strings.Contains(model, "LED") {
				slug = "led"
			} else if strings.Contains(model, "ZEN") || strings.Contains(model, "DZ") {
				slug = "zener_diode"
			}
			comps = append(comps, map[string]any{
				"id": ref, "componentId": slug, "definitionId": slug, "type": slug,
				"n1": fields[1], "n2": fields[2], "x": x, "y": y, "rotation": 0,
				"paramOverrides": map[string]any{},
			})
		case "Q":
			if len(fields) < 5 {
				continue
			}
			model := strings.ToUpper(fields[4])
			slug := "bjt_npn"
			if strings.Contains(model, "PNP") {
				slug = "bjt_pnp"
			}
			comps = append(comps, map[string]any{
				"id": ref, "componentId": slug, "definitionId": slug, "type": slug,
				"collector": fields[1], "base": fields[2], "emitter": fields[3], "x": x, "y": y, "rotation": 0,
				"paramOverrides": map[string]any{},
			})
		case "M":
			if len(fields) < 6 {
				continue
			}
			model := strings.ToUpper(fields[5])
			slug := "mosfet_n"
			if strings.Contains(model, "PMOS") || strings.Contains(model, "PCH") || strings.HasPrefix(model, "P") {
				slug = "mosfet_p"
			}
			comps = append(comps, map[string]any{
				"id": ref, "componentId": slug, "definitionId": slug, "type": slug,
				"drain": fields[1], "gate": fields[2], "source": fields[3], "x": x, "y": y, "rotation": 0,
				"paramOverrides": map[string]any{},
			})
		case "X":
			subName := strings.ToLower(fields[len(fields)-1])
			comps = append(comps, map[string]any{
				"id": ref, "componentId": subName, "definitionId": "custom_ic", "type": "custom_ic",
				"icId": subName, "x": x, "y": y, "rotation": 0,
				"paramOverrides": map[string]any{},
			})
		}
	}

	if err := scanner.Err(); err != nil {
		return nil, err
	}
	if len(comps) == 0 {
		return nil, fmt.Errorf("no supported SPICE devices found inside .SUBCKT")
	}

	out := *meta
	out.Internal = InternalSpec{Components: comps, Wires: wires}
	return &out, nil
}

func parseSpiceValue(raw string, fallback float64) float64 {
	s := strings.TrimSpace(raw)
	if s == "" {
		return fallback
	}
	lower := strings.ToLower(s)
	mult := 1.0
	switch {
	case strings.HasSuffix(lower, "meg"):
		mult = 1e6
		lower = strings.TrimSuffix(lower, "meg")
	case strings.HasSuffix(lower, "g"):
		mult = 1e9
		lower = strings.TrimSuffix(lower, "g")
	case strings.HasSuffix(lower, "k"):
		mult = 1e3
		lower = strings.TrimSuffix(lower, "k")
	case strings.HasSuffix(lower, "m"):
		mult = 1e-3
		lower = strings.TrimSuffix(lower, "m")
	case strings.HasSuffix(lower, "u"):
		mult = 1e-6
		lower = strings.TrimSuffix(lower, "u")
	case strings.HasSuffix(lower, "n"):
		mult = 1e-9
		lower = strings.TrimSuffix(lower, "n")
	case strings.HasSuffix(lower, "p"):
		mult = 1e-12
		lower = strings.TrimSuffix(lower, "p")
	case strings.HasSuffix(lower, "f"):
		mult = 1e-15
		lower = strings.TrimSuffix(lower, "f")
	}
	v, err := strconv.ParseFloat(strings.TrimSpace(lower), 64)
	if err != nil || math.IsNaN(v) || math.IsInf(v, 0) {
		return fallback
	}
	return v * mult
}
