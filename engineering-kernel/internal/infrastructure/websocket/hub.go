// Package websocket implements the event-driven WebSocket hub for versioned broadcasts.
package websocket

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"sync"

	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"
)

var upgrader = websocket.Upgrader{
	ReadBufferSize:  1024,
	WriteBufferSize: 1024,
	CheckOrigin: func(r *http.Request) bool {
		// Enforce safety; in production, this should match CORS config.
		return true
	},
}

// EventPacket defines the standard, versioned WebSocket payload structure.
type EventPacket struct {
	Version string      `json:"version"`
	Type    string      `json:"type"`
	Payload interface{} `json:"payload"`
}

// Hub maintains the set of active clients and broadcasts events.
type Hub struct {
	clients    map[*Client]bool
	broadcast  chan EventPacket
	register   chan *Client
	unregister chan *Client
	mu         sync.RWMutex
	log        *slog.Logger
	stop       chan struct{}
}

// NewHub creates a new Hub.
func NewHub(log *slog.Logger) *Hub {
	return &Hub{
		broadcast:  make(chan EventPacket, 256),
		register:   make(chan *Client),
		unregister: make(chan *Client),
		clients:    make(map[*Client]bool),
		log:        log,
		stop:       make(chan struct{}),
	}
}

// Run starts the hub loop.
func (h *Hub) Run() {
	for {
		select {
		case client := <-h.register:
			h.mu.Lock()
			h.clients[client] = true
			h.mu.Unlock()
			h.log.Info("ws client connected")

		case client := <-h.unregister:
			h.mu.Lock()
			if _, ok := h.clients[client]; ok {
				delete(h.clients, client)
				close(client.send)
				h.log.Info("ws client disconnected")
			}
			h.mu.Unlock()

		case packet := <-h.broadcast:
			jsonBytes, err := json.Marshal(packet)
			if err != nil {
				h.log.Error("failed to marshal ws broadcast packet", "error", err)
				continue
			}

			h.mu.RLock()
			for client := range h.clients {
				select {
				case client.send <- jsonBytes:
				default:
					h.mu.RUnlock()
					h.mu.Lock()
					close(client.send)
					delete(h.clients, client)
					h.mu.Unlock()
					h.mu.RLock()
				}
			}
			h.mu.RUnlock()
		case <-h.stop:
			h.mu.Lock()
			for client := range h.clients {
				close(client.send)
				client.conn.Close()
				delete(h.clients, client)
			}
			h.mu.Unlock()
			return
		}
	}
}

// Close stops the hub and releases resources.
func (h *Hub) Close() {
	close(h.stop)
}

// Broadcast sends a versioned event to all connected clients.
func (h *Hub) Broadcast(eventType string, payload interface{}) {
	packet := EventPacket{
		Version: "1.0",
		Type:    eventType,
		Payload: payload,
	}
	h.broadcast <- packet
}

// ServeWs handles WS upgrade and client registration.
func (h *Hub) ServeWs(c *gin.Context) {
	conn, err := upgrader.Upgrade(c.Writer, c.Request, nil)
	if err != nil {
		h.log.Error("failed to upgrade websocket connection", "error", err)
		return
	}

	client := &Client{
		hub:  h,
		conn: conn,
		send: make(chan []byte, 256),
		log:  h.log,
	}

	h.register <- client

	go client.writePump()
	go client.readPump()
}
