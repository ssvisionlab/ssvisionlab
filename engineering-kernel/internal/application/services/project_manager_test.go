package services

import (
	"archive/zip"
	"bytes"
	"path/filepath"
	"strings"
	"testing"

	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"
)

type mockBroadcaster struct {
	events []string
}

func (mb *mockBroadcaster) Broadcast(eventType string, payload interface{}) {
	mb.events = append(mb.events, eventType)
}

func TestSessionProjectLifecycle(t *testing.T) {
	tmpDir := t.TempDir()
	sb, err := filesystem.NewSandbox(tmpDir)
	if err != nil {
		t.Fatalf("failed to create sandbox: %v", err)
	}

	broadcaster := &mockBroadcaster{}
	pm := NewSessionProjectManager(sb, broadcaster)

	// 1. Create Project
	proj, err := pm.CreateProject("my_project", "")
	if err != nil {
		t.Fatalf("failed to create project: %v", err)
	}
	if proj.Name != "my_project" {
		t.Errorf("expected project name 'my_project', got %q", proj.Name)
	}
	active := pm.GetActiveProject()
	if active == nil || active.Metadata.Name != "my_project" {
		t.Errorf("active project metadata name mismatch: %+v", active)
	}

	// 2. Rename Project
	err = pm.RenameProject(proj.ID, "renamed_project")
	if err != nil {
		t.Fatalf("rename failed: %v", err)
	}
	if active.Metadata.Name != "renamed_project" {
		t.Errorf("expected renamed name 'renamed_project', got %q", active.Metadata.Name)
	}

	// 3. Write categorized files
	err = pm.WriteFile(proj.ID, "top.v", []byte("module top; endmodule"))
	if err != nil {
		t.Errorf("failed to write top.v: %v", err)
	}
	err = pm.WriteFile(proj.ID, "tb_top.v", []byte("module tb_top; endmodule"))
	if err != nil {
		t.Errorf("failed to write tb_top.v: %v", err)
	}
	err = pm.WriteFile(proj.ID, "pinout.xdc", []byte("# constraints"))
	if err != nil {
		t.Errorf("failed to write pinout.xdc: %v", err)
	}
	err = pm.WriteFile(proj.ID, "readme.md", []byte("# Documentation"))
	if err != nil {
		t.Errorf("failed to write readme.md: %v", err)
	}

	// Verify categorization
	if len(active.Assets.HDLSources) != 1 || active.Assets.HDLSources[0].Path != "top.v" {
		t.Errorf("HDL source categorization failed: %+v", active.Assets.HDLSources)
	}
	if len(active.Assets.Testbenches) != 1 || active.Assets.Testbenches[0].Path != "tb_top.v" {
		t.Errorf("Testbench categorization failed: %+v", active.Assets.Testbenches)
	}
	if len(active.Assets.Constraints) != 1 || active.Assets.Constraints[0].Path != "pinout.xdc" {
		t.Errorf("Constraints categorization failed: %+v", active.Assets.Constraints)
	}
	if len(active.Assets.Documentation) != 1 || active.Assets.Documentation[0].Path != "readme.md" {
		t.Errorf("Documentation categorization failed: %+v", active.Assets.Documentation)
	}

	// 4. File operations (move & copy)
	err = pm.MoveFile(proj.ID, "readme.md", "docs/info.md")
	if err != nil {
		t.Errorf("move failed: %v", err)
	}
	if len(active.Assets.Documentation) != 1 || active.Assets.Documentation[0].Path != "docs/info.md" {
		t.Errorf("moved documentation path mismatch: %+v", active.Assets.Documentation)
	}

	err = pm.CopyFile(proj.ID, "top.v", "top_copy.v")
	if err != nil {
		t.Errorf("copy failed: %v", err)
	}
	if len(active.Assets.HDLSources) != 2 {
		t.Errorf("copied HDL source count mismatch: %+v", active.Assets.HDLSources)
	}

	// 5. Validation
	diags, err := pm.ValidateProject(proj.ID)
	if err != nil {
		t.Fatalf("validation failed: %v", err)
	}
	hasDuplicateModuleError := false
	for _, d := range diags {
		if d.Severity == "error" && strings.Contains(d.Message, "Duplicate module name") {
			hasDuplicateModuleError = true
		}
	}
	if !hasDuplicateModuleError {
		t.Errorf("expected duplicate module error (due to top_copy.v), none found")
	}

	// Resolve duplication to keep validation cleaner
	_ = pm.DeleteFile(proj.ID, "top_copy.v")

	// 6. Record Artifacts & Build Cleanup
	pm.RecordSessionArtifact(proj.ID, "elaborated.json", []byte(`{"modules": []}`))
	pm.LogManager.ReplaceLog(proj.ID, "compile.log", []byte("Compilation logs"))
	pm.ReportManager.ReplaceReport(proj.ID, "elaboration_report.txt", []byte("Elaborated details"))
	pm.WaveformManager.ReplaceWaveform(proj.ID, "simulation.vcd", []byte("VCD waveform"))

	if active.Artifacts.CompilerDiagnostics == nil || len(active.Artifacts.Logs) != 1 || len(active.Artifacts.Reports) != 1 || len(active.Artifacts.Waveforms) != 1 {
		t.Errorf("failed to record artifacts correctly: %+v", active.Artifacts)
	}

	// Trigger build manager cleanup
	pm.BuildManager.ClearPrevious(proj.ID)
	if active.Artifacts.CompilerDiagnostics != nil || len(active.Artifacts.Logs) != 0 || len(active.Artifacts.Reports) != 0 || len(active.Artifacts.Waveforms) != 0 {
		t.Errorf("build cleanup failed to clear artifacts: %+v", active.Artifacts)
	}

	// 7. Export Project
	_ = pm.WriteFile(proj.ID, "top.v", []byte("module top; endmodule"))
	pm.RecordSessionArtifact(proj.ID, "compile.log", []byte("Compilation logs"))
	zipBytes, err := pm.ExportProject(proj.ID, true, true, true, true)
	if err != nil {
		t.Fatalf("export failed: %v", err)
	}

	// Verify export zip contents
	zipReader, err := zip.NewReader(bytes.NewReader(zipBytes), int64(len(zipBytes)))
	if err != nil {
		t.Fatalf("invalid export zip: %v", err)
	}
	hasProjectJSON := false
	hasTopV := false
	for _, f := range zipReader.File {
		if f.Name == "project.json" {
			hasProjectJSON = true
		}
		if filepath.Base(f.Name) == "top.v" {
			hasTopV = true
		}
	}
	if !hasProjectJSON || !hasTopV {
		t.Errorf("export zip missing files: project.json=%t, top.v=%t", hasProjectJSON, hasTopV)
	}

	// 8. Import Project
	pm2 := NewSessionProjectManager(sb, broadcaster)
	imported, err := pm2.ImportProject(zipBytes)
	if err != nil {
		t.Fatalf("import failed: %v", err)
	}
	if imported.Metadata.Name != "renamed_project" {
		t.Errorf("imported project name mismatch: %q", imported.Metadata.Name)
	}
	if len(imported.Assets.HDLSources) != 1 || imported.Assets.HDLSources[0].Path != "top.v" {
		t.Errorf("imported project assets mismatch: %+v", imported.Assets.HDLSources)
	}
	if len(imported.Artifacts.Logs) != 1 || imported.Artifacts.Logs[0].Path != "compile.log" {
		t.Errorf("imported project logs mismatch: %+v", imported.Artifacts.Logs)
	}

	// 9. Verify emitted broadcaster events
	hasProjectCreated := false
	hasProjectExported := false
	hasProjectImported := false
	for _, ev := range broadcaster.events {
		if ev == "project.created" {
			hasProjectCreated = true
		}
		if ev == "project.exported" {
			hasProjectExported = true
		}
		if ev == "project.imported" {
			hasProjectImported = true
		}
	}
	if !hasProjectCreated || !hasProjectExported || !hasProjectImported {
		t.Errorf("broadcaster events missing: created=%t, exported=%t, imported=%t", hasProjectCreated, hasProjectExported, hasProjectImported)
	}
}

func TestProjectValidationDiagnostics(t *testing.T) {
	tmpDir := t.TempDir()
	sb, err := filesystem.NewSandbox(tmpDir)
	if err != nil {
		t.Fatalf("failed to create sandbox: %v", err)
	}

	broadcaster := &mockBroadcaster{}
	pm := NewSessionProjectManager(sb, broadcaster)
	proj, _ := pm.CreateProject("validate_test", "")

	// Missing files check
	diags, _ := pm.ValidateProject(proj.ID)
	hasMissingHDL := false
	hasMissingTB := false
	hasMissingConstraints := false
	for _, d := range diags {
		if strings.Contains(d.Message, "Missing HDL source") {
			hasMissingHDL = true
		}
		if strings.Contains(d.Message, "Missing testbench") {
			hasMissingTB = true
		}
		if strings.Contains(d.Message, "Missing constraint") {
			hasMissingConstraints = true
		}
	}
	if !hasMissingHDL || !hasMissingTB || !hasMissingConstraints {
		t.Errorf("missing asset warnings failed: hdl=%t, tb=%t, constraints=%t", hasMissingHDL, hasMissingTB, hasMissingConstraints)
	}

	// Write broken design files
	_ = pm.WriteFile(proj.ID, "design.v", []byte(`
module top;
    sub u_sub ();
endmodule
`))
	_ = pm.WriteFile(proj.ID, "tb_design.v", []byte("module tb; endmodule"))
	_ = pm.WriteFile(proj.ID, "pinout.xdc", []byte(""))

	diags, _ = pm.ValidateProject(proj.ID)
	hasBrokenReference := false
	for _, d := range diags {
		if strings.Contains(d.Message, "Broken module reference") {
			hasBrokenReference = true
		}
	}
	if !hasBrokenReference {
		t.Errorf("expected broken reference diagnostic error, got: %+v", diags)
	}
}

func TestProjectsRemainIsolatedByID(t *testing.T) {
	sandbox, err := filesystem.NewSandbox(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}

	pm := NewSessionProjectManager(sandbox, &mockBroadcaster{})

	first, err := pm.CreateProject("first", "")
	if err != nil {
		t.Fatal(err)
	}
	second, err := pm.CreateProject("second", "")
	if err != nil {
		t.Fatal(err)
	}

	if err := pm.WriteFile(first.ID, "top.v", []byte("module first; endmodule")); err != nil {
		t.Fatal(err)
	}
	if err := pm.WriteFile(second.ID, "top.v", []byte("module second; endmodule")); err != nil {
		t.Fatal(err)
	}

	firstWorkspace, err := pm.GetWorkspace(first.ID)
	if err != nil {
		t.Fatal(err)
	}
	secondWorkspace, err := pm.GetWorkspace(second.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got := string(firstWorkspace.Files[0].Content); got != "module first; endmodule" {
		t.Fatalf("first project's content changed: %q", got)
	}
	if got := string(secondWorkspace.Files[0].Content); got != "module second; endmodule" {
		t.Fatalf("second project's content changed: %q", got)
	}

	pm.RecordSessionArtifact(first.ID, "netlist.json", []byte(`{"project":"first"}`))
	if pm.GetProject(second.ID).Artifacts.Netlists != nil {
		t.Fatal("artifact from first project leaked to second project")
	}

	if err := pm.DeleteProject(first.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := pm.GetWorkspace(second.ID); err != nil {
		t.Fatalf("deleting first project affected second: %v", err)
	}
}

func TestProjectOwnershipIsScopedToFirebaseUID(t *testing.T) {
	sandbox, err := filesystem.NewSandbox(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	pm := NewSessionProjectManager(sandbox, &mockBroadcaster{})

	aliceProject, err := pm.CreateProject("alice-project", "")
	if err != nil {
		t.Fatal(err)
	}
	if err := pm.SetProjectOwner(aliceProject.ID, "alice"); err != nil {
		t.Fatal(err)
	}
	bobProject, err := pm.CreateProject("bob-project", "")
	if err != nil {
		t.Fatal(err)
	}
	if err := pm.SetProjectOwner(bobProject.ID, "bob"); err != nil {
		t.Fatal(err)
	}

	if !pm.CanAccessProject(aliceProject.ID, "alice") {
		t.Fatal("owner should be able to access their project")
	}
	if pm.CanAccessProject(aliceProject.ID, "bob") {
		t.Fatal("another user must not access the project")
	}

	aliceProjects, err := pm.ListProjectsForOwner("alice")
	if err != nil {
		t.Fatal(err)
	}
	if len(aliceProjects) != 1 || aliceProjects[0].ID != aliceProject.ID {
		t.Fatalf("unexpected Alice project list: %+v", aliceProjects)
	}
	if err := pm.SetProjectOwner(aliceProject.ID, "bob"); err == nil {
		t.Fatal("project ownership must not be reassigned")
	}
}
