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
	realRoot, err := filepath.EvalSymlinks(absRoot)
	if err != nil {
		realRoot = filepath.Clean(absRoot)
	} else {
		realRoot = filepath.Clean(realRoot)
	}
	return &Sandbox{rootPath: realRoot}, nil
}

// GetRootPath returns the sandbox root path.
func (s *Sandbox) GetRootPath() string {
	return s.rootPath
}

func isWithinBase(baseDir, targetPath string) bool {
	cleanBase := filepath.Clean(baseDir)
	cleanTarget := filepath.Clean(targetPath)
	rel, err := filepath.Rel(cleanBase, cleanTarget)
	if err != nil {
		return false
	}
	if rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return false
	}
	if filepath.IsAbs(rel) {
		return false
	}
	return true
}

// resolveWithSymlinks resolves symlinks for the deepest existing ancestor of
// targetPath and re-joins any non-existent trailing path segments.
func resolveWithSymlinks(targetPath string) (string, error) {
	cur := filepath.Clean(targetPath)
	var suffix []string

	for {
		resolved, err := filepath.EvalSymlinks(cur)
		if err == nil {
			out := resolved
			for i := len(suffix) - 1; i >= 0; i-- {
				out = filepath.Join(out, suffix[i])
			}
			return filepath.Clean(out), nil
		}
		if !os.IsNotExist(err) {
			return "", err
		}
		parent := filepath.Dir(cur)
		if parent == cur {
			return filepath.Clean(targetPath), nil
		}
		suffix = append(suffix, filepath.Base(cur))
		cur = parent
	}
}

// ResolvePath checks for path traversal, sibling-prefix bypasses, and symlink
// escapes, and returns the absolute, verified path inside s.rootPath.
func (s *Sandbox) ResolvePath(subPath string) (string, error) {
	if filepath.IsAbs(subPath) || strings.HasPrefix(subPath, "/") || strings.HasPrefix(subPath, "\\") {
		return "", errors.NewValidation(fmt.Sprintf("absolute paths are not allowed in sandbox: %q", subPath), nil)
	}

	cleaned := filepath.Clean(subPath)
	targetPath := filepath.Join(s.rootPath, cleaned)
	absTarget, err := filepath.Abs(targetPath)
	if err != nil {
		return "", errors.NewValidation("invalid path format", err)
	}
	absTarget = filepath.Clean(absTarget)

	// Component-aware containment check (blocks ../ traversal & sibling-prefix matches).
	if !isWithinBase(s.rootPath, absTarget) {
		return "", errors.NewPermission(fmt.Sprintf("directory traversal attempt blocked: path %q is outside sandbox %q", absTarget, s.rootPath), nil)
	}

	// Resolve symlinks on the deepest existing ancestor before re-checking containment.
	resolvedTarget, err := resolveWithSymlinks(absTarget)
	if err != nil {
		return "", errors.NewPermission(fmt.Sprintf("symlink resolution blocked for path %q", subPath), err)
	}
	if !isWithinBase(s.rootPath, resolvedTarget) {
		return "", errors.NewPermission(fmt.Sprintf("symlink escape attempt blocked: path %q resolves outside sandbox %q", subPath, s.rootPath), nil)
	}

	return resolvedTarget, nil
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
