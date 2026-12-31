package middleware

import (
	"net/http"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

type ipWindow struct {
	count   int
	resetAt time.Time
}

// IPRateLimit enforces a fixed-window per-IP request limit (used to protect
// public list/search endpoints such as GET /api/custom-ics from bulk scraping).
func IPRateLimit(maxRequests int, window time.Duration) gin.HandlerFunc {
	if maxRequests <= 0 {
		maxRequests = 60
	}
	if window <= 0 {
		window = time.Minute
	}

	var mu sync.Mutex
	buckets := make(map[string]ipWindow)

	return func(c *gin.Context) {
		ip := c.ClientIP()
		now := time.Now()

		mu.Lock()
		// Opportunistic cleanup to bound memory usage.
		if len(buckets) > 4096 {
			for k, w := range buckets {
				if now.After(w.resetAt) {
					delete(buckets, k)
				}
			}
		}

		w, exists := buckets[ip]
		if !exists || now.After(w.resetAt) {
			w = ipWindow{count: 0, resetAt: now.Add(window)}
		}
		if w.count >= maxRequests {
			retryAfter := int(time.Until(w.resetAt).Seconds())
			if retryAfter < 1 {
				retryAfter = 1
			}
			mu.Unlock()
			c.Header("Retry-After", http.StatusText(http.StatusTooManyRequests))
			c.AbortWithStatusJSON(http.StatusTooManyRequests, gin.H{
				"error":             "rate limit exceeded",
				"retryAfterSeconds": retryAfter,
			})
			return
		}
		w.count++
		buckets[ip] = w
		mu.Unlock()

		c.Next()
	}
}
