package filesystem_test

import (
	"os"
	"path/filepath"
	"testing"

	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"
)

func TestSandboxTraversalPrevention(t *testing.T) {
	tmpDir, err := os.MkdirTemp("", "sandbox_test")
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(tmpDir)

	sandbox, err := filesystem.NewSandbox(tmpDir)
	if err != nil {
		t.Fatal(err)
	}

	// Test safe path resolution
	safePath, err := sandbox.ResolvePath("projects/project-1/source.v")
	if err != nil {
		t.Errorf("expected no error for safe path, got: %v", err)
	}

	expectedPrefix, _ := filepath.Abs(tmpDir)
	if !filepath.HasPrefix(safePath, expectedPrefix) {
		t.Errorf("resolved path %s does not have sandbox root prefix %s", safePath, expectedPrefix)
	}

	// Test directory traversal attempt
	_, err = sandbox.ResolvePath("../outside.v")
	if err == nil {
		t.Error("expected error for directory traversal attempt, got nil")
	}

	_, err = sandbox.ResolvePath("/absolute/path/outside.v")
	if err == nil {
		t.Error("expected error for absolute directory traversal attempt, got nil")
	}
}
