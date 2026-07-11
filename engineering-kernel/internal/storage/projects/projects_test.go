package projects_test

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"ssvisionlab/engineering-kernel/internal/domain/entities"
	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"
	"ssvisionlab/engineering-kernel/internal/storage/projects"
)

func newTestRepo(t *testing.T) (*projects.FileRepository, string) {
	t.Helper()
	dir, err := os.MkdirTemp("", "proj_repo_test_*")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { os.RemoveAll(dir) })

	sb, err := filesystem.NewSandbox(dir)
	if err != nil {
		t.Fatal(err)
	}
	return projects.New(sb), dir
}

// TestListEmpty verifies that List returns a non-nil empty slice (JSON = [])
// when no projects exist, and does NOT hang.
func TestListEmpty(t *testing.T) {
	repo, _ := newTestRepo(t)

	done := make(chan struct{})
	var list []*entities.Project
	var listErr error

	go func() {
		list, listErr = repo.List()
		close(done)
	}()

	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("List() blocked for >5 s on empty repository — deadlock?")
	}

	if listErr != nil {
		t.Fatalf("List() error: %v", listErr)
	}
	if list == nil {
		t.Fatal("List() returned nil slice; want non-nil [] so JSON encodes as []")
	}
	if len(list) != 0 {
		t.Fatalf("expected 0 projects, got %d", len(list))
	}

	// Verify JSON serialisation is [] not null.
	b, _ := json.Marshal(list)
	if string(b) != "[]" {
		t.Fatalf("expected JSON [], got %s", string(b))
	}
}

// TestListAfterCreate verifies that List returns one project after Create.
func TestListAfterCreate(t *testing.T) {
	repo, _ := newTestRepo(t)

	p := &entities.Project{ID: "proj-1", Name: "Test Project", CreatedAt: time.Now(), UpdatedAt: time.Now()}
	if err := repo.Create(p); err != nil {
		t.Fatalf("Create: %v", err)
	}

	done := make(chan []*entities.Project, 1)
	go func() {
		list, err := repo.List()
		if err != nil {
			t.Errorf("List: %v", err)
		}
		done <- list
	}()

	select {
	case list := <-done:
		if len(list) != 1 {
			t.Fatalf("expected 1 project, got %d", len(list))
		}
		if list[0].ID != "proj-1" {
			t.Fatalf("expected proj-1, got %s", list[0].ID)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("List() blocked for >5 s after one create — reentrant deadlock?")
	}
}

// TestNoDeadlockUnderConcurrentWrites verifies that concurrent Create+List do
// not deadlock (the reentrant RLock bug would trigger here).
func TestNoDeadlockUnderConcurrentWrites(t *testing.T) {
	repo, _ := newTestRepo(t)

	var wg sync.WaitGroup
	// 5 concurrent creates
	for i := 0; i < 5; i++ {
		wg.Add(1)
		id := "proj-concurrent-" + string(rune('a'+i))
		go func(pid string) {
			defer wg.Done()
			_ = repo.Create(&entities.Project{
				ID: pid, Name: pid, CreatedAt: time.Now(), UpdatedAt: time.Now(),
			})
		}(id)
	}
	// 3 concurrent lists
	for i := 0; i < 3; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, _ = repo.List()
		}()
	}

	allDone := make(chan struct{})
	go func() {
		wg.Wait()
		close(allDone)
	}()

	select {
	case <-allDone:
		// pass
	case <-time.After(10 * time.Second):
		t.Fatal("concurrent Create+List operations blocked for >10 s — deadlock detected")
	}
}

// TestListFilesSkipsProtectedDirs verifies that ListFiles does not recurse into
// jobs/, outputs/, artifacts/, or temp/.
func TestListFilesSkipsProtectedDirs(t *testing.T) {
	repo, rootDir := newTestRepo(t)

	pid := "proj-skiptest"
	if err := repo.Create(&entities.Project{
		ID: pid, Name: "skip-test", CreatedAt: time.Now(), UpdatedAt: time.Now(),
	}); err != nil {
		t.Fatalf("Create: %v", err)
	}

	// Write a real source file
	if err := repo.SaveFiles(pid, []entities.File{{Path: "top.v", Content: "module top; endmodule"}}); err != nil {
		t.Fatalf("SaveFiles: %v", err)
	}

	// Manually plant files in protected directories under the workspace.
	protectedDirs := []string{"jobs", "outputs", "artifacts", "temp"}
	workspaceBase := filepath.Join(rootDir, "projects", pid, "workspace")
	for _, d := range protectedDirs {
		dirPath := filepath.Join(workspaceBase, d)
		if err := os.MkdirAll(dirPath, 0755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dirPath, "should-not-appear.bin"), []byte("secret"), 0644); err != nil {
			t.Fatal(err)
		}
	}

	files, err := repo.ListFiles(pid)
	if err != nil {
		t.Fatalf("ListFiles: %v", err)
	}

	for _, f := range files {
		for _, blocked := range protectedDirs {
			if filepath.HasPrefix(f.Path, blocked) {
				t.Errorf("ListFiles returned file in protected dir %q: %s", blocked, f.Path)
			}
		}
	}

	// The only file that should appear is top.v
	if len(files) != 1 || files[0].Path != "top.v" {
		t.Errorf("expected [top.v], got %v", files)
	}
}
