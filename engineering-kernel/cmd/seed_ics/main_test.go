package main

import (
	"encoding/json"
	"fmt"
	"testing"
)

func TestStarterCatalogGeometryAndNames(t *testing.T) {
	catalog := buildStarterCatalog()
	if len(catalog) != 9 {
		t.Fatalf("expected 9 starter ICs, got %d", len(catalog))
	}

	foundProtected := false
	for _, ic := range catalog {
		if ic.DisplayName == "Protected Logic Core (Demo)" {
			foundProtected = true
		}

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

	if !foundProtected {
		t.Fatal(`expected "Protected Logic Core (Demo)" in starter catalog`)
	}
}
