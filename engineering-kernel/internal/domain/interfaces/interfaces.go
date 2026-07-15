// Package interfaces defines the ports/interfaces for repositories, plugins, and the Event Bus.
package interfaces

import (
	"context"
)

// ToolchainPlugin defines a generic tool plugin interface.
type ToolchainPlugin interface {
	Name() string
	CheckAvailability() bool
	Execute(ctx context.Context, workingDir string, inputs map[string]interface{}) (result interface{}, logs string, err error)
}
