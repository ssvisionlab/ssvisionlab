package icimport

import (
	"bufio"
	"fmt"
	"math"
	"strconv"
	"strings"
)

type spiceEndpoint struct {
	compID string
	pin    string
}

// ParseSpiceSubckt parses a standard SPICE .SUBCKT netlist (R, C, L, D, Q, M, X lines)
// into manifest.Internal.Components using Level-0 component_definitions slugs AND
// synthesizes explicit internal.Wires[] connecting every shared SPICE node group.
func ParseSpiceSubckt(spiceText string, meta *ICManifest) (*ICManifest, error) {
	if meta == nil {
		return nil, fmt.Errorf("meta manifest is required with --spice")
	}

	scanner := bufio.NewScanner(strings.NewReader(spiceText))
	inSubckt := false
	comps := make([]map[string]any, 0)
	wires := make([]map[string]any, 0)
	nodeGroups := make(map[string][]spiceEndpoint)
	nodeOrder := make([]string, 0)
	idx := 0

	addNodePin := func(nodeRaw, compID, pin string) {
		node := strings.ToUpper(strings.TrimSpace(nodeRaw))
		if node == "" {
			return
		}
		if _, exists := nodeGroups[node]; !exists {
			nodeOrder = append(nodeOrder, node)
		}
		nodeGroups[node] = append(nodeGroups[node], spiceEndpoint{compID: compID, pin: pin})
	}

	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "*") || strings.HasPrefix(line, ";") {
			continue
		}
		upper := strings.ToUpper(line)
		if strings.HasPrefix(upper, ".SUBCKT ") {
			inSubckt = true
			fields := strings.Fields(line)
			// Emit explicit port components for .SUBCKT external pins (fields[2:]).
			for pIdx, pName := range fields[2:] {
				pid := "p_" + pName
				comps = append(comps, map[string]any{
					"id": pid, "definitionId": "port", "type": "port", "name": pName,
					"x": 60, "y": 80 + pIdx*60, "rotation": 0,
					"properties": map[string]any{"name": pName, "label": pName},
				})
				addNodePin(pName, pid, "1")
			}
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
		x := 160 + (idx%4)*140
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
			addNodePin(fields[1], ref, "1")
			addNodePin(fields[2], ref, "2")
		case "C":
			val := parseSpiceValue(fields[3], 100e-9)
			comps = append(comps, map[string]any{
				"id": ref, "componentId": "capacitor", "definitionId": "capacitor", "type": "capacitor",
				"n1": fields[1], "n2": fields[2], "x": x, "y": y, "rotation": 0,
				"paramOverrides": map[string]any{"capacitance": val},
			})
			addNodePin(fields[1], ref, "1")
			addNodePin(fields[2], ref, "2")
		case "L":
			val := parseSpiceValue(fields[3], 1e-3)
			comps = append(comps, map[string]any{
				"id": ref, "componentId": "inductor", "definitionId": "inductor", "type": "inductor",
				"n1": fields[1], "n2": fields[2], "x": x, "y": y, "rotation": 0,
				"paramOverrides": map[string]any{"inductance": val},
			})
			addNodePin(fields[1], ref, "1")
			addNodePin(fields[2], ref, "2")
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
			addNodePin(fields[1], ref, "A")
			addNodePin(fields[2], ref, "K")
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
			addNodePin(fields[1], ref, "C")
			addNodePin(fields[2], ref, "B")
			addNodePin(fields[3], ref, "E")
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
			addNodePin(fields[1], ref, "D")
			addNodePin(fields[2], ref, "G")
			addNodePin(fields[3], ref, "S")
		case "X":
			subName := strings.ToLower(fields[len(fields)-1])
			comps = append(comps, map[string]any{
				"id": ref, "componentId": subName, "definitionId": "custom_ic", "type": "custom_ic",
				"icId": subName, "x": x, "y": y, "rotation": 0,
				"paramOverrides": map[string]any{},
			})
			for pIdx, nodeName := range fields[1 : len(fields)-1] {
				addNodePin(nodeName, ref, strconv.Itoa(pIdx+1))
			}
		}
	}

	if err := scanner.Err(); err != nil {
		return nil, err
	}
	if len(comps) == 0 {
		return nil, fmt.Errorf("no supported SPICE devices found inside .SUBCKT")
	}

	// Ensure ground node "0" / "GND" has an explicit ground symbol if referenced.
	for _, gName := range []string{"0", "GND"} {
		if eps, ok := nodeGroups[gName]; ok && len(eps) > 0 {
			gid := "gnd_0"
			hasGnd := false
			for _, ep := range eps {
				if ep.compID == gid {
					hasGnd = true
					break
				}
			}
			if !hasGnd {
				comps = append(comps, map[string]any{
					"id": gid, "componentId": "ground", "definitionId": "ground", "type": "ground",
					"x": 160, "y": 100 + ((idx/4)+1)*100, "rotation": 0,
				})
				addNodePin(gName, gid, "1")
			}
			break
		}
	}

	// Synthesize explicit wires[] connecting every endpoint sharing a SPICE node.
	for _, node := range nodeOrder {
		eps := nodeGroups[node]
		if len(eps) < 2 {
			continue
		}
		anchor := eps[0]
		for i := 1; i < len(eps); i++ {
			target := eps[i]
			wires = append(wires, map[string]any{
				"id":               fmt.Sprintf("w_%s_%d", node, i),
				"from":             anchor.compID,
				"fromPin":          anchor.pin,
				"to":               target.compID,
				"toPin":            target.pin,
				"startComponentId": anchor.compID,
				"startPin":         anchor.pin,
				"endComponentId":   target.compID,
				"endPin":           target.pin,
				"net":              node,
			})
		}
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
