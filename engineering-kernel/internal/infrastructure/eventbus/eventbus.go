// Package eventbus implements a thread-safe, in-memory publish-subscribe event broker.
package eventbus

import (
	"sync"
)

// InMemoryBus represents a thread-safe broker for pub-sub messaging.
type InMemoryBus struct {
	mu          sync.RWMutex
	subscribers map[string][]func(payload interface{})
}

// New creates a new instance of InMemoryBus.
func New() *InMemoryBus {
	return &InMemoryBus{
		subscribers: make(map[string][]func(payload interface{})),
	}
}

// Publish distributes an event payload to all matching subscribers asynchronously in new goroutines.
func (b *InMemoryBus) Publish(event string, payload interface{}) {
	b.mu.RLock()
	handlers, exists := b.subscribers[event]
	b.mu.RUnlock()

	if !exists {
		return
	}

	for _, handler := range handlers {
		h := handler
		go func() {
			defer func() {
				// Prevent crashes from broken subscriber handlers
				_ = recover()
			}()
			h(payload)
		}()
	}
}

// Subscribe registers a handler function to be triggered on receiving a specific event.
func (b *InMemoryBus) Subscribe(event string, handler func(payload interface{})) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.subscribers[event] = append(b.subscribers[event], handler)
}
