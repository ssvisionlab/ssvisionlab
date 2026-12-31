package api

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"os/exec"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"ssvisionlab/engineering-kernel/internal/middleware"
)

const (
	maxBlackboxBodyBytes = 4 << 20
	blackboxSolveTimeout = 10 * time.Second
)

type simulateComponent map[string]any

type simulateCircuitPayload struct {
	Analysis         json.RawMessage  `json:"analysis,omitempty"`
	FreqHz           float64          `json:"freq_hz"`
	Port             []string         `json:"port,omitempty"`
	IncludeRealWorld bool             `json:"include_real_world,omitempty"`
	DMM              json.RawMessage  `json:"dmm,omitempty"`
	Netlist          *simulateNetlist `json:"netlist,omitempty"`
	Project          *simulateNetlist `json:"project,omitempty"`
	Gates            json.RawMessage  `json:"gates,omitempty"`
	Inputs           json.RawMessage  `json:"inputs,omitempty"`
}

type simulateNetlist struct {
	Components []simulateComponent `json:"components"`
	Wires      json.RawMessage     `json:"wires,omitempty"`
}

func registerSimulateBlackboxRoute(router *gin.Engine, store *CustomICStore, defStore *ComponentDefinitionStore, log *slog.Logger) {
	router.POST("/api/simulate", middleware.GzipResponse(), middleware.IPRateLimit(60, time.Minute), simulateBlackboxHandler(store, defStore, log))
}

func simulateBlackboxHandler(store *CustomICStore, defStore *ComponentDefinitionStore, log *slog.Logger) gin.HandlerFunc {
	return func(c *gin.Context) {
		body, err := io.ReadAll(io.LimitReader(c.Request.Body, maxBlackboxBodyBytes+1))
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "failed to read request body"})
			return
		}
		if len(body) > maxBlackboxBodyBytes {
			c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": "request body too large"})
			return
		}

		var req simulateCircuitPayload
		if err := json.Unmarshal(body, &req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid JSON payload"})
			return
		}
		if err := ValidateSolverComplexity(body); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		if len(bytes.TrimSpace(req.Analysis)) == 0 {
			req.Analysis = json.RawMessage(`"mna"`)
		}

		uid := requesterUserID(c)
		lockedPrefixes := make([]string, 0)

		// Resolve any public custom_ic components and merge/validate componentId + paramOverrides strictly on the server.
		resolveList := func(comps []simulateComponent) error {
			for _, comp := range comps {
				if defStore != nil {
					if compID := strings.TrimSpace(strField(comp, "componentId")); compID != "" {
						var overrides map[string]any
						if ov, ok := comp["paramOverrides"].(map[string]any); ok {
							overrides = ov
						}
						effective, mErr := defStore.MergeAndValidate(compID, overrides)
						if mErr != nil {
							return mErr
						}
						comp["properties"] = effective
						if def, ok := defStore.Get(compID); ok {
							comp["behaviorKey"] = def.BehaviorKey
							if strField(comp, "type") == "" {
								comp["type"] = def.ID
							}
						}
					}
				}
				ctype := strings.ToLower(strings.TrimSpace(strField(comp, "type")))
				defID := strings.ToLower(strings.TrimSpace(strField(comp, "definitionId")))
				if ctype != "custom_ic" && defID != "custom_ic" {
					continue
				}
				// Private inline custom IC sent by the owner's frontend: leave as-is.
				if _, hasInline := comp["internal"]; hasInline {
					continue
				}
				icID := strings.TrimSpace(strField(comp, "icId"))
				if icID == "" {
					return errors.New("public custom_ic component requires icId")
				}
				if store == nil {
					return errors.New("custom IC store is unavailable")
				}
				version := intField(comp, "version")
				resolved, rErr := store.ResolveVersion(c.Request.Context(), icID, version)
				if errors.Is(rErr, ErrCustomICNotFound) {
					// Support resolving official catalog slugs (e.g. "voltage_divider_1_2")
					// against Supabase official rows strictly on the server.
					if displayName := officialICDisplayNameBySlug(icID); displayName != "" {
						if dbID, found, fErr := store.FindByAuthorAndName(c.Request.Context(), OfficialCatalogAuthorID, displayName); fErr == nil && found {
							resolved, rErr = store.ResolveVersion(c.Request.Context(), dbID, version)
							icID = dbID
						}
					}
				}
				if rErr != nil {
					return rErr
				}
				store.IncrementUsage(c.Request.Context(), icID)

				// Inject decrypted internal netlist strictly into the in-memory solver stdin.
				comp["internal"] = resolved.Internal

				instID := strings.TrimSpace(strField(comp, "id"))
				if instID == "" {
					instID = icID
				}
				if resolved.Visibility == "public_locked" && (uid == "" || uid != resolved.AuthorID) {
					lockedPrefixes = append(lockedPrefixes, instID+"__")
				}
			}
			return nil
		}

		if req.Project != nil {
			if err := resolveList(req.Project.Components); err != nil {
				if errors.Is(err, ErrCustomICNotFound) {
					c.JSON(http.StatusNotFound, gin.H{"error": "referenced custom IC not found"})
					return
				}
				c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
				return
			}
		}
		if req.Netlist != nil {
			if err := resolveList(req.Netlist.Components); err != nil {
				if errors.Is(err, ErrCustomICNotFound) {
					c.JSON(http.StatusNotFound, gin.H{"error": "referenced custom IC not found"})
					return
				}
				c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
				return
			}
		}

		solverInput, err := json.Marshal(req)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to serialize solver input"})
			return
		}

		release, ok := acquireSolverSlot(c.Request.Context())
		if !ok {
			c.JSON(http.StatusServiceUnavailable, gin.H{"error": "solver is busy; please retry shortly"})
			return
		}
		defer release()

		scriptPath := resolveSolverScriptPath()
		ctx, cancel := context.WithTimeout(c.Request.Context(), blackboxSolveTimeout)
		defer cancel()

		cmd := exec.CommandContext(ctx, "python3", scriptPath)
		cmd.Stdin = bytes.NewReader(solverInput)
		var stdout, stderr bytes.Buffer
		cmd.Stdout = &stdout
		cmd.Stderr = &stderr

		if runErr := cmd.Run(); runErr != nil {
			if errors.Is(ctx.Err(), context.DeadlineExceeded) {
				c.JSON(http.StatusGatewayTimeout, gin.H{"error": "circuit solver timed out"})
				return
			}
			if log != nil {
				log.Error("black-box simulate failed", "error", runErr, "stderr", stderr.String())
			}
			c.JSON(http.StatusInternalServerError, gin.H{"error": "circuit simulation failed"})
			return
		}

		outBytes := bytes.TrimSpace(stdout.Bytes())
		if len(lockedPrefixes) == 0 {
			c.Data(http.StatusOK, "application/json; charset=utf-8", outBytes)
			return
		}

		// IP Protection Filter: strip ALL internal node voltages, branch currents,
		// powers, and derivation sub-steps belonging to any public_locked IC not owned
		// by the requester.
		filtered, err := StripLockedICInternals(outBytes, lockedPrefixes)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to sanitize simulation output"})
			return
		}
		c.Data(http.StatusOK, "application/json; charset=utf-8", filtered)
	}
}

// StripLockedICInternals removes all internal node voltages, branch currents,
// powers, and derivation sub-steps whose identifier begins with any locked prefix.
func StripLockedICInternals(rawJSON []byte, lockedPrefixes []string) ([]byte, error) {
	if len(lockedPrefixes) == 0 {
		return rawJSON, nil
	}
	var root map[string]any
	if err := json.Unmarshal(rawJSON, &root); err != nil {
		return nil, err
	}
	hasLockedPrefix := func(k string) bool {
		for _, p := range lockedPrefixes {
			if strings.HasPrefix(k, p) {
				return true
			}
		}
		return false
	}
	containsLockedPrefix := func(s string) bool {
		for _, p := range lockedPrefixes {
			if strings.Contains(s, p) {
				return true
			}
		}
		return false
	}

	var sanitizeObj func(obj map[string]any)
	sanitizeObj = func(obj map[string]any) {
		for _, field := range []string{"nodeVoltages", "branchCurrents", "branches", "powers"} {
			if m, ok := obj[field].(map[string]any); ok {
				for k := range m {
					if hasLockedPrefix(k) {
						delete(m, k)
					}
				}
			}
		}
		if steps, ok := obj["steps"].([]any); ok {
			kept := make([]any, 0, len(steps))
			for _, st := range steps {
				s, isStr := st.(string)
				if isStr && containsLockedPrefix(s) {
					continue
				}
				kept = append(kept, st)
			}
			obj["steps"] = kept
		}
		if scenes, ok := obj["storyboard"].([]any); ok {
			kept := make([]any, 0, len(scenes))
			for _, sc := range scenes {
				sm, ok := sc.(map[string]any)
				if !ok {
					kept = append(kept, sc)
					continue
				}
				skip := false
				if title, ok := sm["title"].(string); ok && containsLockedPrefix(title) {
					skip = true
				}
				if idStr, ok := sm["id"].(string); ok && containsLockedPrefix(idStr) {
					skip = true
				}
				if !skip {
					kept = append(kept, sm)
				}
			}
			obj["storyboard"] = kept
		}
		for _, nested := range []string{"ideal", "realWorld", "total"} {
			if nm, ok := obj[nested].(map[string]any); ok {
				sanitizeObj(nm)
			}
		}
	}

	sanitizeObj(root)
	return json.Marshal(root)
}

func strField(m map[string]any, key string) string {
	v, ok := m[key]
	if !ok || v == nil {
		return ""
	}
	s, _ := v.(string)
	return s
}

func intField(m map[string]any, key string) int {
	v, ok := m[key]
	if !ok || v == nil {
		return 0
	}
	switch n := v.(type) {
	case float64:
		return int(n)
	case int:
		return n
	default:
		return 0
	}
}
