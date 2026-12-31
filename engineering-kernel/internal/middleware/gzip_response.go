package middleware

import (
	"bytes"
	"compress/gzip"
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
)

const minGzipBytes = 1024 // skip compression for tiny responses (< 1 KB)

type bufferedResponseWriter struct {
	gin.ResponseWriter
	body   bytes.Buffer
	status int
}

func (w *bufferedResponseWriter) WriteHeader(code int) {
	w.status = code
}

func (w *bufferedResponseWriter) WriteHeaderNow() {}

func (w *bufferedResponseWriter) Write(p []byte) (int, error) {
	return w.body.Write(p)
}

func (w *bufferedResponseWriter) WriteString(s string) (int, error) {
	return w.body.WriteString(s)
}

// GzipResponse transparently compresses HTTP responses >= 1 KB when the client
// advertises Accept-Encoding: gzip. Always sets Vary: Accept-Encoding.
func GzipResponse() gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Header("Vary", "Accept-Encoding")
		if !strings.Contains(c.GetHeader("Accept-Encoding"), "gzip") {
			c.Next()
			return
		}

		orig := c.Writer
		bw := &bufferedResponseWriter{ResponseWriter: orig, status: http.StatusOK}
		c.Writer = bw
		c.Next()
		c.Writer = orig

		raw := bw.body.Bytes()
		status := bw.status
		if status == 0 {
			status = http.StatusOK
		}

		// Skip compression for empty, 204/304, tiny (< 1 KB), or pre-encoded responses.
		if status == http.StatusNoContent || status == http.StatusNotModified ||
			len(raw) < minGzipBytes || orig.Header().Get("Content-Encoding") != "" {
			orig.Header().Set("Content-Length", strconv.Itoa(len(raw)))
			orig.WriteHeader(status)
			if len(raw) > 0 {
				_, _ = orig.Write(raw)
			}
			return
		}

		var gzBuf bytes.Buffer
		gw, err := gzip.NewWriterLevel(&gzBuf, gzip.DefaultCompression)
		if err != nil {
			orig.WriteHeader(status)
			_, _ = orig.Write(raw)
			return
		}
		if _, err := gw.Write(raw); err != nil {
			_ = gw.Close()
			orig.WriteHeader(status)
			_, _ = orig.Write(raw)
			return
		}
		if err := gw.Close(); err != nil {
			orig.WriteHeader(status)
			_, _ = orig.Write(raw)
			return
		}

		compressed := gzBuf.Bytes()
		orig.Header().Del("Content-Length")
		orig.Header().Set("Content-Encoding", "gzip")
		orig.Header().Set("Content-Length", strconv.Itoa(len(compressed)))
		orig.WriteHeader(status)
		_, _ = orig.Write(compressed)
	}
}
