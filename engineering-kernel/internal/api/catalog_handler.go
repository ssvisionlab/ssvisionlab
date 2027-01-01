package api

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"log/slog"
	"net/http"
	"sort"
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
	PartNumber    string         `json:"partNumber,omitempty"`
	DisplayName   string         `json:"displayName"`
	Category      string         `json:"category"`
	Description   string         `json:"description,omitempty"`
	RenderType    string         `json:"renderType"`
	Ports         []CatalogPort  `json:"ports"`
	DefaultParams map[string]any `json:"defaultParams"`
	ParamSchema   map[string]ParamSchemaField `json:"paramSchema"`
	Schematic     map[string]any `json:"schematic,omitempty"`
	Physical      map[string]any `json:"physical,omitempty"`
	Limits        map[string]any `json:"limits,omitempty"`
	SortOrder     int            `json:"sortOrder,omitempty"`
}

type CatalogOfficialIC struct {
	ID              string         `json:"id"`
	DBID            string         `json:"dbId,omitempty"`
	PartNumber      string         `json:"partNumber,omitempty"`
	DisplayName     string         `json:"displayName"`
	Category        string         `json:"category"`
	Description     string         `json:"description,omitempty"`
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
	r = strings.NewReplacer("-", "_", " ", "_", "/", "_").Replace(r)
	for strings.Contains(r, "__") {
		r = strings.ReplaceAll(r, "__", "_")
	}
	return r
}

// resolveICByIDSlugOrName resolves an official IC strictly from the database store
// by UUID, canonical slug, part_number, or display_name. ZERO hardcoded alias maps.
func resolveICByIDSlugOrName(ctx context.Context, store *CustomICStore, idOrSlug string) (*CustomICResolvedVersion, error) {
	if store == nil {
		return nil, ErrCustomICNotFound
	}
	trimmed := strings.TrimSpace(idOrSlug)
	if trimmed == "" {
		return nil, ErrCustomICNotFound
	}
	// 1. Direct UUID lookup
	if resolved, err := store.ResolveVersion(ctx, trimmed, 0); err == nil {
		return resolved, nil
	}
	// 2. Direct canonical slug lookup in custom_ics.slug
	if dbID, found, fErr := store.FindByAuthorAndSlug(ctx, OfficialCatalogAuthorID, trimmed); fErr == nil && found {
		if resolved, err := store.ResolveVersion(ctx, dbID, 0); err == nil {
			return resolved, nil
		}
	}
	// 3. Direct official display_name lookup
	if dbID, found, fErr := store.FindByAuthorAndName(ctx, OfficialCatalogAuthorID, trimmed); fErr == nil && found {
		if resolved, err := store.ResolveVersion(ctx, dbID, 0); err == nil {
			return resolved, nil
		}
	}
	// 4. Normalized fallback scan across official DB rows (slug, part_number, display_name, id)
	norm := normalizeICKey(trimmed)
	if items, err := store.List(ctx, "mine", "", OfficialCatalogAuthorID); err == nil {
		for _, item := range items {
			if (item.Slug != "" && normalizeICKey(item.Slug) == norm) ||
				(item.PartNumber != "" && normalizeICKey(item.PartNumber) == norm) ||
				normalizeICKey(item.DisplayName) == norm ||
				normalizeICKey(item.ID) == norm {
				return store.ResolveVersion(ctx, item.ID, 0)
			}
		}
	}
	return nil, ErrCustomICNotFound
}

// hydrateInternalPorts attaches ports[] metadata to every nested component inside
// an IC's internal schematic strictly from DB stores so X-Ray knows exact pin sides & names.
func hydrateInternalPorts(ctx context.Context, internal CustomICInternal, store *CustomICStore, defStore *ComponentDefinitionStore) CustomICInternal {
	return hydrateInternalPortsWithResolver(internal, defStore, func(ref string) (*CustomICResolvedVersion, error) {
		return resolveICByIDSlugOrName(ctx, store, ref)
	})
}

func hydrateInternalPortsWithResolver(
	internal CustomICInternal,
	defStore *ComponentDefinitionStore,
	resolve func(string) (*CustomICResolvedVersion, error),
) CustomICInternal {
	if len(internal.Components) == 0 {
		return internal
	}
	var comps []map[string]any
	if err := json.Unmarshal(internal.Components, &comps); err != nil {
		return internal
	}
	changed := false
	resolvedICs := make(map[string]*CustomICResolvedVersion)
	resolvedRefs := make(map[string]bool)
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
			if ref == "" {
				continue
			}
			key := normalizeICKey(ref)
			if key == "" {
				key = strings.ToLower(ref)
			}
			if !resolvedRefs[key] {
				resolvedRefs[key] = true
				if resolve != nil {
					sub, err := resolve(ref)
					if err == nil {
						resolvedICs[key] = sub
					}
				}
			}
			if sub := resolvedICs[key]; sub != nil && len(sub.Ports) > 0 {
				comp["ports"] = sub.Ports
				changed = true
			}
			continue
		}
		if defStore != nil {
			key := defID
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
	b, err := json.Marshal(comps)
	if err != nil {
		return internal
	}
	internal.Components = b
	return internal
}

func registerCatalogRoute(router *gin.Engine, store *CustomICStore, defStore *ComponentDefinitionStore, log *slog.Logger) {
	// Generous separate rate-limit buckets for read-only catalog & X-Ray drill-down routes.
	router.GET("/api/catalog", middleware.GzipResponse(), middleware.IPRateLimit(600, time.Minute), catalogHandler(store, defStore, log))
	router.GET("/api/catalog/:id/internals", middleware.GzipResponse(), middleware.IPRateLimit(600, time.Minute), catalogInternalsHandler(store, defStore))
}

// catalogInternalsHandler serves the same JSON contract as GET /api/custom-ics/:id/internals
// for official catalog ICs, resolved strictly from the database.
func catalogInternalsHandler(store *CustomICStore, defStore *ComponentDefinitionStore) gin.HandlerFunc {
	return func(c *gin.Context) {
		if store == nil {
			c.JSON(http.StatusServiceUnavailable, gin.H{"error": "catalog store unavailable"})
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

// catalogHandler is 100% database-driven: ZERO hardcoded primitives, gates, or official ICs.
func catalogHandler(store *CustomICStore, defStore *ComponentDefinitionStore, log *slog.Logger) gin.HandlerFunc {
	return func(c *gin.Context) {
		primitives := []CatalogPrimitive{}
		if defStore != nil {
			primitives = defStore.ToCatalogPrimitives()
		}

		officialICs := []CatalogOfficialIC{}
		if store != nil {
			dbItems, err := store.List(c.Request.Context(), "mine", "", OfficialCatalogAuthorID)
			if err != nil {
				if log != nil {
					log.Error("catalog: failed to query official ICs from database", "error", err)
				}
				c.JSON(http.StatusServiceUnavailable, gin.H{"error": "catalog database unavailable"})
				return
			}
			for _, item := range dbItems {
				if strings.EqualFold(strings.TrimSpace(item.Category), "internal_block") {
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
				sch := decodeNonEmptyJSONMap(item.Schematic)
				renderType := "ic_box"
				if sch != nil {
					if sh, ok := sch["shape"].(string); ok && sh != "" {
						renderType = sh
					}
				}
				catID := item.ID
				if strings.TrimSpace(item.Slug) != "" {
					catID = strings.TrimSpace(item.Slug)
				}
				hidden := item.Slug == "cmos_not" || item.Slug == "cmos_nand" || item.Slug == "cmos_nor"
				officialICs = append(officialICs, CatalogOfficialIC{
					ID:              catID,
					DBID:            item.ID,
					PartNumber:      item.PartNumber,
					DisplayName:     item.DisplayName,
					Category:        item.Category,
					Description:     item.Description,
					RenderType:      renderType,
					Ports:           ports,
					DefaultParams:   map[string]any{},
					Schematic:       sch,
					Physical:        decodeNonEmptyJSONMap(item.Physical),
					Limits:          decodeNonEmptyJSONMap(item.Limits),
					Inspectable:     item.Visibility == "public_open",
					HiddenInPalette: hidden,
					Visibility:      item.Visibility,
					Verified:        item.Verified,
				})
			}
		}

		sort.Slice(officialICs, func(i, j int) bool {
			if officialICs[i].ID != officialICs[j].ID {
				return officialICs[i].ID < officialICs[j].ID
			}
			return officialICs[i].DisplayName < officialICs[j].DisplayName
		})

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
		c.Header("Cache-Control", "public, max-age=300")
		if match := strings.TrimSpace(c.GetHeader("If-None-Match")); match != "" && (match == etag || match == version) {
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
