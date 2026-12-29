package api

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

const explainCircuitTimeout = 15 * time.Second
const maxExplainCircuitBodyBytes = 4 << 20 // 4 MiB

const explainCircuitSystemPrompt = `Explain ONLY the exact numbers in solverOutput in simple student-friendly English. Cover (a) which law/theorem applies (KVL, KCL, Thevenin, Norton, MPT, Superposition, AC RLC resonance, or Boolean logic), (b) step-by-step substitution using the exact given numbers, (c) Ideal vs Real-World difference (R_int, ESR, DCR, wire drops, 1/4W wattage limits) if present, and (d) one practical hardware tip. Never recalculate or invent numbers.

Respond with a single valid JSON object (no markdown fences) matching:
{
  "explanation": "Plain-English student-friendly explanation covering (a)-(d).",
  "keyTakeaways": ["Short takeaway 1", "Short takeaway 2", "Short takeaway 3"]
}`

type explainCircuitRequest struct {
	Analysis        string          `json:"analysis"`
	Project         json.RawMessage `json:"project"`
	SolverOutput    json.RawMessage `json:"solverOutput"`
	StudentQuestion string          `json:"studentQuestion"`
}

type explainCircuitResponse struct {
	Explanation  string   `json:"explanation"`
	Provider     string   `json:"provider"`
	KeyTakeaways []string `json:"keyTakeaways"`
}

type llmParsedContent struct {
	Explanation  string   `json:"explanation"`
	KeyTakeaways []string `json:"keyTakeaways"`
}

func registerExplainCircuitRoute(router *gin.Engine, log *slog.Logger) {
	router.POST("/api/explain-circuit", explainCircuitHandler(log))
}

func explainCircuitHandler(log *slog.Logger) gin.HandlerFunc {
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

		geminiKey := strings.TrimSpace(os.Getenv("GEMINI_API_KEY"))
		groqKey := strings.TrimSpace(os.Getenv("GROQ_API_KEY"))
		if geminiKey == "" && groqKey == "" {
			c.JSON(http.StatusServiceUnavailable, gin.H{"error": "AI tutor API key not configured"})
			return
		}

		userPrompt := buildExplainUserPrompt(req)
		ctx, cancel := context.WithTimeout(c.Request.Context(), explainCircuitTimeout)
		defer cancel()

		var rawText string
		var provider string
		var callErr error

		if geminiKey != "" {
			model := strings.TrimSpace(os.Getenv("LLM_MODEL"))
			if model == "" {
				model = "gemini-2.5-flash"
			}
			provider = "gemini"
			rawText, callErr = callGeminiAPI(ctx, geminiKey, model, explainCircuitSystemPrompt, userPrompt)
		} else {
			model := strings.TrimSpace(os.Getenv("GROQ_MODEL"))
			if model == "" {
				model = strings.TrimSpace(os.Getenv("LLM_MODEL"))
			}
			if model == "" {
				model = "llama-3.3-70b-versatile"
			}
			provider = "groq"
			rawText, callErr = callGroqAPI(ctx, groqKey, model, explainCircuitSystemPrompt, userPrompt)
		}

		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			if log != nil {
				log.Warn("explain-circuit timed out", "provider", provider, "timeout", explainCircuitTimeout.String())
			}
			c.JSON(http.StatusGatewayTimeout, gin.H{"error": "AI tutor request timed out after 15s"})
			return
		}
		if callErr != nil {
			if log != nil {
				log.Error("explain-circuit upstream error", "provider", provider, "error", callErr)
			}
			c.JSON(http.StatusBadGateway, gin.H{"error": "AI tutor request failed", "details": callErr.Error()})
			return
		}

		parsed := parseLLMExplanation(rawText)
		c.JSON(http.StatusOK, explainCircuitResponse{
			Explanation:  parsed.Explanation,
			Provider:     provider,
			KeyTakeaways: parsed.KeyTakeaways,
		})
	}
}

func buildExplainUserPrompt(req explainCircuitRequest) string {
	var b strings.Builder
	analysis := strings.TrimSpace(req.Analysis)
	if analysis == "" {
		analysis = "mna"
	}
	b.WriteString("Analysis mode: ")
	b.WriteString(analysis)
	b.WriteString("\n\n")

	if len(bytes.TrimSpace(req.Project)) > 0 {
		b.WriteString("Project data:\n")
		b.Write(req.Project)
		b.WriteString("\n\n")
	}

	b.WriteString("Exact solverOutput:\n")
	b.Write(req.SolverOutput)
	b.WriteString("\n")

	if q := strings.TrimSpace(req.StudentQuestion); q != "" {
		b.WriteString("\nStudent question: ")
		b.WriteString(q)
		b.WriteString("\n")
	}
	return b.String()
}

func callGeminiAPI(ctx context.Context, apiKey, model, systemPrompt, userPrompt string) (string, error) {
	url := fmt.Sprintf("https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent?key=%s", model, apiKey)
	payload := map[string]any{
		"system_instruction": map[string]any{
			"parts": []map[string]string{{"text": systemPrompt}},
		},
		"contents": []map[string]any{
			{
				"role":  "user",
				"parts": []map[string]string{{"text": userPrompt}},
			},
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
		return "", fmt.Errorf("gemini HTTP %d: %s", resp.StatusCode, string(bytes.TrimSpace(respBody)))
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
		return "", fmt.Errorf("invalid gemini response JSON: %w", err)
	}
	if len(parsed.Candidates) == 0 || len(parsed.Candidates[0].Content.Parts) == 0 {
		return "", errors.New("gemini returned empty candidates")
	}
	return parsed.Candidates[0].Content.Parts[0].Text, nil
}

func callGroqAPI(ctx context.Context, apiKey, model, systemPrompt, userPrompt string) (string, error) {
	url := "https://api.groq.com/openai/v1/chat/completions"
	payload := map[string]any{
		"model":       model,
		"temperature": 0.2,
		"response_format": map[string]string{
			"type": "json_object",
		},
		"messages": []map[string]string{
			{"role": "system", "content": systemPrompt},
			{"role": "user", "content": userPrompt},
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
	httpReq.Header.Set("Authorization", "Bearer "+apiKey)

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
		return "", fmt.Errorf("groq HTTP %d: %s", resp.StatusCode, string(bytes.TrimSpace(respBody)))
	}

	var parsed struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}
	if err := json.Unmarshal(respBody, &parsed); err != nil {
		return "", fmt.Errorf("invalid groq response JSON: %w", err)
	}
	if len(parsed.Choices) == 0 {
		return "", errors.New("groq returned empty choices")
	}
	return parsed.Choices[0].Message.Content, nil
}

func parseLLMExplanation(raw string) llmParsedContent {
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

	var parsed llmParsedContent
	if err := json.Unmarshal([]byte(cleaned), &parsed); err == nil && strings.TrimSpace(parsed.Explanation) != "" {
		if parsed.KeyTakeaways == nil {
			parsed.KeyTakeaways = []string{}
		}
		return parsed
	}

	return llmParsedContent{
		Explanation:  strings.TrimSpace(raw),
		KeyTakeaways: []string{},
	}
}
