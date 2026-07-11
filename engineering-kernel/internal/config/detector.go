package config

import (
	"os/exec"
	"sync"
)

// ToolStatus holds the availability status of various command-line tools.
type ToolStatus struct {
	Iverilog       bool `json:"iverilog"`
	Vvp            bool `json:"vvp"`
	Yosys          bool `json:"yosys"`
	Nextpnr        bool `json:"nextpnr"`
	OpenFPGALoader bool `json:"openFPGALoader"`
}

var (
	toolRegistry ToolStatus
	registryMu   sync.RWMutex
)

// DetectTools checks for tool presence in PATH using exec.LookPath.
func DetectTools() ToolStatus {
	registryMu.Lock()
	defer registryMu.Unlock()

	_, err := exec.LookPath("iverilog")
	toolRegistry.Iverilog = (err == nil)

	_, err = exec.LookPath("vvp")
	toolRegistry.Vvp = (err == nil)

	_, err = exec.LookPath("yosys")
	toolRegistry.Yosys = (err == nil)

	// Check various names of nextpnr
	_, err = exec.LookPath("nextpnr")
	if err != nil {
		_, err = exec.LookPath("nextpnr-ice40")
	}
	if err != nil {
		_, err = exec.LookPath("nextpnr-ecp5")
	}
	if err != nil {
		_, err = exec.LookPath("nextpnr-generic")
	}
	toolRegistry.Nextpnr = (err == nil)

	_, err = exec.LookPath("openFPGALoader")
	toolRegistry.OpenFPGALoader = (err == nil)

	return toolRegistry
}

// GetToolStatus returns the current tool status.
func GetToolStatus() ToolStatus {
	registryMu.RLock()
	defer registryMu.RUnlock()
	return toolRegistry
}
