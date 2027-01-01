package api

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"ssvisionlab/engineering-kernel/internal/middleware"
)

const OfficialCatalogAuthorID = "ssvisionlab-official"

type CatalogPort struct {
	Name        string `json:"name"`
	Direction   string `json:"direction"`
	Side        string `json:"side"`
	Order       int    `json:"order"`
	PhysicalPin int    `json:"physicalPin,omitempty"`
	Clock       bool   `json:"clock,omitempty"`
	Inverted    bool   `json:"inverted,omitempty"`
}

type CatalogPrimitive struct {
	ID            string         `json:"id"`
	DisplayName   string         `json:"displayName"`
	Category      string         `json:"category"`
	RenderType    string         `json:"renderType"`
	Ports         []CatalogPort  `json:"ports"`
	DefaultParams map[string]any `json:"defaultParams"`
}

type CatalogOfficialIC struct {
	ID              string         `json:"id"`
	DBID            string         `json:"dbId,omitempty"`
	PartNumber      string         `json:"partNumber,omitempty"`
	DisplayName     string         `json:"displayName"`
	Category        string         `json:"category"`
	RenderType      string         `json:"renderType"`
	Ports           []CatalogPort  `json:"ports"`
	DefaultParams   map[string]any `json:"defaultParams"`
	Schematic       map[string]any `json:"schematic,omitempty"`
	Physical        map[string]any `json:"physical,omitempty"`
	Limits          map[string]any `json:"limits,omitempty"`
	Inspectable     bool           `json:"inspectable"`
	HiddenInPalette bool           `json:"hiddenInPalette,omitempty"`
	Visibility      string         `json:"visibility"`
	Verified        bool           `json:"verified"`
}

type CatalogResponse struct {
	CatalogVersion string              `json:"catalogVersion"`
	Primitives     []CatalogPrimitive  `json:"primitives"`
	OfficialICs    []CatalogOfficialIC `json:"officialICs"`
}

func defaultCatalogPrimitives() []CatalogPrimitive {
	return []CatalogPrimitive{
		{
			ID: "resistor", DisplayName: "Resistor", Category: "passive", RenderType: "symbol",
			Ports:         []CatalogPort{{Name: "1", Direction: "inout", Side: "left", Order: 0}, {Name: "2", Direction: "inout", Side: "right", Order: 0}},
			DefaultParams: map[string]any{"resistance": 1000},
		},
		{
			ID: "capacitor", DisplayName: "Capacitor", Category: "passive", RenderType: "symbol",
			Ports:         []CatalogPort{{Name: "1", Direction: "inout", Side: "left", Order: 0}, {Name: "2", Direction: "inout", Side: "right", Order: 0}},
			DefaultParams: map[string]any{"capacitance": 100e-9, "esr": 0.05},
		},
		{
			ID: "inductor", DisplayName: "Inductor", Category: "passive", RenderType: "symbol",
			Ports:         []CatalogPort{{Name: "1", Direction: "inout", Side: "left", Order: 0}, {Name: "2", Direction: "inout", Side: "right", Order: 0}},
			DefaultParams: map[string]any{"inductance": 1e-3, "dcResistance": 0.2},
		},
		{
			ID: "dc_voltage", DisplayName: "DC Voltage Source", Category: "source", RenderType: "symbol",
			Ports:         []CatalogPort{{Name: "POS", Direction: "out", Side: "top", Order: 0}, {Name: "NEG", Direction: "out", Side: "bottom", Order: 0}},
			DefaultParams: map[string]any{"voltage": 5.0, "internalResistance": 0.1},
		},
		{
			ID: "ac_voltage", DisplayName: "AC Voltage Source", Category: "source", RenderType: "symbol",
			Ports:         []CatalogPort{{Name: "POS", Direction: "out", Side: "top", Order: 0}, {Name: "NEG", Direction: "out", Side: "bottom", Order: 0}},
			DefaultParams: map[string]any{"amplitude": 5.0, "frequency": 1000.0},
		},
		{
			ID: "dc_current", DisplayName: "DC Current Source", Category: "source", RenderType: "symbol",
			Ports:         []CatalogPort{{Name: "POS", Direction: "out", Side: "top", Order: 0}, {Name: "NEG", Direction: "out", Side: "bottom", Order: 0}},
			DefaultParams: map[string]any{"current": 0.01},
		},
		{
			ID: "ac_current", DisplayName: "AC Current Source", Category: "source", RenderType: "symbol",
			Ports:         []CatalogPort{{Name: "POS", Direction: "out", Side: "top", Order: 0}, {Name: "NEG", Direction: "out", Side: "bottom", Order: 0}},
			DefaultParams: map[string]any{"amplitude": 0.01, "frequency": 1000.0},
		},
		{
			ID: "ground", DisplayName: "Ground", Category: "power", RenderType: "symbol",
			Ports:         []CatalogPort{{Name: "GND", Direction: "inout", Side: "top", Order: 0}},
			DefaultParams: map[string]any{},
		},
		{
			ID: "wire_junction", DisplayName: "Junction", Category: "connectivity", RenderType: "dot",
			Ports:         []CatalogPort{{Name: "1", Direction: "inout", Side: "center", Order: 0}},
			DefaultParams: map[string]any{},
		},
		{
			ID: "port", DisplayName: "IC Port", Category: "connectivity", RenderType: "port",
			Ports:         []CatalogPort{{Name: "1", Direction: "inout", Side: "left", Order: 0}},
			DefaultParams: map[string]any{"name": "P1", "direction": "in", "side": "left", "order": 0},
		},
		{
			ID: "and", DisplayName: "AND Gate", Category: "logic", RenderType: "symbol",
			Ports:         []CatalogPort{{Name: "A", Direction: "in", Side: "left", Order: 0}, {Name: "B", Direction: "in", Side: "left", Order: 1}, {Name: "Y", Direction: "out", Side: "right", Order: 0}},
			DefaultParams: map[string]any{},
		},
		{
			ID: "or", DisplayName: "OR Gate", Category: "logic", RenderType: "symbol",
			Ports:         []CatalogPort{{Name: "A", Direction: "in", Side: "left", Order: 0}, {Name: "B", Direction: "in", Side: "left", Order: 1}, {Name: "Y", Direction: "out", Side: "right", Order: 0}},
			DefaultParams: map[string]any{},
		},
		{
			ID: "not", DisplayName: "NOT Gate", Category: "logic", RenderType: "symbol",
			Ports:         []CatalogPort{{Name: "A", Direction: "in", Side: "left", Order: 0}, {Name: "Y", Direction: "out", Side: "right", Order: 0, Inverted: true}},
			DefaultParams: map[string]any{},
		},
		{
			ID: "nand", DisplayName: "NAND Gate", Category: "logic", RenderType: "symbol",
			Ports:         []CatalogPort{{Name: "A", Direction: "in", Side: "left", Order: 0}, {Name: "B", Direction: "in", Side: "left", Order: 1}, {Name: "Y", Direction: "out", Side: "right", Order: 0, Inverted: true}},
			DefaultParams: map[string]any{},
		},
		{
			ID: "nor", DisplayName: "NOR Gate", Category: "logic", RenderType: "symbol",
			Ports:         []CatalogPort{{Name: "A", Direction: "in", Side: "left", Order: 0}, {Name: "B", Direction: "in", Side: "left", Order: 1}, {Name: "Y", Direction: "out", Side: "right", Order: 0, Inverted: true}},
			DefaultParams: map[string]any{},
		},
		{
			ID: "xor", DisplayName: "XOR Gate", Category: "logic", RenderType: "symbol",
			Ports:         []CatalogPort{{Name: "A", Direction: "in", Side: "left", Order: 0}, {Name: "B", Direction: "in", Side: "left", Order: 1}, {Name: "Y", Direction: "out", Side: "right", Order: 0}},
			DefaultParams: map[string]any{},
		},
		{
			ID: "xnor", DisplayName: "XNOR Gate", Category: "logic", RenderType: "symbol",
			Ports:         []CatalogPort{{Name: "A", Direction: "in", Side: "left", Order: 0}, {Name: "B", Direction: "in", Side: "left", Order: 1}, {Name: "Y", Direction: "out", Side: "right", Order: 0, Inverted: true}},
			DefaultParams: map[string]any{},
		},
	}
}

// builtinOfficialICs defines the canonical external shell metadata for all
// official multi-pin digital & analog ICs. NEVER put internal subcircuits here.
func builtinOfficialICs() []CatalogOfficialIC {
	return []CatalogOfficialIC{
		// Level 1: CMOS Gates (from mosfet_p + mosfet_n) & Transistor Op-Amp (LM741)
		{
			ID: "cmos_not", DisplayName: "NOT Gate", Category: "digital", RenderType: "symbol",
			Ports: []CatalogPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "VDD", Direction: "in", Side: "top", Order: 0},
				{Name: "VSS", Direction: "inout", Side: "bottom", Order: 0},
				{Name: "Y", Direction: "out", Side: "right", Order: 0, Inverted: true},
			},
			Schematic:       map[string]any{"shape": "gate"},
			DefaultParams:   map[string]any{"level": 1},
			Inspectable:     true,
			HiddenInPalette: true,
			Visibility:      "public_open",
			Verified:        true,
		},
		{
			ID: "cmos_nand", DisplayName: "NAND Gate", Category: "digital", RenderType: "symbol",
			Ports: []CatalogPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "B", Direction: "in", Side: "left", Order: 1},
				{Name: "VDD", Direction: "in", Side: "top", Order: 0},
				{Name: "VSS", Direction: "inout", Side: "bottom", Order: 0},
				{Name: "Y", Direction: "out", Side: "right", Order: 0, Inverted: true},
			},
			Schematic:       map[string]any{"shape": "gate"},
			DefaultParams:   map[string]any{"level": 1},
			Inspectable:     true,
			HiddenInPalette: true,
			Visibility:      "public_open",
			Verified:        true,
		},
		{
			ID: "cmos_nor", DisplayName: "NOR Gate", Category: "digital", RenderType: "symbol",
			Ports: []CatalogPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "B", Direction: "in", Side: "left", Order: 1},
				{Name: "VDD", Direction: "in", Side: "top", Order: 0},
				{Name: "VSS", Direction: "inout", Side: "bottom", Order: 0},
				{Name: "Y", Direction: "out", Side: "right", Order: 0, Inverted: true},
			},
			Schematic:       map[string]any{"shape": "gate"},
			DefaultParams:   map[string]any{"level": 1},
			Inspectable:     true,
			HiddenInPalette: true,
			Visibility:      "public_open",
			Verified:        true,
		},
		{
			ID: "lm741_opamp", DisplayName: "LM741 Op-Amp", Category: "analog", RenderType: "ic_box",
			Ports: []CatalogPort{
				{Name: "IN+", Direction: "in", Side: "left", Order: 0, PhysicalPin: 3},
				{Name: "IN-", Direction: "in", Side: "left", Order: 1, PhysicalPin: 2},
				{Name: "V+", Direction: "in", Side: "top", Order: 0, PhysicalPin: 7},
				{Name: "V-", Direction: "in", Side: "bottom", Order: 0, PhysicalPin: 4},
				{Name: "OUT", Direction: "out", Side: "right", Order: 0, PhysicalPin: 6},
			},
			DefaultParams: map[string]any{
				"level":             1,
				"compensationCapPf": 30,
				"package":           "DIP-8",
				"dipPinout": map[string]string{
					"1": "OS1 (NC)",
					"2": "IN-",
					"3": "IN+",
					"4": "V-",
					"5": "OS2 (NC)",
					"6": "OUT",
					"7": "V+",
					"8": "NC",
				},
			},
			Inspectable: true, Visibility: "public_open", Verified: true,
		},
		{
			ID: "seven_segment_cc", DisplayName: "7-Segment Display (CC)", Category: "display", RenderType: "ic_box",
			Ports: []CatalogPort{
				{Name: "a", Direction: "in", Side: "left", Order: 0, PhysicalPin: 7},
				{Name: "b", Direction: "in", Side: "left", Order: 1, PhysicalPin: 6},
				{Name: "c", Direction: "in", Side: "left", Order: 2, PhysicalPin: 4},
				{Name: "d", Direction: "in", Side: "left", Order: 3, PhysicalPin: 2},
				{Name: "e", Direction: "in", Side: "left", Order: 4, PhysicalPin: 1},
				{Name: "f", Direction: "in", Side: "left", Order: 5, PhysicalPin: 9},
				{Name: "g", Direction: "in", Side: "left", Order: 6, PhysicalPin: 10},
				{Name: "dp", Direction: "in", Side: "left", Order: 7, PhysicalPin: 5},
				{Name: "COM", Direction: "inout", Side: "bottom", Order: 0, PhysicalPin: 3},
			},
			DefaultParams: map[string]any{
				"common":  "cathode",
				"package": "DIP-10 (5161AS)",
				"dipPinout": map[string]string{
					"1": "e", "2": "d", "3": "COM", "4": "c", "5": "dp",
					"6": "b", "7": "a", "8": "COM", "9": "f", "10": "g",
				},
			},
			Inspectable: true, Visibility: "public_open", Verified: true,
		},
		{
			ID: "seven_segment_ca", DisplayName: "7-Segment Display (CA)", Category: "display", RenderType: "ic_box",
			Ports: []CatalogPort{
				{Name: "a", Direction: "in", Side: "left", Order: 0, PhysicalPin: 7},
				{Name: "b", Direction: "in", Side: "left", Order: 1, PhysicalPin: 6},
				{Name: "c", Direction: "in", Side: "left", Order: 2, PhysicalPin: 4},
				{Name: "d", Direction: "in", Side: "left", Order: 3, PhysicalPin: 2},
				{Name: "e", Direction: "in", Side: "left", Order: 4, PhysicalPin: 1},
				{Name: "f", Direction: "in", Side: "left", Order: 5, PhysicalPin: 9},
				{Name: "g", Direction: "in", Side: "left", Order: 6, PhysicalPin: 10},
				{Name: "dp", Direction: "in", Side: "left", Order: 7, PhysicalPin: 5},
				{Name: "COM", Direction: "inout", Side: "top", Order: 0, PhysicalPin: 3},
			},
			DefaultParams: map[string]any{
				"common":  "anode",
				"package": "DIP-10 (5161BS)",
				"dipPinout": map[string]string{
					"1": "e", "2": "d", "3": "COM", "4": "c", "5": "dp",
					"6": "b", "7": "a", "8": "COM", "9": "f", "10": "g",
				},
			},
			Inspectable: true, Visibility: "public_open", Verified: true,
		},
		// Single Gate Primitives (schematic.shape = "gate", NO DIP-14 wrapper, NO 74xx part number)
		{
			ID: "and_gate", DisplayName: "AND Gate", Category: "digital", RenderType: "symbol",
			Ports: []CatalogPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "B", Direction: "in", Side: "left", Order: 1},
				{Name: "Y", Direction: "out", Side: "right", Order: 0},
			},
			Schematic:     map[string]any{"shape": "gate"},
			DefaultParams: map[string]any{"level": 2},
			Inspectable:   true, Visibility: "public_open", Verified: true,
		},
		{
			ID: "or_gate", DisplayName: "OR Gate", Category: "digital", RenderType: "symbol",
			Ports: []CatalogPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "B", Direction: "in", Side: "left", Order: 1},
				{Name: "Y", Direction: "out", Side: "right", Order: 0},
			},
			Schematic:     map[string]any{"shape": "gate"},
			DefaultParams: map[string]any{"level": 2},
			Inspectable:   true, Visibility: "public_open", Verified: true,
		},
		{
			ID: "nand_gate", DisplayName: "NAND Gate", Category: "digital", RenderType: "symbol",
			Ports: []CatalogPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "B", Direction: "in", Side: "left", Order: 1},
				{Name: "Y", Direction: "out", Side: "right", Order: 0, Inverted: true},
			},
			Schematic:     map[string]any{"shape": "gate"},
			DefaultParams: map[string]any{"level": 1},
			Inspectable:   true, Visibility: "public_open", Verified: true,
		},
		{
			ID: "nor_gate", DisplayName: "NOR Gate", Category: "digital", RenderType: "symbol",
			Ports: []CatalogPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "B", Direction: "in", Side: "left", Order: 1},
				{Name: "Y", Direction: "out", Side: "right", Order: 0, Inverted: true},
			},
			Schematic:     map[string]any{"shape": "gate"},
			DefaultParams: map[string]any{"level": 1},
			Inspectable:   true, Visibility: "public_open", Verified: true,
		},
		{
			ID: "xor_gate", DisplayName: "XOR Gate", Category: "digital", RenderType: "symbol",
			Ports: []CatalogPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "B", Direction: "in", Side: "left", Order: 1},
				{Name: "Y", Direction: "out", Side: "right", Order: 0},
			},
			Schematic:     map[string]any{"shape": "gate"},
			DefaultParams: map[string]any{"level": 2},
			Inspectable:   true, Visibility: "public_open", Verified: true,
		},
		{
			ID: "xnor_gate", DisplayName: "XNOR Gate", Category: "digital", RenderType: "symbol",
			Ports: []CatalogPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "B", Direction: "in", Side: "left", Order: 1},
				{Name: "Y", Direction: "out", Side: "right", Order: 0, Inverted: true},
			},
			Schematic:     map[string]any{"shape": "gate"},
			DefaultParams: map[string]any{"level": 2},
			Inspectable:   true, Visibility: "public_open", Verified: true,
		},
		{
			ID: "not_gate", DisplayName: "NOT Gate", Category: "digital", RenderType: "symbol",
			Ports: []CatalogPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "Y", Direction: "out", Side: "right", Order: 0, Inverted: true},
			},
			Schematic:     map[string]any{"shape": "gate"},
			DefaultParams: map[string]any{"level": 1},
			Inspectable:   true, Visibility: "public_open", Verified: true,
		},
		{
			ID: "buffer_gate", DisplayName: "Buffer Gate", Category: "digital", RenderType: "symbol",
			Ports: []CatalogPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "Y", Direction: "out", Side: "right", Order: 0},
			},
			Schematic:     map[string]any{"shape": "gate"},
			DefaultParams: map[string]any{"level": 2},
			Inspectable:   true, Visibility: "public_open", Verified: true,
		},
		{
			ID: "tristate_buffer", DisplayName: "Tri-State Buffer", Category: "digital", RenderType: "symbol",
			Ports: []CatalogPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "EN", Direction: "in", Side: "bottom", Order: 0},
				{Name: "Y", Direction: "out", Side: "right", Order: 0},
			},
			Schematic:     map[string]any{"shape": "gate"},
			DefaultParams: map[string]any{"level": 2},
			Inspectable:   true, Visibility: "public_open", Verified: true,
		},
		// Full 74HC DIP-14 Packages (all 14 pins, 4 or 6 internal single gates)
		make74HCQuadCatalog("sn74hc00", "SN74HC00 Quad NAND", "cmos_nand"),
		make74HC02QuadNorCatalog(),
		make74HCHexNotCatalog(),
		make74HCQuadCatalog("sn74hc08", "SN74HC08 Quad AND", "and_gate"),
		make74HCQuadCatalog("sn74hc32", "SN74HC32 Quad OR", "or_gate"),
		make74HCQuadCatalog("sn74hc86", "SN74HC86 Quad XOR", "xor_gate"),
		{
			ID: "sr_latch_nor", DisplayName: "SR Latch (NOR)", Category: "sequential", RenderType: "ic_box",
			Ports: []CatalogPort{
				{Name: "S", Direction: "in", Side: "left", Order: 0},
				{Name: "R", Direction: "in", Side: "left", Order: 1},
				{Name: "Q", Direction: "out", Side: "right", Order: 0},
				{Name: "Q_bar", Direction: "out", Side: "right", Order: 1, Inverted: true},
			},
			DefaultParams: map[string]any{"level": 3},
			Inspectable:   true, Visibility: "public_open", Verified: true,
		},
		{
			ID: "d_latch", DisplayName: "D Latch", Category: "sequential", RenderType: "ic_box",
			Ports: []CatalogPort{
				{Name: "D", Direction: "in", Side: "left", Order: 0},
				{Name: "EN", Direction: "in", Side: "left", Order: 1, Clock: true},
				{Name: "Q", Direction: "out", Side: "right", Order: 0},
				{Name: "Q_bar", Direction: "out", Side: "right", Order: 1, Inverted: true},
			},
			DefaultParams: map[string]any{},
			Inspectable:   true, Visibility: "public_open", Verified: true,
		},
		{
			ID: "jk_latch", DisplayName: "JK Latch", Category: "sequential", RenderType: "ic_box",
			Ports: []CatalogPort{
				{Name: "J", Direction: "in", Side: "left", Order: 0},
				{Name: "EN", Direction: "in", Side: "left", Order: 1, Clock: true},
				{Name: "K", Direction: "in", Side: "left", Order: 2},
				{Name: "Q", Direction: "out", Side: "right", Order: 0},
				{Name: "Q_bar", Direction: "out", Side: "right", Order: 1, Inverted: true},
			},
			DefaultParams: map[string]any{},
			Inspectable:   false, Visibility: "public_locked", Verified: true,
		},
		{
			ID: "ms_d_flipflop", DisplayName: "MS D Flip-Flop", Category: "sequential", RenderType: "ic_box",
			Ports: []CatalogPort{
				{Name: "D", Direction: "in", Side: "left", Order: 0},
				{Name: "CLK", Direction: "in", Side: "left", Order: 1, Clock: true},
				{Name: "RST_n", Direction: "in", Side: "bottom", Order: 0, Inverted: true},
				{Name: "Q", Direction: "out", Side: "right", Order: 0},
				{Name: "Q_bar", Direction: "out", Side: "right", Order: 1, Inverted: true},
			},
			DefaultParams: map[string]any{"trigger": "rising"},
			Inspectable:   false, Visibility: "public_locked", Verified: true,
		},
		{
			ID: "ms_jk_flipflop", DisplayName: "MS JK Flip-Flop", Category: "sequential", RenderType: "ic_box",
			Ports: []CatalogPort{
				{Name: "J", Direction: "in", Side: "left", Order: 0},
				{Name: "CLK", Direction: "in", Side: "left", Order: 1, Clock: true},
				{Name: "K", Direction: "in", Side: "left", Order: 2},
				{Name: "RST_n", Direction: "in", Side: "bottom", Order: 0, Inverted: true},
				{Name: "Q", Direction: "out", Side: "right", Order: 0},
				{Name: "Q_bar", Direction: "out", Side: "right", Order: 1, Inverted: true},
			},
			DefaultParams: map[string]any{"trigger": "rising"},
			Inspectable:   false, Visibility: "public_locked", Verified: true,
		},
		{
			ID: "register_4bit", DisplayName: "4-Bit Register", Category: "sequential", RenderType: "ic_box",
			Ports: []CatalogPort{
				{Name: "D0", Direction: "in", Side: "left", Order: 0},
				{Name: "D1", Direction: "in", Side: "left", Order: 1},
				{Name: "D2", Direction: "in", Side: "left", Order: 2},
				{Name: "D3", Direction: "in", Side: "left", Order: 3},
				{Name: "CLK", Direction: "in", Side: "left", Order: 4, Clock: true},
				{Name: "LOAD", Direction: "in", Side: "bottom", Order: 0},
				{Name: "CLR_n", Direction: "in", Side: "bottom", Order: 1, Inverted: true},
				{Name: "Q0", Direction: "out", Side: "right", Order: 0},
				{Name: "Q1", Direction: "out", Side: "right", Order: 1},
				{Name: "Q2", Direction: "out", Side: "right", Order: 2},
				{Name: "Q3", Direction: "out", Side: "right", Order: 3},
			},
			DefaultParams: map[string]any{"width": 4},
			Inspectable:   false, Visibility: "public_locked", Verified: true,
		},
		{
			ID: "register_8bit", DisplayName: "8-Bit Register", Category: "sequential", RenderType: "ic_box",
			Ports: []CatalogPort{
				{Name: "D0", Direction: "in", Side: "left", Order: 0},
				{Name: "D1", Direction: "in", Side: "left", Order: 1},
				{Name: "D2", Direction: "in", Side: "left", Order: 2},
				{Name: "D3", Direction: "in", Side: "left", Order: 3},
				{Name: "D4", Direction: "in", Side: "left", Order: 4},
				{Name: "D5", Direction: "in", Side: "left", Order: 5},
				{Name: "D6", Direction: "in", Side: "left", Order: 6},
				{Name: "D7", Direction: "in", Side: "left", Order: 7},
				{Name: "CLK", Direction: "in", Side: "left", Order: 8, Clock: true},
				{Name: "LOAD", Direction: "in", Side: "bottom", Order: 0},
				{Name: "CLR_n", Direction: "in", Side: "bottom", Order: 1, Inverted: true},
				{Name: "Q0", Direction: "out", Side: "right", Order: 0},
				{Name: "Q1", Direction: "out", Side: "right", Order: 1},
				{Name: "Q2", Direction: "out", Side: "right", Order: 2},
				{Name: "Q3", Direction: "out", Side: "right", Order: 3},
				{Name: "Q4", Direction: "out", Side: "right", Order: 4},
				{Name: "Q5", Direction: "out", Side: "right", Order: 5},
				{Name: "Q6", Direction: "out", Side: "right", Order: 6},
				{Name: "Q7", Direction: "out", Side: "right", Order: 7},
			},
			DefaultParams: map[string]any{"width": 8},
			Inspectable:   false, Visibility: "public_locked", Verified: true,
		},
		{
			ID: "shift_register", DisplayName: "Shift Register", Category: "sequential", RenderType: "ic_box",
			Ports: []CatalogPort{
				{Name: "SI", Direction: "in", Side: "left", Order: 0},
				{Name: "CLK", Direction: "in", Side: "left", Order: 1, Clock: true},
				{Name: "CLR_n", Direction: "in", Side: "bottom", Order: 0, Inverted: true},
				{Name: "Q0", Direction: "out", Side: "right", Order: 0},
				{Name: "Q1", Direction: "out", Side: "right", Order: 1},
				{Name: "Q2", Direction: "out", Side: "right", Order: 2},
				{Name: "Q3", Direction: "out", Side: "right", Order: 3},
				{Name: "SO", Direction: "out", Side: "right", Order: 4},
			},
			DefaultParams: map[string]any{"width": 4},
			Inspectable:   false, Visibility: "public_locked", Verified: true,
		},
		{
			ID: "universal_shift_register", DisplayName: "Universal Shift Register", Category: "sequential", RenderType: "ic_box",
			Ports: []CatalogPort{
				{Name: "S0", Direction: "in", Side: "left", Order: 0},
				{Name: "S1", Direction: "in", Side: "left", Order: 1},
				{Name: "SR", Direction: "in", Side: "left", Order: 2},
				{Name: "SL", Direction: "in", Side: "left", Order: 3},
				{Name: "D0", Direction: "in", Side: "left", Order: 4},
				{Name: "D1", Direction: "in", Side: "left", Order: 5},
				{Name: "D2", Direction: "in", Side: "left", Order: 6},
				{Name: "D3", Direction: "in", Side: "left", Order: 7},
				{Name: "CLK", Direction: "in", Side: "left", Order: 8, Clock: true},
				{Name: "CLR_n", Direction: "in", Side: "bottom", Order: 0, Inverted: true},
				{Name: "Q0", Direction: "out", Side: "right", Order: 0},
				{Name: "Q1", Direction: "out", Side: "right", Order: 1},
				{Name: "Q2", Direction: "out", Side: "right", Order: 2},
				{Name: "Q3", Direction: "out", Side: "right", Order: 3},
			},
			DefaultParams: map[string]any{"width": 4},
			Inspectable:   false, Visibility: "public_locked", Verified: true,
		},
		{
			ID: "binary_counter", DisplayName: "Binary Counter", Category: "sequential", RenderType: "ic_box",
			Ports: []CatalogPort{
				{Name: "CLK", Direction: "in", Side: "left", Order: 0, Clock: true},
				{Name: "EN", Direction: "in", Side: "left", Order: 1},
				{Name: "CLR_n", Direction: "in", Side: "bottom", Order: 0, Inverted: true},
				{Name: "Q0", Direction: "out", Side: "right", Order: 0},
				{Name: "Q1", Direction: "out", Side: "right", Order: 1},
				{Name: "Q2", Direction: "out", Side: "right", Order: 2},
				{Name: "Q3", Direction: "out", Side: "right", Order: 3},
				{Name: "RCO", Direction: "out", Side: "right", Order: 4},
			},
			DefaultParams: map[string]any{"bits": 4, "modulus": 16},
			Inspectable:   false, Visibility: "public_locked", Verified: true,
		},
		{
			ID: "bcd_counter", DisplayName: "BCD Counter", Category: "sequential", RenderType: "ic_box",
			Ports: []CatalogPort{
				{Name: "CLK", Direction: "in", Side: "left", Order: 0, Clock: true},
				{Name: "EN", Direction: "in", Side: "left", Order: 1},
				{Name: "CLR_n", Direction: "in", Side: "bottom", Order: 0, Inverted: true},
				{Name: "Q0", Direction: "out", Side: "right", Order: 0},
				{Name: "Q1", Direction: "out", Side: "right", Order: 1},
				{Name: "Q2", Direction: "out", Side: "right", Order: 2},
				{Name: "Q3", Direction: "out", Side: "right", Order: 3},
				{Name: "RCO", Direction: "out", Side: "right", Order: 4},
			},
			DefaultParams: map[string]any{"bits": 4, "modulus": 10},
			Inspectable:   false, Visibility: "public_locked", Verified: true,
		},
		{
			ID: "timer_555", DisplayName: "555 Timer", Category: "analog", RenderType: "ic_box",
			Ports: []CatalogPort{
				{Name: "TRIG", Direction: "in", Side: "left", Order: 0, Inverted: true},
				{Name: "THRS", Direction: "in", Side: "left", Order: 1},
				{Name: "CV", Direction: "inout", Side: "left", Order: 2},
				{Name: "RST_n", Direction: "in", Side: "top", Order: 0, Inverted: true},
				{Name: "VCC", Direction: "in", Side: "top", Order: 1},
				{Name: "GND", Direction: "inout", Side: "bottom", Order: 0},
				{Name: "OUT", Direction: "out", Side: "right", Order: 0},
				{Name: "DISCH", Direction: "inout", Side: "right", Order: 1},
			},
			DefaultParams: map[string]any{"mode": "astable", "vcc": 5.0},
			Inspectable:   false, Visibility: "public_locked", Verified: true,
		},
		{
			ID: "half_adder", DisplayName: "Half Adder", Category: "digital", RenderType: "ic_box",
			Ports: []CatalogPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "B", Direction: "in", Side: "left", Order: 1},
				{Name: "Sum", Direction: "out", Side: "right", Order: 0},
				{Name: "Cout", Direction: "out", Side: "right", Order: 1},
			},
			DefaultParams: map[string]any{},
			Inspectable:   true, Visibility: "public_open", Verified: true,
		},
		{
			ID: "full_adder", DisplayName: "Full Adder", Category: "digital", RenderType: "ic_box",
			Ports: []CatalogPort{
				{Name: "A", Direction: "in", Side: "left", Order: 0},
				{Name: "B", Direction: "in", Side: "left", Order: 1},
				{Name: "Cin", Direction: "in", Side: "left", Order: 2},
				{Name: "Sum", Direction: "out", Side: "right", Order: 0},
				{Name: "Cout", Direction: "out", Side: "right", Order: 1},
			},
			DefaultParams: map[string]any{},
			Inspectable:   true, Visibility: "public_open", Verified: true,
		},
		{
			ID: "mux_2to1", DisplayName: "2:1 Multiplexer", Category: "digital", RenderType: "ic_box",
			Ports: []CatalogPort{
				{Name: "D0", Direction: "in", Side: "left", Order: 0},
				{Name: "D1", Direction: "in", Side: "left", Order: 1},
				{Name: "SEL", Direction: "in", Side: "left", Order: 2},
				{Name: "Y", Direction: "out", Side: "right", Order: 0},
			},
			DefaultParams: map[string]any{},
			Inspectable:   true, Visibility: "public_open", Verified: true,
		},
		{
			ID: "sr_latch_nand", DisplayName: "SR Latch (NAND)", Category: "sequential", RenderType: "ic_box",
			Ports: []CatalogPort{
				{Name: "S_bar", Direction: "in", Side: "left", Order: 0, Inverted: true},
				{Name: "R_bar", Direction: "in", Side: "left", Order: 1, Inverted: true},
				{Name: "Q", Direction: "out", Side: "right", Order: 0},
				{Name: "Q_bar", Direction: "out", Side: "right", Order: 1, Inverted: true},
			},
			DefaultParams: map[string]any{},
			Inspectable:   true, Visibility: "public_open", Verified: true,
		},
		{
			ID: "decoder_2to4", DisplayName: "2-to-4 Decoder", Category: "digital", RenderType: "ic_box",
			Ports: []CatalogPort{
				{Name: "A0", Direction: "in", Side: "left", Order: 0},
				{Name: "A1", Direction: "in", Side: "left", Order: 1},
				{Name: "Y0", Direction: "out", Side: "right", Order: 0},
				{Name: "Y1", Direction: "out", Side: "right", Order: 1},
				{Name: "Y2", Direction: "out", Side: "right", Order: 2},
				{Name: "Y3", Direction: "out", Side: "right", Order: 3},
			},
			DefaultParams: map[string]any{},
			Inspectable:   true, Visibility: "public_open", Verified: true,
		},
		{
			ID: "voltage_divider_1_2", DisplayName: "Voltage Divider (1:2)", Category: "analog", RenderType: "ic_box",
			Ports: []CatalogPort{
				{Name: "VIN", Direction: "in", Side: "left", Order: 0},
				{Name: "GND", Direction: "inout", Side: "left", Order: 1},
				{Name: "VOUT", Direction: "out", Side: "right", Order: 0},
			},
			DefaultParams: map[string]any{"r1": 10000, "r2": 10000},
			Inspectable:   true, Visibility: "public_open", Verified: true,
		},
		{
			ID: "rc_low_pass_filter", DisplayName: "RC Low-Pass Filter", Category: "analog", RenderType: "ic_box",
			Ports: []CatalogPort{
				{Name: "VIN", Direction: "in", Side: "left", Order: 0},
				{Name: "GND", Direction: "inout", Side: "left", Order: 1},
				{Name: "VOUT", Direction: "out", Side: "right", Order: 0},
			},
			DefaultParams: map[string]any{"resistance": 1000, "capacitance": 100e-9},
			Inspectable:   true, Visibility: "public_open", Verified: true,
		},
	}
}

func make74HCQuadCatalog(id, displayName, gateRef string) CatalogOfficialIC {
	ports := []CatalogPort{
		{Name: "1A", Direction: "in", Side: "left", Order: 0, PhysicalPin: 1},
		{Name: "1B", Direction: "in", Side: "left", Order: 1, PhysicalPin: 2},
		{Name: "1Y", Direction: "out", Side: "right", Order: 0, PhysicalPin: 3},
		{Name: "2A", Direction: "in", Side: "left", Order: 2, PhysicalPin: 4},
		{Name: "2B", Direction: "in", Side: "left", Order: 3, PhysicalPin: 5},
		{Name: "2Y", Direction: "out", Side: "right", Order: 1, PhysicalPin: 6},
		{Name: "GND", Direction: "inout", Side: "bottom", Order: 0, PhysicalPin: 7},
		{Name: "3Y", Direction: "out", Side: "right", Order: 2, PhysicalPin: 8},
		{Name: "3A", Direction: "in", Side: "left", Order: 4, PhysicalPin: 9},
		{Name: "3B", Direction: "in", Side: "left", Order: 5, PhysicalPin: 10},
		{Name: "4Y", Direction: "out", Side: "right", Order: 3, PhysicalPin: 11},
		{Name: "4A", Direction: "in", Side: "left", Order: 6, PhysicalPin: 12},
		{Name: "4B", Direction: "in", Side: "left", Order: 7, PhysicalPin: 13},
		{Name: "VCC", Direction: "in", Side: "top", Order: 0, PhysicalPin: 14},
	}
	return CatalogOfficialIC{
		ID: id, DisplayName: displayName, Category: "logic_ic", RenderType: "ic_box",
		Ports:         ports,
		DefaultParams: map[string]any{"internalGate": gateRef, "internalCount": 4},
		Schematic:     map[string]any{"shape": "ic_box"},
		Physical:      map[string]any{"package": "DIP-14", "pinCount": 14},
		Limits:        map[string]any{"vccMin": 2, "vccMax": 6, "maxPinCurrentMa": 25, "maxPowerMw": 500},
		Inspectable:   true, Visibility: "public_open", Verified: true,
	}
}

func make74HC02QuadNorCatalog() CatalogOfficialIC {
	ports := []CatalogPort{
		{Name: "1Y", Direction: "out", Side: "right", Order: 0, PhysicalPin: 1, Inverted: true},
		{Name: "1A", Direction: "in", Side: "left", Order: 0, PhysicalPin: 2},
		{Name: "1B", Direction: "in", Side: "left", Order: 1, PhysicalPin: 3},
		{Name: "2Y", Direction: "out", Side: "right", Order: 1, PhysicalPin: 4, Inverted: true},
		{Name: "2A", Direction: "in", Side: "left", Order: 2, PhysicalPin: 5},
		{Name: "2B", Direction: "in", Side: "left", Order: 3, PhysicalPin: 6},
		{Name: "GND", Direction: "inout", Side: "bottom", Order: 0, PhysicalPin: 7},
		{Name: "3A", Direction: "in", Side: "left", Order: 4, PhysicalPin: 8},
		{Name: "3B", Direction: "in", Side: "left", Order: 5, PhysicalPin: 9},
		{Name: "3Y", Direction: "out", Side: "right", Order: 2, PhysicalPin: 10, Inverted: true},
		{Name: "4A", Direction: "in", Side: "left", Order: 6, PhysicalPin: 11},
		{Name: "4B", Direction: "in", Side: "left", Order: 7, PhysicalPin: 12},
		{Name: "4Y", Direction: "out", Side: "right", Order: 3, PhysicalPin: 13, Inverted: true},
		{Name: "VCC", Direction: "in", Side: "top", Order: 0, PhysicalPin: 14},
	}
	return CatalogOfficialIC{
		ID: "sn74hc02", DisplayName: "SN74HC02 Quad NOR", Category: "logic_ic", RenderType: "ic_box",
		Ports:         ports,
		DefaultParams: map[string]any{"internalGate": "cmos_nor", "internalCount": 4},
		Schematic:     map[string]any{"shape": "ic_box"},
		Physical:      map[string]any{"package": "DIP-14", "pinCount": 14},
		Limits:        map[string]any{"vccMin": 2, "vccMax": 6, "maxPinCurrentMa": 25, "maxPowerMw": 500},
		Inspectable:   true, Visibility: "public_open", Verified: true,
	}
}

func make74HCHexNotCatalog() CatalogOfficialIC {
	ports := []CatalogPort{
		{Name: "1A", Direction: "in", Side: "left", Order: 0, PhysicalPin: 1},
		{Name: "1Y", Direction: "out", Side: "right", Order: 0, PhysicalPin: 2, Inverted: true},
		{Name: "2A", Direction: "in", Side: "left", Order: 1, PhysicalPin: 3},
		{Name: "2Y", Direction: "out", Side: "right", Order: 1, PhysicalPin: 4, Inverted: true},
		{Name: "3A", Direction: "in", Side: "left", Order: 2, PhysicalPin: 5},
		{Name: "3Y", Direction: "out", Side: "right", Order: 2, PhysicalPin: 6, Inverted: true},
		{Name: "GND", Direction: "inout", Side: "bottom", Order: 0, PhysicalPin: 7},
		{Name: "4Y", Direction: "out", Side: "right", Order: 3, PhysicalPin: 8, Inverted: true},
		{Name: "4A", Direction: "in", Side: "left", Order: 3, PhysicalPin: 9},
		{Name: "5Y", Direction: "out", Side: "right", Order: 4, PhysicalPin: 10, Inverted: true},
		{Name: "5A", Direction: "in", Side: "left", Order: 4, PhysicalPin: 11},
		{Name: "6Y", Direction: "out", Side: "right", Order: 5, PhysicalPin: 12, Inverted: true},
		{Name: "6A", Direction: "in", Side: "left", Order: 5, PhysicalPin: 13},
		{Name: "VCC", Direction: "in", Side: "top", Order: 0, PhysicalPin: 14},
	}
	return CatalogOfficialIC{
		ID: "sn74hc04", DisplayName: "SN74HC04 Hex Inverter", Category: "logic_ic", RenderType: "ic_box",
		Ports:         ports,
		DefaultParams: map[string]any{"internalGate": "cmos_not", "internalCount": 6},
		Schematic:     map[string]any{"shape": "ic_box"},
		Physical:      map[string]any{"package": "DIP-14", "pinCount": 14},
		Limits:        map[string]any{"vccMin": 2, "vccMax": 6, "maxPinCurrentMa": 25, "maxPowerMw": 500},
		Inspectable:   true, Visibility: "public_open", Verified: true,
	}
}

func decodeNonEmptyJSONMap(raw json.RawMessage) map[string]any {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || string(trimmed) == "{}" || string(trimmed) == "null" {
		return nil
	}
	var m map[string]any
	if err := json.Unmarshal(trimmed, &m); err != nil || len(m) == 0 {
		return nil
	}
	return m
}

func normalizeICKey(s string) string {
	r := strings.ToLower(strings.TrimSpace(s))
	r = strings.ReplaceAll(r, "-", "_")
	r = strings.ReplaceAll(r, " ", "_")
	for strings.Contains(r, "__") {
		r = strings.ReplaceAll(r, "__", "_")
	}
	return r
}

func officialICDisplayNameBySlug(slug string) string {
	raw := strings.ToLower(strings.TrimSpace(slug))
	norm := normalizeICKey(slug)
	// Explicit aliases for LM741 op-amp and single logic gate slugs.
	switch norm {
	case "lm741", "opamp", "lm741_opamp":
		return "LM741 Op-Amp"
	case "not", "not_gate", "inverter", "inv", "cmos_not":
		return "NOT Gate"
	case "nand", "nand_gate", "cmos_nand":
		return "NAND Gate"
	case "nor", "nor_gate", "cmos_nor":
		return "NOR Gate"
	case "and", "and_gate":
		return "AND Gate"
	case "or", "or_gate":
		return "OR Gate"
	case "xor", "xor_gate":
		return "XOR Gate"
	case "xnor", "xnor_gate":
		return "XNOR Gate"
	case "buffer", "buffer_gate", "buf":
		return "Buffer Gate"
	case "tristate", "tristate_buffer", "tri_state_buffer":
		return "Tri-State Buffer"
	case "timer_555", "ne555", "555":
		return "NE555 Precision Timer"
	case "7408", "sn74hc08":
		return "SN74HC08 Quad AND"
	case "7411", "sn74hc11":
		return "SN74HC11 Triple 3-Input AND"
	case "7421", "sn74hc21":
		return "SN74HC21 Dual 4-Input AND"
	case "cd4081", "4081":
		return "CD4081 Quad 2-Input AND"
	case "cd4073", "4073":
		return "CD4073 Triple 3-Input AND"
	case "cd4082", "4082":
		return "CD4082 Dual 4-Input AND"
	case "cd4060", "4060":
		return "CD4060 14-Stage Counter/Oscillator"
	}
	for _, ic := range builtinOfficialICs() {
		if strings.ToLower(ic.ID) == raw || normalizeICKey(ic.ID) == norm ||
			strings.ToLower(ic.DisplayName) == raw || normalizeICKey(ic.DisplayName) == norm {
			return ic.DisplayName
		}
	}
	return ""
}

func officialICPortsBySlug(slug string) []CatalogPort {
	norm := normalizeICKey(slug)
	for _, ic := range builtinOfficialICs() {
		if normalizeICKey(ic.ID) == norm || normalizeICKey(ic.DisplayName) == norm {
			return ic.Ports
		}
	}
	return nil
}

// resolveICByIDSlugOrName resolves an IC by UUID, canonical slug (cmos_nor / cmos-nor),
// or display_name ("CMOS NOR") so nested subcircuit references never 404.
func resolveICByIDSlugOrName(ctx context.Context, store *CustomICStore, idOrSlug string) (*CustomICResolvedVersion, error) {
	if store == nil {
		return nil, ErrCustomICNotFound
	}
	trimmed := strings.TrimSpace(idOrSlug)
	// 1. Direct UUID lookup
	if resolved, err := store.ResolveVersion(ctx, trimmed, 0); err == nil {
		return resolved, nil
	}
	// 1b. Direct canonical slug lookup in custom_ics.slug
	if dbID, found, fErr := store.FindByAuthorAndSlug(ctx, OfficialCatalogAuthorID, trimmed); fErr == nil && found {
		if resolved, err := store.ResolveVersion(ctx, dbID, 0); err == nil {
			return resolved, nil
		}
	}
	// 2. Canonical slug / normalized display_name lookup against built-in official catalog
	if displayName := officialICDisplayNameBySlug(trimmed); displayName != "" {
		if dbID, found, fErr := store.FindByAuthorAndName(ctx, OfficialCatalogAuthorID, displayName); fErr == nil && found {
			return store.ResolveVersion(ctx, dbID, 0)
		}
		// Backward compatibility: fall back to legacy "CMOS *" seeded row names if not re-seeded yet.
		legacyNames := map[string]string{
			"NOT Gate":  "CMOS NOT",
			"NAND Gate": "CMOS NAND",
			"NOR Gate":  "CMOS NOR",
		}
		if legacy, ok := legacyNames[displayName]; ok {
			if dbID, found, fErr := store.FindByAuthorAndName(ctx, OfficialCatalogAuthorID, legacy); fErr == nil && found {
				return store.ResolveVersion(ctx, dbID, 0)
			}
		}
	}
	// 3. Direct official display_name lookup
	if dbID, found, fErr := store.FindByAuthorAndName(ctx, OfficialCatalogAuthorID, trimmed); fErr == nil && found {
		return store.ResolveVersion(ctx, dbID, 0)
	}
	// 4. Normalized fallback scan across official DB items (handles cmos-nor, etc.)
	norm := normalizeICKey(trimmed)
	if items, err := store.List(ctx, "mine", "", OfficialCatalogAuthorID); err == nil {
		for _, item := range items {
			if normalizeICKey(item.DisplayName) == norm || normalizeICKey(item.ID) == norm {
				return store.ResolveVersion(ctx, item.ID, 0)
			}
		}
	}
	return nil, ErrCustomICNotFound
}

// hydrateInternalPorts attaches ports[] metadata to every nested component inside
// an IC's internal schematic so the frontend X-Ray renderer knows exact pin sides & names.
func hydrateInternalPorts(ctx context.Context, internal CustomICInternal, store *CustomICStore, defStore *ComponentDefinitionStore) CustomICInternal {
	if len(internal.Components) == 0 {
		return internal
	}
	var comps []map[string]any
	if err := json.Unmarshal(internal.Components, &comps); err != nil {
		return internal
	}
	changed := false
	for _, comp := range comps {
		if existing, ok := comp["ports"].([]any); ok && len(existing) > 0 {
			continue
		}
		ctype := strings.ToLower(strings.TrimSpace(strField(comp, "type")))
		defID := strings.ToLower(strings.TrimSpace(strField(comp, "definitionId")))
		if ctype == "custom_ic" || defID == "custom_ic" {
			ref := strings.TrimSpace(strField(comp, "icId"))
			if ref == "" {
				ref = strings.TrimSpace(strField(comp, "refSlug"))
			}
			if ref != "" {
				if ports := officialICPortsBySlug(ref); len(ports) > 0 {
					comp["ports"] = ports
					changed = true
					continue
				}
				if store != nil {
					if nested, err := resolveICByIDSlugOrName(ctx, store, ref); err == nil && len(nested.Ports) > 0 {
						comp["ports"] = nested.Ports
						changed = true
						continue
					}
				}
			}
		}
		if defStore != nil {
			key := strings.TrimSpace(strField(comp, "componentId"))
			if key == "" {
				key = defID
			}
			if key == "" {
				key = ctype
			}
			if def, ok := defStore.Get(key); ok && len(def.Ports) > 0 {
				comp["ports"] = def.Ports
				changed = true
			}
		}
	}
	if !changed {
		return internal
	}
	if updated, err := json.Marshal(comps); err == nil {
		internal.Components = updated
	}
	return internal
}

func registerCatalogRoute(router *gin.Engine, store *CustomICStore, defStore *ComponentDefinitionStore, log *slog.Logger) {
	// Generous separate rate-limit buckets for read-only catalog & X-Ray drill-down routes.
	router.GET("/api/catalog", middleware.GzipResponse(), middleware.IPRateLimit(600, time.Minute), catalogHandler(store, defStore, log))
	router.GET("/api/catalog/:id/internals", middleware.GzipResponse(), middleware.IPRateLimit(600, time.Minute), catalogInternalsHandler(store, defStore))
}

// catalogInternalsHandler serves the same JSON contract as GET /api/custom-ics/:id/internals
// for official catalog ICs (accepting UUID, slug like "cmos_nor" / "cmos-nor", or display_name "CMOS NOR").
// Still strictly blocks public_locked ICs for non-owners.
func catalogInternalsHandler(store *CustomICStore, defStore *ComponentDefinitionStore) gin.HandlerFunc {
	return func(c *gin.Context) {
		if store == nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "catalog store unavailable"})
			return
		}
		resolved, err := resolveICByIDSlugOrName(c.Request.Context(), store, c.Param("id"))
		if err != nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "official IC internals not found"})
			return
		}
		uid := requesterUserID(c)
		if resolved.Visibility == "public_locked" && (uid == "" || uid != resolved.AuthorID) {
			c.JSON(http.StatusForbidden, gin.H{"error": "internals are locked for this official IC"})
			return
		}
		hydrated := hydrateInternalPorts(c.Request.Context(), resolved.Internal, store, defStore)
		c.JSON(http.StatusOK, gin.H{
			"id":         resolved.ID,
			"version":    resolved.Version,
			"authorName": resolved.AuthorName,
			"ports":      resolved.Ports,
			"internal":   hydrated,
		})
	}
}

func catalogHandler(store *CustomICStore, defStore *ComponentDefinitionStore, log *slog.Logger) gin.HandlerFunc {
	return func(c *gin.Context) {
		var primitives []CatalogPrimitive
		if defStore != nil {
			primitives = defStore.ToCatalogPrimitives()
		} else {
			primitives = defaultCatalogPrimitives()
		}
		officialICs := builtinOfficialICs()

		// Merge any seeded/published official ICs from Supabase (metadata ONLY — never internals).
		if store != nil {
			dbItems, err := store.List(c.Request.Context(), "mine", "", OfficialCatalogAuthorID)
			if err != nil {
				if log != nil {
					log.Warn("catalog: failed to merge DB official ICs", "error", err)
				}
			} else if len(dbItems) > 0 {
				byID := make(map[string]int, len(officialICs))
				byName := make(map[string]int, len(officialICs))
				for i, ic := range officialICs {
					byID[strings.ToLower(ic.ID)] = i
					byName[strings.ToLower(ic.DisplayName)] = i
				}
				for _, item := range dbItems {
					idx, exists := -1, false
					if item.Slug != "" {
						idx, exists = byID[strings.ToLower(strings.TrimSpace(item.Slug))]
					}
					if !exists {
						idx, exists = byName[strings.ToLower(strings.TrimSpace(item.DisplayName))]
					}
					if exists {
						officialICs[idx].DBID = item.ID
						officialICs[idx].Visibility = item.Visibility
						officialICs[idx].Inspectable = item.Visibility == "public_open"
						officialICs[idx].Verified = item.Verified
						if item.PartNumber != "" {
							officialICs[idx].PartNumber = item.PartNumber
						}
						if m := decodeNonEmptyJSONMap(item.Schematic); m != nil {
							officialICs[idx].Schematic = m
						}
						if m := decodeNonEmptyJSONMap(item.Physical); m != nil {
							officialICs[idx].Physical = m
						}
						if m := decodeNonEmptyJSONMap(item.Limits); m != nil {
							officialICs[idx].Limits = m
						}
						continue
					}
					ports := make([]CatalogPort, 0, len(item.Ports))
					for _, p := range item.Ports {
						ports = append(ports, CatalogPort{
							Name:      p.Name,
							Direction: p.Direction,
							Side:      p.Side,
							Order:     p.Order,
						})
					}
					catID := item.ID
					if item.Slug != "" {
						catID = item.Slug
					}
					officialICs = append(officialICs, CatalogOfficialIC{
						ID:            catID,
						DBID:          item.ID,
						PartNumber:    item.PartNumber,
						DisplayName:   item.DisplayName,
						Category:      item.Category,
						RenderType:    "ic_box",
						Ports:         ports,
						DefaultParams: map[string]any{},
						Schematic:     decodeNonEmptyJSONMap(item.Schematic),
						Physical:      decodeNonEmptyJSONMap(item.Physical),
						Limits:        decodeNonEmptyJSONMap(item.Limits),
						Inspectable:   item.Visibility == "public_open",
						Visibility:    item.Visibility,
						Verified:      item.Verified,
					})
				}
			}
		}

		// Compute deterministic SHA-256 catalogVersion for HTTP ETag / 304 caching.
		corePayload := struct {
			Primitives  []CatalogPrimitive  `json:"primitives"`
			OfficialICs []CatalogOfficialIC `json:"officialICs"`
		}{
			Primitives:  primitives,
			OfficialICs: officialICs,
		}
		coreBytes, err := json.Marshal(corePayload)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to encode catalog"})
			return
		}
		sum := sha256.Sum256(coreBytes)
		version := hex.EncodeToString(sum[:])
		etag := `"` + version + `"`

		c.Header("ETag", etag)
		c.Header("Cache-Control", "public, max-age=60, must-revalidate")
		if inm := strings.TrimSpace(c.GetHeader("If-None-Match")); inm == etag || inm == version {
			c.Status(http.StatusNotModified)
			return
		}

		c.JSON(http.StatusOK, CatalogResponse{
			CatalogVersion: version,
			Primitives:     primitives,
			OfficialICs:    officialICs,
		})
	}
}
