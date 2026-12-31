package api

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"runtime"
	"strconv"
	"sync"
	"time"
)

const (
	MaxSolverComponents    = 500
	MaxSolverWires         = 1500
	MaxTransientSamples    = 2000
	solverAcquireTimeout   = 2 * time.Second
)

var (
	solverSemOnce sync.Once
	solverSem     chan struct{}
)

func getSolverSemaphore() chan struct{} {
	solverSemOnce.Do(func() {
		limit := runtime.NumCPU()
		if limit < 4 {
			limit = 4
		}
		if raw := os.Getenv("MAX_CONCURRENT_SOLVERS"); raw != "" {
			if n, err := strconv.Atoi(raw); err == nil && n > 0 {
				limit = n
			}
		}
		solverSem = make(chan struct{}, limit)
	})
	return solverSem
}

// acquireSolverSlot acquires one slot from the server-wide Python solver
// semaphore, failing fast if waiting exceeds solverAcquireTimeout.
func acquireSolverSlot(ctx context.Context) (release func(), ok bool) {
	sem := getSolverSemaphore()
	timer := time.NewTimer(solverAcquireTimeout)
	defer timer.Stop()

	select {
	case sem <- struct{}{}:
		return func() { <-sem }, true
	case <-timer.C:
		return nil, false
	case <-ctx.Done():
		return nil, false
	}
}

// ValidateSolverComplexity enforces explicit bounds on components, wires, and
// transient sampleCount before spawning Python.
func ValidateSolverComplexity(rawJSON []byte) error {
	var envelope struct {
		Analysis json.RawMessage `json:"analysis"`
		Project  struct {
			Components []json.RawMessage `json:"components"`
			Wires      []json.RawMessage `json:"wires"`
		} `json:"project"`
		Netlist struct {
			Components []json.RawMessage `json:"components"`
			Wires      []json.RawMessage `json:"wires"`
		} `json:"netlist"`
	}
	if err := json.Unmarshal(rawJSON, &envelope); err != nil {
		return nil // JSON syntax errors are reported by the caller
	}

	compCount := len(envelope.Project.Components) + len(envelope.Netlist.Components)
	if compCount > MaxSolverComponents {
		return fmt.Errorf("circuit exceeds maximum component limit (%d > %d)", compCount, MaxSolverComponents)
	}
	wireCount := len(envelope.Project.Wires) + len(envelope.Netlist.Wires)
	if wireCount > MaxSolverWires {
		return fmt.Errorf("circuit exceeds maximum wire limit (%d > %d)", wireCount, MaxSolverWires)
	}
	if len(envelope.Analysis) > 0 && envelope.Analysis[0] == '{' {
		var analysisObj struct {
			SampleCount int `json:"sampleCount"`
		}
		if err := json.Unmarshal(envelope.Analysis, &analysisObj); err == nil {
			if analysisObj.SampleCount > MaxTransientSamples {
				return fmt.Errorf("transient sampleCount exceeds maximum limit (%d > %d)", analysisObj.SampleCount, MaxTransientSamples)
			}
		}
	}
	return nil
}
