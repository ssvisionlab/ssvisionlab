package api

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"ssvisionlab/engineering-kernel/internal/middleware"
)

const (
	maxExplainCircuitBodyBytes = 4 << 20 // 4 MiB
	explainLLMTimeout          = 15 * time.Second
	defaultExplainCacheDir     = "/data/jobs/explain_cache"
	defaultExplainDailyLimit   = 5
	openRouterEndpoint         = "https://openrouter.ai/api/v1/chat/completions"
	openRouterFreeModel        = "openrouter/free"
	groqEndpoint               = "https://api.groq.com/openai/v1/chat/completions"
	groqDefaultModel           = "llama-3.3-70b-versatile"
	geminiDefaultModel         = "gemini-3.5-flash-lite"
)

const explainStrictSystemPrompt = `You are an electronics tutor for SSVISIONLAB. Explain ONLY the exact numeric values inside solverOutput in simple, student-friendly English. Cover:
(a) which law/theorem applies (KVL, KCL, Ohm's Law, Thevenin, Norton, MPT, Superposition, AC RLC resonance/phasors, or Boolean logic),
(b) step-by-step substitution using the exact given numbers,
(c) Ideal vs. Real-World loss notes (R_int, ESR, DCR, AWG22 wire drops, 1/4W wattage limits) if present, and
(d) one practical hardware tip.
NEVER recalculate, round differently, or invent any number not already in solverOutput.

Respond with a single valid JSON object (no markdown fences) matching:
{
  "explanation": "Plain-English explanation covering (a)-(d).",
  "keyTakeaways": ["Short takeaway 1", "Short takeaway 2", "Short takeaway 3"]
}`

type explainCircuitRequest struct {
	Analysis        string          `json:"analysis"`
	Circuit         json.RawMessage `json:"circuit"`
	Project         json.RawMessage `json:"project"`
	SolverOutput    json.RawMessage `json:"solverOutput"`
	Question        string          `json:"question"`
	StudentQuestion string          `json:"studentQuestion"`
	UserAPIKey      string          `json:"userApiKey"`
}

type explainCircuitResponse struct {
	Explanation         string   `json:"explanation"`
	Provider            string   `json:"provider"`
	KeyTakeaways        []string `json:"keyTakeaways"`
	Steps               []string `json:"steps"`
	Cached              bool     `json:"cached,omitempty"`
	RateLimited         bool     `json:"rateLimited,omitempty"`
	RemainingDailyCalls *int     `json:"remainingDailyCalls,omitempty"`
	RemainingQuota      *int     `json:"remainingQuota,omitempty"`
	Limit               int      `json:"limit,omitempty"`
	ResetAtUTC          string   `json:"resetAtUtc,omitempty"`
	Notice              string   `json:"notice,omitempty"`
}

type cachedExplainEntry struct {
	Explanation  string   `json:"explanation"`
	Provider     string   `json:"provider"`
	KeyTakeaways []string `json:"keyTakeaways"`
	Steps        []string `json:"steps"`
	CreatedAt    int64    `json:"createdAt"`
}

// Thread-safe in-memory cache fallback + disk cache under /data/jobs/explain_cache/
type explainCache struct {
	mu      sync.RWMutex
	mem     map[string]cachedExplainEntry
	dir     string
	diskOk  bool
}

func newExplainCache(dir string) *explainCache {
	c := &explainCache{
		mem: make(map[string]cachedExplainEntry),
		dir: dir,
	}
	if err := os.MkdirAll(dir, 0o755); err == nil {
		testFile := filepath.Join(dir, ".write_test")
		if err := os.WriteFile(testFile, []byte("ok"), 0o600); err == nil {
			_ = os.Remove(testFile)
			c.diskOk = true
		}
	}
	return c
}

func (c *explainCache) get(key string) (cachedExplainEntry, bool) {
	c.mu.RLock()
	if entry, ok := c.mem[key]; ok {
		c.mu.RUnlock()
		return entry, true
	}
	c.mu.RUnlock()

	if !c.diskOk {
		return cachedExplainEntry{}, false
	}
	path := filepath.Join(c.dir, key+".json")
	data, err := os.ReadFile(path)
	if err != nil {
		return cachedExplainEntry{}, false
	}
	var entry cachedExplainEntry
	if err := json.Unmarshal(data, &entry); err != nil {
		return cachedExplainEntry{}, false
	}
	c.mu.Lock()
	c.mem[key] = entry
	c.mu.Unlock()
	return entry, true
}

func (c *explainCache) set(key string, entry cachedExplainEntry) {
	c.mu.Lock()
	c.mem[key] = entry
	c.mu.Unlock()

	if !c.diskOk {
		return
	}
	data, err := json.Marshal(entry)
	if err != nil {
		return
	}
	path := filepath.Join(c.dir, key+".json")
	_ = os.WriteFile(path, data, 0o600)
}

// Per-user/IP daily rate limiter for shared server LLM keys.
type dailyUsageEntry struct {
	day   string
	count int
}

type explainRateLimiter struct {
	mu       sync.Mutex
	limit    int
	usage    map[string]dailyUsageEntry
	filePath string
}

func newExplainRateLimiter(limit int, cacheDir string) *explainRateLimiter {
	if limit <= 0 {
		limit = defaultExplainDailyLimit
	}
	r := &explainRateLimiter{
		limit: limit,
		usage: make(map[string]dailyUsageEntry),
	}
	if cacheDir != "" {
		if err := os.MkdirAll(cacheDir, 0o755); err == nil {
			r.filePath = filepath.Join(cacheDir, ".rate_limits.json")
			if data, err := os.ReadFile(r.filePath); err == nil {
				var loaded map[string]dailyUsageEntry
				if json.Unmarshal(data, &loaded) == nil && loaded != nil {
					r.usage = loaded
				}
			}
		}
	}
	return r
}

func (r *explainRateLimiter) persistLocked() {
	if r.filePath == "" {
		return
	}
	data, err := json.Marshal(r.usage)
	if err == nil {
		_ = os.WriteFile(r.filePath, data, 0o600)
	}
}

// allowKeys enforces the daily limit across ALL provided identity keys (e.g. both IP and UID)
// so logging out and creating new anonymous accounts or opening multiple tabs cannot bypass it.
func (r *explainRateLimiter) allowKeys(keys []string) (allowed bool, remaining int) {
	r.mu.Lock()
	defer r.mu.Unlock()
	today := time.Now().UTC().Format("2006-01-02")

	minRem := r.limit
	for _, k := range keys {
		if k == "" {
			continue
		}
		cur := r.usage[k]
		if cur.day != today {
			cur = dailyUsageEntry{day: today, count: 0}
		}
		if cur.count >= r.limit {
			return false, 0
		}
	}

	for _, k := range keys {
		if k == "" {
			continue
		}
		cur := r.usage[k]
		if cur.day != today {
			cur = dailyUsageEntry{day: today, count: 0}
		}
		cur.count++
		r.usage[k] = cur
		rem := r.limit - cur.count
		if rem < minRem {
			minRem = rem
		}
	}
	r.persistLocked()
	return true, minRem
}

func (r *explainRateLimiter) remainingKeys(keys []string) int {
	r.mu.Lock()
	defer r.mu.Unlock()
	today := time.Now().UTC().Format("2006-01-02")
	minRem := r.limit
	for _, k := range keys {
		if k == "" {
			continue
		}
		cur := r.usage[k]
		rem := r.limit
		if cur.day == today {
			rem = r.limit - cur.count
			if rem < 0 {
				rem = 0
			}
		}
		if rem < minRem {
			minRem = rem
		}
	}
	return minRem
}

func getExplainDailyLimit() int {
	if raw := strings.TrimSpace(os.Getenv("EXPLAIN_DAILY_LIMIT")); raw != "" {
		if n, err := strconv.Atoi(raw); err == nil && n > 0 {
			return n
		}
	}
	return defaultExplainDailyLimit
}

func normalizeJSONBytes(raw json.RawMessage) string {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 {
		return ""
	}
	var v any
	if err := json.Unmarshal(trimmed, &v); err != nil {
		return string(trimmed)
	}
	canon, err := json.Marshal(v)
	if err != nil {
		return string(trimmed)
	}
	return string(canon)
}

func buildExplainCacheKey(analysis string, circuitRaw, projectRaw, solverRaw json.RawMessage, question string) string {
	h := sha256.New()
	h.Write([]byte(strings.ToLower(strings.TrimSpace(analysis))))
	h.Write([]byte("|"))
	h.Write([]byte(normalizeJSONBytes(circuitRaw)))
	h.Write([]byte("|"))
	h.Write([]byte(normalizeJSONBytes(projectRaw)))
	h.Write([]byte("|"))
	h.Write([]byte(normalizeJSONBytes(solverRaw)))
	h.Write([]byte("|"))
	h.Write([]byte(strings.ToLower(strings.TrimSpace(question))))
	return hex.EncodeToString(h.Sum(nil))
}

type mnaBranch struct {
	Type          string  `json:"type"`
	VDrop         any     `json:"v_drop"`
	CurrentN1ToN2 any     `json:"current_n1_to_n2"`
	PowerW        float64 `json:"power_w"`
}

type mnaPayload struct {
	Valid           bool                 `json:"valid"`
	Error           string               `json:"error"`
	Mode            string               `json:"mode"`
	FreqHz          float64              `json:"freq_hz"`
	NodeVoltages    map[string]any       `json:"nodeVoltages"`
	BranchCurrents  map[string]any       `json:"branchCurrents"`
	Powers          map[string]float64   `json:"powers"`
	Branches        map[string]mnaBranch `json:"branches"`
	KCLMaxResidualA float64              `json:"kcl_max_residual_a"`
	Steps           []string             `json:"steps"`
}

type fullSolverOutput struct {
	Valid           bool                 `json:"valid"`
	Error           string               `json:"error"`
	Mode            string               `json:"mode"`
	FreqHz          float64              `json:"freq_hz"`
	NodeVoltages    map[string]any       `json:"nodeVoltages"`
	BranchCurrents  map[string]any       `json:"branchCurrents"`
	Powers          map[string]float64   `json:"powers"`
	Branches        map[string]mnaBranch `json:"branches"`
	KCLMaxResidualA float64              `json:"kcl_max_residual_a"`
	Ideal           *mnaPayload          `json:"ideal"`
	RealWorld       *mnaPayload          `json:"realWorld"`
	Port            []string             `json:"port"`
	VTh             any                  `json:"v_th"`
	ZTh             any                  `json:"z_th"`
	INorton         any                  `json:"i_norton"`
	ZLoadMPT        any                  `json:"z_load_mpt"`
	PMaxW           *float64             `json:"p_max_w"`
	Contributions   []struct {
		ActiveSource string         `json:"active_source"`
		NodeVoltages map[string]any `json:"nodeVoltages"`
		Valid        bool           `json:"valid"`
	} `json:"contributions"`
	Total  *mnaPayload    `json:"total"`
	Values map[string]int `json:"values"`
	Steps  []string       `json:"steps"`
}

func registerExplainCircuitRoute(router *gin.Engine, log *slog.Logger, quotaStore *QuotaStore) {
	cacheDir := strings.TrimSpace(os.Getenv("EXPLAIN_CACHE_DIR"))
	if cacheDir == "" {
		cacheDir = defaultExplainCacheDir
	}
	cache := newExplainCache(cacheDir)
	if quotaStore == nil {
		quotaStore = NewQuotaStore(nil, getExplainDailyLimit())
	}
	h := explainCircuitHandler(log, cache, quotaStore)
	router.POST("/api/explain", h)
	router.POST("/api/explain-circuit", h)
}

func explainCircuitHandler(log *slog.Logger, cache *explainCache, quotaStore *QuotaStore) gin.HandlerFunc {
	return func(c *gin.Context) {
		body, err := io.ReadAll(io.LimitReader(c.Request.Body, maxExplainCircuitBodyBytes+1))
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "failed to read request body"})
			return
		}
		if len(body) > maxExplainCircuitBodyBytes {
			c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": "request body too large"})
			return
		}

		var req explainCircuitRequest
		if err := json.Unmarshal(body, &req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid JSON payload"})
			return
		}
		if len(bytes.TrimSpace(req.SolverOutput)) == 0 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "solverOutput is required"})
			return
		}

		var out fullSolverOutput
		if err := json.Unmarshal(req.SolverOutput, &out); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid solverOutput JSON"})
			return
		}

		question := strings.TrimSpace(req.Question)
		if question == "" {
			question = strings.TrimSpace(req.StudentQuestion)
		}

		analysis := strings.ToLower(strings.TrimSpace(req.Analysis))
		if analysis == "" {
			if out.Ideal != nil && out.RealWorld != nil {
				analysis = "diff"
			} else if out.VTh != nil {
				analysis = "thevenin"
			} else if len(out.Contributions) > 0 {
				analysis = "superposition"
			} else if len(out.Values) > 0 {
				analysis = "logic"
			} else {
				analysis = "mna"
			}
		}

		// User BYOK key (never logged, never persisted!)
		userAPIKey := strings.TrimSpace(c.GetHeader("X-User-API-Key"))
		if userAPIKey == "" {
			userAPIKey = strings.TrimSpace(req.UserAPIKey)
		}

		detExplanation, detTakeaways := buildDeterministicExplanation(analysis, out, question)
		steps := out.Steps
		if len(steps) == 0 && out.Ideal != nil && len(out.Ideal.Steps) > 0 {
			steps = out.Ideal.Steps
		}

		// 1. Check cache first (keyed only by circuit + solverOutput + question, never API key)
		qIDs := callerQuotaIDs(c)
		cacheKey := buildExplainCacheKey(analysis, req.Circuit, req.Project, req.SolverOutput, question)
		if cached, ok := cache.get(cacheKey); ok {
			st, _ := quotaStore.GetStatus(c.Request.Context(), qIDs)
			rem := st.RemainingQuota
			c.JSON(http.StatusOK, explainCircuitResponse{
				Explanation:         cached.Explanation,
				Provider:            cached.Provider,
				KeyTakeaways:        cached.KeyTakeaways,
				Steps:               nonEmptySteps(cached.Steps, steps),
				Cached:              true,
				RemainingDailyCalls: &rem,
				RemainingQuota:      &rem,
				Limit:               st.Limit,
				ResetAtUTC:          st.ResetAtUTC,
			})
			return
		}

		// 2. Build provider chain:
		//    - If X-User-Api-Key / userApiKey is provided, use it directly & bypass shared daily limit.
		//    - Otherwise enforce shared daily rate limit across user_id, device_id, ip_hash (max(counts) < 5)
		//      and try GEMINI -> OPENROUTER -> GROQ.
		type llmCandidate struct {
			name string
			fn   func(ctx context.Context) (string, error)
		}

		var candidates []llmCandidate
		var remPtr *int
		st, _ := quotaStore.GetStatus(c.Request.Context(), qIDs)
		remVal := st.RemainingQuota
		remPtr = &remVal
		resetAtUTC := st.ResetAtUTC
		quotaLimit := st.Limit
		notice := ""

		circuitJSON := req.Circuit
		if len(bytes.TrimSpace(circuitJSON)) == 0 {
			circuitJSON = req.Project
		}
		userPrompt := buildExplainUserPrompt(analysis, circuitJSON, req.SolverOutput, question)

		if userAPIKey != "" {
			candidates = append(candidates, llmCandidate{
				name: detectUserKeyProvider(userAPIKey),
				fn: func(ctx context.Context) (string, error) {
					return callByUserKey(ctx, userAPIKey, explainStrictSystemPrompt, userPrompt)
				},
			})
		} else {
			allowed, consumedStatus, qErr := quotaStore.Consume(c.Request.Context(), qIDs)
			if qErr != nil {
				if log != nil {
					log.Warn("quota check error, continuing with deterministic fallback", "error", qErr)
				}
			} else {
				remVal = consumedStatus.RemainingQuota
				remPtr = &remVal
				resetAtUTC = consumedStatus.ResetAtUTC
				quotaLimit = consumedStatus.Limit
				if !allowed {
					notice = fmt.Sprintf(
						"Daily shared free-tier AI tutor limit (%d/day) reached. Showing instant deterministic steps below. Add your own free Gemini or OpenRouter API key in Settings for unlimited explanations.",
						quotaLimit,
					)
					c.JSON(http.StatusTooManyRequests, explainCircuitResponse{
						Explanation:         detExplanation,
						Provider:            "deterministic-tutor",
						KeyTakeaways:        detTakeaways,
						Steps:               steps,
						RateLimited:         true,
						RemainingDailyCalls: remPtr,
						RemainingQuota:      remPtr,
						Limit:               quotaLimit,
						ResetAtUTC:          resetAtUTC,
						Notice:              notice,
					})
					return
				}
			}

			geminiKey := strings.TrimSpace(os.Getenv("GEMINI_API_KEY"))
			openRouterKey := strings.TrimSpace(os.Getenv("OPENROUTER_API_KEY"))
			groqKey := strings.TrimSpace(os.Getenv("GROQ_API_KEY"))

			if geminiKey != "" {
				model := envOrDefault("LLM_MODEL", geminiDefaultModel)
				candidates = append(candidates, llmCandidate{
					name: "gemini",
					fn: func(ctx context.Context) (string, error) {
						return callGeminiExplain(ctx, geminiKey, model, explainStrictSystemPrompt, userPrompt)
					},
				})
			}
			if openRouterKey != "" {
				model := envOrDefault("OPENROUTER_MODEL", openRouterFreeModel)
				candidates = append(candidates, llmCandidate{
					name: "openrouter",
					fn: func(ctx context.Context) (string, error) {
						return callOpenAICompatExplain(ctx, openRouterEndpoint, openRouterKey, model, explainStrictSystemPrompt, userPrompt)
					},
				})
			}
			if groqKey != "" {
				model := envOrDefault("GROQ_MODEL", groqDefaultModel)
				candidates = append(candidates, llmCandidate{
					name: "groq",
					fn: func(ctx context.Context) (string, error) {
						return callOpenAICompatExplain(ctx, groqEndpoint, groqKey, model, explainStrictSystemPrompt, userPrompt)
					},
				})
			}
		}

		// 3. Try LLM provider chain with graceful deterministic fallback
		for _, cand := range candidates {
			ctx, cancel := context.WithTimeout(c.Request.Context(), explainLLMTimeout)
			raw, callErr := cand.fn(ctx)
			cancel()

			if callErr == nil && strings.TrimSpace(raw) != "" {
				exp, takeaways := parseLLMExplainJSON(raw)
				if len(takeaways) == 0 {
					takeaways = detTakeaways
				}
				entry := cachedExplainEntry{
					Explanation:  exp,
					Provider:     cand.name,
					KeyTakeaways: takeaways,
					Steps:        steps,
					CreatedAt:    time.Now().UTC().Unix(),
				}
				cache.set(cacheKey, entry)
				if log != nil {
					log.Info("explain-circuit served via LLM", "provider", cand.name, "analysis", analysis, "byok", userAPIKey != "")
				}
				c.JSON(http.StatusOK, explainCircuitResponse{
					Explanation:         exp,
					Provider:            cand.name,
					KeyTakeaways:        takeaways,
					Steps:               steps,
					Cached:              false,
					RemainingDailyCalls: remPtr,
					RemainingQuota:      remPtr,
					Limit:               quotaLimit,
					ResetAtUTC:          resetAtUTC,
				})
				return
			}
			if log != nil {
				log.Warn("explain-circuit provider failed, trying fallback", "provider", cand.name, "error", callErr)
			}
		}

		if len(candidates) > 0 && notice == "" {
			notice = "AI tutor providers are temporarily unavailable or quota-limited. Showing instant deterministic steps from the solver."
		}

		c.JSON(http.StatusOK, explainCircuitResponse{
			Explanation:         detExplanation,
			Provider:            "deterministic-tutor",
			KeyTakeaways:        detTakeaways,
			Steps:               steps,
			RateLimited:         false,
			RemainingDailyCalls: remPtr,
			RemainingQuota:      remPtr,
			Limit:               quotaLimit,
			ResetAtUTC:          resetAtUTC,
			Notice:              notice,
		})
	}
}

func nonEmptySteps(primary, fallback []string) []string {
	if len(primary) > 0 {
		return primary
	}
	return fallback
}

func callerQuotaIDs(c *gin.Context) []QuotaIdentifier {
	uid := strings.TrimSpace(middleware.FirebaseUID(c))
	if uid == "" {
		if v, err := c.Cookie("ssv_uid"); err == nil {
			uid = strings.TrimSpace(v)
		}
	}
	deviceID := strings.TrimSpace(middleware.GetDeviceID(c))
	if deviceID == "" {
		deviceID = strings.TrimSpace(c.GetHeader(middleware.DeviceIDHeaderName))
	}
	return BuildQuotaIdentifiers(uid, deviceID, c.ClientIP())
}

func callerIdentityKeys(c *gin.Context) []string {
	keys := []string{"ip:" + c.ClientIP()}
	if uid := strings.TrimSpace(middleware.FirebaseUID(c)); uid != "" {
		keys = append(keys, "uid:"+uid)
	}
	if deviceID := strings.TrimSpace(middleware.GetDeviceID(c)); deviceID != "" {
		keys = append(keys, "dev:"+deviceID)
	}
	return keys
}

func envOrDefault(key, def string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return def
}

func detectUserKeyProvider(key string) string {
	if strings.HasPrefix(key, "sk-or-") {
		return "openrouter-byok"
	}
	if strings.HasPrefix(key, "gsk_") {
		return "groq-byok"
	}
	return "gemini-byok"
}

func callByUserKey(ctx context.Context, key, systemPrompt, userPrompt string) (string, error) {
	if strings.HasPrefix(key, "sk-or-") {
		return callOpenAICompatExplain(ctx, openRouterEndpoint, key, openRouterFreeModel, systemPrompt, userPrompt)
	}
	if strings.HasPrefix(key, "gsk_") {
		return callOpenAICompatExplain(ctx, groqEndpoint, key, groqDefaultModel, systemPrompt, userPrompt)
	}
	return callGeminiExplain(ctx, key, geminiDefaultModel, systemPrompt, userPrompt)
}

func buildExplainUserPrompt(analysis string, circuitRaw, solverRaw json.RawMessage, question string) string {
	var b strings.Builder
	b.WriteString("Analysis mode: ")
	b.WriteString(analysis)
	b.WriteString("\n\n")
	if len(bytes.TrimSpace(circuitRaw)) > 0 {
		b.WriteString("Circuit data:\n")
		b.Write(circuitRaw)
		b.WriteString("\n\n")
	}
	b.WriteString("Exact solverOutput (DO NOT alter or recalculate any number):\n")
	b.Write(solverRaw)
	b.WriteString("\n")
	if question != "" {
		b.WriteString("\nStudent question: ")
		b.WriteString(question)
		b.WriteString("\n")
	}
	return b.String()
}

func callGeminiExplain(ctx context.Context, apiKey, model, systemPrompt, userPrompt string) (string, error) {
	url := fmt.Sprintf("https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent?key=%s", model, apiKey)
	payload := map[string]any{
		"system_instruction": map[string]any{
			"parts": []map[string]string{{"text": systemPrompt}},
		},
		"contents": []map[string]any{
			{"role": "user", "parts": []map[string]string{{"text": userPrompt}}},
		},
		"generationConfig": map[string]any{
			"temperature":      0.2,
			"responseMimeType": "application/json",
		},
	}
	reqBody, err := json.Marshal(payload)
	if err != nil {
		return "", err
	}
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(reqBody))
	if err != nil {
		return "", err
	}
	httpReq.Header.Set("Content-Type", "application/json")

	resp, err := http.DefaultClient.Do(httpReq)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	respBody, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return "", err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("gemini HTTP %d", resp.StatusCode)
	}
	var parsed struct {
		Candidates []struct {
			Content struct {
				Parts []struct {
					Text string `json:"text"`
				} `json:"parts"`
			} `json:"content"`
		} `json:"candidates"`
	}
	if err := json.Unmarshal(respBody, &parsed); err != nil {
		return "", err
	}
	if len(parsed.Candidates) == 0 || len(parsed.Candidates[0].Content.Parts) == 0 {
		return "", errors.New("empty gemini response")
	}
	return parsed.Candidates[0].Content.Parts[0].Text, nil
}

func callOpenAICompatExplain(ctx context.Context, endpoint, apiKey, model, systemPrompt, userPrompt string) (string, error) {
	payload := map[string]any{
		"model":       model,
		"temperature": 0.2,
		"messages": []map[string]string{
			{"role": "system", "content": systemPrompt},
			{"role": "user", "content": userPrompt},
		},
	}
	reqBody, err := json.Marshal(payload)
	if err != nil {
		return "", err
	}
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(reqBody))
	if err != nil {
		return "", err
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Authorization", "Bearer "+apiKey)
	httpReq.Header.Set("User-Agent", "ssvisionlab-engineering-kernel/1.0")

	resp, err := http.DefaultClient.Do(httpReq)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	respBody, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return "", err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("upstream HTTP %d", resp.StatusCode)
	}
	var parsed struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}
	if err := json.Unmarshal(respBody, &parsed); err != nil {
		return "", err
	}
	if len(parsed.Choices) == 0 {
		return "", errors.New("empty completion choices")
	}
	return parsed.Choices[0].Message.Content, nil
}

func parseLLMExplainJSON(raw string) (string, []string) {
	cleaned := strings.TrimSpace(raw)
	if strings.HasPrefix(cleaned, "```") {
		if idx := strings.Index(cleaned, "\n"); idx >= 0 {
			cleaned = cleaned[idx+1:]
		}
		if end := strings.LastIndex(cleaned, "```"); end >= 0 {
			cleaned = cleaned[:end]
		}
		cleaned = strings.TrimSpace(cleaned)
	}
	var parsed struct {
		Explanation  string   `json:"explanation"`
		KeyTakeaways []string `json:"keyTakeaways"`
	}
	if err := json.Unmarshal([]byte(cleaned), &parsed); err == nil && strings.TrimSpace(parsed.Explanation) != "" {
		return parsed.Explanation, parsed.KeyTakeaways
	}
	return strings.TrimSpace(raw), nil
}

func fmtAny(v any, unit string) string {
	switch x := v.(type) {
	case float64:
		if unit == "A" {
			abs := math.Abs(x)
			if abs >= 1 {
				return fmt.Sprintf("%.4f A", x)
			}
			if abs >= 1e-3 {
				return fmt.Sprintf("%.3f mA", x*1e3)
			}
			return fmt.Sprintf("%.2f µA", x*1e6)
		}
		if unit == "W" {
			abs := math.Abs(x)
			if abs >= 1 {
				return fmt.Sprintf("%.4f W", x)
			}
			if abs >= 1e-3 {
				return fmt.Sprintf("%.3f mW", x*1e3)
			}
			return fmt.Sprintf("%.2f µW", x*1e6)
		}
		if unit == "V" {
			return fmt.Sprintf("%.6g V", x)
		}
		if unit == "Ω" {
			return fmt.Sprintf("%.6g Ω", x)
		}
		return fmt.Sprintf("%.6g", x)
	case map[string]any:
		mag, _ := x["mag"].(float64)
		deg, _ := x["deg"].(float64)
		if unit != "" {
			return fmt.Sprintf("%.4f %s ∠ %.2f°", mag, unit, deg)
		}
		return fmt.Sprintf("%.4f ∠ %.2f°", mag, deg)
	default:
		return fmt.Sprintf("%v", v)
	}
}

func sortedKeys[V any](m map[string]V) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}

func asFloat(v any) (float64, bool) {
	if f, ok := v.(float64); ok {
		return f, true
	}
	if m, ok := v.(map[string]any); ok {
		if mag, ok := m["mag"].(float64); ok {
			return mag, true
		}
	}
	return 0, false
}

func buildDeterministicExplanation(analysis string, out fullSolverOutput, question string) (string, []string) {
	var b strings.Builder
	takeaways := []string{}

	if !out.Valid && out.Error != "" {
		return fmt.Sprintf("The solver could not complete this circuit: %s. Fix the reported topology issue (for example, add a ground reference node or break a shorted voltage loop) and re-run Solve.", out.Error),
			[]string{"Solver reported: " + out.Error}
	}

	switch analysis {
	case "diff":
		b.WriteString("(a) Governing Laws: Ohm's Law (V = I·R), Kirchhoff's Voltage Law (KVL), and Kirchhoff's Current Law (KCL) solved via Modified Nodal Analysis (MNA).\n\n")
		if out.Ideal != nil && out.Ideal.Valid {
			b.WriteString("(b) Ideal Pass (zero-ohm wires, zero internal resistance / ESR / DCR):\n")
			for _, n := range sortedKeys(out.Ideal.NodeVoltages) {
				b.WriteString(fmt.Sprintf("  • Node %s = %s\n", n, fmtAny(out.Ideal.NodeVoltages[n], "V")))
			}
			for _, id := range sortedKeys(out.Ideal.BranchCurrents) {
				p := out.Ideal.Powers[id]
				b.WriteString(fmt.Sprintf("  • %s: I = %s, P = %s\n", id, fmtAny(out.Ideal.BranchCurrents[id], "A"), fmtAny(p, "W")))
			}
			b.WriteString(fmt.Sprintf("  • KCL max residual = %.2e A\n\n", out.Ideal.KCLMaxResidualA))
			takeaways = append(takeaways, fmt.Sprintf("Ideal KCL residual: %.2e A", out.Ideal.KCLMaxResidualA))
		}
		if out.RealWorld != nil && out.RealWorld.Valid {
			b.WriteString("(c) Ideal vs Real-World Difference (including R_int, ESR, DCR, and AWG22 wire resistance):\n")
			var lossLines []string
			for _, id := range sortedKeys(out.RealWorld.Branches) {
				br := out.RealWorld.Branches[id]
				if strings.HasSuffix(id, "_RINT") {
					vdrop := fmtAny(br.VDrop, "V")
					if vf, ok := asFloat(br.VDrop); ok && math.Abs(vf) < 1 {
						vdrop = fmt.Sprintf("%.3f mV", math.Abs(vf)*1e3)
					}
					lossLines = append(lossLines, fmt.Sprintf("  • Internal source drop (%s): %s, P = %s", id, vdrop, fmtAny(br.PowerW, "W")))
				} else if strings.HasSuffix(id, "_ESR") {
					lossLines = append(lossLines, fmt.Sprintf("  • Capacitor ESR drop (%s): %s, P = %s", id, fmtAny(br.VDrop, "V"), fmtAny(br.PowerW, "W")))
				} else if strings.HasSuffix(id, "_DCR") {
					lossLines = append(lossLines, fmt.Sprintf("  • Inductor DCR drop (%s): %s, P = %s", id, fmtAny(br.VDrop, "V"), fmtAny(br.PowerW, "W")))
				} else if strings.HasPrefix(id, "W_") {
					if vf, ok := asFloat(br.VDrop); ok && math.Abs(vf) > 0 {
						lossLines = append(lossLines, fmt.Sprintf("  • AWG22 wire drop (%s): %.3f mV, P = %s", id, math.Abs(vf)*1e3, fmtAny(br.PowerW, "W")))
					}
				}
			}
			if out.Ideal != nil && out.Ideal.Valid {
				for _, id := range sortedKeys(out.Ideal.BranchCurrents) {
					rb, hasReal := out.RealWorld.BranchCurrents[id]
					if !hasReal {
						continue
					}
					b.WriteString(fmt.Sprintf("  • %s current: %s (ideal) vs %s (real-world)\n", id, fmtAny(out.Ideal.BranchCurrents[id], "A"), fmtAny(rb, "A")))
					if !strings.HasPrefix(id, "B") && !strings.HasPrefix(id, "V") {
						takeaways = append(takeaways, fmt.Sprintf("%s: %s ideal vs %s real-world", id, fmtAny(out.Ideal.BranchCurrents[id], "A"), fmtAny(rb, "A")))
					}
				}
			}
			for _, line := range lossLines {
				b.WriteString(line + "\n")
			}
			b.WriteString(fmt.Sprintf("  • Real-World KCL max residual = %.2e A\n", out.RealWorld.KCLMaxResidualA))
			for _, id := range sortedKeys(out.RealWorld.Powers) {
				p := math.Abs(out.RealWorld.Powers[id])
				if p > 0.25 {
					b.WriteString(fmt.Sprintf("  • Power warning: %s dissipates %s (> 0.25 W standard 1/4W resistor limit)\n", id, fmtAny(p, "W")))
					takeaways = append(takeaways, fmt.Sprintf("%s exceeds 1/4W rating (%s)", id, fmtAny(p, "W")))
				}
			}
			b.WriteString("\n")
		}
		b.WriteString("(d) Practical Hardware Tip: Keep standard 1/4W (250 mW) resistors under ~125 mW for safe thermal margin, and keep high-current wires short or thicker than 22 AWG to minimize IR drops.")

	case "thevenin":
		portStr := "A, B"
		if len(out.Port) == 2 {
			portStr = out.Port[0] + ", " + out.Port[1]
		}
		b.WriteString("(a) Governing Laws: Thevenin's Theorem, Norton's Theorem, and the Maximum Power Transfer (MPT) Theorem.\n\n")
		b.WriteString(fmt.Sprintf("(b) Step-by-Step Results at port (%s):\n", portStr))
		if len(out.Steps) > 0 {
			for _, s := range out.Steps {
				b.WriteString("  • " + s + "\n")
			}
		} else {
			b.WriteString(fmt.Sprintf("  • V_th = %s, Z_th = %s, I_N = %s\n", fmtAny(out.VTh, "V"), fmtAny(out.ZTh, "Ω"), fmtAny(out.INorton, "A")))
		}
		if out.PMaxW != nil {
			b.WriteString(fmt.Sprintf("\n(c) Maximum Power Transfer: Match your load to Z_load = %s to deliver P_max = %s.\n\n", fmtAny(out.ZLoadMPT, "Ω"), fmtAny(*out.PMaxW, "W")))
			takeaways = append(takeaways, fmt.Sprintf("V_th = %s, Z_th = %s, P_max = %s", fmtAny(out.VTh, "V"), fmtAny(out.ZTh, "Ω"), fmtAny(*out.PMaxW, "W")))
		} else {
			takeaways = append(takeaways, fmt.Sprintf("V_th = %s, Z_th = %s", fmtAny(out.VTh, "V"), fmtAny(out.ZTh, "Ω")))
		}
		b.WriteString("(d) Practical Hardware Tip: At MPT (Z_load = Z_th*), efficiency is 50%—great for RF/sensor signal transfer, whereas power supplies intentionally keep source impedance much lower than the load.")

	case "superposition":
		b.WriteString("(a) Governing Law: Superposition Theorem for linear circuits (each independent source acts alone while other independent voltage sources are shorted and current sources are opened).\n\n")
		b.WriteString("(b) Individual Source Contributions:\n")
		for _, c := range out.Contributions {
			var parts []string
			for _, n := range sortedKeys(c.NodeVoltages) {
				if n == "0" {
					continue
				}
				parts = append(parts, fmt.Sprintf("%s=%s", n, fmtAny(c.NodeVoltages[n], "V")))
			}
			b.WriteString(fmt.Sprintf("  • %s alone: %s\n", c.ActiveSource, strings.Join(parts, ", ")))
		}
		if out.Total != nil && out.Total.Valid {
			b.WriteString("\n(c) Combined Total Response:\n")
			for _, n := range sortedKeys(out.Total.NodeVoltages) {
				b.WriteString(fmt.Sprintf("  • Node %s = %s\n", n, fmtAny(out.Total.NodeVoltages[n], "V")))
			}
			takeaways = append(takeaways, fmt.Sprintf("%d independent source(s) superposed; KCL residual %.2e A", len(out.Contributions), out.Total.KCLMaxResidualA))
		}
		b.WriteString("\n(d) Practical Hardware Tip: Superposition applies directly to voltages and currents, NEVER to power (because P = I²R is nonlinear).")

	case "logic":
		b.WriteString("(a) Governing Law: Boolean Algebra and Combinational Logic Gate Evaluation.\n\n")
		b.WriteString("(b) Step-by-Step Gate Evaluation:\n")
		for _, s := range out.Steps {
			b.WriteString("  • " + s + "\n")
		}
		b.WriteString("\n(c) Final Node Logic States: ")
		var states []string
		for _, k := range sortedKeys(out.Values) {
			states = append(states, fmt.Sprintf("%s=%d", k, out.Values[k]))
		}
		b.WriteString(strings.Join(states, ", ") + "\n\n")
		takeaways = append(takeaways, "Logic states: "+strings.Join(states, ", "))
		b.WriteString("(d) Practical Hardware Tip: Always tie unused CMOS logic inputs to VCC or GND—never leave them floating, or switching noise can cause random outputs and wasted current.")

	default:
		if out.Mode == "AC" {
			b.WriteString(fmt.Sprintf("(a) Governing Laws: Complex Phasor Modified Nodal Analysis (MNA) at %.4g Hz using impedances Z_R = R, Z_L = j·2πfL, Z_C = 1/(j·2πfC).\n\n", out.FreqHz))
		} else {
			b.WriteString("(a) Governing Laws: Ohm's Law (V = I·R), KVL, and KCL solved via Modified Nodal Analysis (MNA).\n\n")
		}
		b.WriteString("(b) Node Voltages & Branch Results:\n")
		for _, n := range sortedKeys(out.NodeVoltages) {
			b.WriteString(fmt.Sprintf("  • Node %s = %s\n", n, fmtAny(out.NodeVoltages[n], "V")))
		}
		for _, id := range sortedKeys(out.BranchCurrents) {
			p := out.Powers[id]
			b.WriteString(fmt.Sprintf("  • %s: I = %s, P = %s\n", id, fmtAny(out.BranchCurrents[id], "A"), fmtAny(p, "W")))
		}
		b.WriteString(fmt.Sprintf("  • KCL max residual = %.2e A\n\n", out.KCLMaxResidualA))
		takeaways = append(takeaways, fmt.Sprintf("Mode: %s | KCL max residual: %.2e A", out.Mode, out.KCLMaxResidualA))
		b.WriteString("(d) Practical Hardware Tip: Verify that the real power dissipated in every resistor stays below its package rating (typically 0.25 W for axial carbon/metal-film parts).")
	}

	if question != "" {
		ql := strings.ToLower(question)
		b.WriteString("\n\nAnswer to your question (\"" + question + "\"): ")
		switch {
		case strings.Contains(ql, "why") && (strings.Contains(ql, "diff") || strings.Contains(ql, "drop") || strings.Contains(ql, "loss") || strings.Contains(ql, "real")):
			b.WriteString("Real-world currents are slightly lower than ideal because real batteries/sources have internal resistance (R_int), capacitors have ESR, inductors have DCR, and physical copper wires have resistance R = ρ·L/A that consumes a small voltage drop.")
		case strings.Contains(ql, "watt") || strings.Contains(ql, "power") || strings.Contains(ql, "heat") || strings.Contains(ql, "burn"):
			b.WriteString("Power equals V × I. Keep each standard 1/4W (250 mW) resistor well below 0.25 W (ideally ≤ 125 mW) to avoid overheating.")
		case strings.Contains(ql, "kcl"):
			b.WriteString("KCL says the sum of currents entering every node equals the sum leaving it. A tiny max residual (near 0 A or 1e-13 A floating-point noise) confirms the solution obeys conservation of charge.")
		case strings.Contains(ql, "ground") || strings.Contains(ql, "gnd"):
			b.WriteString("Ground (node 0) is the 0 V reference point that makes every node voltage uniquely defined. Every circuit needs at least one ground node for MNA to solve.")
		default:
			b.WriteString("All numbers above come directly from the deterministic MNA solver—try switching to Ideal vs Real-World Diff or Superposition to inspect each contribution separately.")
		}
	}

	return b.String(), takeaways
}
