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
	visibility string
	verified   bool
	status     string
	detail     string
}

func main() {
	force := flag.Bool("force", false, "Overwrite existing official ICs (re-encrypts version 1)")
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

	results := make([]seedResult, 0, len(catalog))
	hasFailure := false

	for _, req := range catalog {
		existingID, found, err := store.FindByAuthorAndName(ctx, officialAuthorID, req.DisplayName)
		if err != nil {
			hasFailure = true
			results = append(results, seedResult{req.DisplayName, req.Visibility, false, "FAILED", err.Error()})
			continue
		}

		if found && !*force {
			results = append(results, seedResult{req.DisplayName, req.Visibility, true, "SKIPPED", "already exists"})
			continue
		}

		if found && *force {
			verified := api.RunSolverSanityCheck(ctx, req.Internal, req.Ports)
			if _, err := store.OverwriteVersion1(ctx, existingID, req, verified); err != nil {
				hasFailure = true
				results = append(results, seedResult{req.DisplayName, req.Visibility, verified, "FAILED", err.Error()})
				continue
			}
			results = append(results, seedResult{req.DisplayName, req.Visibility, verified, "UPDATED", "--force"})
			continue
		}

		published, err := store.PublishIC(ctx, officialAuthorID, officialAuthorName, req)
		if err != nil {
			hasFailure = true
			results = append(results, seedResult{req.DisplayName, req.Visibility, false, "FAILED", err.Error()})
			continue
		}
		results = append(results, seedResult{req.DisplayName, req.Visibility, published.Verified, "CREATED", published.ID})
	}

	fmt.Println("\nSSVISIONLAB Official Custom IC Seeder")
	fmt.Println(strings.Repeat("-", 78))
	tw := tabwriter.NewWriter(os.Stdout, 0, 0, 3, ' ', 0)
	fmt.Fprintln(tw, "IC NAME\tVISIBILITY\tVERIFIED\tSTATUS\tDETAIL")
	for _, r := range results {
		fmt.Fprintf(tw, "%s\t%s\t%t\t%s\t%s\n", r.name, r.visibility, r.verified, r.status, r.detail)
	}
	_ = tw.Flush()
	fmt.Println(strings.Repeat("-", 78))

	if hasFailure {
		os.Exit(1)
	}
}

// Helper constructors aligned strictly to the 20px grid.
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

func gateComp(id, defID string, x, y int, inputs []string, output string) map[string]any {
	return map[string]any{
		"id":           id,
		"type":         defID,
		"definitionId": defID,
		"x":            x,
		"y":            y,
		"rotation":     0,
		"inputs":       inputs,
		"output":       output,
		"properties": map[string]any{
			"label": strings.ToUpper(id),
		},
	}
}

func resistorComp(id string, x, y, rotation int, resistance int) map[string]any {
	return map[string]any{
		"id":           id,
		"type":         "resistor",
		"definitionId": "resistor",
		"x":            x,
		"y":            y,
		"rotation":     rotation,
		"properties": map[string]any{
			"resistance": resistance,
			"label":      id,
		},
	}
}

func capacitorComp(id string, x, y, rotation int, capacitance float64) map[string]any {
	return map[string]any{
		"id":           id,
		"type":         "capacitor",
		"definitionId": "capacitor",
		"x":            x,
		"y":            y,
		"rotation":     rotation,
		"properties": map[string]any{
			"capacitance": capacitance,
			"label":       id,
		},
	}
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

func buildStarterCatalog() []api.PublishCustomICRequest {
	return []api.PublishCustomICRequest{
		// 1. Half Adder
		{
			DisplayName: "Half Adder",
			Category:    "digital",
			Description: "1-bit half adder computing Sum = A XOR B and Cout = A AND B.",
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
					gateComp("U1", "xor", 240, 120, []string{"A", "B"}, "Sum"),
					gateComp("U2", "and", 240, 220, []string{"A", "B"}, "Cout"),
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
		// 2. Full Adder
		{
			DisplayName: "Full Adder",
			Category:    "digital",
			Description: "1-bit full adder using 2 XOR, 2 AND, and 1 OR gate.",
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
					gateComp("U1", "xor", 220, 120, []string{"A", "B"}, "U1"),
					gateComp("U2", "xor", 380, 140, []string{"U1", "Cin"}, "Sum"),
					gateComp("U3", "and", 220, 220, []string{"A", "B"}, "U3"),
					gateComp("U4", "and", 380, 260, []string{"U1", "Cin"}, "U4"),
					gateComp("U5", "or", 520, 240, []string{"U3", "U4"}, "Cout"),
					portComp("p_Sum", "Sum", "out", "right", 0, 660, 140),
					portComp("p_Cout", "Cout", "out", "right", 1, 660, 240),
				},
				[]map[string]any{
					wire("w1", "p_A", "1", "U1", "A", [][2]int{{80, 100}, {220, 100}, {220, 120}}),
					wire("w2", "p_B", "1", "U1", "B", [][2]int{{80, 160}, {160, 160}, {160, 140}, {220, 140}}),
					wire("w3", "U1", "Y", "U2", "A", [][2]int{{260, 120}, {380, 120}, {380, 140}}),
					wire("w4", "p_Cin", "1", "U2", "B", [][2]int{{80, 260}, {320, 260}, {320, 160}, {380, 160}}),
					wire("w5", "U2", "Y", "p_Sum", "1", [][2]int{{420, 140}, {660, 140}}),
					wire("w6", "p_A", "1", "U3", "A", [][2]int{{140, 100}, {140, 220}, {220, 220}}),
					wire("w7", "p_B", "1", "U3", "B", [][2]int{{160, 160}, {160, 240}, {220, 240}}),
					wire("w8", "U1", "Y", "U4", "A", [][2]int{{300, 120}, {300, 260}, {380, 260}}),
					wire("w9", "p_Cin", "1", "U4", "B", [][2]int{{320, 260}, {320, 280}, {380, 280}}),
					wire("w10", "U3", "Y", "U5", "A", [][2]int{{260, 220}, {460, 220}, {460, 240}, {520, 240}}),
					wire("w11", "U4", "Y", "U5", "B", [][2]int{{420, 260}, {520, 260}}),
					wire("w12", "U5", "Y", "p_Cout", "1", [][2]int{{560, 240}, {660, 240}}),
				},
			),
		},
		// 3. 2:1 Multiplexer
		{
			DisplayName: "2:1 Multiplexer",
			Category:    "digital",
			Description: "2-to-1 digital multiplexer: Y = (D0 AND NOT SEL) OR (D1 AND SEL).",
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
					gateComp("U1", "not", 200, 160, []string{"SEL"}, "U1"),
					gateComp("U2", "and", 340, 120, []string{"D0", "U1"}, "U2"),
					gateComp("U3", "and", 340, 220, []string{"D1", "SEL"}, "U3"),
					gateComp("U4", "or", 480, 160, []string{"U2", "U3"}, "Y"),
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
		// 4. SR Latch (NAND)
		{
			DisplayName: "SR Latch (NAND)",
			Category:    "sequential",
			Description: "Active-low cross-coupled NAND SR latch.",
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
					gateComp("U1", "nand", 260, 120, []string{"S_bar", "R_bar"}, "Q"),
					gateComp("U2", "nand", 260, 240, []string{"R_bar", "S_bar"}, "Q_bar"),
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
		// 5. D Latch
		{
			DisplayName: "D Latch",
			Category:    "sequential",
			Description: "Gated D Latch built from 1 NOT gate and 4 NAND gates.",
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
					gateComp("U1", "not", 180, 260, []string{"D"}, "U1"),
					gateComp("U2", "nand", 300, 120, []string{"D", "EN"}, "U2"),
					gateComp("U3", "nand", 300, 240, []string{"EN", "U1"}, "U3"),
					gateComp("U4", "nand", 460, 120, []string{"U2", "U3"}, "Q"),
					gateComp("U5", "nand", 460, 240, []string{"U3", "U2"}, "Q_bar"),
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
		// 6. 2-to-4 Decoder
		{
			DisplayName: "2-to-4 Decoder",
			Category:    "digital",
			Description: "Binary 2-to-4 active-high decoder using 2 NOT and 4 AND gates.",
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
					gateComp("U1", "not", 180, 160, []string{"A0"}, "U1"),
					gateComp("U2", "not", 180, 320, []string{"A1"}, "U2"),
					gateComp("U3", "and", 340, 100, []string{"U2", "U1"}, "Y0"),
					gateComp("U4", "and", 340, 180, []string{"U2", "A0"}, "Y1"),
					gateComp("U5", "and", 340, 260, []string{"A1", "U1"}, "Y2"),
					gateComp("U6", "and", 340, 340, []string{"A1", "A0"}, "Y3"),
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
		// 7. Voltage Divider (1:2)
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
		// 8. RC Low-Pass Filter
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
		// 9. Protected Logic Core (Demo) - public_locked
		{
			DisplayName: "Protected Logic Core (Demo)",
			Category:    "digital",
			Description: "Encrypted IP demo core implementing Y = NOT(A XOR B) (XNOR). Black-box simulatable; internals & fork locked.",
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
					gateComp("U1", "xor", 220, 140, []string{"A", "B"}, "U1"),
					gateComp("U2", "not", 360, 140, []string{"U1"}, "Y"),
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
