package main

import (
	"encoding/json"
	"fmt"
	"testing"
)

func TestStarterCatalogGeometryAndNames(t *testing.T) {
	catalog := buildStarterCatalog()
	if len(catalog) != 35 {
		t.Fatalf("expected 35 starter ICs, got %d", len(catalog))
	}

	requiredNames := map[string]bool{
		"NOT Gate":                    true,
		"NAND Gate":                   true,
		"NOR Gate":                    true,
		"LM741 Op-Amp":                true,
		"AND Gate":                    true,
		"OR Gate":                     true,
		"XOR Gate":                    true,
		"XNOR Gate":                   true,
		"Buffer Gate":                 true,
		"Tri-State Buffer":            true,
		"SN74HC00 Quad NAND":          true,
		"SN74HC02 Quad NOR":           true,
		"SN74HC04 Hex Inverter":       true,
		"SN74HC08 Quad AND":           true,
		"SN74HC11 Triple 3-Input AND": true,
		"SN74HC21 Dual 4-Input AND":   true,
		"CD4081 Quad 2-Input AND":     true,
		"CD4073 Triple 3-Input AND":   true,
		"CD4082 Dual 4-Input AND":            true,
		"CD4060 14-Stage Counter/Oscillator": true,
		"SN74HC32 Quad OR":            true,
		"SN74HC86 Quad XOR":           true,
		"555 Timer":                   true,
		"SR Latch (NOR)":              true,
		"SR Latch (NAND)":             true,
		"D Latch":                     true,
		"Half Adder":                  true,
		"Full Adder":                  true,
		"2-to-4 Decoder":              true,
		"7-Segment Display (CC)":      true,
		"7-Segment Display (CA)":      true,
		"Protected Logic Core (Demo)": true,
	}

	for _, ic := range catalog {
		delete(requiredNames, ic.DisplayName)

		var comps []struct {
			ID string `json:"id"`
			X  int    `json:"x"`
			Y  int    `json:"y"`
		}
		if err := json.Unmarshal(ic.Internal.Components, &comps); err != nil {
			t.Fatalf("%s: decode components: %v", ic.DisplayName, err)
		}

		seen := make(map[string]string, len(comps))
		for _, comp := range comps {
			if comp.X%20 != 0 || comp.Y%20 != 0 {
				t.Errorf("%s: component %s off 20px grid at (%d,%d)", ic.DisplayName, comp.ID, comp.X, comp.Y)
			}
			key := fmt.Sprintf("%d,%d", comp.X, comp.Y)
			if prev, dup := seen[key]; dup {
				t.Errorf("%s: component %s overlaps %s at (%d,%d)", ic.DisplayName, comp.ID, prev, comp.X, comp.Y)
			}
			seen[key] = comp.ID
		}

		var wires []struct {
			ID     string `json:"id"`
			Points []struct {
				X int `json:"x"`
				Y int `json:"y"`
			} `json:"points"`
		}
		if err := json.Unmarshal(ic.Internal.Wires, &wires); err != nil {
			t.Fatalf("%s: decode wires: %v", ic.DisplayName, err)
		}
		for _, w := range wires {
			for i, pt := range w.Points {
				if pt.X%20 != 0 || pt.Y%20 != 0 {
					t.Errorf("%s: wire %s point %d off 20px grid at (%d,%d)", ic.DisplayName, w.ID, i, pt.X, pt.Y)
				}
				if i > 0 {
					prev := w.Points[i-1]
					if prev.X != pt.X && prev.Y != pt.Y {
						t.Errorf("%s: wire %s segment %d->%d is not orthogonal: (%d,%d)->(%d,%d)",
							ic.DisplayName, w.ID, i-1, i, prev.X, prev.Y, pt.X, pt.Y)
					}
				}
			}
		}
	}

	if len(requiredNames) > 0 {
		t.Fatalf("missing required hierarchical official ICs: %v", requiredNames)
	}
}
