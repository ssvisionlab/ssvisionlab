package websocket

import (
	"log/slog"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestWebSocketOriginMustBeAllowed(t *testing.T) {
	hub := NewHub(slog.Default(), "https://app.example")

	allowed := httptest.NewRequest("GET", "http://backend.example/ws", nil)
	allowed.Header.Set("Origin", "https://app.example")
	require.True(t, hub.checkOrigin(allowed))

	unlisted := httptest.NewRequest("GET", "http://backend.example/ws", nil)
	unlisted.Header.Set("Origin", "https://attacker.example")
	require.False(t, hub.checkOrigin(unlisted))
}

func TestWebSocketAllowsAnyOriginWhenWildcardConfigured(t *testing.T) {
	hub := NewHub(slog.Default(), "*")

	req := httptest.NewRequest("GET", "http://backend.example/ws", nil)
	req.Header.Set("Origin", "https://preview.example")
	require.True(t, hub.checkOrigin(req))
}

func TestProjectEventsCarryProjectScope(t *testing.T) {
	require.Equal(t, "project-1", packetProjectID(EventPacket{Type: "project.modified", Payload: "project-1"}))
	require.Equal(t, "project-2", packetProjectID(EventPacket{Type: "job.running", Payload: map[string]string{"projectId": "project-2"}}))
	require.Empty(t, packetProjectID(EventPacket{Type: "health", Payload: map[string]string{"status": "ok"}}))
}
