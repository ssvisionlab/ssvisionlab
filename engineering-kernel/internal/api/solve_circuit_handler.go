package api

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"time"

	"github.com/gin-gonic/gin"
	"ssvisionlab/engineering-kernel/internal/middleware"
)

const solveCircuitTimeout = 5 * time.Second
const maxSolveCircuitBodyBytes = 4 << 20 // 4 MiB

func resolveSolverScriptPath() string {
	candidates := []string{
		"/app/solver/solve_circuit_cli.py",
		filepath.Join("solver", "solve_circuit_cli.py"),
		filepath.Join("..", "..", "solver", "solve_circuit_cli.py"),
	}
	if _, source, _, ok := runtime.Caller(0); ok {
		candidates = append(candidates, filepath.Join(filepath.Dir(source), "..", "..", "solver", "solve_circuit_cli.py"))
	}
	for _, p := range candidates {
		if info, err := os.Stat(p); err == nil && !info.IsDir() {
			return p
		}
	}
	return "/app/solver/solve_circuit_cli.py"
}

func registerSolveCircuitRoute(router *gin.Engine, log *slog.Logger) {
	router.POST("/api/solve-circuit", middleware.IPRateLimit(60, time.Minute), solveCircuitHandler(log))
}

func solveCircuitHandler(log *slog.Logger) gin.HandlerFunc {
	return func(c *gin.Context) {
		body, err := io.ReadAll(io.LimitReader(c.Request.Body, maxSolveCircuitBodyBytes+1))
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "failed to read request body"})
			return
		}
		if len(body) > maxSolveCircuitBodyBytes {
			c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": "request body too large"})
			return
		}
		if len(bytes.TrimSpace(body)) == 0 || !json.Valid(body) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid JSON payload"})
			return
		}
		if err := ValidateSolverComplexity(body); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}

		release, ok := acquireSolverSlot(c.Request.Context())
		if !ok {
			c.JSON(http.StatusServiceUnavailable, gin.H{"error": "solver is busy; please retry shortly"})
			return
		}
		defer release()

		scriptPath := resolveSolverScriptPath()
		ctx, cancel := context.WithTimeout(c.Request.Context(), solveCircuitTimeout)
		defer cancel()

		cmd := exec.CommandContext(ctx, "python3", scriptPath)
		cmd.Stdin = bytes.NewReader(body)

		var stdout, stderr bytes.Buffer
		cmd.Stdout = &stdout
		cmd.Stderr = &stderr

		runErr := cmd.Run()
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			if log != nil {
				log.Warn("solve-circuit timed out", "script", scriptPath, "timeout", solveCircuitTimeout.String())
			}
			c.JSON(http.StatusGatewayTimeout, gin.H{"error": "circuit solver timed out after 5s"})
			return
		}
		if runErr != nil {
			if log != nil {
				log.Error("solve-circuit execution failed", "error", runErr, "stderr", stderr.String(), "script", scriptPath)
			}
			c.JSON(http.StatusInternalServerError, gin.H{
				"error":   "circuit solver failed",
				"details": stderr.String(),
			})
			return
		}

		out := bytes.TrimSpace(stdout.Bytes())
		if !json.Valid(out) {
			if log != nil {
				log.Error("solve-circuit returned invalid JSON", "stdout", string(out))
			}
			c.JSON(http.StatusInternalServerError, gin.H{"error": "circuit solver returned invalid JSON"})
			return
		}

		c.Data(http.StatusOK, "application/json; charset=utf-8", out)
	}
}
