package icimport

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"
)

const datasheetSystemPrompt = `You are an EDA engineer extracting a strict SSVISIONLAB Master IC Manifest JSON from a semiconductor datasheet PDF.
Return ONLY a single valid JSON object (no markdown fences) matching:
{
  "id": "lowercase_slug",
  "partNumber": "EXACT_PART",
  "displayName": "Readable Name",
  "category": "analog|digital|sequential|display|power",
  "description": "One-sentence summary",
  "visibility": "public_open",
  "schematic": {
    "shape": "ic_box|opamp_triangle|seven_segment|gate",
    "ports": [{ "name": "PIN", "direction": "in|out|inout", "side": "left|right|top|bottom", "order": 0, "physicalPin": 1 }]
  },
  "physical": {
    "package": "DIP-8|DIP-14|DIP-16|DIP-20|DIP-10-7SEG|TO-92|TO-220",
    "pinCount": 8,
    "pinMap": [{ "pin": 1, "portId": "PIN_OR_NC", "label": "Label", "role": "input|output|power|ground|nc" }]
  },
  "limits": { "vccMin": 3, "vccMax": 15, "maxPinCurrentMa": 25, "maxPowerMw": 500 },
  "internal": { "components": [], "wires": [] },
  "testbench": []
}
Use ONLY Level-0 componentId slugs: resistor, capacitor, inductor, diode, zener_diode, led, bjt_npn, bjt_pnp, mosfet_n, mosfet_p, spst_switch.`

// ExtractManifestFromDatasheetPDF calls the Gemini API using GEMINI_API_KEY to
// extract a validated ICManifest JSON directly from a datasheet PDF.
func ExtractManifestFromDatasheetPDF(ctx context.Context, pdfPath, partNumber, apiKey, model string) (*ICManifest, error) {
	if strings.TrimSpace(apiKey) == "" {
		return nil, fmt.Errorf("GEMINI_API_KEY is required for --datasheet extraction")
	}
	if strings.TrimSpace(model) == "" {
		model = "gemini-3.5-flash-lite"
	}
	pdfBytes, err := os.ReadFile(pdfPath)
	if err != nil {
		return nil, fmt.Errorf("read datasheet PDF: %w", err)
	}
	encoded := base64.StdEncoding.EncodeToString(pdfBytes)

	payload := map[string]any{
		"system_instruction": map[string]any{
			"parts": []map[string]string{{"text": datasheetSystemPrompt}},
		},
		"contents": []map[string]any{
			{
				"role": "user",
				"parts": []any{
					map[string]any{
						"inline_data": map[string]string{
							"mime_type": "application/pdf",
							"data":      encoded,
						},
					},
					map[string]string{
						"text": fmt.Sprintf("Extract the complete Master IC Manifest JSON for part number %s from this datasheet.", partNumber),
					},
				},
			},
		},
		"generationConfig": map[string]any{
			"temperature":      0.1,
			"responseMimeType": "application/json",
		},
	}

	reqBody, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}

	callCtx, cancel := context.WithTimeout(ctx, 45*time.Second)
	defer cancel()

	url := fmt.Sprintf("https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent?key=%s", model, apiKey)
	httpReq, err := http.NewRequestWithContext(callCtx, http.MethodPost, url, bytes.NewReader(reqBody))
	if err != nil {
		return nil, err
	}
	httpReq.Header.Set("Content-Type", "application/json")

	resp, err := http.DefaultClient.Do(httpReq)
	if err != nil {
		return nil, fmt.Errorf("gemini datasheet call failed: %w", err)
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("gemini API HTTP %d", resp.StatusCode)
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
		return nil, err
	}
	if len(parsed.Candidates) == 0 || len(parsed.Candidates[0].Content.Parts) == 0 {
		return nil, fmt.Errorf("gemini returned empty candidates")
	}

	raw := strings.TrimSpace(parsed.Candidates[0].Content.Parts[0].Text)
	raw = strings.TrimPrefix(raw, "```json")
	raw = strings.TrimPrefix(raw, "```")
	raw = strings.TrimSuffix(raw, "```")
	raw = strings.TrimSpace(raw)

	var manifest ICManifest
	if err := json.Unmarshal([]byte(raw), &manifest); err != nil {
		return nil, fmt.Errorf("decode extracted ICManifest JSON: %w", err)
	}
	return &manifest, nil
}
