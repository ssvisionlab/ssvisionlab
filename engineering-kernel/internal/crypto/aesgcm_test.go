package crypto

import (
	"bytes"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"reflect"
	"testing"
)

func TestAESGCMRoundTrip(t *testing.T) {
	rawKey := []byte("0123456789abcdef0123456789abcdef")
	keys := []string{
		string(rawKey),
		hex.EncodeToString(rawKey),
		base64.StdEncoding.EncodeToString(rawKey),
	}
	plaintext := []byte(`{"components":[{"id":"R1","type":"R","n1":"IN","n2":"OUT","value":1000}],"wires":[]}`)

	for i, k := range keys {
		c, err := NewCipher(k)
		if err != nil {
			t.Fatalf("case %d: NewCipher failed: %v", i, err)
		}
		enc, err := c.Encrypt(plaintext)
		if err != nil {
			t.Fatalf("case %d: Encrypt failed: %v", i, err)
		}
		if bytes.Equal(enc, plaintext) {
			t.Fatalf("case %d: ciphertext equals plaintext", i)
		}
		dec, err := c.Decrypt(enc)
		if err != nil {
			t.Fatalf("case %d: Decrypt failed: %v", i, err)
		}
		if !bytes.Equal(dec, plaintext) {
			t.Fatalf("case %d: decrypted mismatch: got %s", i, string(dec))
		}
		// Tampering must fail authentication.
		tampered := append([]byte(nil), enc...)
		tampered[len(tampered)-1] ^= 0xFF
		if _, err := c.Decrypt(tampered); err == nil {
			t.Fatalf("case %d: expected decrypt failure on tampered ciphertext", i)
		}
	}
}

func TestCompressThenEncryptRoundTripLegacyAndSize(t *testing.T) {
	c, err := NewCipher("0123456789abcdef0123456789abcdef")
	if err != nil {
		t.Fatal(err)
	}

	// Build a realistic multi-part IC netlist with paramOverrides and wires.
	comps := make([]map[string]any, 0, 24)
	wires := make([]map[string]any, 0, 24)
	for i := 0; i < 24; i++ {
		comps = append(comps, map[string]any{
			"id":             "R_" + string(rune('A'+(i%26))),
			"componentId":    "resistor",
			"x":              80 + (i%6)*80,
			"y":              100 + (i/6)*80,
			"paramOverrides": map[string]any{"resistance": 1000.0 + float64(i*100), "powerRatingW": 0.25},
		})
		wires = append(wires, map[string]any{
			"id":      "w_" + string(rune('A'+(i%26))),
			"from":    "R_A",
			"fromPin": "2",
			"to":      "R_B",
			"toPin":   "1",
			"points":  []map[string]int{{"x": 120, "y": 100}, {"x": 200, "y": 100}, {"x": 200, "y": 180}},
		})
	}
	rawObj := map[string]any{"components": comps, "wires": wires}
	rawJSON, err := json.Marshal(rawObj)
	if err != nil {
		t.Fatal(err)
	}

	var wantObj map[string]any
	if err := json.Unmarshal(rawJSON, &wantObj); err != nil {
		t.Fatal(err)
	}

	// 1. Compress-then-encrypt round-trip with deep-equal JSON fidelity.
	encComp, err := c.EncryptJSONCompressed(rawJSON)
	if err != nil {
		t.Fatalf("EncryptJSONCompressed failed: %v", err)
	}
	decComp, err := c.DecryptJSONAuto(encComp)
	if err != nil {
		t.Fatalf("DecryptJSONAuto(compressed) failed: %v", err)
	}
	var gotObj map[string]any
	if err := json.Unmarshal(decComp, &gotObj); err != nil {
		t.Fatalf("unmarshal decrypted JSON: %v", err)
	}
	if !reflect.DeepEqual(wantObj, gotObj) {
		t.Fatal("deep-equal JSON mismatch after Gzip -> AES-256-GCM -> Decrypt -> Gunzip")
	}

	// 2. Size check: compressed+encrypted must be significantly smaller than raw JSON.
	if len(encComp) >= len(rawJSON)/2 {
		t.Fatalf("expected significant compression (< 50%% of raw): compressed=%d raw=%d", len(encComp), len(rawJSON))
	}

	// 3. Backward compatibility: legacy uncompressed AES-256-GCM row still decrypts cleanly.
	encLegacy, err := c.Encrypt(rawJSON)
	if err != nil {
		t.Fatalf("legacy Encrypt failed: %v", err)
	}
	decLegacy, err := c.DecryptJSONAuto(encLegacy)
	if err != nil {
		t.Fatalf("DecryptJSONAuto(legacy) failed: %v", err)
	}
	var legacyObj map[string]any
	if err := json.Unmarshal(decLegacy, &legacyObj); err != nil {
		t.Fatalf("unmarshal legacy JSON: %v", err)
	}
	if !reflect.DeepEqual(wantObj, legacyObj) {
		t.Fatal("legacy uncompressed row mismatch after DecryptJSONAuto")
	}
}
