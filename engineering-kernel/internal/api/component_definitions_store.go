package api

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"sync"

	"github.com/jackc/pgx/v5/pgxpool"
)

// ParamSchemaField describes validation constraints for a single primitive parameter.
type ParamSchemaField struct {
	Type string   `json:"type"`
	Min  *float64 `json:"min,omitempty"`
	Max  *float64 `json:"max,omitempty"`
	Unit string   `json:"unit,omitempty"`
}

// ComponentDefinition represents a row in Supabase component_definitions.
// behavior_key maps strictly to a whitelisted Python primitive in solver/registry.py.
type ComponentDefinition struct {
	ID            string                      `json:"id"`
	DisplayName   string                      `json:"displayName"`
	Category      string                      `json:"category"`
	BehaviorKey   string                      `json:"behaviorKey"`
	Ports         []CatalogPort               `json:"ports"`
	DefaultParams map[string]any              `json:"defaultParams"`
	ParamSchema   map[string]ParamSchemaField `json:"paramSchema"`
}

// ComponentDefinitionStore caches all Level 0 component_definitions in memory
// so IC flattening and /api/catalog never cause N+1 database queries.
type ComponentDefinitionStore struct {
	pool *pgxpool.Pool

	mu    sync.RWMutex
	cache map[string]ComponentDefinition
	order []string
}

func NewComponentDefinitionStore(pool *pgxpool.Pool) *ComponentDefinitionStore {
	s := &ComponentDefinitionStore{
		pool:  pool,
		cache: make(map[string]ComponentDefinition),
	}
	s.loadFallbackLocked()
	return s
}

func fPtr(v float64) *float64 { return &v }

func (s *ComponentDefinitionStore) loadFallbackLocked() {
	defs := []ComponentDefinition{
		{
			ID: "resistor", DisplayName: "Resistor", Category: "passive", BehaviorKey: "resistor",
			Ports:         []CatalogPort{{Name: "1", Direction: "inout", Side: "left", Order: 0}, {Name: "2", Direction: "inout", Side: "right", Order: 0}},
			DefaultParams: map[string]any{"resistance": 1000.0, "powerRatingW": 0.25},
			ParamSchema:   map[string]ParamSchemaField{"resistance": {Type: "number", Min: fPtr(0.001), Max: fPtr(1e9), Unit: "Ω"}, "powerRatingW": {Type: "number", Min: fPtr(0.01), Max: fPtr(1000), Unit: "W"}},
		},
		{
			ID: "potentiometer", DisplayName: "Potentiometer", Category: "passive", BehaviorKey: "potentiometer",
			Ports:         []CatalogPort{{Name: "1", Direction: "inout", Side: "left", Order: 0}, {Name: "W", Direction: "inout", Side: "top", Order: 0}, {Name: "2", Direction: "inout", Side: "right", Order: 0}},
			DefaultParams: map[string]any{"resistance": 10000.0, "wiper": 0.5, "powerRatingW": 0.25},
			ParamSchema:   map[string]ParamSchemaField{"resistance": {Type: "number", Min: fPtr(1), Max: fPtr(1e7), Unit: "Ω"}, "wiper": {Type: "number", Min: fPtr(0), Max: fPtr(1)}, "powerRatingW": {Type: "number", Min: fPtr(0.01), Max: fPtr(100), Unit: "W"}},
		},
		{
			ID: "capacitor", DisplayName: "Capacitor", Category: "passive", BehaviorKey: "capacitor",
			Ports:         []CatalogPort{{Name: "1", Direction: "inout", Side: "left", Order: 0}, {Name: "2", Direction: "inout", Side: "right", Order: 0}},
			DefaultParams: map[string]any{"capacitance": 1e-7, "esr": 0.05},
			ParamSchema:   map[string]ParamSchemaField{"capacitance": {Type: "number", Min: fPtr(1e-15), Max: fPtr(10), Unit: "F"}, "esr": {Type: "number", Min: fPtr(0), Max: fPtr(1000), Unit: "Ω"}},
		},
		{
			ID: "inductor", DisplayName: "Inductor", Category: "passive", BehaviorKey: "inductor",
			Ports:         []CatalogPort{{Name: "1", Direction: "inout", Side: "left", Order: 0}, {Name: "2", Direction: "inout", Side: "right", Order: 0}},
			DefaultParams: map[string]any{"inductance": 0.001, "dcResistance": 0.2},
			ParamSchema:   map[string]ParamSchemaField{"inductance": {Type: "number", Min: fPtr(1e-12), Max: fPtr(100), Unit: "H"}, "dcResistance": {Type: "number", Min: fPtr(0), Max: fPtr(10000), Unit: "Ω"}},
		},
		{
			ID: "fuse", DisplayName: "Fuse", Category: "passive", BehaviorKey: "fuse",
			Ports:         []CatalogPort{{Name: "1", Direction: "inout", Side: "left", Order: 0}, {Name: "2", Direction: "inout", Side: "right", Order: 0}},
			DefaultParams: map[string]any{"rating": 1.0},
			ParamSchema:   map[string]ParamSchemaField{"rating": {Type: "number", Min: fPtr(0.001), Max: fPtr(1000), Unit: "A"}},
		},
		{
			ID: "diode", DisplayName: "Diode", Category: "semiconductor", BehaviorKey: "diode",
			Ports:         []CatalogPort{{Name: "A", Direction: "inout", Side: "left", Order: 0}, {Name: "K", Direction: "inout", Side: "right", Order: 0}},
			DefaultParams: map[string]any{"vf": 0.7, "rOn": 10.0, "powerRatingW": 0.5},
			ParamSchema:   map[string]ParamSchemaField{"vf": {Type: "number", Min: fPtr(0.05), Max: fPtr(5), Unit: "V"}, "rOn": {Type: "number", Min: fPtr(0.01), Max: fPtr(1000), Unit: "Ω"}},
		},
		{
			ID: "zener_diode", DisplayName: "Zener Diode", Category: "semiconductor", BehaviorKey: "zener_diode",
			Ports:         []CatalogPort{{Name: "A", Direction: "inout", Side: "left", Order: 0}, {Name: "K", Direction: "inout", Side: "right", Order: 0}},
			DefaultParams: map[string]any{"vf": 0.7, "vz": 5.1, "rOn": 10.0, "powerRatingW": 0.5},
			ParamSchema:   map[string]ParamSchemaField{"vf": {Type: "number", Min: fPtr(0.05), Max: fPtr(5), Unit: "V"}, "vz": {Type: "number", Min: fPtr(1), Max: fPtr(200), Unit: "V"}},
		},
		{
			ID: "led", DisplayName: "LED", Category: "semiconductor", BehaviorKey: "led",
			Ports:         []CatalogPort{{Name: "A", Direction: "inout", Side: "left", Order: 0}, {Name: "K", Direction: "inout", Side: "right", Order: 0}},
			DefaultParams: map[string]any{"vf": 2.0, "rOn": 15.0, "powerRatingW": 0.1},
			ParamSchema:   map[string]ParamSchemaField{"vf": {Type: "number", Min: fPtr(1.2), Max: fPtr(4.5), Unit: "V"}, "rOn": {Type: "number", Min: fPtr(0.1), Max: fPtr(1000), Unit: "Ω"}},
		},
		{
			ID: "bjt_npn", DisplayName: "BJT NPN", Category: "semiconductor", BehaviorKey: "bjt_npn",
			Ports:         []CatalogPort{{Name: "B", Direction: "in", Side: "left", Order: 0}, {Name: "C", Direction: "inout", Side: "top", Order: 0}, {Name: "E", Direction: "inout", Side: "bottom", Order: 0}},
			DefaultParams: map[string]any{"beta": 100.0, "vbe": 0.7, "vceSat": 0.2, "active": true},
			ParamSchema:   map[string]ParamSchemaField{"beta": {Type: "number", Min: fPtr(10), Max: fPtr(1000)}, "vbe": {Type: "number", Min: fPtr(0.4), Max: fPtr(1.2), Unit: "V"}, "active": {Type: "boolean"}},
		},
		{
			ID: "bjt_pnp", DisplayName: "BJT PNP", Category: "semiconductor", BehaviorKey: "bjt_pnp",
			Ports:         []CatalogPort{{Name: "B", Direction: "in", Side: "left", Order: 0}, {Name: "E", Direction: "inout", Side: "top", Order: 0}, {Name: "C", Direction: "inout", Side: "bottom", Order: 0}},
			DefaultParams: map[string]any{"beta": 100.0, "vbe": 0.7, "vceSat": 0.2, "active": true},
			ParamSchema:   map[string]ParamSchemaField{"beta": {Type: "number", Min: fPtr(10), Max: fPtr(1000)}, "vbe": {Type: "number", Min: fPtr(0.4), Max: fPtr(1.2), Unit: "V"}, "active": {Type: "boolean"}},
		},
		{
			ID: "mosfet_n", DisplayName: "NMOS Transistor", Category: "semiconductor", BehaviorKey: "mosfet_n",
			Ports:         []CatalogPort{{Name: "G", Direction: "in", Side: "left", Order: 0}, {Name: "D", Direction: "inout", Side: "top", Order: 0}, {Name: "S", Direction: "inout", Side: "bottom", Order: 0}},
			DefaultParams: map[string]any{"vth": 1.5, "rdsOn": 50.0, "active": false},
			ParamSchema:   map[string]ParamSchemaField{"vth": {Type: "number", Min: fPtr(0.2), Max: fPtr(10), Unit: "V"}, "rdsOn": {Type: "number", Min: fPtr(0.001), Max: fPtr(10000), Unit: "Ω"}, "active": {Type: "boolean"}},
		},
		{
			ID: "mosfet_p", DisplayName: "PMOS Transistor", Category: "semiconductor", BehaviorKey: "mosfet_p",
			Ports:         []CatalogPort{{Name: "G", Direction: "in", Side: "left", Order: 0}, {Name: "S", Direction: "inout", Side: "top", Order: 0}, {Name: "D", Direction: "inout", Side: "bottom", Order: 0}},
			DefaultParams: map[string]any{"vth": -1.5, "rdsOn": 50.0, "active": false},
			ParamSchema:   map[string]ParamSchemaField{"vth": {Type: "number", Min: fPtr(-10), Max: fPtr(-0.2), Unit: "V"}, "rdsOn": {Type: "number", Min: fPtr(0.001), Max: fPtr(10000), Unit: "Ω"}, "active": {Type: "boolean"}},
		},
		{
			ID: "spst_switch", DisplayName: "SPST Switch", Category: "switch", BehaviorKey: "spst_switch",
			Ports:         []CatalogPort{{Name: "1", Direction: "inout", Side: "left", Order: 0}, {Name: "2", Direction: "inout", Side: "right", Order: 0}},
			DefaultParams: map[string]any{"closed": false},
			ParamSchema:   map[string]ParamSchemaField{"closed": {Type: "boolean"}},
		},
		{
			ID: "dc_voltage", DisplayName: "DC Voltage Source", Category: "source", BehaviorKey: "dc_voltage",
			Ports:         []CatalogPort{{Name: "POS", Direction: "out", Side: "top", Order: 0}, {Name: "NEG", Direction: "out", Side: "bottom", Order: 0}},
			DefaultParams: map[string]any{"voltage": 5.0, "internalResistance": 0.1},
			ParamSchema:   map[string]ParamSchemaField{"voltage": {Type: "number", Min: fPtr(-1000), Max: fPtr(1000), Unit: "V"}, "internalResistance": {Type: "number", Min: fPtr(0), Max: fPtr(10000), Unit: "Ω"}},
		},
		{
			ID: "dc_current", DisplayName: "DC Current Source", Category: "source", BehaviorKey: "dc_current",
			Ports:         []CatalogPort{{Name: "POS", Direction: "out", Side: "top", Order: 0}, {Name: "NEG", Direction: "out", Side: "bottom", Order: 0}},
			DefaultParams: map[string]any{"current": 0.01},
			ParamSchema:   map[string]ParamSchemaField{"current": {Type: "number", Min: fPtr(-100), Max: fPtr(100), Unit: "A"}},
		},
		{
			ID: "function_generator", DisplayName: "Function Generator", Category: "source", BehaviorKey: "function_generator",
			Ports:         []CatalogPort{{Name: "POS", Direction: "out", Side: "top", Order: 0}, {Name: "NEG", Direction: "out", Side: "bottom", Order: 0}},
			DefaultParams: map[string]any{"waveform": "sine", "amplitude": 5.0, "freq_hz": 1000.0, "dc_offset": 0.0, "phase_deg": 0.0, "duty_cycle": 0.5},
			ParamSchema:   map[string]ParamSchemaField{"waveform": {Type: "string"}, "amplitude": {Type: "number", Min: fPtr(0), Max: fPtr(1000), Unit: "V"}, "freq_hz": {Type: "number", Min: fPtr(0.001), Max: fPtr(1e8), Unit: "Hz"}, "duty_cycle": {Type: "number", Min: fPtr(0.01), Max: fPtr(0.99)}},
		},
		{
			ID: "digital_clock", DisplayName: "Digital Clock", Category: "source", BehaviorKey: "digital_clock",
			Ports:         []CatalogPort{{Name: "OUT", Direction: "out", Side: "right", Order: 0}, {Name: "GND", Direction: "inout", Side: "bottom", Order: 0}},
			DefaultParams: map[string]any{"freq_hz": 1000.0, "duty_cycle": 0.5, "v_high": 5.0, "v_low": 0.0},
			ParamSchema:   map[string]ParamSchemaField{"freq_hz": {Type: "number", Min: fPtr(0.001), Max: fPtr(1e8), Unit: "Hz"}, "duty_cycle": {Type: "number", Min: fPtr(0.01), Max: fPtr(0.99)}},
		},
		{
			ID: "ground", DisplayName: "Ground", Category: "power", BehaviorKey: "ground",
			Ports:         []CatalogPort{{Name: "GND", Direction: "inout", Side: "top", Order: 0}},
			DefaultParams: map[string]any{},
			ParamSchema:   map[string]ParamSchemaField{},
		},
	}

	s.cache = make(map[string]ComponentDefinition, len(defs))
	s.order = make([]string, 0, len(defs))
	for _, d := range defs {
		s.cache[d.ID] = d
		s.order = append(s.order, d.ID)
	}
}

// Reload refreshes the in-memory cache from Supabase component_definitions.
func (s *ComponentDefinitionStore) Reload(ctx context.Context) error {
	if s.pool == nil {
		return nil
	}
	rows, err := s.pool.Query(ctx,
		`SELECT id, display_name, category, behavior_key, ports_json, default_params, param_schema
		 FROM component_definitions
		 ORDER BY category, id`,
	)
	if err != nil {
		return err
	}
	defer rows.Close()

	nextCache := make(map[string]ComponentDefinition)
	nextOrder := make([]string, 0)
	for rows.Next() {
		var (
			d                                  ComponentDefinition
			portsRaw, defaultsRaw, schemaRaw []byte
		)
		if err := rows.Scan(&d.ID, &d.DisplayName, &d.Category, &d.BehaviorKey, &portsRaw, &defaultsRaw, &schemaRaw); err != nil {
			return err
		}
		_ = json.Unmarshal(portsRaw, &d.Ports)
		_ = json.Unmarshal(defaultsRaw, &d.DefaultParams)
		_ = json.Unmarshal(schemaRaw, &d.ParamSchema)
		if d.Ports == nil {
			d.Ports = []CatalogPort{}
		}
		if d.DefaultParams == nil {
			d.DefaultParams = map[string]any{}
		}
		if d.ParamSchema == nil {
			d.ParamSchema = map[string]ParamSchemaField{}
		}
		nextCache[d.ID] = d
		nextOrder = append(nextOrder, d.ID)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	if len(nextCache) > 0 {
		s.mu.Lock()
		s.cache = nextCache
		s.order = nextOrder
		s.mu.Unlock()
	}
	return nil
}

func (s *ComponentDefinitionStore) Get(id string) (ComponentDefinition, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	d, ok := s.cache[strings.ToLower(strings.TrimSpace(id))]
	return d, ok
}

// MergeAndValidate merges definition.default_params with instance paramOverrides
// and validates types and min/max bounds against param_schema.
func (s *ComponentDefinitionStore) MergeAndValidate(componentID string, overrides map[string]any) (map[string]any, error) {
	def, ok := s.Get(componentID)
	if !ok {
		return nil, fmt.Errorf("unknown componentId %q", componentID)
	}
	effective := make(map[string]any, len(def.DefaultParams)+len(overrides))
	for k, v := range def.DefaultParams {
		effective[k] = v
	}
	for k, v := range overrides {
		effective[k] = v
	}
	for key, rule := range def.ParamSchema {
		val, exists := effective[key]
		if !exists || val == nil {
			continue
		}
		switch rule.Type {
		case "number":
			num, ok := toFloat64(val)
			if !ok {
				return nil, fmt.Errorf("%s.%s must be a number", componentID, key)
			}
			if rule.Min != nil && num < *rule.Min {
				return nil, fmt.Errorf("%s.%s (%g) is below minimum (%g)", componentID, key, num, *rule.Min)
			}
			if rule.Max != nil && num > *rule.Max {
				return nil, fmt.Errorf("%s.%s (%g) exceeds maximum (%g)", componentID, key, num, *rule.Max)
			}
			effective[key] = num
		case "boolean":
			if _, ok := val.(bool); !ok {
				return nil, fmt.Errorf("%s.%s must be a boolean", componentID, key)
			}
		case "string":
			if _, ok := val.(string); !ok {
				return nil, fmt.Errorf("%s.%s must be a string", componentID, key)
			}
		}
	}
	return effective, nil
}

// ToCatalogPrimitives converts cached component_definitions rows into /api/catalog primitives.
func (s *ComponentDefinitionStore) ToCatalogPrimitives() []CatalogPrimitive {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]CatalogPrimitive, 0, len(s.order))
	for _, id := range s.order {
		d := s.cache[id]
		renderType := "symbol"
		if d.ID == "wire_junction" {
			renderType = "dot"
		} else if d.ID == "port" {
			renderType = "port"
		}
		out = append(out, CatalogPrimitive{
			ID:            d.ID,
			DisplayName:   d.DisplayName,
			Category:      d.Category,
			RenderType:    renderType,
			Ports:         d.Ports,
			DefaultParams: d.DefaultParams,
		})
	}
	return out
}

func toFloat64(v any) (float64, bool) {
	switch n := v.(type) {
	case float64:
		return n, true
	case float32:
		return float64(n), true
	case int:
		return float64(n), true
	case int64:
		return float64(n), true
	case json.Number:
		f, err := n.Float64()
		return f, err == nil
	default:
		return 0, false
	}
}
