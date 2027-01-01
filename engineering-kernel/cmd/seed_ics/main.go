package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"strings"
	"text/tabwriter"

	"ssvisionlab/engineering-kernel/internal/api"
	"ssvisionlab/engineering-kernel/internal/config"
	"ssvisionlab/engineering-kernel/internal/crypto"
	"ssvisionlab/engineering-kernel/internal/infrastructure/db"
)

const (
	officialAuthorID   = "ssvisionlab-official"
	officialAuthorName = "SSVISIONLAB Official"
)

type seedResult struct {
	name       string
	level      string
	visibility string
	verified   bool
	status     string
	detail     string
}

func main() {
	force := flag.Bool("force", false, "Overwrite existing official ICs (re-encrypts version 1)")
	cleanStale := flag.Bool("clean-stale", false, "Delete legacy CMOS NOT/NAND/NOR and orphaned duplicate official rows")
	flag.Parse()

	cfg := config.New()
	if cfg.DatabaseURL == "" {
		fmt.Fprintln(os.Stderr, "ERROR: DATABASE_URL is required to run seed_ics")
		os.Exit(1)
	}
	if cfg.ICEncryptionKey == "" {
		fmt.Fprintln(os.Stderr, "ERROR: IC_ENCRYPTION_KEY is required to encrypt internal_netlist_enc")
		os.Exit(1)
	}

	ctx := context.Background()
	pool, err := db.ConnectPool(ctx, cfg.DatabaseURL)
	if err != nil {
		fmt.Fprintf(os.Stderr, "ERROR: failed to connect to PostgreSQL: %v\n", err)
		os.Exit(1)
	}
	defer pool.Close()

	cipher, err := crypto.NewCipher(cfg.ICEncryptionKey)
	if err != nil {
		fmt.Fprintf(os.Stderr, "ERROR: invalid IC_ENCRYPTION_KEY: %v\n", err)
		os.Exit(1)
	}

	store := api.NewCustomICStore(pool, cipher)
	catalog := buildStarterCatalog()
	levelMap := catalogLevels()
	slugMap := catalogSlugs()

	results := make([]seedResult, 0, len(catalog))
	hasFailure := false
	keepIDs := make(map[string]bool, len(catalog))

	// Exclude removed demo/educational MODULE entries from seeding.
	removedSlugs := map[string]bool{
		"voltage_divider_1_2":       true,
		"rc_low_pass_filter":        true,
		"protected_logic_core_demo": true,
		"half_adder":                true,
		"full_adder":                true,
		"mux_2to1":                  true,
		"decoder_2to4":              true,
		"sr_latch_nand":             true,
		"timer_555":                 true,
	}

	for _, req := range catalog {
		if req.Slug == "" {
			req.Slug = slugMap[req.DisplayName]
		}
		if removedSlugs[req.Slug] {
			continue
		}
		populateOfficialMetadata(&req)
		lvl := levelMap[req.DisplayName]
		// Match by canonical (author_id, slug) first, then fall back to display_name (and legacy CMOS names).
		var existingID string
		var found bool
		var err error
		if req.Slug != "" {
			existingID, found, err = store.FindByAuthorAndSlug(ctx, officialAuthorID, req.Slug)
		}
		if err == nil && !found {
			existingID, found, err = store.FindByAuthorAndName(ctx, officialAuthorID, req.DisplayName)
		}
		if err == nil && !found {
			legacy := map[string]string{
				"NOT Gate":  "CMOS NOT",
				"NAND Gate": "CMOS NAND",
				"NOR Gate":  "CMOS NOR",
			}[req.DisplayName]
			if legacy != "" {
				existingID, found, err = store.FindByAuthorAndName(ctx, officialAuthorID, legacy)
			}
		}
		if err != nil {
			hasFailure = true
			results = append(results, seedResult{req.DisplayName, lvl, req.Visibility, false, "FAILED", err.Error()})
			continue
		}

		if found && !*force {
			keepIDs[existingID] = true
			results = append(results, seedResult{req.DisplayName, lvl, req.Visibility, true, "SKIPPED", "already exists"})
			continue
		}

		if found && *force {
			keepIDs[existingID] = true
			verified := api.RunSolverSanityCheck(ctx, req.Internal, req.Ports)
			if _, err := store.OverwriteVersion1(ctx, existingID, req, verified); err != nil {
				hasFailure = true
				results = append(results, seedResult{req.DisplayName, lvl, req.Visibility, verified, "FAILED", err.Error()})
				continue
			}
			results = append(results, seedResult{req.DisplayName, lvl, req.Visibility, verified, "UPDATED", "--force"})
			continue
		}

		published, err := store.PublishIC(ctx, officialAuthorID, officialAuthorName, req)
		if err != nil {
			hasFailure = true
			results = append(results, seedResult{req.DisplayName, lvl, req.Visibility, false, "FAILED", err.Error()})
			continue
		}
		keepIDs[published.ID] = true
		results = append(results, seedResult{req.DisplayName, lvl, req.Visibility, published.Verified, "CREATED", published.ID})
	}

	if *cleanStale {
		staleNames := map[string]bool{
			"CMOS NOT":                       true,
			"CMOS NAND":                      true,
			"CMOS NOR":                       true,
			"CD4017B Decade Counter":         true,
			"L293D Quadruple Half-H Driver":  true,
			"SN74HC138 3-to-8 Decoder":       true,
			"SN74HC151 8-to-1 Multiplexer":   true,
			"SN74HC595 8-Bit Shift Register": true,
			"Voltage Divider (1:2)":          true,
			"RC Low-Pass Filter":             true,
			"Protected Logic Core (Demo)":    true,
			"Half Adder":                     true,
			"Full Adder":                     true,
			"2:1 Multiplexer":                true,
			"2-to-4 Decoder":                 true,
			"SR Latch (NAND)":                true,
		}
		if items, err := store.List(ctx, "mine", "", officialAuthorID); err == nil {
			for _, it := range items {
				if staleNames[it.DisplayName] || removedSlugs[it.Slug] || it.DisplayName == "555 Timer" {
					if dErr := store.DeleteByID(ctx, it.ID); dErr == nil {
						results = append(results, seedResult{it.DisplayName, "STALE", it.Visibility, false, "DELETED", it.ID})
					}
					continue
				}
				if keepIDs[it.ID] {
					continue
				}
			}
		}
	}

	fmt.Println("\nSSVISIONLAB Official Hierarchical Custom IC Seeder")
	fmt.Println(strings.Repeat("-", 92))
	tw := tabwriter.NewWriter(os.Stdout, 0, 0, 3, ' ', 0)
	fmt.Fprintln(tw, "IC NAME\tLEVEL\tVISIBILITY\tVERIFIED\tSTATUS\tDETAIL")
	for _, r := range results {
		fmt.Fprintf(tw, "%s\t%s\t%s\t%t\t%s\t%s\n", r.name, r.level, r.visibility, r.verified, r.status, r.detail)
	}
	_ = tw.Flush()
	fmt.Println(strings.Repeat("-", 92))

	if hasFailure {
		os.Exit(1)
	}
}

func mustJSON(v any) json.RawMessage {
	b, err := json.Marshal(v)
	if err != nil {
		panic(err)
	}
	return b
}

func portComp(id, name, direction, side string, order, x, y int) map[string]any {
	return map[string]any{
		"id":           id,
		"type":         "port",
		"definitionId": "port",
		"name":         name,
		"direction":    direction,
		"side":         side,
		"order":        order,
		"x":            x,
		"y":            y,
		"rotation":     0,
		"properties": map[string]any{
			"name":      name,
			"label":     name,
			"direction": direction,
			"side":      side,
			"order":     order,
		},
	}
}

func primComp(id, defID string, x, y, rotation int, props map[string]any) map[string]any {
	if props == nil {
		props = map[string]any{}
	}
	if _, ok := props["label"]; !ok {
		props["label"] = id
	}
	return map[string]any{
		"id":           id,
		"type":         defID,
		"definitionId": defID,
		"x":            x,
		"y":            y,
		"rotation":     rotation,
		"properties":   props,
	}
}

// subICComp references another official IC by its catalog slug so X-Ray mode
// and recursive flattening can drill down level-by-level to Level 0 transistors.
func subICComp(id, refSlug, displayName string, x, y int, portBindings map[string]string) map[string]any {
	return map[string]any{
		"id":           id,
		"type":         "custom_ic",
		"definitionId": "custom_ic",
		"icId":         refSlug,
		"refSlug":      refSlug,
		"x":            x,
		"y":            y,
		"rotation":     0,
		"portBindings": portBindings,
		"properties": map[string]any{
			"label":       id,
			"displayName": displayName,
			"icId":        refSlug,
		},
	}
}

func resistorComp(id string, x, y, rotation, resistance int) map[string]any {
	return primComp(id, "resistor", x, y, rotation, map[string]any{"resistance": resistance, "label": id})
}

func capacitorComp(id string, x, y, rotation int, capacitance float64) map[string]any {
	return primComp(id, "capacitor", x, y, rotation, map[string]any{"capacitance": capacitance, "label": id})
}

func wire(id, from, fromPin, to, toPin string, points [][2]int) map[string]any {
	pts := make([]map[string]int, len(points))
	for i, p := range points {
		pts[i] = map[string]int{"x": p[0], "y": p[1]}
	}
	return map[string]any{
		"id":      id,
		"from":    from,
		"fromPin": fromPin,
		"to":      to,
		"toPin":   toPin,
		"points":  pts,
	}
}

func buildInternal(comps, wires []map[string]any) api.CustomICInternal {
	return api.CustomICInternal{
		Components: mustJSON(comps),
		Wires:      mustJSON(wires),
	}
}

func populateOfficialMetadata(req *api.PublishCustomICRequest) {
	switch req.Slug {
	case "cmos_not", "cmos_nand", "cmos_nor", "and_gate", "or_gate", "xor_gate", "xnor_gate", "buffer_gate", "tristate_buffer":
		req.PartNumber = ""
		req.Schematic = mustJSON(map[string]any{"shape": "gate"})
		req.Physical = json.RawMessage(`{}`)
		req.Limits = mustJSON(map[string]any{"vccMin": 2, "vccMax": 6, "maxPinCurrentMa": 25, "maxPowerMw": 500})
	case "lm741_opamp":
		req.PartNumber = "LM741"
		req.Schematic = mustJSON(map[string]any{"shape": "opamp_triangle"})
		req.Physical = mustJSON(map[string]any{
			"package": "DIP-8", "pinCount": 8,
			"pinMap": []map[string]any{
				{"pin": 1, "portId": "NC", "label": "OS1", "role": "nc"},
				{"pin": 2, "portId": "IN-", "label": "IN-", "role": "input"},
				{"pin": 3, "portId": "IN+", "label": "IN+", "role": "input"},
				{"pin": 4, "portId": "V-", "label": "V-", "role": "power"},
				{"pin": 5, "portId": "NC", "label": "OS2", "role": "nc"},
				{"pin": 6, "portId": "OUT", "label": "OUT", "role": "output"},
				{"pin": 7, "portId": "V+", "label": "V+", "role": "power"},
				{"pin": 8, "portId": "NC", "label": "NC", "role": "nc"},
			},
		})
		req.Limits = mustJSON(map[string]any{"vccMin": 5, "vccMax": 18, "maxPinCurrentMa": 25, "maxPowerMw": 500})
	case "seven_segment_cc", "seven_segment_ca":
		if req.Slug == "seven_segment_cc" {
			req.PartNumber = "5161AS"
		} else {
			req.PartNumber = "5161BS"
		}
		req.Schematic = mustJSON(map[string]any{"shape": "seven_segment"})
		req.Physical = mustJSON(map[string]any{
			"package": "DIP-10-7SEG", "pinCount": 10,
			"pinMap": []map[string]any{
				{"pin": 1, "portId": "e", "label": "e", "role": "input"},
				{"pin": 2, "portId": "d", "label": "d", "role": "input"},
				{"pin": 3, "portId": "COM", "label": "COM", "role": "power"},
				{"pin": 4, "portId": "c", "label": "c", "role": "input"},
				{"pin": 5, "portId": "dp", "label": "dp", "role": "input"},
				{"pin": 6, "portId": "b", "label": "b", "role": "input"},
				{"pin": 7, "portId": "a", "label": "a", "role": "input"},
				{"pin": 8, "portId": "COM2", "label": "COM", "role": "power"},
				{"pin": 9, "portId": "f", "label": "f", "role": "input"},
				{"pin": 10, "portId": "g", "label": "g", "role": "input"},
			},
		})
		req.Limits = mustJSON(map[string]any{"vccMin": 1.8, "vccMax": 5, "maxPinCurrentMa": 20, "maxPowerMw": 300})
	case "cd4060":
		req.PartNumber = "CD4060"
		req.Schematic = mustJSON(map[string]any{"shape": "ic_box"})
		pinMap := make([]map[string]any, 0, len(req.Ports))
		for i, p := range req.Ports {
			role := "input"
			upper := strings.ToUpper(strings.TrimSpace(p.Name))
			if p.Direction == "out" {
				role = "output"
			} else if upper == "VDD" {
				role = "power"
			} else if upper == "VSS" {
				role = "ground"
			}
			pinMap = append(pinMap, map[string]any{"pin": i + 1, "portId": p.Name, "label": p.Name, "role": role})
		}
		req.Physical = mustJSON(map[string]any{"package": "DIP-16", "pinCount": 16, "pinMap": pinMap})
		req.Limits = mustJSON(map[string]any{"vccMin": 3.0, "vccMax": 15.0, "maxPinCurrentMa": 10, "maxPowerMw": 500})
	case "sn74hc00", "sn74hc02", "sn74hc04", "sn74hc08", "sn74hc11", "sn74hc21", "sn74hc32", "sn74hc86", "cd4081", "cd4073", "cd4082":
		req.PartNumber = strings.ToUpper(req.Slug)
		req.Schematic = mustJSON(map[string]any{"shape": "ic_box"})
		pinMap := make([]map[string]any, 0, len(req.Ports))
		for i, p := range req.Ports {
			role := "input"
			upper := strings.ToUpper(strings.TrimSpace(p.Name))
			if strings.HasPrefix(upper, "NC") {
				role = "nc"
			} else if p.Direction == "out" {
				role = "output"
			} else if upper == "VCC" || upper == "VDD" {
				role = "power"
			} else if upper == "GND" || upper == "VSS" {
				role = "ground"
			}
			pinMap = append(pinMap, map[string]any{"pin": i + 1, "portId": p.Name, "label": p.Name, "role": role})
		}
		maxV := 6
		if strings.HasPrefix(req.Slug, "cd40") {
			maxV = 18
		}
		req.Physical = mustJSON(map[string]any{"package": "DIP-14", "pinCount": 14, "pinMap": pinMap})
		req.Limits = mustJSON(map[string]any{"vccMin": 2, "vccMax": maxV, "maxPinCurrentMa": 25, "maxPowerMw": 500})
	case "sr_latch_nor", "d_latch":
		req.Category = "internal_block"
		req.Schematic = mustJSON(map[string]any{"shape": "ic_box"})
		req.Physical = mustJSON(map[string]any{"package": "INTERNAL", "pinCount": len(req.Ports)})
		req.Limits = mustJSON(map[string]any{"vccMin": 2, "vccMax": 6, "maxPinCurrentMa": 25, "maxPowerMw": 500})
	default:
		req.Schematic = mustJSON(map[string]any{"shape": "ic_box"})
		req.Physical = mustJSON(map[string]any{"package": "MODULE", "pinCount": len(req.Ports)})
		req.Limits = mustJSON(map[string]any{"vccMin": 0, "vccMax": 15, "maxPinCurrentMa": 25, "maxPowerMw": 500})
	}
}

func catalogSlugs() map[string]string {
	return map[string]string{
		"NOT Gate":                           "cmos_not",
		"NAND Gate":                          "cmos_nand",
		"NOR Gate":                           "cmos_nor",
		"LM741 Op-Amp":                       "lm741_opamp",
		"AND Gate":                           "and_gate",
		"OR Gate":                            "or_gate",
		"XOR Gate":                           "xor_gate",
		"XNOR Gate":                          "xnor_gate",
		"Buffer Gate":                        "buffer_gate",
		"Tri-State Buffer":                   "tristate_buffer",
		"SN74HC00 Quad NAND":                 "sn74hc00",
		"SN74HC02 Quad NOR":                  "sn74hc02",
		"SN74HC04 Hex Inverter":              "sn74hc04",
		"SN74HC08 Quad AND":                  "sn74hc08",
		"SN74HC11 Triple 3-Input AND":        "sn74hc11",
		"SN74HC21 Dual 4-Input AND":          "sn74hc21",
		"CD4081 Quad 2-Input AND":            "cd4081",
		"CD4073 Triple 3-Input AND":          "cd4073",
		"CD4082 Dual 4-Input AND":            "cd4082",
		"CD4060 14-Stage Counter/Oscillator": "cd4060",
		"SN74HC32 Quad OR":                   "sn74hc32",
		"SN74HC86 Quad XOR":                  "sn74hc86",
		"555 Timer":                          "timer_555",
		"SR Latch (NOR)":                     "sr_latch_nor",
		"SR Latch (NAND)":                    "sr_latch_nand",
		"D Latch":                            "d_latch",
		"Half Adder":                         "half_adder",
		"Full Adder":                         "full_adder",
		"2-to-4 Decoder":                     "decoder_2to4",
		"2:1 Multiplexer":                    "mux_2to1",
		"Voltage Divider (1:2)":              "voltage_divider_1_2",
		"RC Low-Pass Filter":                 "rc_low_pass_filter",
		"7-Segment Display (CC)":             "seven_segment_cc",
		"7-Segment Display (CA)":             "seven_segment_ca",
		"Protected Logic Core (Demo)":        "protected_logic_core_demo",
	}
}

func catalogLevels() map[string]string {
	return map[string]string{
		"NOT Gate":                           "L1 (MOS)",
		"NAND Gate":                          "L1 (MOS)",
		"NOR Gate":                           "L1 (MOS)",
		"LM741 Op-Amp":                       "L1 (BJT)",
		"AND Gate":                           "L2",
		"OR Gate":                            "L2",
		"XOR Gate":                           "L2",
		"XNOR Gate":                          "L2",
		"Buffer Gate":                        "L2",
		"Tri-State Buffer":                   "L2 (Tri-State)",
		"SN74HC00 Quad NAND":                 "L3 (DIP-14)",
		"SN74HC02 Quad NOR":                  "L3 (DIP-14)",
		"SN74HC04 Hex Inverter":              "L3 (DIP-14)",
		"SN74HC08 Quad AND":                  "L3 (DIP-14)",
		"SN74HC11 Triple 3-Input AND":        "L3 (DIP-14)",
		"SN74HC21 Dual 4-Input AND":          "L3 (DIP-14)",
		"CD4081 Quad 2-Input AND":            "L3 (DIP-14)",
		"CD4073 Triple 3-Input AND":          "L3 (DIP-14)",
		"CD4082 Dual 4-Input AND":            "L3 (DIP-14)",
		"CD4060 14-Stage Counter/Oscillator": "L3 (DIP-16)",
		"SN74HC32 Quad OR":                   "L3 (DIP-14)",
		"SN74HC86 Quad XOR":                  "L3 (DIP-14)",
		"555 Timer":                          "L2 (Mixed)",
		"SR Latch (NOR)":                     "L3",
		"SR Latch (NAND)":                    "L3",
		"D Latch":                            "L3",
		"Half Adder":                         "L3",
		"Full Adder":                         "L3",
		"2-to-4 Decoder":                     "L3",
		"2:1 Multiplexer":                    "L3",
		"Voltage Divider (1:2)":              "L1 (Passive)",
		"RC Low-Pass Filter":                 "L1 (Passive)",
		"7-Segment Display (CC)":             "L1 (LED)",
		"7-Segment Display (CA)":             "L1 (LED)",
		"Protected Logic Core (Demo)":        "L3 (Locked)",
	}
}

func buildSevenSegmentIC(displayName, description string, commonCathode bool) api.PublishCustomICRequest {
	segs := []struct {
		name string
		led  string
		y    int
	}{
		{"a", "LED_A", 80},
		{"b", "LED_B", 120},
		{"c", "LED_C", 160},
		{"d", "LED_D", 200},
		{"e", "LED_E", 240},
		{"f", "LED_F", 280},
		{"g", "LED_G", 320},
		{"dp", "LED_DP", 360},
	}
	comSide := "bottom"
	comY := 400
	if !commonCathode {
		comSide = "top"
		comY = 40
	}
	ports := make([]api.CustomICPort, 0, 10)
	comps := make([]map[string]any, 0, 17)
	wires := make([]map[string]any, 0, 16)
	for i, s := range segs {
		ports = append(ports, api.CustomICPort{Name: s.name, Direction: "in", Side: "left", Order: i})
		comps = append(comps,
			portComp("p_"+s.name, s.name, "in", "left", i, 80, s.y),
			primComp(s.led, "led", 260, s.y, 0, map[string]any{"vf": 2.0, "rOn": 15.0, "label": s.led}),
		)
		if commonCathode {
			wires = append(wires,
				wire("w_"+s.name+"_in", "p_"+s.name, "1", s.led, "A", [][2]int{{80, s.y}, {220, s.y}}),
				wire("w_"+s.name+"_com", s.led, "K", "p_COM", "1", [][2]int{{300, s.y}, {400, s.y}, {400, comY}}),
			)
		} else {
			wires = append(wires,
				wire("w_"+s.name+"_in", "p_"+s.name, "1", s.led, "K", [][2]int{{80, s.y}, {220, s.y}}),
				wire("w_"+s.name+"_com", s.led, "A", "p_COM", "1", [][2]int{{300, s.y}, {400, s.y}, {400, comY}}),
			)
		}
	}
	com2Side := "top"
	com2Y := 40
	if comSide == "top" {
		com2Side = "bottom"
		com2Y = 400
	}
	ports = append(ports,
		api.CustomICPort{Name: "COM", Direction: "inout", Side: comSide, Order: 0},
		api.CustomICPort{Name: "COM2", Direction: "inout", Side: com2Side, Order: 0},
	)
	comps = append(comps, portComp("p_COM", "COM", "inout", comSide, 0, 400, comY))
	comps = append(comps, portComp("p_COM2", "COM2", "inout", com2Side, 0, 400, com2Y))
	wires = append(wires, wire("w_COM_to_COM2", "p_COM", "1", "p_COM2", "1", [][2]int{{400, comY}, {420, comY}, {420, com2Y}, {400, com2Y}}))
	return api.PublishCustomICRequest{
		DisplayName: displayName,
		Category:    "display",
		Description: description,
		Visibility:  "public_open",
		AuthorName:  officialAuthorName,
		Ports:       ports,
		Internal:    buildInternal(comps, wires),
	}
}

func buildCD4060IC() api.PublishCustomICRequest {
	// Exact DIP-16 pinout:
	// 1:Q12, 2:Q13, 3:Q14, 4:Q6, 5:Q5, 6:Q7, 7:Q4, 8:VSS,
	// 9:CTC, 10:RTC, 11:RS, 12:RST, 13:Q9, 14:Q8, 15:Q10, 16:VDD
	ports := []api.CustomICPort{
		{Name: "Q12", Direction: "out", Side: "right", Order: 7},
		{Name: "Q13", Direction: "out", Side: "right", Order: 8},
		{Name: "Q14", Direction: "out", Side: "right", Order: 9},
		{Name: "Q6", Direction: "out", Side: "right", Order: 2},
		{Name: "Q5", Direction: "out", Side: "right", Order: 1},
		{Name: "Q7", Direction: "out", Side: "right", Order: 3},
		{Name: "Q4", Direction: "out", Side: "right", Order: 0},
		{Name: "VSS", Direction: "inout", Side: "bottom", Order: 0},
		{Name: "CTC", Direction: "inout", Side: "left", Order: 0},
		{Name: "RTC", Direction: "inout", Side: "left", Order: 1},
		{Name: "RS", Direction: "inout", Side: "left", Order: 2},
		{Name: "RST", Direction: "in", Side: "left", Order: 3},
		{Name: "Q9", Direction: "out", Side: "right", Order: 5},
		{Name: "Q8", Direction: "out", Side: "right", Order: 4},
		{Name: "Q10", Direction: "out", Side: "right", Order: 6},
		{Name: "VDD", Direction: "in", Side: "top", Order: 0},
	}
	comps := []map[string]any{
		portComp("p_VDD", "VDD", "in", "top", 0, 260, 40),
		portComp("p_VSS", "VSS", "inout", "bottom", 0, 260, 620),
		portComp("p_CTC", "CTC", "inout", "left", 0, 80, 100),
		portComp("p_RTC", "RTC", "inout", "left", 1, 80, 160),
		portComp("p_RS", "RS", "inout", "left", 2, 80, 220),
		portComp("p_RST", "RST", "in", "left", 3, 80, 300),
		subICComp("OSC_INV1", "cmos_not", "NOT Gate", 220, 140, map[string]string{"A": "RS", "Y": "RTC"}),
		subICComp("OSC_INV2", "cmos_not", "NOT Gate", 360, 140, map[string]string{"A": "RTC", "Y": "CTC"}),
	}
	wires := []map[string]any{
		wire("w_rs_inv1", "p_RS", "1", "OSC_INV1", "A", [][2]int{{80, 220}, {140, 220}, {140, 140}, {180, 140}}),
		wire("w_inv1_rtc", "OSC_INV1", "Y", "p_RTC", "1", [][2]int{{260, 140}, {260, 160}, {80, 160}}),
		wire("w_inv1_inv2", "OSC_INV1", "Y", "OSC_INV2", "A", [][2]int{{260, 140}, {320, 140}}),
		wire("w_inv2_ctc", "OSC_INV2", "Y", "p_CTC", "1", [][2]int{{400, 140}, {400, 100}, {80, 100}}),
	}
	// 14-stage binary ripple divider chain (Q4..Q10, Q12..Q14 exposed)
	exposed := map[int]string{4: "Q4", 5: "Q5", 6: "Q6", 7: "Q7", 8: "Q8", 9: "Q9", 10: "Q10", 12: "Q12", 13: "Q13", 14: "Q14"}
	prevID, prevPin := "OSC_INV2", "Y"
	outRow := 0
	for stage := 1; stage <= 14; stage++ {
		col := (stage - 1) % 7
		row := (stage - 1) / 7
		fx := 200 + col*140
		fy := 300 + row*140
		fid := fmt.Sprintf("FF%d", stage)
		comps = append(comps, subICComp(fid, "d_latch", "D Latch", fx, fy, map[string]string{"EN": fmt.Sprintf("CLK%d", stage), "Q": fmt.Sprintf("Q%d", stage)}))
		wires = append(wires,
			wire(fmt.Sprintf("w_clk_%d", stage), prevID, prevPin, fid, "EN", [][2]int{{fx - 40, fy}}),
			wire(fmt.Sprintf("w_rst_%d", stage), "p_RST", "1", fid, "D", [][2]int{{80, 300}, {fx - 40, 300}, {fx - 40, fy + 20}}),
		)
		if qName, ok := exposed[stage]; ok {
			py := 100 + outRow*40
			outRow++
			comps = append(comps, portComp("p_"+qName, qName, "out", "right", outRow-1, 1180, py))
			wires = append(wires, wire("w_out_"+qName, fid, "Q", "p_"+qName, "1", [][2]int{{fx + 40, fy}, {1180, fy}, {1180, py}}))
		}
		prevID, prevPin = fid, "Q"
	}
	return api.PublishCustomICRequest{
		DisplayName: "CD4060 14-Stage Counter/Oscillator",
		Category:    "logic_ic",
		Description: "CMOS DIP-16 14-stage binary ripple counter with built-in RC/crystal oscillator (CD4060 / 4060; outputs Q4-Q10, Q12-Q14).",
		Visibility:  "public_open",
		AuthorName:  officialAuthorName,
		Ports:       ports,
		Internal:    buildInternal(comps, wires),
	}
}

func buildCD4081QuadAndIC() api.PublishCustomICRequest {
	ports := []api.CustomICPort{
		{Name: "1A", Direction: "in", Side: "left", Order: 0},
		{Name: "1B", Direction: "in", Side: "left", Order: 1},
		{Name: "1Y", Direction: "out", Side: "right", Order: 0},
		{Name: "2Y", Direction: "out", Side: "right", Order: 1},
		{Name: "2A", Direction: "in", Side: "left", Order: 2},
		{Name: "2B", Direction: "in", Side: "left", Order: 3},
		{Name: "VSS", Direction: "inout", Side: "bottom", Order: 0},
		{Name: "3A", Direction: "in", Side: "left", Order: 4},
		{Name: "3B", Direction: "in", Side: "left", Order: 5},
		{Name: "3Y", Direction: "out", Side: "right", Order: 2},
		{Name: "4Y", Direction: "out", Side: "right", Order: 3},
		{Name: "4A", Direction: "in", Side: "left", Order: 6},
		{Name: "4B", Direction: "in", Side: "left", Order: 7},
		{Name: "VDD", Direction: "in", Side: "top", Order: 0},
	}
	comps := []map[string]any{
		portComp("p_VDD", "VDD", "in", "top", 0, 260, 40),
		portComp("p_VSS", "VSS", "inout", "bottom", 0, 260, 560),
	}
	wires := []map[string]any{}
	for i := 0; i < 4; i++ {
		n := i + 1
		gy := 120 + i*120
		aName, bName, yName := fmt.Sprintf("%dA", n), fmt.Sprintf("%dB", n), fmt.Sprintf("%dY", n)
		gid := fmt.Sprintf("U%d", n)
		comps = append(comps,
			portComp("p_"+aName, aName, "in", "left", i*2, 80, gy-20),
			portComp("p_"+bName, bName, "in", "left", i*2+1, 80, gy+20),
			subICComp(gid, "and_gate", "AND Gate", 260, gy, map[string]string{"A": aName, "B": bName, "Y": yName}),
			portComp("p_"+yName, yName, "out", "right", i, 440, gy),
		)
		wires = append(wires,
			wire(fmt.Sprintf("w%d_a", n), "p_"+aName, "1", gid, "A", [][2]int{{80, gy - 20}, {220, gy - 20}}),
			wire(fmt.Sprintf("w%d_b", n), "p_"+bName, "1", gid, "B", [][2]int{{80, gy + 20}, {220, gy + 20}}),
			wire(fmt.Sprintf("w%d_y", n), gid, "Y", "p_"+yName, "1", [][2]int{{300, gy}, {440, gy}}),
		)
	}
	return api.PublishCustomICRequest{
		DisplayName: "CD4081 Quad 2-Input AND",
		Category:    "logic_ic",
		Description: "CMOS DIP-14 quad 2-input AND gate package (CD4081 / 7408 equivalent; 4x AND Gate).",
		Visibility:  "public_open",
		AuthorName:  officialAuthorName,
		Ports:       ports,
		Internal:    buildInternal(comps, wires),
	}
}

func buildTriple3InAndIC(displayName, description string, ports []api.CustomICPort, pwr, gnd string) api.PublishCustomICRequest {
	comps := []map[string]any{
		portComp("p_"+pwr, pwr, "in", "top", 0, 340, 40),
		portComp("p_"+gnd, gnd, "inout", "bottom", 0, 340, 520),
	}
	wires := []map[string]any{}
	for i := 0; i < 3; i++ {
		n := i + 1
		gy := 120 + i*140
		a, b, c, y := fmt.Sprintf("%dA", n), fmt.Sprintf("%dB", n), fmt.Sprintf("%dC", n), fmt.Sprintf("%dY", n)
		u1, u2 := fmt.Sprintf("U%d_1", n), fmt.Sprintf("U%d_2", n)
		comps = append(comps,
			portComp("p_"+a, a, "in", "left", i*3, 80, gy-40),
			portComp("p_"+b, b, "in", "left", i*3+1, 80, gy),
			portComp("p_"+c, c, "in", "left", i*3+2, 80, gy+40),
			subICComp(u1, "and_gate", "AND Gate", 240, gy-20, map[string]string{"A": a, "B": b, "Y": fmt.Sprintf("N%d", n)}),
			subICComp(u2, "and_gate", "AND Gate", 400, gy, map[string]string{"A": fmt.Sprintf("N%d", n), "B": c, "Y": y}),
			portComp("p_"+y, y, "out", "right", i, 560, gy),
		)
		wires = append(wires,
			wire(fmt.Sprintf("w%d_a", n), "p_"+a, "1", u1, "A", [][2]int{{80, gy - 40}, {200, gy - 40}}),
			wire(fmt.Sprintf("w%d_b", n), "p_"+b, "1", u1, "B", [][2]int{{80, gy}, {200, gy}}),
			wire(fmt.Sprintf("w%d_mid", n), u1, "Y", u2, "A", [][2]int{{280, gy - 20}, {360, gy - 20}}),
			wire(fmt.Sprintf("w%d_c", n), "p_"+c, "1", u2, "B", [][2]int{{80, gy + 40}, {360, gy + 40}}),
			wire(fmt.Sprintf("w%d_y", n), u2, "Y", "p_"+y, "1", [][2]int{{440, gy}, {560, gy}}),
		)
	}
	return api.PublishCustomICRequest{
		DisplayName: displayName,
		Category:    "logic_ic",
		Description: description,
		Visibility:  "public_open",
		AuthorName:  officialAuthorName,
		Ports:       ports,
		Internal:    buildInternal(comps, wires),
	}
}

func buildDual4InAndIC(displayName, description string, ports []api.CustomICPort, pwr, gnd string) api.PublishCustomICRequest {
	comps := []map[string]any{
		portComp("p_"+pwr, pwr, "in", "top", 0, 340, 40),
		portComp("p_"+gnd, gnd, "inout", "bottom", 0, 340, 520),
	}
	wires := []map[string]any{}
	for i := 0; i < 2; i++ {
		n := i + 1
		gy := 160 + i*200
		a, b, c, d, y := fmt.Sprintf("%dA", n), fmt.Sprintf("%dB", n), fmt.Sprintf("%dC", n), fmt.Sprintf("%dD", n), fmt.Sprintf("%dY", n)
		u1, u2, u3 := fmt.Sprintf("U%d_1", n), fmt.Sprintf("U%d_2", n), fmt.Sprintf("U%d_3", n)
		comps = append(comps,
			portComp("p_"+a, a, "in", "left", i*4, 80, gy-60),
			portComp("p_"+b, b, "in", "left", i*4+1, 80, gy-20),
			portComp("p_"+c, c, "in", "left", i*4+2, 80, gy+20),
			portComp("p_"+d, d, "in", "left", i*4+3, 80, gy+60),
			subICComp(u1, "and_gate", "AND Gate", 240, gy-40, map[string]string{"A": a, "B": b, "Y": fmt.Sprintf("N%d_A", n)}),
			subICComp(u2, "and_gate", "AND Gate", 240, gy+40, map[string]string{"A": c, "B": d, "Y": fmt.Sprintf("N%d_B", n)}),
			subICComp(u3, "and_gate", "AND Gate", 400, gy, map[string]string{"A": fmt.Sprintf("N%d_A", n), "B": fmt.Sprintf("N%d_B", n), "Y": y}),
			portComp("p_"+y, y, "out", "right", i, 560, gy),
		)
		wires = append(wires,
			wire(fmt.Sprintf("w%d_a", n), "p_"+a, "1", u1, "A", [][2]int{{80, gy - 60}, {200, gy - 60}}),
			wire(fmt.Sprintf("w%d_b", n), "p_"+b, "1", u1, "B", [][2]int{{80, gy - 20}, {200, gy - 20}}),
			wire(fmt.Sprintf("w%d_c", n), "p_"+c, "1", u2, "A", [][2]int{{80, gy + 20}, {200, gy + 20}}),
			wire(fmt.Sprintf("w%d_d", n), "p_"+d, "1", u2, "B", [][2]int{{80, gy + 60}, {200, gy + 60}}),
			wire(fmt.Sprintf("w%d_m1", n), u1, "Y", u3, "A", [][2]int{{280, gy - 40}, {360, gy - 40}}),
			wire(fmt.Sprintf("w%d_m2", n), u2, "Y", u3, "B", [][2]int{{280, gy + 40}, {360, gy + 40}}),
			wire(fmt.Sprintf("w%d_y", n), u3, "Y", "p_"+y, "1", [][2]int{{440, gy}, {560, gy}}),
		)
	}
	return api.PublishCustomICRequest{
		DisplayName: displayName,
		Category:    "logic_ic",
		Description: description,
		Visibility:  "public_open",
		AuthorName:  officialAuthorName,
		Ports:       ports,
		Internal:    buildInternal(comps, wires),
	}
}

func build74HCQuadIC(displayName, description, gateSlug, gateLabel string, is7402 bool) api.PublishCustomICRequest {
	var ports []api.CustomICPort
	if is7402 {
		ports = []api.CustomICPort{
			{Name: "1Y", Direction: "out", Side: "right", Order: 0},
			{Name: "1A", Direction: "in", Side: "left", Order: 0},
			{Name: "1B", Direction: "in", Side: "left", Order: 1},
			{Name: "2Y", Direction: "out", Side: "right", Order: 1},
			{Name: "2A", Direction: "in", Side: "left", Order: 2},
			{Name: "2B", Direction: "in", Side: "left", Order: 3},
			{Name: "GND", Direction: "inout", Side: "bottom", Order: 0},
			{Name: "3A", Direction: "in", Side: "left", Order: 4},
			{Name: "3B", Direction: "in", Side: "left", Order: 5},
			{Name: "3Y", Direction: "out", Side: "right", Order: 2},
			{Name: "4A", Direction: "in", Side: "left", Order: 6},
			{Name: "4B", Direction: "in", Side: "left", Order: 7},
			{Name: "4Y", Direction: "out", Side: "right", Order: 3},
			{Name: "VCC", Direction: "in", Side: "top", Order: 0},
		}
	} else {
		ports = []api.CustomICPort{
			{Name: "1A", Direction: "in", Side: "left", Order: 0},
			{Name: "1B", Direction: "in", Side: "left", Order: 1},
			{Name: "1Y", Direction: "out", Side: "right", Order: 0},
			{Name: "2A", Direction: "in", Side: "left", Order: 2},
			{Name: "2B", Direction: "in", Side: "left", Order: 3},
			{Name: "2Y", Direction: "out", Side: "right", Order: 1},
			{Name: "GND", Direction: "inout", Side: "bottom", Order: 0},
			{Name: "3Y", Direction: "out", Side: "right", Order: 2},
			{Name: "3A", Direction: "in", Side: "left", Order: 4},
			{Name: "3B", Direction: "in", Side: "left", Order: 5},
			{Name: "4Y", Direction: "out", Side: "right", Order: 3},
			{Name: "4A", Direction: "in", Side: "left", Order: 6},
			{Name: "4B", Direction: "in", Side: "left", Order: 7},
			{Name: "VCC", Direction: "in", Side: "top", Order: 0},
		}
	}
	comps := []map[string]any{
		portComp("p_VCC", "VCC", "in", "top", 0, 260, 40),
		portComp("p_GND", "GND", "inout", "bottom", 0, 260, 560),
	}
	wires := []map[string]any{}
	for i := 0; i < 4; i++ {
		n := i + 1
		gy := 120 + i*120
		aName := fmt.Sprintf("%dA", n)
		bName := fmt.Sprintf("%dB", n)
		yName := fmt.Sprintf("%dY", n)
		gid := fmt.Sprintf("U%d", n)
		comps = append(comps,
			portComp("p_"+aName, aName, "in", "left", i*2, 80, gy-20),
			portComp("p_"+bName, bName, "in", "left", i*2+1, 80, gy+20),
			subICComp(gid, gateSlug, gateLabel, 260, gy, map[string]string{"A": aName, "B": bName, "Y": yName}),
			portComp("p_"+yName, yName, "out", "right", i, 440, gy),
		)
		wires = append(wires,
			wire(fmt.Sprintf("w%d_a", n), "p_"+aName, "1", gid, "A", [][2]int{{80, gy - 20}, {220, gy - 20}}),
			wire(fmt.Sprintf("w%d_b", n), "p_"+bName, "1", gid, "B", [][2]int{{80, gy + 20}, {220, gy + 20}}),
			wire(fmt.Sprintf("w%d_y", n), gid, "Y", "p_"+yName, "1", [][2]int{{300, gy}, {440, gy}}),
		)
	}
	return api.PublishCustomICRequest{
		DisplayName: displayName,
		Category:    "logic_ic",
		Description: description,
		Visibility:  "public_open",
		AuthorName:  officialAuthorName,
		Ports:       ports,
		Internal:    buildInternal(comps, wires),
	}
}

func build74HCHexNotIC() api.PublishCustomICRequest {
	ports := []api.CustomICPort{
		{Name: "1A", Direction: "in", Side: "left", Order: 0},
		{Name: "1Y", Direction: "out", Side: "right", Order: 0},
		{Name: "2A", Direction: "in", Side: "left", Order: 1},
		{Name: "2Y", Direction: "out", Side: "right", Order: 1},
		{Name: "3A", Direction: "in", Side: "left", Order: 2},
		{Name: "3Y", Direction: "out", Side: "right", Order: 2},
		{Name: "GND", Direction: "inout", Side: "bottom", Order: 0},
		{Name: "4Y", Direction: "out", Side: "right", Order: 3},
		{Name: "4A", Direction: "in", Side: "left", Order: 3},
		{Name: "5Y", Direction: "out", Side: "right", Order: 4},
		{Name: "5A", Direction: "in", Side: "left", Order: 4},
		{Name: "6Y", Direction: "out", Side: "right", Order: 5},
		{Name: "6A", Direction: "in", Side: "left", Order: 5},
		{Name: "VCC", Direction: "in", Side: "top", Order: 0},
	}
	comps := []map[string]any{
		portComp("p_VCC", "VCC", "in", "top", 0, 260, 40),
		portComp("p_GND", "GND", "inout", "bottom", 0, 260, 620),
	}
	wires := []map[string]any{}
	for i := 0; i < 6; i++ {
		n := i + 1
		gy := 100 + i*80
		aName := fmt.Sprintf("%dA", n)
		yName := fmt.Sprintf("%dY", n)
		gid := fmt.Sprintf("U%d", n)
		comps = append(comps,
			portComp("p_"+aName, aName, "in", "left", i, 80, gy),
			subICComp(gid, "cmos_not", "NOT Gate", 260, gy, map[string]string{"A": aName, "Y": yName}),
			portComp("p_"+yName, yName, "out", "right", i, 440, gy),
		)
		wires = append(wires,
			wire(fmt.Sprintf("w%d_a", n), "p_"+aName, "1", gid, "A", [][2]int{{80, gy}, {220, gy}}),
			wire(fmt.Sprintf("w%d_y", n), gid, "Y", "p_"+yName, "1", [][2]int{{300, gy}, {440, gy}}),
		)
	}
	return api.PublishCustomICRequest{
		DisplayName: "SN74HC04 Hex Inverter",
		Category:    "logic_ic",
		Description: "DIP-14 hex inverter package (6x NOT Gate, pins 1-6 & 8-13, 7=GND, 14=VCC).",
		Visibility:  "public_open",
		AuthorName:  officialAuthorName,
		Ports:       ports,
		Internal:    buildInternal(comps, wires),
	}
}

func buildStarterCatalog() []api.PublishCustomICRequest {
	return []api.PublishCustomICRequest{
		// ==================== LEVEL 1: CMOS GATES (mosfet_p + mosfet_n) ====================
		{
			DisplayName: "NOT Gate",
			Category:    "digital",
			Description: "Level 1 inverter built from 1 PMOS pull-up (MP1) and 1 NMOS pull-down (MN1).",
			Visibility:  "public_open",
			AuthorName:  officialAuthorName,
			Ports: []api.CustomICPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "VDD", Direction: "in", Side: "top", Order: 0},
				{Name: "VSS", Direction: "inout", Side: "bottom", Order: 0},
				{Name: "Y", Direction: "out", Side: "right", Order: 0},
			},
			Internal: buildInternal(
				[]map[string]any{
					portComp("p_VDD", "VDD", "in", "top", 0, 260, 60),
					portComp("p_A", "A", "in", "left", 0, 80, 200),
					primComp("MP1", "mosfet_p", 260, 140, 0, map[string]any{"vth": -1.5, "rdsOn": 50}),
					primComp("MN1", "mosfet_n", 260, 260, 0, map[string]any{"vth": 1.5, "rdsOn": 50}),
					portComp("p_Y", "Y", "out", "right", 0, 420, 200),
					portComp("p_VSS", "VSS", "inout", "bottom", 0, 260, 340),
				},
				[]map[string]any{
					// Straight vertical drop from VDD straight into PMOS source (no loop around drain/output)
					wire("w1", "p_VDD", "1", "MP1", "S", [][2]int{{260, 60}, {260, 120}}),
					wire("w2", "MP1", "D", "MN1", "D", [][2]int{{260, 160}, {260, 240}}),
					wire("w3", "MN1", "S", "p_VSS", "1", [][2]int{{260, 280}, {260, 340}}),
					wire("w4", "p_A", "1", "MP1", "G", [][2]int{{80, 200}, {160, 200}, {160, 140}, {240, 140}}),
					wire("w5", "p_A", "1", "MN1", "G", [][2]int{{160, 200}, {160, 260}, {240, 260}}),
					wire("w6", "MP1", "D", "p_Y", "1", [][2]int{{260, 200}, {420, 200}}),
				},
			),
		},
		{
			DisplayName: "NAND Gate",
			Category:    "digital",
			Description: "Level 1 2-input NAND gate: 2 parallel PMOS pull-ups + 2 series NMOS pull-downs.",
			Visibility:  "public_open",
			AuthorName:  officialAuthorName,
			Ports: []api.CustomICPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "B", Direction: "in", Side: "left", Order: 1},
				{Name: "VDD", Direction: "in", Side: "top", Order: 0},
				{Name: "VSS", Direction: "inout", Side: "bottom", Order: 0},
				{Name: "Y", Direction: "out", Side: "right", Order: 0},
			},
			Internal: buildInternal(
				[]map[string]any{
					portComp("p_VDD", "VDD", "in", "top", 0, 280, 60),
					portComp("p_A", "A", "in", "left", 0, 80, 140),
					portComp("p_B", "B", "in", "left", 1, 80, 300),
					primComp("MP1", "mosfet_p", 220, 140, 0, map[string]any{"vth": -1.5, "rdsOn": 50}),
					primComp("MP2", "mosfet_p", 340, 140, 0, map[string]any{"vth": -1.5, "rdsOn": 50}),
					primComp("MN1", "mosfet_n", 280, 240, 0, map[string]any{"vth": 1.5, "rdsOn": 50}),
					primComp("MN2", "mosfet_n", 280, 320, 0, map[string]any{"vth": 1.5, "rdsOn": 50}),
					portComp("p_Y", "Y", "out", "right", 0, 460, 200),
					portComp("p_VSS", "VSS", "inout", "bottom", 0, 280, 380),
				},
				[]map[string]any{
					wire("w1", "p_VDD", "1", "MP1", "S", [][2]int{{280, 60}, {220, 60}, {220, 120}}),
					wire("w2", "p_VDD", "1", "MP2", "S", [][2]int{{280, 60}, {340, 60}, {340, 120}}),
					wire("w3", "MP1", "D", "p_Y", "1", [][2]int{{220, 160}, {220, 200}, {460, 200}}),
					wire("w4", "MP2", "D", "p_Y", "1", [][2]int{{340, 160}, {340, 200}}),
					wire("w5", "MN1", "D", "p_Y", "1", [][2]int{{280, 220}, {280, 200}}),
					wire("w6", "MN1", "S", "MN2", "D", [][2]int{{280, 260}, {280, 300}}),
					wire("w7", "MN2", "S", "p_VSS", "1", [][2]int{{280, 340}, {280, 380}}),
					wire("w8", "p_A", "1", "MP1", "G", [][2]int{{80, 140}, {200, 140}}),
					wire("w9", "p_A", "1", "MN1", "G", [][2]int{{140, 140}, {140, 240}, {260, 240}}),
					wire("w10", "p_B", "1", "MN2", "G", [][2]int{{80, 300}, {220, 300}, {220, 320}, {260, 320}}),
					wire("w11", "p_B", "1", "MP2", "G", [][2]int{{120, 300}, {120, 100}, {320, 100}, {320, 140}}),
				},
			),
		},
		{
			DisplayName: "NOR Gate",
			Category:    "digital",
			Description: "Level 1 2-input NOR gate: 2 series PMOS pull-ups + 2 parallel NMOS pull-downs.",
			Visibility:  "public_open",
			AuthorName:  officialAuthorName,
			Ports: []api.CustomICPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "B", Direction: "in", Side: "left", Order: 1},
				{Name: "VDD", Direction: "in", Side: "top", Order: 0},
				{Name: "VSS", Direction: "inout", Side: "bottom", Order: 0},
				{Name: "Y", Direction: "out", Side: "right", Order: 0},
			},
			Internal: buildInternal(
				[]map[string]any{
					portComp("p_VDD", "VDD", "in", "top", 0, 280, 60),
					portComp("p_A", "A", "in", "left", 0, 80, 120),
					portComp("p_B", "B", "in", "left", 1, 80, 200),
					primComp("MP1", "mosfet_p", 280, 120, 0, map[string]any{"vth": -1.5, "rdsOn": 50}),
					primComp("MP2", "mosfet_p", 280, 200, 0, map[string]any{"vth": -1.5, "rdsOn": 50}),
					primComp("MN1", "mosfet_n", 220, 300, 0, map[string]any{"vth": 1.5, "rdsOn": 50}),
					primComp("MN2", "mosfet_n", 340, 300, 0, map[string]any{"vth": 1.5, "rdsOn": 50}),
					portComp("p_Y", "Y", "out", "right", 0, 460, 240),
					portComp("p_VSS", "VSS", "inout", "bottom", 0, 280, 380),
				},
				[]map[string]any{
					wire("w1", "p_VDD", "1", "MP1", "S", [][2]int{{280, 60}, {280, 100}}),
					wire("w2", "MP1", "D", "MP2", "S", [][2]int{{280, 140}, {280, 180}}),
					wire("w3", "MP2", "D", "p_Y", "1", [][2]int{{280, 220}, {280, 240}, {460, 240}}),
					wire("w4", "MN1", "D", "p_Y", "1", [][2]int{{220, 280}, {220, 240}, {280, 240}}),
					wire("w5", "MN2", "D", "p_Y", "1", [][2]int{{340, 280}, {340, 240}}),
					wire("w6", "MN1", "S", "p_VSS", "1", [][2]int{{220, 320}, {220, 380}, {280, 380}}),
					wire("w7", "MN2", "S", "p_VSS", "1", [][2]int{{340, 320}, {340, 380}, {280, 380}}),
					wire("w8", "p_A", "1", "MP1", "G", [][2]int{{80, 120}, {260, 120}}),
					wire("w9", "p_A", "1", "MN1", "G", [][2]int{{140, 120}, {140, 300}, {200, 300}}),
					wire("w10", "p_B", "1", "MP2", "G", [][2]int{{80, 200}, {260, 200}}),
					wire("w11", "p_B", "1", "MN2", "G", [][2]int{{180, 200}, {180, 260}, {320, 260}, {320, 300}}),
				},
			),
		},
		// ==================== LEVEL 1: LM741 TRANSISTOR OP-AMP ====================
		{
			DisplayName: "LM741 Op-Amp",
			Category:    "analog",
			Description: "Simplified real LM741 core built from NPN/PNP BJTs, bias resistors, and 30pF Miller compensation capacitor (diff pair + current mirror + VAS + Class-AB output).",
			Visibility:  "public_open",
			AuthorName:  officialAuthorName,
			Ports: []api.CustomICPort{
				{Name: "IN+", Direction: "in", Side: "left", Order: 0},
				{Name: "IN-", Direction: "in", Side: "left", Order: 1},
				{Name: "V+", Direction: "in", Side: "top", Order: 0},
				{Name: "V-", Direction: "in", Side: "bottom", Order: 0},
				{Name: "OUT", Direction: "out", Side: "right", Order: 0},
			},
			Internal: buildInternal(
				[]map[string]any{
					portComp("p_VP", "V+", "in", "top", 0, 360, 40),
					portComp("p_VM", "V-", "in", "bottom", 0, 360, 380),
					portComp("p_INP", "IN+", "in", "left", 0, 60, 180),
					portComp("p_INM", "IN-", "in", "left", 1, 60, 240),
					portComp("p_OUT", "OUT", "out", "right", 0, 640, 200),
					// Differential input pair (Q1, Q2)
					primComp("Q1", "bjt_npn", 160, 180, 0, map[string]any{"label": "Q1 (Diff+)"}),
					primComp("Q2", "bjt_npn", 260, 240, 0, map[string]any{"label": "Q2 (Diff-)"}),
					resistorComp("R_TAIL", 200, 320, 90, 10000),
					// Current-mirror active load (Q3, Q4)
					primComp("Q3", "bjt_pnp", 160, 100, 0, map[string]any{"label": "Q3 (Mirror)"}),
					primComp("Q4", "bjt_pnp", 260, 100, 0, map[string]any{"label": "Q4 (Mirror)"}),
					// High-gain VAS stage (Q5) + 30pF Miller compensation cap
					primComp("Q5", "bjt_npn", 380, 200, 0, map[string]any{"label": "Q5 (VAS)"}),
					capacitorComp("C_COMP", 340, 140, 0, 30e-12),
					resistorComp("R_VAS", 380, 100, 90, 22000),
					// Class-AB push-pull output stage (Q6 NPN, Q7 PNP)
					primComp("Q6", "bjt_npn", 520, 140, 0, map[string]any{"label": "Q6 (Pull-Up)"}),
					primComp("Q7", "bjt_pnp", 520, 260, 0, map[string]any{"label": "Q7 (Pull-Dn)"}),
					resistorComp("R_BIAS", 520, 200, 90, 1000),
				},
				[]map[string]any{
					wire("w1", "p_VP", "1", "Q3", "E", [][2]int{{360, 40}, {160, 40}, {160, 80}}),
					wire("w2", "p_VP", "1", "Q4", "E", [][2]int{{260, 40}, {260, 80}}),
					wire("w3", "p_VP", "1", "R_VAS", "1", [][2]int{{360, 40}, {380, 40}, {380, 80}}),
					wire("w4", "p_VP", "1", "Q6", "C", [][2]int{{380, 40}, {520, 40}, {520, 120}}),
					wire("w5", "p_INP", "1", "Q1", "B", [][2]int{{60, 180}, {140, 180}}),
					wire("w6", "p_INM", "1", "Q2", "B", [][2]int{{60, 240}, {240, 240}}),
					wire("w7", "Q1", "C", "Q3", "C", [][2]int{{160, 160}, {160, 120}}),
					wire("w8", "Q2", "C", "Q4", "C", [][2]int{{260, 220}, {260, 120}}),
					wire("w9", "Q1", "E", "R_TAIL", "1", [][2]int{{160, 200}, {160, 280}, {200, 280}, {200, 300}}),
					wire("w10", "Q2", "E", "R_TAIL", "1", [][2]int{{260, 260}, {260, 280}, {200, 280}}),
					wire("w11", "R_TAIL", "2", "p_VM", "1", [][2]int{{200, 340}, {200, 380}, {360, 380}}),
					wire("w12", "Q4", "C", "Q5", "B", [][2]int{{260, 180}, {340, 180}, {340, 200}, {360, 200}}),
					wire("w13", "C_COMP", "1", "Q5", "B", [][2]int{{320, 140}, {320, 200}}),
					wire("w14", "C_COMP", "2", "Q5", "C", [][2]int{{360, 140}, {380, 140}, {380, 180}}),
					wire("w15", "Q5", "C", "Q6", "B", [][2]int{{380, 140}, {500, 140}}),
					wire("w16", "Q5", "E", "p_VM", "1", [][2]int{{380, 220}, {380, 380}, {360, 380}}),
					wire("w17", "Q6", "E", "p_OUT", "1", [][2]int{{520, 160}, {580, 160}, {580, 200}, {640, 200}}),
					wire("w18", "Q7", "E", "p_OUT", "1", [][2]int{{520, 240}, {580, 240}, {580, 200}}),
					wire("w19", "Q7", "C", "p_VM", "1", [][2]int{{520, 280}, {520, 380}, {360, 380}}),
				},
			),
		},
		// ==================== LEVEL 2: COMPOSITE GATES & 555 TIMER ====================
		{
			DisplayName: "AND Gate",
			Category:    "digital",
			Description: "Level 2 composite AND gate built from CMOS NAND + CMOS NOT.",
			Visibility:  "public_open",
			AuthorName:  officialAuthorName,
			Ports: []api.CustomICPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "B", Direction: "in", Side: "left", Order: 1},
				{Name: "Y", Direction: "out", Side: "right", Order: 0},
			},
			Internal: buildInternal(
				[]map[string]any{
					portComp("p_A", "A", "in", "left", 0, 80, 120),
					portComp("p_B", "B", "in", "left", 1, 80, 180),
					subICComp("U1", "cmos_nand", "NAND Gate", 220, 140, map[string]string{"A": "A", "B": "B", "Y": "N_MID"}),
					subICComp("U2", "cmos_not", "NOT Gate", 380, 140, map[string]string{"A": "N_MID", "Y": "Y"}),
					portComp("p_Y", "Y", "out", "right", 0, 520, 140),
				},
				[]map[string]any{
					wire("w1", "p_A", "1", "U1", "A", [][2]int{{80, 120}, {220, 120}, {220, 140}}),
					wire("w2", "p_B", "1", "U1", "B", [][2]int{{80, 180}, {160, 180}, {160, 160}, {220, 160}}),
					wire("w3", "U1", "Y", "U2", "A", [][2]int{{260, 140}, {380, 140}}),
					wire("w4", "U2", "Y", "p_Y", "1", [][2]int{{420, 140}, {520, 140}}),
				},
			),
		},
		{
			DisplayName: "OR Gate",
			Category:    "digital",
			Description: "Level 2 composite OR gate built from CMOS NOR + CMOS NOT.",
			Visibility:  "public_open",
			AuthorName:  officialAuthorName,
			Ports: []api.CustomICPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "B", Direction: "in", Side: "left", Order: 1},
				{Name: "Y", Direction: "out", Side: "right", Order: 0},
			},
			Internal: buildInternal(
				[]map[string]any{
					portComp("p_A", "A", "in", "left", 0, 80, 120),
					portComp("p_B", "B", "in", "left", 1, 80, 180),
					subICComp("U1", "cmos_nor", "NOR Gate", 220, 140, map[string]string{"A": "A", "B": "B", "Y": "N_MID"}),
					subICComp("U2", "cmos_not", "NOT Gate", 380, 140, map[string]string{"A": "N_MID", "Y": "Y"}),
					portComp("p_Y", "Y", "out", "right", 0, 520, 140),
				},
				[]map[string]any{
					wire("w1", "p_A", "1", "U1", "A", [][2]int{{80, 120}, {220, 120}, {220, 140}}),
					wire("w2", "p_B", "1", "U1", "B", [][2]int{{80, 180}, {160, 180}, {160, 160}, {220, 160}}),
					wire("w3", "U1", "Y", "U2", "A", [][2]int{{260, 140}, {380, 140}}),
					wire("w4", "U2", "Y", "p_Y", "1", [][2]int{{420, 140}, {520, 140}}),
				},
			),
		},
		{
			DisplayName: "XOR Gate",
			Category:    "digital",
			Description: "Level 2 composite XOR gate built from 4 CMOS NAND subcircuits.",
			Visibility:  "public_open",
			AuthorName:  officialAuthorName,
			Ports: []api.CustomICPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "B", Direction: "in", Side: "left", Order: 1},
				{Name: "Y", Direction: "out", Side: "right", Order: 0},
			},
			Internal: buildInternal(
				[]map[string]any{
					portComp("p_A", "A", "in", "left", 0, 80, 120),
					portComp("p_B", "B", "in", "left", 1, 80, 240),
					subICComp("U1", "cmos_nand", "NAND Gate", 220, 180, map[string]string{"A": "A", "B": "B", "Y": "N1"}),
					subICComp("U2", "cmos_nand", "NAND Gate", 380, 120, map[string]string{"A": "A", "B": "N1", "Y": "N2"}),
					subICComp("U3", "cmos_nand", "NAND Gate", 380, 240, map[string]string{"A": "N1", "B": "B", "Y": "N3"}),
					subICComp("U4", "cmos_nand", "NAND Gate", 540, 180, map[string]string{"A": "N2", "B": "N3", "Y": "Y"}),
					portComp("p_Y", "Y", "out", "right", 0, 680, 180),
				},
				[]map[string]any{
					wire("w1", "p_A", "1", "U1", "A", [][2]int{{80, 120}, {160, 120}, {160, 160}, {220, 160}}),
					wire("w2", "p_B", "1", "U1", "B", [][2]int{{80, 240}, {160, 240}, {160, 200}, {220, 200}}),
					wire("w3", "p_A", "1", "U2", "A", [][2]int{{160, 120}, {380, 120}}),
					wire("w4", "U1", "Y", "U2", "B", [][2]int{{260, 180}, {320, 180}, {320, 140}, {380, 140}}),
					wire("w5", "U1", "Y", "U3", "A", [][2]int{{320, 180}, {320, 220}, {380, 220}}),
					wire("w6", "p_B", "1", "U3", "B", [][2]int{{160, 240}, {380, 240}}),
					wire("w7", "U2", "Y", "U4", "A", [][2]int{{420, 120}, {480, 120}, {480, 160}, {540, 160}}),
					wire("w8", "U3", "Y", "U4", "B", [][2]int{{420, 240}, {480, 240}, {480, 200}, {540, 200}}),
					wire("w9", "U4", "Y", "p_Y", "1", [][2]int{{580, 180}, {680, 180}}),
				},
			),
		},
		{
			DisplayName: "XNOR Gate",
			Category:    "digital",
			Description: "Level 2 composite XNOR gate built from XOR Gate + CMOS NOT subcircuits.",
			Visibility:  "public_open",
			AuthorName:  officialAuthorName,
			Ports: []api.CustomICPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "B", Direction: "in", Side: "left", Order: 1},
				{Name: "Y", Direction: "out", Side: "right", Order: 0},
			},
			Internal: buildInternal(
				[]map[string]any{
					portComp("p_A", "A", "in", "left", 0, 80, 120),
					portComp("p_B", "B", "in", "left", 1, 80, 180),
					subICComp("U1", "xor_gate", "XOR Gate", 220, 140, map[string]string{"A": "A", "B": "B", "Y": "N_XOR"}),
					subICComp("U2", "cmos_not", "NOT Gate", 360, 140, map[string]string{"A": "N_XOR", "Y": "Y"}),
					portComp("p_Y", "Y", "out", "right", 0, 480, 140),
				},
				[]map[string]any{
					wire("w1", "p_A", "1", "U1", "A", [][2]int{{80, 120}, {220, 120}, {220, 140}}),
					wire("w2", "p_B", "1", "U1", "B", [][2]int{{80, 180}, {160, 180}, {160, 160}, {220, 160}}),
					wire("w3", "U1", "Y", "U2", "A", [][2]int{{260, 140}, {360, 140}}),
					wire("w4", "U2", "Y", "p_Y", "1", [][2]int{{400, 140}, {480, 140}}),
				},
			),
		},
		{
			DisplayName: "Buffer Gate",
			Category:    "digital",
			Description: "Level 2 non-inverting buffer gate built from 2x NOT Gate subcircuits in series (drills down to 4 MOSFETs).",
			Visibility:  "public_open",
			AuthorName:  officialAuthorName,
			Ports: []api.CustomICPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "Y", Direction: "out", Side: "right", Order: 0},
			},
			Internal: buildInternal(
				[]map[string]any{
					portComp("p_A", "A", "in", "left", 0, 80, 140),
					subICComp("U1", "cmos_not", "NOT Gate", 220, 140, map[string]string{"A": "A", "Y": "N_BUF"}),
					subICComp("U2", "cmos_not", "NOT Gate", 360, 140, map[string]string{"A": "N_BUF", "Y": "Y"}),
					portComp("p_Y", "Y", "out", "right", 0, 480, 140),
				},
				[]map[string]any{
					wire("w1", "p_A", "1", "U1", "A", [][2]int{{80, 140}, {220, 140}}),
					wire("w2", "U1", "Y", "U2", "A", [][2]int{{260, 140}, {360, 140}}),
					wire("w3", "U2", "Y", "p_Y", "1", [][2]int{{400, 140}, {480, 140}}),
				},
			),
		},
		{
			DisplayName: "Tri-State Buffer",
			Category:    "digital",
			Description: "Level 2 CMOS tri-state buffer (A, EN, Y): enable inverter + NAND/NOR control gating driving a stacked PMOS/NMOS output stage wired to VDD/VSS (EN=0 -> High-Z, EN=1 -> Y=A).",
			Visibility:  "public_open",
			AuthorName:  officialAuthorName,
			Ports: []api.CustomICPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "EN", Direction: "in", Side: "bottom", Order: 0},
				{Name: "Y", Direction: "out", Side: "right", Order: 0},
				{Name: "VDD", Direction: "in", Side: "top", Order: 0},
				{Name: "VSS", Direction: "inout", Side: "bottom", Order: 1},
			},
			Internal: buildInternal(
				[]map[string]any{
					portComp("p_A", "A", "in", "left", 0, 80, 160),
					portComp("p_EN", "EN", "in", "bottom", 0, 80, 280),
					portComp("p_VDD", "VDD", "in", "top", 0, 520, 60),
					subICComp("U_INV", "cmos_not", "NOT Gate", 220, 280, map[string]string{"A": "EN", "Y": "EN_n"}),
					subICComp("U_NAND", "cmos_nand", "NAND Gate", 360, 140, map[string]string{"A": "A", "B": "EN", "Y": "P_DRV"}),
					subICComp("U_NOR", "cmos_nor", "NOR Gate", 360, 260, map[string]string{"A": "A", "B": "EN_n", "Y": "N_DRV"}),
					primComp("MP_OUT", "mosfet_p", 520, 140, 0, map[string]any{"vth": -1.5, "rdsOn": 50}),
					primComp("MN_OUT", "mosfet_n", 520, 260, 0, map[string]any{"vth": 1.5, "rdsOn": 50}),
					portComp("p_Y", "Y", "out", "right", 0, 660, 200),
					portComp("p_VSS", "VSS", "inout", "bottom", 1, 520, 340),
				},
				[]map[string]any{
					wire("w_a_nand", "p_A", "1", "U_NAND", "A", [][2]int{{80, 160}, {160, 160}, {160, 120}, {320, 120}}),
					wire("w_a_nor", "p_A", "1", "U_NOR", "A", [][2]int{{160, 160}, {160, 240}, {320, 240}}),
					wire("w_en_inv", "p_EN", "1", "U_INV", "A", [][2]int{{80, 280}, {180, 280}}),
					wire("w_en_nand", "p_EN", "1", "U_NAND", "B", [][2]int{{140, 280}, {140, 160}, {320, 160}}),
					wire("w_enn_nor", "U_INV", "Y", "U_NOR", "B", [][2]int{{260, 280}, {320, 280}}),
					wire("w_pdrv", "U_NAND", "Y", "MP_OUT", "G", [][2]int{{400, 140}, {500, 140}}),
					wire("w_ndrv", "U_NOR", "Y", "MN_OUT", "G", [][2]int{{400, 260}, {500, 260}}),
					wire("w_vdd_mp", "p_VDD", "1", "MP_OUT", "S", [][2]int{{520, 60}, {520, 120}}),
					wire("w_out_mid", "MP_OUT", "D", "MN_OUT", "D", [][2]int{{520, 160}, {520, 240}}),
					wire("w_y", "MP_OUT", "D", "p_Y", "1", [][2]int{{520, 200}, {660, 200}}),
					wire("w_mn_vss", "MN_OUT", "S", "p_VSS", "1", [][2]int{{520, 280}, {520, 340}}),
				},
			),
		},
		// ==================== LEVEL 3: 74HC MULTI-GATE DIP-14 PACKAGES ====================
		build74HCQuadIC("SN74HC08 Quad AND", "DIP-14 quad 2-input AND gate package (7408, CD4081 equivalent; 4x AND Gate, pins 1-6 & 8-13, 7=GND, 14=VCC).", "and_gate", "AND Gate", false),
		buildTriple3InAndIC("SN74HC11 Triple 3-Input AND", "DIP-14 triple 3-input AND gate package (7411 / CD4073 equivalent; 3x cascaded 2-input AND gates).", []api.CustomICPort{
			{Name: "1A", Direction: "in", Side: "left", Order: 0},
			{Name: "1B", Direction: "in", Side: "left", Order: 1},
			{Name: "2A", Direction: "in", Side: "left", Order: 3},
			{Name: "2B", Direction: "in", Side: "left", Order: 4},
			{Name: "2C", Direction: "in", Side: "left", Order: 5},
			{Name: "2Y", Direction: "out", Side: "right", Order: 1},
			{Name: "GND", Direction: "inout", Side: "bottom", Order: 0},
			{Name: "3Y", Direction: "out", Side: "right", Order: 2},
			{Name: "3A", Direction: "in", Side: "left", Order: 6},
			{Name: "3B", Direction: "in", Side: "left", Order: 7},
			{Name: "3C", Direction: "in", Side: "left", Order: 8},
			{Name: "1Y", Direction: "out", Side: "right", Order: 0},
			{Name: "1C", Direction: "in", Side: "left", Order: 2},
			{Name: "VCC", Direction: "in", Side: "top", Order: 0},
		}, "VCC", "GND"),
		buildDual4InAndIC("SN74HC21 Dual 4-Input AND", "DIP-14 dual 4-input AND gate package (7421 / CD4082 equivalent; 2x 3-gate AND trees).", []api.CustomICPort{
			{Name: "1A", Direction: "in", Side: "left", Order: 0},
			{Name: "1B", Direction: "in", Side: "left", Order: 1},
			{Name: "NC", Direction: "inout", Side: "left", Order: 8},
			{Name: "1C", Direction: "in", Side: "left", Order: 2},
			{Name: "1D", Direction: "in", Side: "left", Order: 3},
			{Name: "1Y", Direction: "out", Side: "right", Order: 0},
			{Name: "GND", Direction: "inout", Side: "bottom", Order: 0},
			{Name: "2Y", Direction: "out", Side: "right", Order: 1},
			{Name: "2A", Direction: "in", Side: "left", Order: 4},
			{Name: "2B", Direction: "in", Side: "left", Order: 5},
			{Name: "NC_2", Direction: "inout", Side: "right", Order: 8},
			{Name: "2C", Direction: "in", Side: "left", Order: 6},
			{Name: "2D", Direction: "in", Side: "left", Order: 7},
			{Name: "VCC", Direction: "in", Side: "top", Order: 0},
		}, "VCC", "GND"),
		buildCD4081QuadAndIC(),
		buildTriple3InAndIC("CD4073 Triple 3-Input AND", "CMOS DIP-14 triple 3-input AND gate package (CD4073 / 7411 equivalent; 3x cascaded 2-input AND gates).", []api.CustomICPort{
			{Name: "1A", Direction: "in", Side: "left", Order: 0},
			{Name: "1B", Direction: "in", Side: "left", Order: 1},
			{Name: "2A", Direction: "in", Side: "left", Order: 3},
			{Name: "2B", Direction: "in", Side: "left", Order: 4},
			{Name: "2C", Direction: "in", Side: "left", Order: 5},
			{Name: "2Y", Direction: "out", Side: "right", Order: 1},
			{Name: "VSS", Direction: "inout", Side: "bottom", Order: 0},
			{Name: "1C", Direction: "in", Side: "left", Order: 2},
			{Name: "1Y", Direction: "out", Side: "right", Order: 0},
			{Name: "3Y", Direction: "out", Side: "right", Order: 2},
			{Name: "3A", Direction: "in", Side: "left", Order: 6},
			{Name: "3B", Direction: "in", Side: "left", Order: 7},
			{Name: "3C", Direction: "in", Side: "left", Order: 8},
			{Name: "VDD", Direction: "in", Side: "top", Order: 0},
		}, "VDD", "VSS"),
		buildDual4InAndIC("CD4082 Dual 4-Input AND", "CMOS DIP-14 dual 4-input AND gate package (CD4082 / 7421 equivalent; 2x 3-gate AND trees).", []api.CustomICPort{
			{Name: "1Y", Direction: "out", Side: "right", Order: 0},
			{Name: "1A", Direction: "in", Side: "left", Order: 0},
			{Name: "1B", Direction: "in", Side: "left", Order: 1},
			{Name: "1C", Direction: "in", Side: "left", Order: 2},
			{Name: "1D", Direction: "in", Side: "left", Order: 3},
			{Name: "NC", Direction: "inout", Side: "left", Order: 8},
			{Name: "VSS", Direction: "inout", Side: "bottom", Order: 0},
			{Name: "NC_2", Direction: "inout", Side: "right", Order: 8},
			{Name: "2A", Direction: "in", Side: "left", Order: 4},
			{Name: "2B", Direction: "in", Side: "left", Order: 5},
			{Name: "2C", Direction: "in", Side: "left", Order: 6},
			{Name: "2D", Direction: "in", Side: "left", Order: 7},
			{Name: "2Y", Direction: "out", Side: "right", Order: 1},
			{Name: "VDD", Direction: "in", Side: "top", Order: 0},
		}, "VDD", "VSS"),
		buildCD4060IC(),
		build74HCQuadIC("SN74HC32 Quad OR", "DIP-14 quad 2-input OR gate package (4x OR Gate, pins 1-6 & 8-13, 7=GND, 14=VCC).", "or_gate", "OR Gate", false),
		build74HCQuadIC("SN74HC00 Quad NAND", "DIP-14 quad 2-input NAND gate package (4x NAND Gate, pins 1-6 & 8-13, 7=GND, 14=VCC).", "cmos_nand", "NAND Gate", false),
		build74HCQuadIC("SN74HC02 Quad NOR", "DIP-14 quad 2-input NOR gate package (4x NOR Gate, exact 74HC02 pinout: 1=1Y,2=1A,3=1B, 7=GND, 14=VCC).", "cmos_nor", "NOR Gate", true),
		build74HCQuadIC("SN74HC86 Quad XOR", "DIP-14 quad 2-input XOR gate package (4x XOR Gate, pins 1-6 & 8-13, 7=GND, 14=VCC).", "xor_gate", "XOR Gate", false),
		build74HCHexNotIC(),
		{
			DisplayName: "555 Timer",
			Category:    "analog",
			Description: "Mixed-signal NE555 timer built from 3x 5kΩ divider resistors, 2x LM741 Op-Amp comparators, SR Latch (NOR), CMOS NOT output buffer, and NPN discharge transistor.",
			Visibility:  "public_open",
			AuthorName:  officialAuthorName,
			Ports: []api.CustomICPort{
				{Name: "TRIG", Direction: "in", Side: "left", Order: 0},
				{Name: "THRS", Direction: "in", Side: "left", Order: 1},
				{Name: "CV", Direction: "inout", Side: "left", Order: 2},
				{Name: "RST_n", Direction: "in", Side: "top", Order: 0},
				{Name: "VCC", Direction: "in", Side: "top", Order: 1},
				{Name: "GND", Direction: "inout", Side: "bottom", Order: 0},
				{Name: "OUT", Direction: "out", Side: "right", Order: 0},
				{Name: "DISCH", Direction: "inout", Side: "right", Order: 1},
			},
			Internal: buildInternal(
				[]map[string]any{
					portComp("p_VCC", "VCC", "in", "top", 1, 200, 40),
					portComp("p_RST", "RST_n", "in", "top", 0, 460, 40),
					portComp("p_GND", "GND", "inout", "bottom", 0, 200, 400),
					portComp("p_THRS", "THRS", "in", "left", 1, 60, 140),
					portComp("p_CV", "CV", "inout", "left", 2, 60, 200),
					portComp("p_TRIG", "TRIG", "in", "left", 0, 60, 280),
					portComp("p_OUT", "OUT", "out", "right", 0, 700, 200),
					portComp("p_DISCH", "DISCH", "inout", "right", 1, 700, 320),
					// 3x 5kΩ precision divider ladder
					resistorComp("R1", 200, 100, 90, 5000),
					resistorComp("R2", 200, 200, 90, 5000),
					resistorComp("R3", 200, 300, 90, 5000),
					// 2x LM741 Op-Amp comparators
					subICComp("CMP1", "lm741_opamp", "LM741 Op-Amp", 320, 140, map[string]string{"IN+": "THRS", "IN-": "V_2_3", "V+": "VCC", "V-": "GND", "OUT": "N_R"}),
					subICComp("CMP2", "lm741_opamp", "LM741 Op-Amp", 320, 260, map[string]string{"IN+": "V_1_3", "IN-": "TRIG", "V+": "VCC", "V-": "GND", "OUT": "N_S"}),
					// SR Latch (NOR)
					subICComp("FF1", "sr_latch_nor", "SR Latch (NOR)", 460, 200, map[string]string{"S": "N_S", "R": "N_R", "Q": "N_Q", "Q_bar": "N_QB"}),
					// CMOS NOT output buffer
					subICComp("BUF1", "cmos_not", "NOT Gate", 580, 200, map[string]string{"A": "N_QB", "VDD": "VCC", "VSS": "GND", "Y": "OUT"}),
					// NPN open-collector discharge transistor
					primComp("Q_DIS", "bjt_npn", 580, 320, 0, map[string]any{"label": "Q_DISCH"}),
				},
				[]map[string]any{
					wire("w1", "p_VCC", "1", "R1", "1", [][2]int{{200, 40}, {200, 80}}),
					wire("w2", "R1", "2", "R2", "1", [][2]int{{200, 120}, {200, 180}}),
					wire("w3", "R2", "2", "R3", "1", [][2]int{{200, 220}, {200, 280}}),
					wire("w4", "R3", "2", "p_GND", "1", [][2]int{{200, 320}, {200, 400}}),
					wire("w5", "p_THRS", "1", "CMP1", "IN+", [][2]int{{60, 140}, {320, 140}}),
					wire("w6", "p_TRIG", "1", "CMP2", "IN-", [][2]int{{60, 280}, {320, 280}}),
					wire("w7", "CMP1", "OUT", "FF1", "R", [][2]int{{360, 140}, {400, 140}, {400, 180}, {460, 180}}),
					wire("w8", "CMP2", "OUT", "FF1", "S", [][2]int{{360, 260}, {400, 260}, {400, 220}, {460, 220}}),
					wire("w9", "FF1", "Q_bar", "BUF1", "A", [][2]int{{500, 200}, {580, 200}}),
					wire("w10", "BUF1", "Y", "p_OUT", "1", [][2]int{{620, 200}, {700, 200}}),
					wire("w11", "FF1", "Q_bar", "Q_DIS", "B", [][2]int{{520, 200}, {520, 320}, {560, 320}}),
					wire("w12", "Q_DIS", "C", "p_DISCH", "1", [][2]int{{580, 300}, {580, 320}, {700, 320}}),
					wire("w13", "Q_DIS", "E", "p_GND", "1", [][2]int{{580, 340}, {580, 400}, {200, 400}}),
				},
			),
		},
		// ==================== LEVEL 3: LATCHES, ADDERS, DECODERS ====================
		{
			DisplayName: "SR Latch (NOR)",
			Category:    "sequential",
			Description: "Level 3 cross-coupled SR latch built from 2 CMOS NOR subcircuits.",
			Visibility:  "public_open",
			AuthorName:  officialAuthorName,
			Ports: []api.CustomICPort{
				{Name: "S", Direction: "in", Side: "left", Order: 0},
				{Name: "R", Direction: "in", Side: "left", Order: 1},
				{Name: "Q", Direction: "out", Side: "right", Order: 0},
				{Name: "Q_bar", Direction: "out", Side: "right", Order: 1},
			},
			Internal: buildInternal(
				[]map[string]any{
					portComp("p_R", "R", "in", "left", 1, 80, 120),
					portComp("p_S", "S", "in", "left", 0, 80, 240),
					subICComp("U1", "cmos_nor", "NOR Gate", 260, 120, map[string]string{"A": "R", "B": "Q_bar", "Y": "Q"}),
					subICComp("U2", "cmos_nor", "NOR Gate", 260, 240, map[string]string{"A": "Q", "B": "S", "Y": "Q_bar"}),
					portComp("p_Q", "Q", "out", "right", 0, 440, 120),
					portComp("p_Qbar", "Q_bar", "out", "right", 1, 440, 240),
				},
				[]map[string]any{
					wire("w1", "p_R", "1", "U1", "A", [][2]int{{80, 120}, {260, 120}}),
					wire("w2", "p_S", "1", "U2", "B", [][2]int{{80, 240}, {260, 240}}),
					wire("w3", "U1", "Y", "p_Q", "1", [][2]int{{300, 120}, {440, 120}}),
					wire("w4", "U2", "Y", "p_Qbar", "1", [][2]int{{300, 240}, {440, 240}}),
					wire("w5", "U1", "Y", "U2", "A", [][2]int{{360, 120}, {360, 180}, {200, 180}, {200, 220}, {260, 220}}),
					wire("w6", "U2", "Y", "U1", "B", [][2]int{{380, 240}, {380, 160}, {220, 160}, {220, 140}, {260, 140}}),
				},
			),
		},
		{
			DisplayName: "SR Latch (NAND)",
			Category:    "sequential",
			Description: "Level 3 active-low cross-coupled SR latch built from 2 CMOS NAND subcircuits.",
			Visibility:  "public_open",
			AuthorName:  officialAuthorName,
			Ports: []api.CustomICPort{
				{Name: "S_bar", Direction: "in", Side: "left", Order: 0},
				{Name: "R_bar", Direction: "in", Side: "left", Order: 1},
				{Name: "Q", Direction: "out", Side: "right", Order: 0},
				{Name: "Q_bar", Direction: "out", Side: "right", Order: 1},
			},
			Internal: buildInternal(
				[]map[string]any{
					portComp("p_Sbar", "S_bar", "in", "left", 0, 80, 120),
					portComp("p_Rbar", "R_bar", "in", "left", 1, 80, 240),
					subICComp("U1", "cmos_nand", "NAND Gate", 260, 120, map[string]string{"A": "S_bar", "B": "Q_bar", "Y": "Q"}),
					subICComp("U2", "cmos_nand", "NAND Gate", 260, 240, map[string]string{"A": "Q", "B": "R_bar", "Y": "Q_bar"}),
					portComp("p_Q", "Q", "out", "right", 0, 440, 120),
					portComp("p_Qbar", "Q_bar", "out", "right", 1, 440, 240),
				},
				[]map[string]any{
					wire("w1", "p_Sbar", "1", "U1", "A", [][2]int{{80, 120}, {260, 120}}),
					wire("w2", "p_Rbar", "1", "U2", "B", [][2]int{{80, 240}, {260, 240}}),
					wire("w3", "U1", "Y", "p_Q", "1", [][2]int{{300, 120}, {440, 120}}),
					wire("w4", "U2", "Y", "p_Qbar", "1", [][2]int{{300, 240}, {440, 240}}),
					wire("w5", "U1", "Y", "U2", "A", [][2]int{{360, 120}, {360, 180}, {200, 180}, {200, 220}, {260, 220}}),
					wire("w6", "U2", "Y", "U1", "B", [][2]int{{380, 240}, {380, 160}, {220, 160}, {220, 140}, {260, 140}}),
				},
			),
		},
		{
			DisplayName: "D Latch",
			Category:    "sequential",
			Description: "Level 3 gated D Latch built from 1 CMOS NOT + 4 CMOS NAND subcircuits.",
			Visibility:  "public_open",
			AuthorName:  officialAuthorName,
			Ports: []api.CustomICPort{
				{Name: "D", Direction: "in", Side: "left", Order: 0},
				{Name: "EN", Direction: "in", Side: "left", Order: 1},
				{Name: "Q", Direction: "out", Side: "right", Order: 0},
				{Name: "Q_bar", Direction: "out", Side: "right", Order: 1},
			},
			Internal: buildInternal(
				[]map[string]any{
					portComp("p_D", "D", "in", "left", 0, 80, 120),
					portComp("p_EN", "EN", "in", "left", 1, 80, 200),
					subICComp("U1", "cmos_not", "NOT Gate", 180, 260, map[string]string{"A": "D", "Y": "N_DN"}),
					subICComp("U2", "cmos_nand", "NAND Gate", 300, 120, map[string]string{"A": "D", "B": "EN", "Y": "N_S"}),
					subICComp("U3", "cmos_nand", "NAND Gate", 300, 240, map[string]string{"A": "EN", "B": "N_DN", "Y": "N_R"}),
					subICComp("U4", "cmos_nand", "NAND Gate", 460, 120, map[string]string{"A": "N_S", "B": "Q_bar", "Y": "Q"}),
					subICComp("U5", "cmos_nand", "NAND Gate", 460, 240, map[string]string{"A": "Q", "B": "N_R", "Y": "Q_bar"}),
					portComp("p_Q", "Q", "out", "right", 0, 620, 120),
					portComp("p_Qbar", "Q_bar", "out", "right", 1, 620, 240),
				},
				[]map[string]any{
					wire("w1", "p_D", "1", "U2", "A", [][2]int{{80, 120}, {300, 120}}),
					wire("w2", "p_D", "1", "U1", "A", [][2]int{{140, 120}, {140, 260}, {180, 260}}),
					wire("w3", "p_EN", "1", "U2", "B", [][2]int{{80, 200}, {240, 200}, {240, 140}, {300, 140}}),
					wire("w4", "p_EN", "1", "U3", "A", [][2]int{{240, 200}, {240, 240}, {300, 240}}),
					wire("w5", "U1", "Y", "U3", "B", [][2]int{{220, 260}, {300, 260}}),
					wire("w6", "U2", "Y", "U4", "A", [][2]int{{340, 120}, {460, 120}}),
					wire("w7", "U3", "Y", "U5", "B", [][2]int{{340, 240}, {460, 240}}),
					wire("w8", "U4", "Y", "p_Q", "1", [][2]int{{500, 120}, {620, 120}}),
					wire("w9", "U5", "Y", "p_Qbar", "1", [][2]int{{500, 240}, {620, 240}}),
					wire("w10", "U4", "Y", "U5", "A", [][2]int{{540, 120}, {540, 180}, {400, 180}, {400, 220}, {460, 220}}),
					wire("w11", "U5", "Y", "U4", "B", [][2]int{{560, 240}, {560, 160}, {420, 160}, {420, 140}, {460, 140}}),
				},
			),
		},
		{
			DisplayName: "Half Adder",
			Category:    "digital",
			Description: "Level 3 hierarchical 1-bit Half Adder built from XOR Gate + AND Gate subcircuits.",
			Visibility:  "public_open",
			AuthorName:  officialAuthorName,
			Ports: []api.CustomICPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "B", Direction: "in", Side: "left", Order: 1},
				{Name: "Sum", Direction: "out", Side: "right", Order: 0},
				{Name: "Cout", Direction: "out", Side: "right", Order: 1},
			},
			Internal: buildInternal(
				[]map[string]any{
					portComp("p_A", "A", "in", "left", 0, 80, 120),
					portComp("p_B", "B", "in", "left", 1, 80, 200),
					subICComp("U1", "xor_gate", "XOR Gate", 240, 120, map[string]string{"A": "A", "B": "B", "Y": "Sum"}),
					subICComp("U2", "and_gate", "AND Gate", 240, 220, map[string]string{"A": "A", "B": "B", "Y": "Cout"}),
					portComp("p_Sum", "Sum", "out", "right", 0, 400, 120),
					portComp("p_Cout", "Cout", "out", "right", 1, 400, 220),
				},
				[]map[string]any{
					wire("w1", "p_A", "1", "U1", "A", [][2]int{{80, 120}, {240, 120}}),
					wire("w2", "p_B", "1", "U1", "B", [][2]int{{80, 200}, {160, 200}, {160, 140}, {240, 140}}),
					wire("w3", "p_A", "1", "U2", "A", [][2]int{{140, 120}, {140, 220}, {240, 220}}),
					wire("w4", "p_B", "1", "U2", "B", [][2]int{{160, 200}, {160, 240}, {240, 240}}),
					wire("w5", "U1", "Y", "p_Sum", "1", [][2]int{{280, 120}, {400, 120}}),
					wire("w6", "U2", "Y", "p_Cout", "1", [][2]int{{280, 220}, {400, 220}}),
				},
			),
		},
		{
			DisplayName: "Full Adder",
			Category:    "digital",
			Description: "Level 3 hierarchical 1-bit Full Adder built from 2x Half Adder + OR Gate subcircuits (drills down to CMOS MOSFETs).",
			Visibility:  "public_open",
			AuthorName:  officialAuthorName,
			Ports: []api.CustomICPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "B", Direction: "in", Side: "left", Order: 1},
				{Name: "Cin", Direction: "in", Side: "left", Order: 2},
				{Name: "Sum", Direction: "out", Side: "right", Order: 0},
				{Name: "Cout", Direction: "out", Side: "right", Order: 1},
			},
			Internal: buildInternal(
				[]map[string]any{
					portComp("p_A", "A", "in", "left", 0, 80, 100),
					portComp("p_B", "B", "in", "left", 1, 80, 160),
					portComp("p_Cin", "Cin", "in", "left", 2, 80, 260),
					subICComp("HA1", "half_adder", "Half Adder", 220, 120, map[string]string{"A": "A", "B": "B", "Sum": "S1", "Cout": "C1"}),
					subICComp("HA2", "half_adder", "Half Adder", 380, 160, map[string]string{"A": "S1", "B": "Cin", "Sum": "Sum", "Cout": "C2"}),
					subICComp("OR1", "or_gate", "OR Gate", 540, 240, map[string]string{"A": "C1", "B": "C2", "Y": "Cout"}),
					portComp("p_Sum", "Sum", "out", "right", 0, 660, 160),
					portComp("p_Cout", "Cout", "out", "right", 1, 660, 240),
				},
				[]map[string]any{
					wire("w1", "p_A", "1", "HA1", "A", [][2]int{{80, 100}, {220, 100}, {220, 120}}),
					wire("w2", "p_B", "1", "HA1", "B", [][2]int{{80, 160}, {160, 160}, {160, 140}, {220, 140}}),
					wire("w3", "HA1", "Sum", "HA2", "A", [][2]int{{260, 120}, {340, 120}, {340, 160}, {380, 160}}),
					wire("w4", "p_Cin", "1", "HA2", "B", [][2]int{{80, 260}, {320, 260}, {320, 180}, {380, 180}}),
					wire("w5", "HA1", "Cout", "OR1", "A", [][2]int{{260, 140}, {260, 240}, {540, 240}}),
					wire("w6", "HA2", "Cout", "OR1", "B", [][2]int{{420, 180}, {480, 180}, {480, 260}, {540, 260}}),
					wire("w7", "HA2", "Sum", "p_Sum", "1", [][2]int{{420, 160}, {660, 160}}),
					wire("w8", "OR1", "Y", "p_Cout", "1", [][2]int{{580, 240}, {660, 240}}),
				},
			),
		},
		{
			DisplayName: "2-to-4 Decoder",
			Category:    "digital",
			Description: "Level 3 binary 2-to-4 active-high decoder built from 2 CMOS NOT + 4 AND Gate subcircuits.",
			Visibility:  "public_open",
			AuthorName:  officialAuthorName,
			Ports: []api.CustomICPort{
				{Name: "A0", Direction: "in", Side: "left", Order: 0},
				{Name: "A1", Direction: "in", Side: "left", Order: 1},
				{Name: "Y0", Direction: "out", Side: "right", Order: 0},
				{Name: "Y1", Direction: "out", Side: "right", Order: 1},
				{Name: "Y2", Direction: "out", Side: "right", Order: 2},
				{Name: "Y3", Direction: "out", Side: "right", Order: 3},
			},
			Internal: buildInternal(
				[]map[string]any{
					portComp("p_A0", "A0", "in", "left", 0, 80, 120),
					portComp("p_A1", "A1", "in", "left", 1, 80, 280),
					subICComp("U1", "cmos_not", "NOT Gate", 180, 160, map[string]string{"A": "A0", "Y": "N_A0"}),
					subICComp("U2", "cmos_not", "NOT Gate", 180, 320, map[string]string{"A": "A1", "Y": "N_A1"}),
					subICComp("U3", "and_gate", "AND Gate", 340, 100, map[string]string{"A": "N_A1", "B": "N_A0", "Y": "Y0"}),
					subICComp("U4", "and_gate", "AND Gate", 340, 180, map[string]string{"A": "N_A1", "B": "A0", "Y": "Y1"}),
					subICComp("U5", "and_gate", "AND Gate", 340, 260, map[string]string{"A": "A1", "B": "N_A0", "Y": "Y2"}),
					subICComp("U6", "and_gate", "AND Gate", 340, 340, map[string]string{"A": "A1", "B": "A0", "Y": "Y3"}),
					portComp("p_Y0", "Y0", "out", "right", 0, 480, 100),
					portComp("p_Y1", "Y1", "out", "right", 1, 480, 180),
					portComp("p_Y2", "Y2", "out", "right", 2, 480, 260),
					portComp("p_Y3", "Y3", "out", "right", 3, 480, 340),
				},
				[]map[string]any{
					wire("w1", "p_A0", "1", "U1", "A", [][2]int{{140, 120}, {140, 160}, {180, 160}}),
					wire("w2", "p_A1", "1", "U2", "A", [][2]int{{140, 280}, {140, 320}, {180, 320}}),
					wire("w3", "U2", "Y", "U3", "A", [][2]int{{220, 320}, {260, 320}, {260, 100}, {340, 100}}),
					wire("w4", "U1", "Y", "U3", "B", [][2]int{{220, 160}, {280, 160}, {280, 120}, {340, 120}}),
					wire("w5", "U2", "Y", "U4", "A", [][2]int{{260, 180}, {340, 180}}),
					wire("w6", "p_A0", "1", "U4", "B", [][2]int{{140, 120}, {300, 120}, {300, 200}, {340, 200}}),
					wire("w7", "p_A1", "1", "U5", "A", [][2]int{{140, 280}, {240, 280}, {240, 260}, {340, 260}}),
					wire("w8", "U1", "Y", "U5", "B", [][2]int{{280, 160}, {280, 280}, {340, 280}}),
					wire("w9", "p_A1", "1", "U6", "A", [][2]int{{240, 280}, {240, 340}, {340, 340}}),
					wire("w10", "p_A0", "1", "U6", "B", [][2]int{{300, 200}, {300, 360}, {340, 360}}),
					wire("w11", "U3", "Y", "p_Y0", "1", [][2]int{{380, 100}, {480, 100}}),
					wire("w12", "U4", "Y", "p_Y1", "1", [][2]int{{380, 180}, {480, 180}}),
					wire("w13", "U5", "Y", "p_Y2", "1", [][2]int{{380, 260}, {480, 260}}),
					wire("w14", "U6", "Y", "p_Y3", "1", [][2]int{{380, 340}, {480, 340}}),
				},
			),
		},
		{
			DisplayName: "2:1 Multiplexer",
			Category:    "digital",
			Description: "Level 3 2-to-1 multiplexer built from CMOS NOT + 2x AND Gate + OR Gate subcircuits.",
			Visibility:  "public_open",
			AuthorName:  officialAuthorName,
			Ports: []api.CustomICPort{
				{Name: "D0", Direction: "in", Side: "left", Order: 0},
				{Name: "D1", Direction: "in", Side: "left", Order: 1},
				{Name: "SEL", Direction: "in", Side: "left", Order: 2},
				{Name: "Y", Direction: "out", Side: "right", Order: 0},
			},
			Internal: buildInternal(
				[]map[string]any{
					portComp("p_D0", "D0", "in", "left", 0, 80, 100),
					portComp("p_D1", "D1", "in", "left", 1, 80, 220),
					portComp("p_SEL", "SEL", "in", "left", 2, 80, 160),
					subICComp("U1", "cmos_not", "NOT Gate", 200, 160, map[string]string{"A": "SEL", "Y": "N_SEL"}),
					subICComp("U2", "and_gate", "AND Gate", 340, 120, map[string]string{"A": "D0", "B": "N_SEL", "Y": "N_0"}),
					subICComp("U3", "and_gate", "AND Gate", 340, 220, map[string]string{"A": "D1", "B": "SEL", "Y": "N_1"}),
					subICComp("U4", "or_gate", "OR Gate", 480, 160, map[string]string{"A": "N_0", "B": "N_1", "Y": "Y"}),
					portComp("p_Y", "Y", "out", "right", 0, 620, 160),
				},
				[]map[string]any{
					wire("w1", "p_SEL", "1", "U1", "A", [][2]int{{80, 160}, {200, 160}}),
					wire("w2", "p_D0", "1", "U2", "A", [][2]int{{80, 100}, {340, 100}, {340, 120}}),
					wire("w3", "U1", "Y", "U2", "B", [][2]int{{240, 160}, {280, 160}, {280, 140}, {340, 140}}),
					wire("w4", "p_D1", "1", "U3", "A", [][2]int{{80, 220}, {340, 220}}),
					wire("w5", "p_SEL", "1", "U3", "B", [][2]int{{160, 160}, {160, 240}, {340, 240}}),
					wire("w6", "U2", "Y", "U4", "A", [][2]int{{380, 120}, {420, 120}, {420, 160}, {480, 160}}),
					wire("w7", "U3", "Y", "U4", "B", [][2]int{{380, 220}, {420, 220}, {420, 180}, {480, 180}}),
					wire("w8", "U4", "Y", "p_Y", "1", [][2]int{{520, 160}, {620, 160}}),
				},
			),
		},
		{
			DisplayName: "Voltage Divider (1:2)",
			Category:    "analog",
			Description: "Precision 1:2 resistive voltage divider using two 10kΩ resistors.",
			Visibility:  "public_open",
			AuthorName:  officialAuthorName,
			Ports: []api.CustomICPort{
				{Name: "VIN", Direction: "in", Side: "left", Order: 0},
				{Name: "GND", Direction: "in", Side: "left", Order: 1},
				{Name: "VOUT", Direction: "out", Side: "right", Order: 0},
			},
			Internal: buildInternal(
				[]map[string]any{
					portComp("p_VIN", "VIN", "in", "left", 0, 100, 100),
					portComp("p_GND", "GND", "in", "left", 1, 100, 260),
					resistorComp("R1", 260, 100, 0, 10000),
					resistorComp("R2", 340, 180, 90, 10000),
					portComp("p_VOUT", "VOUT", "out", "right", 0, 460, 100),
				},
				[]map[string]any{
					wire("w1", "p_VIN", "1", "R1", "1", [][2]int{{100, 100}, {220, 100}}),
					wire("w2", "R1", "2", "R2", "1", [][2]int{{300, 100}, {340, 100}, {340, 140}}),
					wire("w3", "R1", "2", "p_VOUT", "1", [][2]int{{340, 100}, {460, 100}}),
					wire("w4", "R2", "2", "p_GND", "1", [][2]int{{340, 220}, {340, 260}, {100, 260}}),
				},
			),
		},
		{
			DisplayName: "RC Low-Pass Filter",
			Category:    "analog",
			Description: "First-order RC low-pass filter (1kΩ + 100nF, fc ≈ 1.59 kHz).",
			Visibility:  "public_open",
			AuthorName:  officialAuthorName,
			Ports: []api.CustomICPort{
				{Name: "VIN", Direction: "in", Side: "left", Order: 0},
				{Name: "GND", Direction: "in", Side: "left", Order: 1},
				{Name: "VOUT", Direction: "out", Side: "right", Order: 0},
			},
			Internal: buildInternal(
				[]map[string]any{
					portComp("p_VIN", "VIN", "in", "left", 0, 100, 100),
					portComp("p_GND", "GND", "in", "left", 1, 100, 260),
					resistorComp("R1", 260, 100, 0, 1000),
					capacitorComp("C1", 340, 180, 90, 100e-9),
					portComp("p_VOUT", "VOUT", "out", "right", 0, 460, 100),
				},
				[]map[string]any{
					wire("w1", "p_VIN", "1", "R1", "1", [][2]int{{100, 100}, {220, 100}}),
					wire("w2", "R1", "2", "C1", "1", [][2]int{{300, 100}, {340, 100}, {340, 140}}),
					wire("w3", "R1", "2", "p_VOUT", "1", [][2]int{{340, 100}, {460, 100}}),
					wire("w4", "C1", "2", "p_GND", "1", [][2]int{{340, 220}, {340, 260}, {100, 260}}),
				},
			),
		},
		// ==================== LEVEL 1: 7-SEGMENT DISPLAYS (8x LED) ====================
		buildSevenSegmentIC("7-Segment Display (CC)", "Common Cathode 5161AS 7-segment display built from 8 Level-0 LED primitives (all cathodes tied to COM pins 3 & 8).", true),
		buildSevenSegmentIC("7-Segment Display (CA)", "Common Anode 5161BS 7-segment display built from 8 Level-0 LED primitives (all anodes tied to COM pins 3 & 8).", false),
		{
			DisplayName: "Protected Logic Core (Demo)",
			Category:    "digital",
			Description: "Encrypted IP demo core implementing Y = NOT(A XOR B) (XNOR) using XOR Gate + CMOS NOT subcircuits. Internals & fork locked.",
			Visibility:  "public_locked",
			AuthorName:  officialAuthorName,
			Ports: []api.CustomICPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "B", Direction: "in", Side: "left", Order: 1},
				{Name: "Y", Direction: "out", Side: "right", Order: 0},
			},
			Internal: buildInternal(
				[]map[string]any{
					portComp("p_A", "A", "in", "left", 0, 80, 120),
					portComp("p_B", "B", "in", "left", 1, 80, 180),
					subICComp("U1", "xor_gate", "XOR Gate", 220, 140, map[string]string{"A": "A", "B": "B", "Y": "N_XOR"}),
					subICComp("U2", "cmos_not", "NOT Gate", 360, 140, map[string]string{"A": "N_XOR", "Y": "Y"}),
					portComp("p_Y", "Y", "out", "right", 0, 480, 140),
				},
				[]map[string]any{
					wire("w1", "p_A", "1", "U1", "A", [][2]int{{80, 120}, {220, 120}, {220, 140}}),
					wire("w2", "p_B", "1", "U1", "B", [][2]int{{80, 180}, {160, 180}, {160, 160}, {220, 160}}),
					wire("w3", "U1", "Y", "U2", "A", [][2]int{{260, 140}, {360, 140}}),
					wire("w4", "U2", "Y", "p_Y", "1", [][2]int{{400, 140}, {480, 140}}),
				},
			),
		},
	}
}
