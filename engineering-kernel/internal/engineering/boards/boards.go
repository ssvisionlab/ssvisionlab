// Package boards implements the board specification registry and default board configuration plugins.
package boards

import (
	"sync"

	"ssvisionlab/engineering-kernel/internal/domain/entities"
	"ssvisionlab/engineering-kernel/internal/domain/interfaces"
)

// Registry manages the map of registered BoardPlugin specifications.
type Registry struct {
	mu     sync.RWMutex
	boards map[string]interfaces.BoardPlugin
}

// NewRegistry creates a new Registry and registers default boards.
func NewRegistry() *Registry {
	r := &Registry{
		boards: make(map[string]interfaces.BoardPlugin),
	}
	r.Register(&Basys3Board{})
	r.Register(&Ice40Board{})
	return r
}

// Register registers a new board specification plugin.
func (r *Registry) Register(board interfaces.BoardPlugin) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.boards[board.ID()] = board
}

// Get retrieves a board specification by ID.
func (r *Registry) Get(id string) (interfaces.BoardPlugin, bool) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	b, ok := r.boards[id]
	return b, ok
}

// List returns all registered board specifications.
func (r *Registry) List() []entities.Board {
	r.mu.RLock()
	defer r.mu.RUnlock()
	var list []entities.Board
	for _, b := range r.boards {
		list = append(list, b.Metadata())
	}
	return list
}

// Basys3Board implements BoardPlugin for Digilent Basys3.
type Basys3Board struct{}

// ID returns the unique identifier for Basys3.
func (b *Basys3Board) ID() string { return "basys3" }

// Metadata returns the specs of Basys3.
func (b *Basys3Board) Metadata() entities.Board {
	return entities.Board{
		ID:          "basys3",
		Name:        "Digilent Basys 3 (Xilinx Artix-7)",
		Constraints: "basys3_master.xdc",
		Pinmap: map[string]string{
			"clk":  "W5",
			"led0": "U16",
			"led1": "E19",
			"sw0":  "V17",
			"sw1":  "V16",
		},
		Peripherals: []entities.Peripheral{
			{Name: "System Clock", Type: "clock", Pin: "W5"},
			{Name: "LED 0", Type: "led", Pin: "U16"},
			{Name: "Switch 0", Type: "switch", Pin: "V17"},
		},
		SvgLayers: []string{"board_top.svg", "silk_screen.svg"},
	}
}

// Ice40Board implements BoardPlugin for iCE40 UltraPlus.
type Ice40Board struct{}

// ID returns the unique identifier for iCE40.
func (b *Ice40Board) ID() string { return "ice40" }

// Metadata returns the specs of iCE40.
func (b *Ice40Board) Metadata() entities.Board {
	return entities.Board{
		ID:          "ice40",
		Name:        "Lattice iCE40 UltraPlus (up5k-sg48)",
		Constraints: "ice40_pins.pcf",
		Pinmap: map[string]string{
			"clk":  "35",
			"led0": "39",
			"led1": "40",
			"sw0":  "10",
		},
		Peripherals: []entities.Peripheral{
			{Name: "Clock Oscillator", Type: "clock", Pin: "35"},
			{Name: "RGB LED Green", Type: "led", Pin: "39"},
			{Name: "User Switch 1", Type: "switch", Pin: "10"},
		},
		SvgLayers: []string{"ice40_layout.svg", "ice40_components.svg"},
	}
}
