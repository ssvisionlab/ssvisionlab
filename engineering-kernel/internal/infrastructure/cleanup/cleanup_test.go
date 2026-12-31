package cleanup_test

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"ssvisionlab/engineering-kernel/internal/infrastructure/cleanup"
)

func TestCleanupRespectsNestedActivityAndRemovesExpired(t *testing.T) {
	root := t.TempDir()
	oldTime := time.Now().Add(-96 * time.Hour)

	// 1. Active project: top-level dir mtime is old, but nested file was modified recently.
	activeDir := filepath.Join(root, "projects", "active-proj")
	nestedDir := filepath.Join(activeDir, "workspace", "hdl")
	if err := os.MkdirAll(nestedDir, 0o755); err != nil {
		t.Fatal(err)
	}
	nestedFile := filepath.Join(nestedDir, "top.v")
	if err := os.WriteFile(nestedFile, []byte("module top; endmodule"), 0o644); err != nil {
		t.Fatal(err)
	}
	_ = os.Chtimes(activeDir, oldTime, oldTime)

	// 2. Expired project: top-level, nested file, and activity record are all old.
	expiredDir := filepath.Join(root, "projects", "expired-proj")
	expNestedDir := filepath.Join(expiredDir, "workspace", "hdl")
	if err := os.MkdirAll(expNestedDir, 0o755); err != nil {
		t.Fatal(err)
	}
	expFile := filepath.Join(expNestedDir, "old.v")
	if err := os.WriteFile(expFile, []byte("module old; endmodule"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := cleanup.TouchProjectActivity(expiredDir, oldTime); err != nil {
		t.Fatal(err)
	}
	_ = os.Chtimes(expFile, oldTime, oldTime)
	_ = os.Chtimes(filepath.Join(expiredDir, cleanup.ActivityFileName), oldTime, oldTime)
	_ = os.Chtimes(expNestedDir, oldTime, oldTime)
	_ = os.Chtimes(expiredDir, oldTime, oldTime)

	// 3. Metadata-protected project: files are old, but TouchProjectActivity is recent.
	touchedDir := filepath.Join(root, "projects", "touched-proj")
	if err := os.MkdirAll(touchedDir, 0o755); err != nil {
		t.Fatal(err)
	}
	touchedFile := filepath.Join(touchedDir, "design.v")
	if err := os.WriteFile(touchedFile, []byte("module d; endmodule"), 0o644); err != nil {
		t.Fatal(err)
	}
	_ = os.Chtimes(touchedFile, oldTime, oldTime)
	_ = os.Chtimes(touchedDir, oldTime, oldTime)
	if err := cleanup.TouchProjectActivity(touchedDir, time.Now()); err != nil {
		t.Fatal(err)
	}

	deletedIDs := make([]string, 0)
	removed, err := cleanup.RunOnceWithCallback(root, 72*time.Hour, nil, func(projectID string) {
		deletedIDs = append(deletedIDs, projectID)
	})
	if err != nil {
		t.Fatalf("RunOnceWithCallback failed: %v", err)
	}
	if removed != 1 {
		t.Fatalf("expected exactly 1 expired project removed, got %d", removed)
	}
	if len(deletedIDs) != 1 || deletedIDs[0] != "expired-proj" {
		t.Fatalf("expected metadata delete callback for expired-proj only, got %v", deletedIDs)
	}
	if _, err := os.Stat(activeDir); err != nil {
		t.Fatalf("active project with fresh nested file was deleted: %v", err)
	}
	if _, err := os.Stat(touchedDir); err != nil {
		t.Fatalf("project with fresh activity record was deleted: %v", err)
	}
	if _, err := os.Stat(expiredDir); !os.IsNotExist(err) {
		t.Fatalf("expired project should have been deleted, stat err=%v", err)
	}
}
