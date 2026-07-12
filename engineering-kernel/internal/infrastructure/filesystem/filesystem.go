// Package filesystem implements sandboxed file operations to prevent directory traversal attacks.
package filesystem

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"ssvisionlab/engineering-kernel/internal/domain/errors"
)

// Sandbox wraps filesystem interactions to restrict paths to a designated root directory.
type Sandbox struct {
	rootPath string
}

// NewSandbox initializes a new Sandbox filesystem at rootPath.
func NewSandbox(rootPath string) (*Sandbox, error) {
	absRoot, err := filepath.Abs(rootPath)
	if err != nil {
		return nil, errors.NewInternal("invalid sandbox root path", err)
	}
	// Create the root directory if it does not exist
	if err := os.MkdirAll(absRoot, 0755); err != nil {
		return nil, errors.NewInternal("failed to create sandbox root directory", err)
	}
	return &Sandbox{rootPath: absRoot}, nil
}

// GetRootPath returns the sandbox root path.
func (s *Sandbox) GetRootPath() string {
	return s.rootPath
}

// ResolvePath checks for path traversal and returns the absolute, checked path.
func (s *Sandbox) ResolvePath(subPath string) (string, error) {
	if filepath.IsAbs(subPath) || strings.HasPrefix(subPath, "/") {
		return "", errors.NewValidation(fmt.Sprintf("absolute paths are not allowed in sandbox: %q", subPath), nil)
	}
	cleaned := filepath.Clean(subPath)

	targetPath := filepath.Join(s.rootPath, cleaned)
	absTarget, err := filepath.Abs(targetPath)
	if err != nil {
		return "", errors.NewValidation("invalid path format", err)
	}

	// Validate path is strictly inside rootPath boundary
	if !strings.HasPrefix(absTarget, s.rootPath) {
		return "", errors.NewPermission(fmt.Sprintf("directory traversal attempt blocked: path %q is outside sandbox %q", absTarget, s.rootPath), nil)
	}

	return absTarget, nil
}

// WriteFile writes bytes to the sandboxed path. Creates folders automatically.
func (s *Sandbox) WriteFile(subPath string, data []byte) error {
	absPath, err := s.ResolvePath(subPath)
	if err != nil {
		return err
	}

	dir := filepath.Dir(absPath)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return errors.NewInternal("failed to create target folder", err)
	}

	if err := os.WriteFile(absPath, data, 0644); err != nil {
		return errors.NewInternal("failed to write file content", err)
	}
	return nil
}

// ReadFile reads bytes from the sandboxed path.
func (s *Sandbox) ReadFile(subPath string) ([]byte, error) {
	absPath, err := s.ResolvePath(subPath)
	if err != nil {
		return nil, err
	}

	data, err := os.ReadFile(absPath)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, errors.NewNotFound(fmt.Sprintf("file %q not found", subPath), err)
		}
		return nil, errors.NewInternal("failed to read file content", err)
	}
	return data, nil
}

// Remove removes a file or directory from the sandbox.
func (s *Sandbox) Remove(subPath string) error {
	absPath, err := s.ResolvePath(subPath)
	if err != nil {
		return err
	}

	if err := os.RemoveAll(absPath); err != nil {
		return errors.NewInternal("failed to clean up path", err)
	}
	return nil
}
