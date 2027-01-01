package api

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"ssvisionlab/engineering-kernel/internal/crypto"
	"ssvisionlab/engineering-kernel/internal/middleware"
)

func init() {
	gin.SetMode(gin.TestMode)
}

func TestDeviceIDMiddleware(t *testing.T) {
	r := gin.New()
	r.Use(middleware.DeviceID(false))
	r.GET("/ping", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"did": middleware.GetDeviceID(c)})
	})

	req := httptest.NewRequest(http.MethodGet, "/ping", nil)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", w.Code)
	}
	did := w.Header().Get(middleware.DeviceIDHeaderName)
	if did == "" {
		t.Fatal("expected X-Device-Id response header")
	}
	setCookie := w.Header().Get("Set-Cookie")
	if !strings.Contains(setCookie, "ssv_did="+did) || !strings.Contains(setCookie, "HttpOnly") {
		t.Fatalf("expected HttpOnly ssv_did cookie, got %q", setCookie)
	}
}

func TestQuotaStoreAndMerge(t *testing.T) {
	ctx := context.Background()
	store := NewQuotaStore(nil, MaxDailyFreePrompts)

	anonIDs := BuildQuotaIdentifiers("", "device-12345678", "203.0.113.10")
	for i := 0; i < MaxDailyFreePrompts; i++ {
		ok, st, err := store.Consume(ctx, anonIDs)
		if err != nil || !ok {
			t.Fatalf("consume %d failed: ok=%v err=%v", i, ok, err)
		}
		if st.RemainingQuota != MaxDailyFreePrompts-1-i {
			t.Fatalf("consume %d: expected rem %d, got %d", i, MaxDailyFreePrompts-1-i, st.RemainingQuota)
		}
	}

	// 6th call must be rejected.
	ok, st, err := store.Consume(ctx, anonIDs)
	if err != nil || ok || st.RemainingQuota != 0 {
		t.Fatalf("expected exhaustion on 6th call: ok=%v rem=%d err=%v", ok, st.RemainingQuota, err)
	}

	// Merging anonymous device into a brand new Google user must preserve used=5.
	merged, err := store.MergeDeviceIntoUser(ctx, "device-12345678", "google-user-42")
	if err != nil {
		t.Fatalf("merge failed: %v", err)
	}
	if merged.Used != 5 || merged.RemainingQuota != 0 {
		t.Fatalf("expected merged used=5 rem=0, got used=%d rem=%d", merged.Used, merged.RemainingQuota)
	}
}

func TestExplainEndpointQuota429AndBYOK(t *testing.T) {
	r := gin.New()
	r.Use(middleware.DeviceID(false))
	qStore := NewQuotaStore(nil, 1)
	cache := newExplainCache(t.TempDir())
	r.POST("/api/explain", explainCircuitHandler(nil, cache, qStore))

	solverOut := `{"valid":true,"mode":"DC","freq_hz":0,"nodeVoltages":{"0":0,"N001":9},"steps":["1. Ohm law"]}`
	body := `{"analysis":"mna","solverOutput":` + solverOut + `}`

	// First request consumes 1/1 free quota -> 200 OK
	req1 := httptest.NewRequest(http.MethodPost, "/api/explain", strings.NewReader(body))
	req1.Header.Set("Content-Type", "application/json")
	req1.Header.Set("X-Device-Id", "dev-abc-123456")
	w1 := httptest.NewRecorder()
	r.ServeHTTP(w1, req1)
	if w1.Code != http.StatusOK {
		t.Fatalf("first explain expected 200, got %d: %s", w1.Code, w1.Body.String())
	}

	// Second request (different question to avoid cache hit) exceeds quota -> 429 with steps[]
	body2 := `{"analysis":"mna","question":"why 9V?","solverOutput":` + solverOut + `}`
	req2 := httptest.NewRequest(http.MethodPost, "/api/explain", strings.NewReader(body2))
	req2.Header.Set("Content-Type", "application/json")
	req2.Header.Set("X-Device-Id", "dev-abc-123456")
	w2 := httptest.NewRecorder()
	r.ServeHTTP(w2, req2)
	if w2.Code != http.StatusTooManyRequests {
		t.Fatalf("second explain expected 429, got %d: %s", w2.Code, w2.Body.String())
	}
	var resp2 explainCircuitResponse
	if err := json.Unmarshal(w2.Body.Bytes(), &resp2); err != nil {
		t.Fatalf("decode 429 response: %v", err)
	}
	if len(resp2.Steps) == 0 || !resp2.RateLimited {
		t.Fatalf("expected deterministic steps and rateLimited=true on 429: %+v", resp2)
	}

	// Third request with X-User-Api-Key bypasses quota (won't return 429)
	req3 := httptest.NewRequest(http.MethodPost, "/api/explain", strings.NewReader(body2))
	req3.Header.Set("Content-Type", "application/json")
	req3.Header.Set("X-Device-Id", "dev-abc-123456")
	req3.Header.Set("X-User-Api-Key", "invalid-byok-key-for-test")
	w3 := httptest.NewRecorder()
	r.ServeHTTP(w3, req3)
	if w3.Code == http.StatusTooManyRequests {
		t.Fatalf("BYOK request must bypass 429 limit, got %d", w3.Code)
	}
}

func TestCustomICLockedIPProtection(t *testing.T) {
	cipher, err := crypto.NewDevFallbackCipher("test")
	if err != nil {
		t.Fatal(err)
	}
	store := NewCustomICStore(nil, cipher)

	r := gin.New()
	r.Use(func(c *gin.Context) {
		if uid := c.GetHeader("X-Test-UID"); uid != "" {
			c.Set("firebaseUID", uid)
		}
		c.Next()
	})
	registerCustomICRoutes(r, store, NewComponentDefinitionStore(nil), nil)

	pubBody := `{
		"displayName": "Secret Divider",
		"category": "analog",
		"description": "Locked divider",
		"visibility": "public_locked",
		"ports": [{"name":"IN","direction":"in","side":"left","order":0},{"name":"OUT","direction":"out","side":"right","order":0}],
		"internal": {"components":[{"id":"R1","type":"R","n1":"IN","n2":"OUT","value":1000}],"wires":[]}
	}`
	reqPub := httptest.NewRequest(http.MethodPost, "/api/custom-ics/publish", strings.NewReader(pubBody))
	reqPub.Header.Set("Content-Type", "application/json")
	reqPub.Header.Set("X-Test-UID", "owner-1")
	wPub := httptest.NewRecorder()
	r.ServeHTTP(wPub, reqPub)
	if wPub.Code != http.StatusCreated {
		t.Fatalf("publish expected 201, got %d: %s", wPub.Code, wPub.Body.String())
	}
	var pubResp struct {
		ID string `json:"id"`
	}
	_ = json.Unmarshal(wPub.Body.Bytes(), &pubResp)

	// List must NEVER contain "internal".
	reqList := httptest.NewRequest(http.MethodGet, "/api/custom-ics?scope=public", nil)
	wList := httptest.NewRecorder()
	r.ServeHTTP(wList, reqList)
	if wList.Code != http.StatusOK {
		t.Fatalf("list expected 200, got %d", wList.Code)
	}
	if strings.Contains(wList.Body.String(), `"internal"`) {
		t.Fatalf("list response leaked internal netlist: %s", wList.Body.String())
	}

	// Non-owner requesting internals/fork must get 403.
	reqInt := httptest.NewRequest(http.MethodGet, "/api/custom-ics/"+pubResp.ID+"/internals", nil)
	reqInt.Header.Set("X-Test-UID", "stranger-2")
	wInt := httptest.NewRecorder()
	r.ServeHTTP(wInt, reqInt)
	if wInt.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for non-owner internals, got %d", wInt.Code)
	}

	reqFork := httptest.NewRequest(http.MethodPost, "/api/custom-ics/"+pubResp.ID+"/fork", nil)
	reqFork.Header.Set("X-Test-UID", "stranger-2")
	wFork := httptest.NewRecorder()
	r.ServeHTTP(wFork, reqFork)
	if wFork.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for non-owner fork, got %d", wFork.Code)
	}

	// Owner requesting internals must get 200 and include authorName.
	reqOwner := httptest.NewRequest(http.MethodGet, "/api/custom-ics/"+pubResp.ID+"/internals", nil)
	reqOwner.Header.Set("X-Test-UID", "owner-1")
	wOwner := httptest.NewRecorder()
	r.ServeHTTP(wOwner, reqOwner)
	if wOwner.Code != http.StatusOK {
		t.Fatalf("expected 200 for owner internals, got %d: %s", wOwner.Code, wOwner.Body.String())
	}
	if !strings.Contains(wOwner.Body.String(), `"authorName"`) {
		t.Fatalf("expected authorName in internals response, got: %s", wOwner.Body.String())
	}
}

func TestStripLockedICInternals(t *testing.T) {
	raw := []byte(`{
		"valid": true,
		"nodeVoltages": {"0": 0, "N001": 10, "U1__mid": 5},
		"branchCurrents": {"R_ext": 0.001, "U1__R1": 0.001},
		"branches": {"R_ext": {"i": 0.001}, "U1__R1": {"i": 0.001}},
		"powers": {"R_ext": 0.01, "U1__R1": 0.005},
		"steps": ["1. Node V(N001) = 10V", "2. Internal U1__R1 = 1k"]
	}`)
	filtered, err := StripLockedICInternals(raw, []string{"U1__"})
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(filtered, []byte("U1__")) {
		t.Fatalf("locked IC internal identifiers leaked: %s", string(filtered))
	}
	if !bytes.Contains(filtered, []byte("R_ext")) || !bytes.Contains(filtered, []byte("N001")) {
		t.Fatalf("external circuit nodes/branches were stripped unexpectedly: %s", string(filtered))
	}
}

func TestIPRateLimitMiddleware(t *testing.T) {
	r := gin.New()
	r.GET("/list", middleware.IPRateLimit(2, time.Minute), func(c *gin.Context) {
		c.Status(http.StatusOK)
	})
	for i := 0; i < 2; i++ {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/list", nil))
		if w.Code != http.StatusOK {
			t.Fatalf("req %d expected 200, got %d", i, w.Code)
		}
	}
	w3 := httptest.NewRecorder()
	r.ServeHTTP(w3, httptest.NewRequest(http.MethodGet, "/list", nil))
	if w3.Code != http.StatusTooManyRequests {
		t.Fatalf("req 3 expected 429, got %d", w3.Code)
	}
}

func TestCatalogEndpointAndETag304(t *testing.T) {
	r := gin.New()
	defStore := NewComponentDefinitionStore(nil)
	registerCatalogRoute(r, nil, defStore, nil)

	req1 := httptest.NewRequest(http.MethodGet, "/api/catalog", nil)
	w1 := httptest.NewRecorder()
	r.ServeHTTP(w1, req1)
	if w1.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", w1.Code, w1.Body.String())
	}
	etag := w1.Header().Get("ETag")
	if etag == "" {
		t.Fatal("expected ETag header on /api/catalog")
	}
	if strings.Contains(w1.Body.String(), `"internal"`) {
		t.Fatalf("/api/catalog leaked internal subcircuit data")
	}

	var resp CatalogResponse
	if err := json.Unmarshal(w1.Body.Bytes(), &resp); err != nil {
		t.Fatalf("decode catalog: %v", err)
	}
	if len(resp.CatalogVersion) != 64 {
		t.Fatalf("expected sha256 catalogVersion, got %q", resp.CatalogVersion)
	}
	if len(resp.Primitives) == 0 {
		t.Fatal("expected non-empty primitives")
	}
	required := map[string]bool{
		"D Latch": true, "JK Latch": true, "MS D Flip-Flop": true,
		"MS JK Flip-Flop": true, "4-Bit Register": true, "8-Bit Register": true,
		"Shift Register": true, "Universal Shift Register": true,
		"Binary Counter": true, "BCD Counter": true, "555 Timer": true,
	}
	for _, ic := range resp.OfficialICs {
		delete(required, ic.DisplayName)
		if shape, ok := ic.Schematic["shape"].(string); ok && shape == "gate" {
			if ic.RenderType != "symbol" {
				t.Fatalf("expected renderType=symbol for single gate %s, got %s", ic.DisplayName, ic.RenderType)
			}
		} else if ic.RenderType != "ic_box" {
			t.Fatalf("expected renderType=ic_box for %s, got %s", ic.DisplayName, ic.RenderType)
		}
	}
	if len(required) > 0 {
		t.Fatalf("missing required official ICs: %v", required)
	}

	// Repeat load with matching If-None-Match must return 304 Not Modified.
	req2 := httptest.NewRequest(http.MethodGet, "/api/catalog", nil)
	req2.Header.Set("If-None-Match", etag)
	w2 := httptest.NewRecorder()
	r.ServeHTTP(w2, req2)
	if w2.Code != http.StatusNotModified {
		t.Fatalf("expected 304 Not Modified, got %d", w2.Code)
	}
}

func TestCatalogInternalsEndpointAndLocked403(t *testing.T) {
	cipher, err := crypto.NewDevFallbackCipher("catalog-test")
	if err != nil {
		t.Fatal(err)
	}
	store := NewCustomICStore(nil, cipher)
	ctx := context.Background()

	openIC, err := store.PublishIC(ctx, OfficialCatalogAuthorID, "SSVISIONLAB Official", PublishCustomICRequest{
		DisplayName: "CMOS NOT",
		Category:    "digital",
		Visibility:  "public_open",
		Ports:       []CustomICPort{{Name: "A", Direction: "in", Side: "left", Order: 0}, {Name: "Y", Direction: "out", Side: "right", Order: 0}},
		Internal:    CustomICInternal{Components: json.RawMessage(`[{"id":"MP1","definitionId":"mosfet_p"}]`), Wires: json.RawMessage(`[]`)},
	})
	if err != nil {
		t.Fatalf("publish open official IC: %v", err)
	}
	lockedIC, err := store.PublishIC(ctx, OfficialCatalogAuthorID, "SSVISIONLAB Official", PublishCustomICRequest{
		DisplayName: "Protected Core",
		Category:    "digital",
		Visibility:  "public_locked",
		Ports:       []CustomICPort{{Name: "A", Direction: "in", Side: "left", Order: 0}},
		Internal:    CustomICInternal{Components: json.RawMessage(`[{"id":"MP1","definitionId":"mosfet_p"}]`), Wires: json.RawMessage(`[]`)},
	})
	if err != nil {
		t.Fatalf("publish locked official IC: %v", err)
	}

	r := gin.New()
	defStore := NewComponentDefinitionStore(nil)
	registerCatalogRoute(r, store, defStore, nil)

	// Open official IC by slug ("cmos_not") returns 200 with authorName + internal.
	wSlug := httptest.NewRecorder()
	r.ServeHTTP(wSlug, httptest.NewRequest(http.MethodGet, "/api/catalog/cmos_not/internals", nil))
	if wSlug.Code != http.StatusOK {
		t.Fatalf("expected 200 for /api/catalog/cmos_not/internals, got %d: %s", wSlug.Code, wSlug.Body.String())
	}
	if !strings.Contains(wSlug.Body.String(), `"authorName"`) || !strings.Contains(wSlug.Body.String(), openIC.ID) {
		t.Fatalf("unexpected internals payload: %s", wSlug.Body.String())
	}

	// Locked official IC returns 403 Forbidden to non-owner.
	wLocked := httptest.NewRecorder()
	r.ServeHTTP(wLocked, httptest.NewRequest(http.MethodGet, "/api/catalog/"+lockedIC.ID+"/internals", nil))
	if wLocked.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for locked official IC internals, got %d", wLocked.Code)
	}
}

func TestNestedCMOSNORSlugAndPortHydration(t *testing.T) {
	cipher, err := crypto.NewDevFallbackCipher("nested-test")
	if err != nil {
		t.Fatal(err)
	}
	store := NewCustomICStore(nil, cipher)
	defStore := NewComponentDefinitionStore(nil)
	ctx := context.Background()

	_, err = store.PublishIC(ctx, OfficialCatalogAuthorID, "SSVISIONLAB Official", PublishCustomICRequest{
		DisplayName: "CMOS NOR",
		Category:    "digital",
		Visibility:  "public_open",
		Ports: []CustomICPort{
			{Name: "A", Direction: "in", Side: "left", Order: 0},
			{Name: "B", Direction: "in", Side: "left", Order: 1},
			{Name: "Y", Direction: "out", Side: "right", Order: 0},
		},
		Internal: CustomICInternal{
			Components: json.RawMessage(`[{"id":"MN1","definitionId":"mosfet_n"}]`),
			Wires:      json.RawMessage(`[]`),
		},
	})
	if err != nil {
		t.Fatal(err)
	}

	_, err = store.PublishIC(ctx, OfficialCatalogAuthorID, "SSVISIONLAB Official", PublishCustomICRequest{
		DisplayName: "SR Latch (NOR)",
		Category:    "sequential",
		Visibility:  "public_open",
		Ports: []CustomICPort{
			{Name: "S", Direction: "in", Side: "left", Order: 0},
			{Name: "R", Direction: "in", Side: "left", Order: 1},
			{Name: "Q", Direction: "out", Side: "right", Order: 0},
			{Name: "Q_bar", Direction: "out", Side: "right", Order: 1},
		},
		Internal: CustomICInternal{
			Components: json.RawMessage(`[{"id":"U1","type":"custom_ic","definitionId":"custom_ic","icId":"cmos_nor"}]`),
			Wires:      json.RawMessage(`[]`),
		},
	})
	if err != nil {
		t.Fatal(err)
	}

	r := gin.New()
	registerCatalogRoute(r, store, defStore, nil)
	registerCustomICRoutes(r, store, defStore, nil)

	// 1. CMOS NOR resolves via underscore slug, hyphen slug, AND display name on both endpoints.
	for _, path := range []string{
		"/api/catalog/cmos_nor/internals",
		"/api/catalog/cmos-nor/internals",
		"/api/custom-ics/cmos_nor/internals",
		"/api/custom-ics/cmos-nor/internals",
		"/api/catalog/CMOS%20NOR/internals",
	} {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
		if w.Code != http.StatusOK {
			t.Fatalf("%s expected 200, got %d: %s", path, w.Code, w.Body.String())
		}
		if !strings.Contains(w.Body.String(), `"ports"`) {
			t.Fatalf("%s expected hydrated ports in response: %s", path, w.Body.String())
		}
	}

	// 2. SR Latch (NOR) response hydrates nested CMOS NOR ports[] automatically.
	wLatch := httptest.NewRecorder()
	r.ServeHTTP(wLatch, httptest.NewRequest(http.MethodGet, "/api/catalog/sr_latch_nor/internals", nil))
	if wLatch.Code != http.StatusOK {
		t.Fatalf("sr_latch_nor expected 200, got %d: %s", wLatch.Code, wLatch.Body.String())
	}
	if !strings.Contains(wLatch.Body.String(), `"side":"left"`) || !strings.Contains(wLatch.Body.String(), `"side":"right"`) {
		t.Fatalf("expected nested cmos_nor ports (left/right) hydrated inside SR Latch: %s", wLatch.Body.String())
	}
}

func TestLM741AliasesAndSevenSegmentCatalog(t *testing.T) {
	cipher, err := crypto.NewDevFallbackCipher("lm741-7seg-test")
	if err != nil {
		t.Fatal(err)
	}
	store := NewCustomICStore(nil, cipher)
	defStore := NewComponentDefinitionStore(nil)
	ctx := context.Background()

	_, err = store.PublishIC(ctx, OfficialCatalogAuthorID, "SSVISIONLAB Official", PublishCustomICRequest{
		DisplayName: "LM741 Op-Amp",
		Category:    "analog",
		Visibility:  "public_open",
		Ports: []CustomICPort{
			{Name: "IN+", Direction: "in", Side: "left", Order: 0},
			{Name: "IN-", Direction: "in", Side: "left", Order: 1},
			{Name: "V+", Direction: "in", Side: "top", Order: 0},
			{Name: "V-", Direction: "in", Side: "bottom", Order: 0},
			{Name: "OUT", Direction: "out", Side: "right", Order: 0},
		},
		Internal: CustomICInternal{
			Components: json.RawMessage(`[{"id":"Q1","definitionId":"bjt_npn"}]`),
			Wires:      json.RawMessage(`[]`),
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"7-Segment Display (CC)", "7-Segment Display (CA)"} {
		_, err = store.PublishIC(ctx, OfficialCatalogAuthorID, "SSVISIONLAB Official", PublishCustomICRequest{
			DisplayName: name,
			Category:    "display",
			Visibility:  "public_open",
			Ports:       []CustomICPort{{Name: "a", Direction: "in", Side: "left", Order: 0}, {Name: "COM", Direction: "inout", Side: "bottom", Order: 0}},
			Internal:    CustomICInternal{Components: json.RawMessage(`[{"id":"LED_A","definitionId":"led"}]`), Wires: json.RawMessage(`[]`)},
		})
		if err != nil {
			t.Fatal(err)
		}
	}

	r := gin.New()
	registerCatalogRoute(r, store, defStore, nil)

	for _, slug := range []string{"lm741", "opamp", "lm741_opamp", "seven_segment_cc", "seven_segment_ca"} {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/catalog/"+slug+"/internals", nil))
		if w.Code != http.StatusOK {
			t.Fatalf("/api/catalog/%s/internals expected 200, got %d: %s", slug, w.Code, w.Body.String())
		}
	}
}

func TestCatalogSeparatesSingleGatesFrom74HCDIP14(t *testing.T) {
	r := gin.New()
	registerCatalogRoute(r, nil, NewComponentDefinitionStore(nil), nil)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/catalog", nil))
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", w.Code)
	}
	var resp CatalogResponse
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatal(err)
	}

	byID := make(map[string]CatalogOfficialIC, len(resp.OfficialICs))
	for _, ic := range resp.OfficialICs {
		byID[ic.ID] = ic
	}

	// 1. All single gate primitives must have schematic.shape="gate", clean ports, NO DIP-14, NO 7408 (1/4).
	for _, gid := range []string{"cmos_not", "cmos_nand", "cmos_nor", "and_gate", "or_gate", "nand_gate", "nor_gate", "xor_gate", "xnor_gate", "not_gate", "buffer_gate"} {
		ic, ok := byID[gid]
		if !ok {
			t.Fatalf("missing single gate %q in /api/catalog", gid)
		}
		if ic.Schematic["shape"] != "gate" {
			t.Fatalf("%s: expected schematic.shape=gate, got %+v", gid, ic.Schematic)
		}
		if ic.Physical != nil {
			t.Fatalf("%s: single gate must NOT have physical DIP-14 wrapper, got %+v", gid, ic.Physical)
		}
		if strings.Contains(ic.DisplayName, "7408") || strings.Contains(ic.DisplayName, "7400") || strings.Contains(ic.DisplayName, "1/4") {
			t.Fatalf("%s: unexpected 74xx tag in %q", gid, ic.DisplayName)
		}
		if strings.HasPrefix(gid, "cmos_") && !ic.HiddenInPalette {
			t.Fatalf("%s: expected hiddenInPalette=true for internal CMOS building block", gid)
		}
	}

	// Verify common single-gate slug aliases resolve correctly and contain no "CMOS " prefix.
	aliasChecks := map[string]string{
		"nand":      "NAND Gate",
		"cmos_nand": "NAND Gate",
		"nor":       "NOR Gate",
		"cmos_nor":  "NOR Gate",
		"not":       "NOT Gate",
		"cmos_not":  "NOT Gate",
		"and":       "AND Gate",
		"or":        "OR Gate",
		"xor":         "XOR Gate",
		"xnor":        "XNOR Gate",
		"buffer":          "Buffer Gate",
		"buffer_gate":     "Buffer Gate",
		"tristate":        "Tri-State Buffer",
		"tristate_buffer": "Tri-State Buffer",
	}
	for slug, wantName := range aliasChecks {
		got := officialICDisplayNameBySlug(slug)
		if got != wantName {
			t.Fatalf("alias %q resolved to %q, want %q", slug, got, wantName)
		}
		if strings.Contains(got, "CMOS ") {
			t.Fatalf("alias %q still contains CMOS prefix: %q", slug, got)
		}
	}
	for _, gid := range []string{"cmos_not", "cmos_nand", "cmos_nor", "and_gate", "or_gate", "xor_gate", "xnor_gate"} {
		ic := byID[gid]
		if strings.Contains(ic.DisplayName, "CMOS ") {
			t.Fatalf("%s displayName must not contain CMOS prefix, got %q", gid, ic.DisplayName)
		}
		if pn, ok := ic.DefaultParams["partNumber"].(string); ok && pn != "" {
			t.Fatalf("%s partNumber must be empty, got %q", gid, pn)
		}
	}

	// 2. All 6 full 74HC DIP-14 packages must have physical.package="DIP-14" and 14 pins.
	for _, pid := range []string{"sn74hc08", "sn74hc00", "sn74hc02", "sn74hc04", "sn74hc32", "sn74hc86"} {
		ic, ok := byID[pid]
		if !ok {
			t.Fatalf("missing 74HC package %q in /api/catalog", pid)
		}
		if ic.Physical["package"] != "DIP-14" {
			t.Fatalf("%s: expected physical.package=DIP-14, got %+v", pid, ic.Physical)
		}
		if len(ic.Ports) != 14 {
			t.Fatalf("%s: expected 14 DIP-14 pins, got %d", pid, len(ic.Ports))
		}
		if ic.Category != "logic_ic" {
			t.Fatalf("%s: expected category=logic_ic, got %q", pid, ic.Category)
		}
		if ic.Schematic["shape"] != "ic_box" {
			t.Fatalf("%s: expected schematic.shape=ic_box, got %+v", pid, ic.Schematic)
		}
	}
	// Verify exact SN74HC02 pinout: 1:1Y, 2:1A, 3:1B, 7:GND, 14:VCC
	hc02 := byID["sn74hc02"]
	if hc02.Ports[0].Name != "1Y" || hc02.Ports[1].Name != "1A" || hc02.Ports[2].Name != "1B" {
		t.Fatalf("sn74hc02 pins 1-3 expected 1Y/1A/1B, got %s/%s/%s", hc02.Ports[0].Name, hc02.Ports[1].Name, hc02.Ports[2].Name)
	}
}

func TestComponentDefinitionMergeAndValidate(t *testing.T) {
	ds := NewComponentDefinitionStore(nil)

	// Merges default powerRatingW=0.25 with override resistance=4700
	eff, err := ds.MergeAndValidate("resistor", map[string]any{"resistance": 4700.0})
	if err != nil {
		t.Fatalf("expected valid merge, got %v", err)
	}
	if eff["resistance"] != 4700.0 || eff["powerRatingW"] != 0.25 {
		t.Fatalf("unexpected effective params: %+v", eff)
	}

	// Rejects out-of-range wiper > 1.0
	if _, err := ds.MergeAndValidate("potentiometer", map[string]any{"wiper": 1.5}); err == nil {
		t.Fatal("expected bounds error for potentiometer wiper=1.5")
	}

	// Rejects wrong type
	if _, err := ds.MergeAndValidate("resistor", map[string]any{"resistance": "not-a-number"}); err == nil {
		t.Fatal("expected type error for string resistance")
	}

	// Rejects unknown componentId
	if _, err := ds.MergeAndValidate("nonexistent_part", nil); err == nil {
		t.Fatal("expected error for unknown componentId")
	}
}

func TestGzipResponseMiddleware(t *testing.T) {
	r := gin.New()
	r.Use(middleware.GzipResponse())
	r.GET("/big", func(c *gin.Context) {
		c.Data(http.StatusOK, "application/json", []byte(`{"data":"`+strings.Repeat("ssvisionlab-", 200)+`"}`))
	})
	r.GET("/tiny", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"ok": true})
	})

	// Large response with Accept-Encoding: gzip must be compressed.
	reqBig := httptest.NewRequest(http.MethodGet, "/big", nil)
	reqBig.Header.Set("Accept-Encoding", "gzip")
	wBig := httptest.NewRecorder()
	r.ServeHTTP(wBig, reqBig)
	if wBig.Header().Get("Vary") != "Accept-Encoding" {
		t.Fatalf("expected Vary: Accept-Encoding, got %q", wBig.Header().Get("Vary"))
	}
	if wBig.Header().Get("Content-Encoding") != "gzip" {
		t.Fatalf("expected gzip Content-Encoding on big response, got %q", wBig.Header().Get("Content-Encoding"))
	}
	gr, err := gzip.NewReader(bytes.NewReader(wBig.Body.Bytes()))
	if err != nil {
		t.Fatalf("gzip reader failed: %v", err)
	}
	decoded, err := io.ReadAll(gr)
	_ = gr.Close()
	if err != nil || !strings.Contains(string(decoded), "ssvisionlab-") {
		t.Fatalf("decompressed payload mismatch: err=%v len=%d", err, len(decoded))
	}

	// Tiny response (< 1 KB) must NOT be compressed.
	reqTiny := httptest.NewRequest(http.MethodGet, "/tiny", nil)
	reqTiny.Header.Set("Accept-Encoding", "gzip")
	wTiny := httptest.NewRecorder()
	r.ServeHTTP(wTiny, reqTiny)
	if wTiny.Header().Get("Content-Encoding") != "" {
		t.Fatalf("expected tiny response to skip gzip, got %q", wTiny.Header().Get("Content-Encoding"))
	}
	if wTiny.Header().Get("Vary") != "Accept-Encoding" {
		t.Fatalf("expected Vary: Accept-Encoding on tiny response, got %q", wTiny.Header().Get("Vary"))
	}
}

func TestValidateSolverComplexity(t *testing.T) {
	// Normal circuit passes
	okBody := []byte(`{"analysis":{"mode":"transient","sampleCount":2000},"netlist":{"components":[{"id":"R1"}],"wires":[]}}`)
	if err := ValidateSolverComplexity(okBody); err != nil {
		t.Fatalf("expected valid circuit to pass, got %v", err)
	}
	// sampleCount > 2000 rejected
	badSamples := []byte(`{"analysis":{"mode":"transient","sampleCount":2001},"netlist":{"components":[{"id":"R1"}]}}`)
	if err := ValidateSolverComplexity(badSamples); err == nil {
		t.Fatal("expected error for sampleCount > 2000")
	}
	// components > 500 rejected
	manyComps := `{"netlist":{"components":[` + strings.TrimSuffix(strings.Repeat(`{},`, 501), ",") + `]}}`
	if err := ValidateSolverComplexity([]byte(manyComps)); err == nil {
		t.Fatal("expected error for components > 500")
	}
}
