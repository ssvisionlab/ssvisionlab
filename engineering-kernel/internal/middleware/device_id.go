package middleware

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

const (
	DeviceIDCookieName = "ssv_did"
	DeviceIDHeaderName = "X-Device-Id"
	CtxDeviceIDKey     = "deviceID"
)

// DeviceID reads X-Device-Id header or ssv_did cookie.
// If neither is present (or invalid), it issues a fresh UUID in the
// HttpOnly; SameSite=Lax; Path=/ cookie and echoes it in the response header.
func DeviceID(isProduction bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		did := sanitizeDeviceID(c.GetHeader(DeviceIDHeaderName))
		if did == "" {
			did = sanitizeDeviceID(c.GetHeader("X-Device-ID"))
		}
		cookieDID := ""
		if v, err := c.Cookie(DeviceIDCookieName); err == nil {
			cookieDID = sanitizeDeviceID(v)
		}
		// Prefer existing HttpOnly cookie if header is missing; if both exist,
		// keep the cookie so client cannot trivially spoof a fresh header per tab.
		if cookieDID != "" {
			did = cookieDID
		}

		issuedNew := false
		if did == "" {
			did = uuid.NewString()
			issuedNew = true
		}

		c.Set(CtxDeviceIDKey, did)
		c.Header(DeviceIDHeaderName, did)

		if issuedNew || cookieDID == "" {
			http.SetCookie(c.Writer, &http.Cookie{
				Name:     DeviceIDCookieName,
				Value:    did,
				Path:     "/",
				MaxAge:   60 * 60 * 24 * 365,
				HttpOnly: true,
				SameSite: http.SameSiteLaxMode,
				Secure:   isProduction,
			})
		}

		c.Next()
	}
}

// GetDeviceID returns the resolved device ID from context.
func GetDeviceID(c *gin.Context) string {
	if c == nil {
		return ""
	}
	if v, ok := c.Get(CtxDeviceIDKey); ok {
		if s, ok := v.(string); ok {
			return s
		}
	}
	return ""
}

func sanitizeDeviceID(raw string) string {
	s := strings.TrimSpace(raw)
	if len(s) < 8 || len(s) > 128 {
		return ""
	}
	for _, r := range s {
		if !((r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_') {
			return ""
		}
	}
	return s
}
