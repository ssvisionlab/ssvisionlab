package icimport

import (
	"fmt"
	"strings"
)

var allowedShapes = map[string]bool{
	"ic_box":         true,
	"opamp_triangle": true,
	"seven_segment":  true,
	"gate":           true,
}

var allowedPackages = map[string]bool{
	"DIP-8":       true,
	"DIP-14":      true,
	"DIP-16":      true,
	"DIP-20":      true,
	"DIP-10-7SEG": true,
	"TO-92":       true,
	"TO-220":      true,
}

type ICManifest struct {
	ID          string              `json:"id"`
	PartNumber  string              `json:"partNumber,omitempty"`
	DisplayName string              `json:"displayName"`
	Category    string              `json:"category"`
	Description string              `json:"description,omitempty"`
	Visibility  string              `json:"visibility"`
	Schematic   SchematicSpec       `json:"schematic"`
	Physical    PhysicalSpec        `json:"physical"`
	Limits      LimitsSpec          `json:"limits,omitempty"`
	Internal    InternalSpec        `json:"internal"`
	Testbench   []TestbenchCase     `json:"testbench,omitempty"`
}

type SchematicSpec struct {
	Shape string         `json:"shape"`
	Ports []ManifestPort `json:"ports"`
}

type ManifestPort struct {
	Name        string `json:"name"`
	Direction   string `json:"direction"`
	Side        string `json:"side"`
	Order       int    `json:"order"`
	PhysicalPin int    `json:"physicalPin,omitempty"`
	Clock       bool   `json:"clock,omitempty"`
	Inverted    bool   `json:"inverted,omitempty"`
}

type PhysicalSpec struct {
	Package  string       `json:"package"`
	PinCount int          `json:"pinCount"`
	PinMap   []PinMapping `json:"pinMap"`
}

type PinMapping struct {
	Pin    int    `json:"pin"`
	PortID string `json:"portId"`
	Label  string `json:"label"`
	Role   string `json:"role"` // e.g. "input", "output", "power", "ground", "nc"
}

type LimitsSpec struct {
	VccMin          float64 `json:"vccMin,omitempty"`
	VccMax          float64 `json:"vccMax,omitempty"`
	MaxPinCurrentMa float64 `json:"maxPinCurrentMa,omitempty"`
	MaxPowerMw      float64 `json:"maxPowerMw,omitempty"`
}

type InternalSpec struct {
	Components []map[string]any `json:"components"`
	Wires      []map[string]any `json:"wires"`
}

type TestbenchCase struct {
	Name   string             `json:"name"`
	Inputs map[string]any     `json:"inputs"`
	Expect map[string]float64 `json:"expect"`
}

// ValidateManifest enforces strict structural, pinout, dependency, and layout
// rules on an ICManifest before it can be verified or published to Supabase.
func ValidateManifest(m *ICManifest, knownComponents map[string]bool) error {
	if m == nil {
		return fmt.Errorf("manifest is nil")
	}
	m.ID = strings.TrimSpace(m.ID)
	m.DisplayName = strings.TrimSpace(m.DisplayName)
	if m.ID == "" {
		return fmt.Errorf("id is required")
	}
	if m.DisplayName == "" {
		return fmt.Errorf("displayName is required")
	}
	if m.Category == "" {
		m.Category = "general"
	}
	if m.Visibility == "" {
		m.Visibility = "public_open"
	}
	if m.Visibility != "public_open" && m.Visibility != "public_locked" {
		return fmt.Errorf("visibility must be 'public_open' or 'public_locked', got %q", m.Visibility)
	}
	if !allowedShapes[m.Schematic.Shape] {
		return fmt.Errorf("invalid schematic.shape %q", m.Schematic.Shape)
	}
	if len(m.Schematic.Ports) == 0 {
		return fmt.Errorf("schematic.ports must contain at least 1 port")
	}
	portSet := make(map[string]bool, len(m.Schematic.Ports))
	for _, p := range m.Schematic.Ports {
		if strings.TrimSpace(p.Name) == "" {
			return fmt.Errorf("schematic.ports contains an empty port name")
		}
		if portSet[p.Name] {
			return fmt.Errorf("duplicate schematic port %q", p.Name)
		}
		portSet[p.Name] = true
	}

	if !allowedPackages[m.Physical.Package] {
		return fmt.Errorf("invalid physical.package %q", m.Physical.Package)
	}
	if m.Physical.PinCount <= 0 {
		return fmt.Errorf("physical.pinCount must be > 0")
	}
	seenPins := make(map[int]bool, m.Physical.PinCount)
	for _, pm := range m.Physical.PinMap {
		if pm.Pin < 1 || pm.Pin > m.Physical.PinCount {
			return fmt.Errorf("pinMap entry pin %d out of range 1..%d", pm.Pin, m.Physical.PinCount)
		}
		if seenPins[pm.Pin] {
			return fmt.Errorf("duplicate physical pin %d in pinMap", pm.Pin)
		}
		seenPins[pm.Pin] = true

		isNC := strings.EqualFold(strings.TrimSpace(pm.Role), "nc") || strings.EqualFold(strings.TrimSpace(pm.PortID), "nc")
		if !isNC {
			if strings.TrimSpace(pm.PortID) == "" || !portSet[pm.PortID] {
				return fmt.Errorf("pin %d references unknown portId %q (not in schematic.ports)", pm.Pin, pm.PortID)
			}
		}
	}
	for pin := 1; pin <= m.Physical.PinCount; pin++ {
		if !seenPins[pin] {
			return fmt.Errorf("physical.pinMap is missing pin %d (must cover 1..%d)", pin, m.Physical.PinCount)
		}
	}

	// Validate internal components exist in knownComponents (component_definitions or official ICs)
	// and auto-assign clean 20px-grid (x, y) coordinates when omitted.
	selfID := strings.ToLower(m.ID)
	for i, comp := range m.Internal.Components {
		compID := strVal(comp, "componentId")
		if compID == "" {
			compID = strVal(comp, "icId")
		}
		if compID == "" {
			compID = strVal(comp, "refSlug")
		}
		if compID == "" {
			compID = strVal(comp, "definitionId")
		}
		if compID == "" {
			compID = strVal(comp, "type")
		}
		lowerComp := strings.ToLower(strings.TrimSpace(compID))
		if lowerComp == selfID {
			return fmt.Errorf("circular dependency: internal component %q references itself (%q)", strVal(comp, "id"), m.ID)
		}
		if lowerComp != "" && lowerComp != "port" && lowerComp != "wire_junction" && lowerComp != "custom_ic" {
			if knownComponents != nil && !knownComponents[lowerComp] {
				return fmt.Errorf("internal component %q references unknown componentId %q", strVal(comp, "id"), compID)
			}
		}

		// Auto-assign clean 20px-grid coordinates if omitted.
		_, hasX := comp["x"]
		_, hasY := comp["y"]
		if !hasX || !hasY {
			col := i % 4
			row := i / 4
			comp["x"] = 100 + col*140
			comp["y"] = 100 + row*100
		}
	}

	if m.Internal.Wires == nil {
		m.Internal.Wires = []map[string]any{}
	}
	return nil
}

func strVal(m map[string]any, key string) string {
	v, ok := m[key]
	if !ok || v == nil {
		return ""
	}
	s, _ := v.(string)
	return strings.TrimSpace(s)
}
