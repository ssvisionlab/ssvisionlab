package api

import (
	"context"
	"encoding/json"
	"testing"
)

func TestRunSolverSanityCheckDetailedUsesICSupplyAndGroundPorts(t *testing.T) {
	tests := []struct {
		name       string
		supplyName string
		groundName string
	}{
		{name: "logic supply", supplyName: "VCC", groundName: "GND"},
		{name: "regulator input and adjust ground", supplyName: "IN", groundName: "ADJ_GND"},
		{name: "numbered input fallback", supplyName: "IN1", groundName: "GND"},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			components := []map[string]any{
				{
					"id": "P_SUPPLY", "type": "port", "definitionId": "port", "name": tt.supplyName,
					"properties": map[string]any{"name": tt.supplyName, "direction": "in"},
				},
				{
					"id": "P_GROUND", "type": "port", "definitionId": "port", "name": tt.groundName,
					"properties": map[string]any{"name": tt.groundName, "direction": "inout"},
				},
				{
					"id": "R1", "type": "resistor", "definitionId": "resistor",
					"properties": map[string]any{"resistance": 1000.0},
				},
			}
			wires := []map[string]any{
				{"id": "w1", "from": "P_SUPPLY", "fromPin": "1", "to": "R1", "toPin": "1"},
				{"id": "w2", "from": "R1", "fromPin": "2", "to": "P_GROUND", "toPin": "1"},
			}
			componentsJSON, err := json.Marshal(components)
			if err != nil {
				t.Fatal(err)
			}
			wiresJSON, err := json.Marshal(wires)
			if err != nil {
				t.Fatal(err)
			}

			ports := []CustomICPort{
				{Name: tt.supplyName, Direction: "in"},
				{Name: tt.groundName, Direction: "inout"},
			}
			valid, err := RunSolverSanityCheckDetailed(context.Background(), CustomICInternal{
				Components: componentsJSON,
				Wires:      wiresJSON,
			}, ports)
			if err != nil {
				t.Fatalf("solver sanity check failed: %v", err)
			}
			if !valid {
				t.Fatal("expected solver sanity check to pass")
			}
		})
	}
}
