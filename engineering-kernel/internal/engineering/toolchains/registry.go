// Package toolchains manages the registration and resolution of compiler, simulator, and FPGA tool plugins.
package toolchains

import (
	"sync"

	"ssvisionlab/engineering-kernel/internal/domain/interfaces"
)

// Registry manages the map of registered ToolchainPlugin implementations.
type Registry struct {
	mu      sync.RWMutex
	plugins map[string]interfaces.ToolchainPlugin
}

// NewRegistry initializes an empty Registry.
func NewRegistry() *Registry {
	return &Registry{
		plugins: make(map[string]interfaces.ToolchainPlugin),
	}
}

// Register registers a new toolchain plugin.
func (r *Registry) Register(plugin interfaces.ToolchainPlugin) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.plugins[plugin.Name()] = plugin
}

// Get retrieves a toolchain plugin by name.
func (r *Registry) Get(name string) (interfaces.ToolchainPlugin, bool) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	p, ok := r.plugins[name]
	return p, ok
}
