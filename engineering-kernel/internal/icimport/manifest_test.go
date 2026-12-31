package icimport

import (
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
	if len(parsed.Internal.Components) != 6 {
		t.Fatalf("expected 6 parsed devices, got %d", len(parsed.Internal.Components))
	}
	if parsed.Internal.Components[0]["componentId"] != "resistor" {
		t.Fatalf("expected resistor, got %+v", parsed.Internal.Components[0])
	}
	if parsed.Internal.Components[4]["componentId"] != "bjt_npn" {
		t.Fatalf("expected bjt_npn, got %+v", parsed.Internal.Components[4])
	}
	if parsed.Internal.Components[5]["componentId"] != "mosfet_n" {
		t.Fatalf("expected mosfet_n, got %+v", parsed.Internal.Components[5])
	}
}
