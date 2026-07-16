package middleware

import (
	"context"
	"log/slog"
	"net/http"
	"runtime/debug"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

const CtxRequestIDKey = "requestID"

// RequestID adds a unique request ID to each request context.
func RequestID() gin.HandlerFunc {
	return func(c *gin.Context) {
		requestID := uuid.New().String()
		c.Set(CtxRequestIDKey, requestID)
		c.Header("X-Request-ID", requestID)
		c.Next()
	}
}

// StructuredLogger logs request details using the structured logger.
func StructuredLogger(logger *slog.Logger) gin.HandlerFunc {
	return func(c *gin.Context) {
		start := time.Now()
		path := c.Request.URL.Path
		query := c.Request.URL.RawQuery

		c.Next() // Process request

		end := time.Now()
		latency := end.Sub(start)
		requestID, _ := c.Get(CtxRequestIDKey)

		status := c.Writer.Status()
		logFunc := logger.Info
		if status >= 500 {
			logFunc = logger.Error
		} else if status >= 400 {
			logFunc = logger.Warn
		}

		logFunc("request processed",
			"status", status,
			"method", c.Request.Method,
			"path", path,
			"query", query,
			"ip", c.ClientIP(),
			"latency", latency.String(),
			"user-agent", c.Request.UserAgent(),
			"request-id", requestID,
		)
	}
}

// CORS provides Cross-Origin Resource Sharing middleware with strict origin verification.
func CORS(allowedOrigins []string) gin.HandlerFunc {
	return func(c *gin.Context) {
		origin := c.Request.Header.Get("Origin")
		if origin != "" {
			allowed := false
			// Check against allowed list
			for _, o := range allowedOrigins {
				if o == origin {
					allowed = true
					break
				}
			}

			// If not strictly matched, allow localhost in development and firebase hosting domains
			if !allowed {
				if strings.HasPrefix(origin, "http://localhost:") || strings.HasPrefix(origin, "http://127.0.0.1:") {
					allowed = true
				} else if strings.HasSuffix(origin, ".web.app") || strings.HasSuffix(origin, ".firebaseapp.com") {
					allowed = true
				}
			}

			if allowed {
				c.Header("Access-Control-Allow-Origin", origin)
				c.Header("Access-Control-Allow-Credentials", "true")
				c.Header("Access-Control-Allow-Headers", "Content-Type, Content-Length, Accept-Encoding, X-CSRF-Token, Authorization, accept, origin, Cache-Control, X-Requested-With, X-Request-ID")
				c.Header("Access-Control-Allow-Methods", "POST, OPTIONS, GET, PUT, DELETE")
			}
		}

		if c.Request.Method == "OPTIONS" {
			c.AbortWithStatus(204)
			return
		}

		c.Next()
	}
}

// Timeout adds a timeout constraint to the request context.
func Timeout(timeout time.Duration) gin.HandlerFunc {
	return func(c *gin.Context) {
		ctx, cancel := context.WithTimeout(c.Request.Context(), timeout)
		defer cancel()

		c.Request = c.Request.WithContext(ctx)
		c.Next()
	}
}

// Recovery handles panics gracefully and logs them using slog.
func Recovery(logger *slog.Logger) gin.HandlerFunc {
	return func(c *gin.Context) {
		defer func() {
			if err := recover(); err != nil {
				requestID, _ := c.Get(CtxRequestIDKey)
				logger.Error("panic recovered",
					"error", err,
					"stack", string(debug.Stack()),
					"request-id", requestID,
				)
				c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{
					"error": "an internal server error occurred",
				})
			}
		}()
		c.Next()
	}
}

// VersionHeader injects response headers with the API/Service build version meta.
func VersionHeader(version, build, commit, toolchain string) gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Header("X-Engineering-Kernel-Version", version)
		c.Header("X-Engineering-Kernel-Build", build)
		c.Header("X-Engineering-Kernel-Commit", commit)
		c.Header("X-Engineering-Kernel-Toolchain", toolchain)
		c.Next()
	}
}
