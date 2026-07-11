// Package cache implements a hash-based compilation and job caching system.
package cache

import (
	"crypto/sha256"
	"encoding/hex"
	"sync"

	"ssvisionlab/engineering-kernel/internal/domain/entities"
)

// CompileCache stores artifact references keyed by a combined SHA-256 hash of design files.
type CompileCache struct {
	mu    sync.RWMutex
	store map[string]string // maps hash string to artifact ID
}

// New creates a new CompileCache instance.
func New() *CompileCache {
	return &CompileCache{
		store: make(map[string]string),
	}
}

// ComputeHash calculates the combined SHA-256 hash of file paths and contents.
func ComputeHash(files []entities.File) string {
	hasher := sha256.New()
	for _, file := range files {
		hasher.Write([]byte(file.Path))
		hasher.Write([]byte(file.Content))
	}
	return hex.EncodeToString(hasher.Sum(nil))
}

// Get retrieves a cached artifact ID for the given files hash, if present.
func (c *CompileCache) Get(hash string) (string, bool) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	artifactID, exists := c.store[hash]
	return artifactID, exists
}

// Set stores a cached artifact ID mapping for the given files hash.
func (c *CompileCache) Set(hash string, artifactID string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.store[hash] = artifactID
}

// Invalidate removes a cache mapping.
func (c *CompileCache) Invalidate(hash string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	delete(c.store, hash)
}
