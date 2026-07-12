// Package toolchains manages the registration and resolution of compiler, simulator, and FPGA tool plugins.
package toolchains

import (
	"log/slog"
	"sync"

	"ssvisionlab/engineering-kernel/internal/domain/interfaces"
	"ssvisionlab/engineering-kernel/internal/engineering/toolchains/iverilog"
	"ssvisionlab/engineering-kernel/internal/engineering/toolchains/nextpnr"
	"ssvisionlab/engineering-kernel/internal/engineering/toolchains/openfpgaloader"
	"ssvisionlab/engineering-kernel/internal/engineering/toolchains/vvp"
	"ssvisionlab/engineering-kernel/internal/engineering/toolchains/yosys"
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

// Discover automatically registers the built-in toolchain plugins.
func (r *Registry) Discover(log *slog.Logger) error {
	log.Info("discovering toolchain plugins...")
	r.Register(iverilog.New())
	r.Register(vvp.New())
	r.Register(yosys.New())
	r.Register(nextpnr.New())
	r.Register(openfpgaloader.New())
	return nil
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

// List returns all registered toolchain plugins.
func (r *Registry) List() []interfaces.ToolchainPlugin {
	r.mu.RLock()
	defer r.mu.RUnlock()
	var list []interfaces.ToolchainPlugin
	for _, p := range r.plugins {
		list = append(list, p)
	}
	return list
}
