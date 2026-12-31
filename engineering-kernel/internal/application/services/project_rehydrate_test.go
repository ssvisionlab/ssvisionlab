package services_test

import (
	"context"
	"testing"

	"ssvisionlab/engineering-kernel/internal/application/services"
	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"
)

type noopBroadcaster struct{}

func (noopBroadcaster) Broadcast(event string, payload interface{}) {}

func TestProjectMetadataRehydrationSurvivesRestart(t *testing.T) {
	wsDir := t.TempDir()
	sb, err := filesystem.NewSandbox(wsDir)
	if err != nil {
		t.Fatal(err)
	}

	// Instance 1: create project and assign owner
	pm1 := services.NewSessionProjectManager(sb, noopBroadcaster{})
	store1 := services.NewProjectMetadataStore(nil, wsDir)
	pm1.AttachMetadataStore(store1)

	proj, err := pm1.CreateProject("Persisted FPGA Design", "")
	if err != nil {
		t.Fatalf("CreateProject failed: %v", err)
	}
	if err := pm1.SetProjectOwner(proj.ID, "user-abc-123"); err != nil {
		t.Fatalf("SetProjectOwner failed: %v", err)
	}

	// Instance 2: simulate full server restart with fresh SessionProjectManager
	pm2 := services.NewSessionProjectManager(sb, noopBroadcaster{})
	store2 := services.NewProjectMetadataStore(nil, wsDir)
	pm2.AttachMetadataStore(store2)
	if err := pm2.Rehydrate(context.Background()); err != nil {
		t.Fatalf("Rehydrate failed: %v", err)
	}

	if !pm2.CanAccessProject(proj.ID, "user-abc-123") {
		t.Fatal("expected owner user-abc-123 to retain access after restart")
	}
	if pm2.CanAccessProject(proj.ID, "other-user") {
		t.Fatal("expected non-owner to be denied access after restart")
	}

	list, err := pm2.ListProjectsForOwner("user-abc-123")
	if err != nil {
		t.Fatalf("ListProjectsForOwner failed: %v", err)
	}
	if len(list) != 1 || list[0].ID != proj.ID || list[0].Name != "Persisted FPGA Design" {
		t.Fatalf("unexpected rehydrated project list: %+v", list)
	}
}
