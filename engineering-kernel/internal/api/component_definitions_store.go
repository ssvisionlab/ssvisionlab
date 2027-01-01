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

// ComponentDefinition represents a row in Supabase public.component_definitions.
// behavior_key maps strictly to a whitelisted Python primitive in solver/registry.py.
type ComponentDefinition struct {
	ID            string                      `json:"id"`
	PartNumber    string                      `json:"partNumber,omitempty"`
	DisplayName   string                      `json:"displayName"`
	Category      string                      `json:"category"`
	Description   string                      `json:"description,omitempty"`
	BehaviorKey   string                      `json:"behaviorKey"`
	Ports         []CatalogPort               `json:"ports"`
	DefaultParams map[string]any              `json:"defaultParams"`
	ParamSchema   map[string]ParamSchemaField `json:"paramSchema"`
	Schematic     map[string]any              `json:"schematic,omitempty"`
	Physical      map[string]any              `json:"physical,omitempty"`
	Limits        map[string]any              `json:"limits,omitempty"`
	SortOrder     int                         `json:"sortOrder,omitempty"`
	IsActive      bool                        `json:"isActive"`
}

// ComponentDefinitionStore caches all active Level-0 component_definitions rows
// loaded strictly from PostgreSQL. Zero hardcoded definitions exist in Go.
type ComponentDefinitionStore struct {
	pool *pgxpool.Pool

	mu    sync.RWMutex
	cache map[string]ComponentDefinition
	order []string
}

func NewComponentDefinitionStore(pool *pgxpool.Pool) *ComponentDefinitionStore {
	return &ComponentDefinitionStore{
		pool:  pool,
		cache: make(map[string]ComponentDefinition),
	}
}

// Reload fetches all active component_definitions rows from PostgreSQL, ordered
// by (sort_order, display_name). When pool == nil, it leaves the cache as-is.
func (s *ComponentDefinitionStore) Reload(ctx context.Context) error {
	if s.pool == nil {
		return nil
	}
	rows, err := s.pool.Query(ctx, `
		SELECT id, display_name, category, behavior_key, ports_json, default_params, param_schema,
		       COALESCE(part_number, ''), COALESCE(description, ''),
		       COALESCE(schematic_meta, '{}'::jsonb), COALESCE(physical_meta, '{}'::jsonb),
		       COALESCE(limits_meta, '{}'::jsonb), COALESCE(sort_order, 100), COALESCE(is_active, true)
		FROM public.component_definitions
		WHERE is_active = true
		ORDER BY sort_order ASC, display_name ASC
	`)
	if err != nil {
		return fmt.Errorf("query component_definitions: %w", err)
	}
	defer rows.Close()

	nextCache := make(map[string]ComponentDefinition)
	nextOrder := make([]string, 0)
	for rows.Next() {
		var d ComponentDefinition
		var portsRaw, defaultsRaw, schemaRaw, schRaw, physRaw, limRaw []byte
		if err := rows.Scan(
			&d.ID, &d.DisplayName, &d.Category, &d.BehaviorKey,
			&portsRaw, &defaultsRaw, &schemaRaw,
			&d.PartNumber, &d.Description, &schRaw, &physRaw, &limRaw,
			&d.SortOrder, &d.IsActive,
		); err != nil {
			return fmt.Errorf("scan component_definitions: %w", err)
		}
		if err := json.Unmarshal(portsRaw, &d.Ports); err != nil {
			return fmt.Errorf("decode ports_json for %s: %w", d.ID, err)
		}
		if len(defaultsRaw) > 0 {
			_ = json.Unmarshal(defaultsRaw, &d.DefaultParams)
		}
		if d.DefaultParams == nil {
			d.DefaultParams = map[string]any{}
		}
		if len(schemaRaw) > 0 {
			_ = json.Unmarshal(schemaRaw, &d.ParamSchema)
		}
		if d.ParamSchema == nil {
			d.ParamSchema = map[string]ParamSchemaField{}
		}
		d.Schematic = decodeNonEmptyJSONMap(schRaw)
		d.Physical = decodeNonEmptyJSONMap(physRaw)
		d.Limits = decodeNonEmptyJSONMap(limRaw)

		key := strings.ToLower(strings.TrimSpace(d.ID))
		nextCache[key] = d
		nextOrder = append(nextOrder, key)
	}
	if err := rows.Err(); err != nil {
		return err
	}

	s.mu.Lock()
	s.cache = nextCache
	s.order = nextOrder
	s.mu.Unlock()
	return nil
}

// Upsert inserts or updates a component definition in PostgreSQL (when pool != nil)
// and refreshes the in-memory cache entry.
func (s *ComponentDefinitionStore) Upsert(ctx context.Context, d ComponentDefinition) error {
	id := strings.ToLower(strings.TrimSpace(d.ID))
	if id == "" {
		return fmt.Errorf("component definition id is required")
	}
	d.ID = id
	if d.DefaultParams == nil {
		d.DefaultParams = map[string]any{}
	}
	if d.ParamSchema == nil {
		d.ParamSchema = map[string]ParamSchemaField{}
	}
	if d.SortOrder == 0 {
		d.SortOrder = 100
	}

	if s.pool != nil {
		portsB, _ := json.Marshal(d.Ports)
		defB, _ := json.Marshal(d.DefaultParams)
		schemaB, _ := json.Marshal(d.ParamSchema)
		schB := normalizeJSONObject(mustMarshalRaw(d.Schematic))
		physB := normalizeJSONObject(mustMarshalRaw(d.Physical))
		limB := normalizeJSONObject(mustMarshalRaw(d.Limits))
		if _, err := s.pool.Exec(ctx, `
			INSERT INTO public.component_definitions (
				id, display_name, category, behavior_key, ports_json, default_params, param_schema,
				part_number, description, schematic_meta, physical_meta, limits_meta, sort_order, is_active, updated_at
			) VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8,$9,$10::jsonb,$11::jsonb,$12::jsonb,$13,$14,NOW())
			ON CONFLICT (id) DO UPDATE SET
				display_name   = EXCLUDED.display_name,
				category       = EXCLUDED.category,
				behavior_key   = EXCLUDED.behavior_key,
				ports_json     = EXCLUDED.ports_json,
				default_params = EXCLUDED.default_params,
				param_schema   = EXCLUDED.param_schema,
				part_number    = EXCLUDED.part_number,
				description    = EXCLUDED.description,
				schematic_meta = EXCLUDED.schematic_meta,
				physical_meta  = EXCLUDED.physical_meta,
				limits_meta    = EXCLUDED.limits_meta,
				sort_order     = EXCLUDED.sort_order,
				is_active      = EXCLUDED.is_active,
				updated_at     = NOW()
		`, d.ID, d.DisplayName, d.Category, d.BehaviorKey, string(portsB), string(defB), string(schemaB),
			d.PartNumber, d.Description, schB, physB, limB, d.SortOrder, d.IsActive); err != nil {
			return err
		}
	}

	s.mu.Lock()
	if _, exists := s.cache[id]; !exists {
		s.order = append(s.order, id)
	}
	s.cache[id] = d
	s.mu.Unlock()
	return nil
}

func mustMarshalRaw(v any) json.RawMessage {
	if v == nil {
		return nil
	}
	b, err := json.Marshal(v)
	if err != nil {
		return nil
	}
	return json.RawMessage(b)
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

// ToCatalogPrimitives converts cached DB component_definitions rows into /api/catalog primitives.
func (s *ComponentDefinitionStore) ToCatalogPrimitives() []CatalogPrimitive {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]CatalogPrimitive, 0, len(s.order))
	for _, id := range s.order {
		d := s.cache[id]
		if !d.IsActive && s.pool != nil {
			continue
		}
		renderType := "symbol"
		if d.Schematic != nil {
			if sh, ok := d.Schematic["shape"].(string); ok && sh != "" {
				renderType = sh
			}
		}
		out = append(out, CatalogPrimitive{
			ID:            d.ID,
			PartNumber:    d.PartNumber,
			DisplayName:   d.DisplayName,
			Category:      d.Category,
			Description:   d.Description,
			RenderType:    renderType,
			Ports:         d.Ports,
			DefaultParams: d.DefaultParams,
			ParamSchema:   d.ParamSchema,
			Schematic:     d.Schematic,
			Physical:      d.Physical,
			Limits:        d.Limits,
			SortOrder:     d.SortOrder,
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
