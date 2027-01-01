package icimport

import (
	"context"
	"path/filepath"
	"testing"
)

func knownDefs() map[string]bool {
	return map[string]bool{
		"resistor": true, "capacitor": true, "inductor": true,
		"diode": true, "zener_diode": true, "led": true,
		"bjt_npn": true, "bjt_pnp": true, "mosfet_n": true, "mosfet_p": true,
		"spst_switch": true, "dc_voltage": true, "dc_current": true, "ground": true,
	}
}

func validBaseManifest() *ICManifest {
	return &ICManifest{
		ID:          "demo_amp",
		PartNumber:  "DEMO1",
		DisplayName: "Demo Amp",
		Category:    "analog",
		Visibility:  "public_open",
		Schematic: SchematicSpec{
			Shape: "opamp_triangle",
			Ports: []ManifestPort{
				{Name: "IN+", Direction: "in", Side: "left", Order: 0, PhysicalPin: 3},
				{Name: "IN-", Direction: "in", Side: "left", Order: 1, PhysicalPin: 2},
				{Name: "V-", Direction: "in", Side: "bottom", Order: 0, PhysicalPin: 4},
				{Name: "OUT", Direction: "out", Side: "right", Order: 0, PhysicalPin: 6},
				{Name: "V+", Direction: "in", Side: "top", Order: 0, PhysicalPin: 7},
			},
		},
		Physical: PhysicalSpec{
			Package:  "DIP-8",
			PinCount: 8,
			PinMap: []PinMapping{
				{Pin: 1, PortID: "NC", Label: "OS1", Role: "nc"},
				{Pin: 2, PortID: "IN-", Label: "IN-", Role: "input"},
				{Pin: 3, PortID: "IN+", Label: "IN+", Role: "input"},
				{Pin: 4, PortID: "V-", Label: "V-", Role: "power"},
				{Pin: 5, PortID: "NC", Label: "OS2", Role: "nc"},
				{Pin: 6, PortID: "OUT", Label: "OUT", Role: "output"},
				{Pin: 7, PortID: "V+", Label: "V+", Role: "power"},
				{Pin: 8, PortID: "NC", Label: "NC", Role: "nc"},
			},
		},
		Internal: InternalSpec{
			Components: []map[string]any{
				{"id": "R1", "componentId": "resistor"},
				{"id": "C1", "componentId": "capacitor"},
			},
		},
	}
}

func TestValidateManifestAndAutoLayout(t *testing.T) {
	m := validBaseManifest()
	if err := ValidateManifest(m, knownDefs()); err != nil {
		t.Fatalf("expected valid manifest, got %v", err)
	}
	// Auto-assigned 20px-grid coordinates must be populated
	for _, c := range m.Internal.Components {
		x, okX := c["x"].(int)
		y, okY := c["y"].(int)
		if !okX || !okY || x%20 != 0 || y%20 != 0 {
			t.Fatalf("expected 20px-grid auto coordinates, got %+v", c)
		}
	}

	// Duplicate pin must fail
	dup := validBaseManifest()
	dup.Physical.PinMap[7].Pin = 1
	if err := ValidateManifest(dup, knownDefs()); err == nil {
		t.Fatal("expected error for duplicate physical pin")
	}

	// Unknown portId must fail
	badPort := validBaseManifest()
	badPort.Physical.PinMap[1].PortID = "MISSING_PORT"
	if err := ValidateManifest(badPort, knownDefs()); err == nil {
		t.Fatal("expected error for unknown portId")
	}

	// Unknown componentId must fail
	badComp := validBaseManifest()
	badComp.Internal.Components = append(badComp.Internal.Components, map[string]any{"id": "U9", "componentId": "mystery_chip"})
	if err := ValidateManifest(badComp, knownDefs()); err == nil {
		t.Fatal("expected error for unknown componentId")
	}

	// Self-referencing cycle must fail
	cyc := validBaseManifest()
	cyc.Internal.Components = append(cyc.Internal.Components, map[string]any{"id": "U_SELF", "componentId": "demo_amp"})
	if err := ValidateManifest(cyc, knownDefs()); err == nil {
		t.Fatal("expected error for self-referencing circular dependency")
	}
}

func TestParseSpiceSubckt(t *testing.T) {
	spice := `
* Simple RC + BJT subckt
.SUBCKT DEMO IN OUT VCC GND
R1 IN N1 10k
C1 N1 GND 100n
L1 N1 OUT 1m
D1 N1 OUT D1N4148
Q1 VCC N1 GND Q2N2222
M1 OUT N1 GND GND NMOS
.ENDS DEMO
`
	meta := validBaseManifest()
	parsed, err := ParseSpiceSubckt(spice, meta)
	if err != nil {
		t.Fatalf("ParseSpiceSubckt failed: %v", err)
	}
	// 4 port comps + 6 devices + 1 ground symbol = 11
	if len(parsed.Internal.Components) != 11 {
		t.Fatalf("expected 11 parsed components (4 ports + 6 devices + GND), got %d", len(parsed.Internal.Components))
	}
	if len(parsed.Internal.Wires) == 0 {
		t.Fatal("expected explicit synthesized wires[], got 0")
	}
	compByID := make(map[string]map[string]any, len(parsed.Internal.Components))
	for _, c := range parsed.Internal.Components {
		id, _ := c["id"].(string)
		compByID[id] = c
	}
	if compByID["R1"]["componentId"] != "resistor" {
		t.Fatalf("expected resistor, got %+v", compByID["R1"])
	}
	if compByID["Q1"]["componentId"] != "bjt_npn" {
		t.Fatalf("expected bjt_npn, got %+v", compByID["Q1"])
	}
	if compByID["M1"]["componentId"] != "mosfet_n" {
		t.Fatalf("expected mosfet_n, got %+v", compByID["M1"])
	}
	for i, w := range parsed.Internal.Wires {
		from, _ := w["from"].(string)
		to, _ := w["to"].(string)
		if _, ok := compByID[from]; !ok {
			t.Fatalf("wire[%d] from=%q missing in components", i, from)
		}
		if _, ok := compByID[to]; !ok {
			t.Fatalf("wire[%d] to=%q missing in components", i, to)
		}
	}

	// Verify a parsed voltage divider runs cleanly through solve_circuit_cli.py
	divSpice := `
.SUBCKT VDIV VIN VOUT GND
R1 VIN VOUT 10k
R2 VOUT GND 10k
.ENDS VDIV
`
	divMeta := &ICManifest{
		ID:          "vdiv",
		PartNumber:  "VDIV",
		DisplayName: "Voltage Divider",
		Category:    "analog",
		Visibility:  "public_open",
		Schematic: SchematicSpec{
			Shape: "ic_box",
			Ports: []ManifestPort{
				{Name: "VIN", Direction: "in", Side: "left", Order: 0},
				{Name: "VOUT", Direction: "out", Side: "right", Order: 0},
				{Name: "GND", Direction: "inout", Side: "bottom", Order: 0},
			},
		},
	}
	divParsed, err := ParseSpiceSubckt(divSpice, divMeta)
	if err != nil {
		t.Fatalf("ParseSpiceSubckt VDIV failed: %v", err)
	}
	if err := ValidateConnectivity(divParsed); err != nil {
		t.Fatalf("VDIV connectivity failed: %v", err)
	}
	solverPath := filepath.Join("..", "..", "solver", "solve_circuit_cli.py")
	tb, err := RunTestbench(context.Background(), solverPath, divParsed)
	if err != nil || len(tb) == 0 || !tb[0].Passed {
		t.Fatalf("VDIV RunTestbench failed: tb=%+v err=%v", tb, err)
	}
}
