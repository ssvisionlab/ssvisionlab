package services

import "context"

// ToolchainService defines the interface for executing toolchain commands.
type ToolchainService interface {
	Execute(ctx context.Context, workDir, toolName string, args ...string) (stdout, stderr []byte, err error)
}
