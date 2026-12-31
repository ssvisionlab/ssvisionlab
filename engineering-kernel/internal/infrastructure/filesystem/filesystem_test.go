package filesystem_test

import (
	"os"
	"path/filepath"
	"testing"

	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"
)

func TestSandboxTraversalPrevention(t *testing.T) {
	parentDir, err := os.MkdirTemp("", "sandbox_parent_")
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(parentDir)

	rootDir := filepath.Join(parentDir, "proj")
	siblingDir := filepath.Join(parentDir, "proj_other")
	if err := os.MkdirAll(siblingDir, 0755); err != nil {
		t.Fatal(err)
	}
	outsideFile := filepath.Join(siblingDir, "secret.txt")
	if err := os.WriteFile(outsideFile, []byte("secret"), 0644); err != nil {
		t.Fatal(err)
	}

	sandbox, err := filesystem.NewSandbox(rootDir)
	if err != nil {
		t.Fatal(err)
	}

	// 1. Safe path inside sandbox
	safePath, err := sandbox.ResolvePath("projects/project-1/source.v")
	if err != nil {
		t.Fatalf("expected no error for safe path, got: %v", err)
	}
	rel, err := filepath.Rel(sandbox.GetRootPath(), safePath)
	if err != nil || rel == ".." || len(rel) == 0 {
		t.Fatalf("resolved path %s is not strictly within %s", safePath, sandbox.GetRootPath())
	}

	// 2. ../ traversal attempt
	if _, err := sandbox.ResolvePath("../outside.v"); err == nil {
		t.Error("expected error for ../ traversal attempt, got nil")
	}

	// 3. Sibling-prefix bypass attempt (proj_other vs proj)
	if _, err := sandbox.ResolvePath("../proj_other/secret.txt"); err == nil {
		t.Error("expected error for sibling-prefix bypass attempt, got nil")
	}

	// 4. Absolute path attempt
	if _, err := sandbox.ResolvePath("/absolute/path/outside.v"); err == nil {
		t.Error("expected error for absolute path attempt, got nil")
	}

	// 5. Symlink escape pointing to existing sibling directory
	linkDir := filepath.Join(sandbox.GetRootPath(), "escape_link")
	if err := os.Symlink(siblingDir, linkDir); err != nil {
		t.Fatalf("failed to create symlink: %v", err)
	}
	if _, err := sandbox.ResolvePath("escape_link/secret.txt"); err == nil {
		t.Error("expected error for symlink escape to existing target, got nil")
	}

	// 6. Symlink escape pointing to non-existent file inside sibling directory
	if _, err := sandbox.ResolvePath("escape_link/new_dir/evil.v"); err == nil {
		t.Error("expected error for symlink escape with non-existent trailing path, got nil")
	}
}
