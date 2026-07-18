package services

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"ssvisionlab/engineering-kernel/internal/domain"
	"ssvisionlab/engineering-kernel/internal/engineering/parser"
	"ssvisionlab/engineering-kernel/internal/infrastructure/filesystem"

	"github.com/google/uuid"
)

// SessionProjectMetadata holds the active project properties.
type SessionProjectMetadata struct {
	Name             string    `json:"name"`
	Description      string    `json:"description"`
	Version          string    `json:"version"`
	TargetBoard      string    `json:"targetBoard"`
	TargetFPGA       string    `json:"targetFPGA"`
	HDLLanguage      string    `json:"hdlLanguage"`
	ConstraintFormat string    `json:"constraintFormat"`
	TopModule        string    `json:"topModule,omitempty"`
	CreatedTime      time.Time `json:"createdTime"`
	LastModified     time.Time `json:"lastModified"`
}

// SessionProjectAssets holds the user-created source files.
type SessionProjectAssets struct {
	HDLSources    []domain.File `json:"hdlSources"`
	Testbenches   []domain.File `json:"testbenches"`
	Constraints   []domain.File `json:"constraints"`
	Documentation []domain.File `json:"documentation"`
}

// SessionProjectArtifacts holds the generated files and compiler diagnostics.
type SessionProjectArtifacts struct {
	CompilerDiagnostics interface{}   `json:"compilerDiagnostics,omitempty"`
	SimulationOutputs   interface{}   `json:"simulationOutputs,omitempty"`
	BehavioralRTL       interface{}   `json:"behavioralRTL,omitempty"`
	Netlists            interface{}   `json:"netlists,omitempty"`
	RTLGraph            interface{}   `json:"rtlGraph,omitempty"`
	Reports             []domain.File `json:"reports"`
	Waveforms           []domain.File `json:"waveforms"`
	Logs                []domain.File `json:"logs"`
}

// SessionProject represents the active project in memory.
type SessionProject struct {
	ID        string                  `json:"id"`
	Metadata  SessionProjectMetadata  `json:"metadata"`
	Assets    SessionProjectAssets    `json:"assets"`
	Artifacts SessionProjectArtifacts `json:"artifacts"`
}

// SessionProjectManager implements ProjectService and repositories.WorkspaceRepository.
type SessionProjectManager struct {
	mutex            sync.RWMutex
	activeProject    *SessionProject
	sandbox          *filesystem.Sandbox
	broadcaster      Broadcaster

	BuildManager     *BuildManager
	LogManager       *LogManager
	ReportManager    *ReportManager
	WaveformManager  *WaveformManager
}

// NewSessionProjectManager initializes the SessionProjectManager.
func NewSessionProjectManager(sandbox *filesystem.Sandbox, broadcaster Broadcaster) *SessionProjectManager {
	pm := &SessionProjectManager{
		sandbox:     sandbox,
		broadcaster: broadcaster,
	}
	pm.BuildManager = &BuildManager{pm: pm}
	pm.LogManager = &LogManager{pm: pm}
	pm.ReportManager = &ReportManager{pm: pm}
	pm.WaveformManager = &WaveformManager{pm: pm}
	return pm
}

// GetActiveProject returns the live SessionProject model.
func (pm *SessionProjectManager) GetActiveProject() *SessionProject {
	pm.mutex.RLock()
	defer pm.mutex.RUnlock()
	return pm.activeProject
}

func (pm *SessionProjectManager) findExamplesDir() (string, error) {
	cwd, err := os.Getwd()
	if err != nil {
		return "", err
	}

	dir := cwd
	for {
		target := filepath.Join(dir, "examples")
		if info, err := os.Stat(target); err == nil && info.IsDir() {
			return target, nil
		}

		parent := filepath.Dir(dir)
		if parent == dir {
			break
		}
		dir = parent
	}

	// Fallback to relative if not found
	return "examples", nil
}

// CreateProject creates a new active session project.
func (pm *SessionProjectManager) loadExampleAssets(example string) ([]domain.File, []domain.File, error) {
	baseDir, err := pm.findExamplesDir()
	if err != nil {
		return nil, nil, err
	}
	dirPath := filepath.Join(baseDir, example)
	entries, err := os.ReadDir(dirPath)
	if err != nil {
		return nil, nil, fmt.Errorf("example %q not found: %w", example, err)
	}

	var hdlSources []domain.File
	var testbenches []domain.File

	for _, entry := range entries {
		if !entry.IsDir() {
			filePath := filepath.Join(dirPath, entry.Name())
			content, err := os.ReadFile(filePath)
			if err != nil {
				return nil, nil, err
			}
			lowerName := strings.ToLower(entry.Name())
			file := domain.File{Path: entry.Name(), Content: content}
			if strings.Contains(lowerName, "tb") || strings.Contains(lowerName, "testbench") || strings.Contains(lowerName, "_tb") {
				testbenches = append(testbenches, file)
			} else {
				hdlSources = append(hdlSources, file)
			}
		}
	}
	return hdlSources, testbenches, nil
}

func (pm *SessionProjectManager) CreateProject(name string, example string) (*domain.Project, error) {
	var hdlSources []domain.File
	var testbenches []domain.File
	var topModule string

	if example != "" {
		var err error
		hdlSources, testbenches, err = pm.loadExampleAssets(example)
		if err != nil {
			return nil, err
		}
		topModule = "top"
	}

	pm.mutex.Lock()
	defer pm.mutex.Unlock()

	pm.activeProject = &SessionProject{
		ID: uuid.New().String(),
		Metadata: SessionProjectMetadata{
			Name:             name,
			Description:      "Session-based engineering project",
			Version:          "1.0.0",
			TargetBoard:      "De10-Lite",
			TargetFPGA:       "MAX 10",
			HDLLanguage:      "Verilog",
			ConstraintFormat: "XDC",
			TopModule:        topModule,
			CreatedTime:      time.Now(),
			LastModified:     time.Now(),
		},
		Assets: SessionProjectAssets{
			HDLSources:    hdlSources,
			Testbenches:   testbenches,
			Constraints:   []domain.File{},
			Documentation: []domain.File{},
		},
		Artifacts: SessionProjectArtifacts{
			Reports:   []domain.File{},
			Waveforms: []domain.File{},
			Logs:      []domain.File{},
		},
	}

	pm.broadcaster.Broadcast("project.created", pm.activeProject.ID)

	// Write files to disk if we loaded an example design
	if example != "" {
		_ = pm.sandbox.Remove(filepath.Join("projects", pm.activeProject.ID, "workspace"))
		for _, f := range append(hdlSources, testbenches...) {
			subPath := filepath.Join("projects", pm.activeProject.ID, "workspace", f.Path)
			_ = pm.sandbox.WriteFile(subPath, f.Content)
		}
	}

	return &domain.Project{
		ID:        pm.activeProject.ID,
		Name:      pm.activeProject.Metadata.Name,
		TopModule: pm.activeProject.Metadata.TopModule,
		CreatedAt: pm.activeProject.Metadata.CreatedTime,
		UpdatedAt: pm.activeProject.Metadata.LastModified,
	}, nil
}

// OpenProject retrieves or initializes the active session project.
func (pm *SessionProjectManager) OpenProject(id string) (*domain.Project, error) {
	pm.mutex.Lock()
	defer pm.mutex.Unlock()

	if pm.activeProject == nil || pm.activeProject.ID != id {
		pm.activeProject = &SessionProject{
			ID: id,
			Metadata: SessionProjectMetadata{
				Name:             "Active Project",
				Description:      "Session-based engineering project",
				Version:          "1.0.0",
				TargetBoard:      "basys3",
				TargetFPGA:       "Artix-7",
				HDLLanguage:      "Verilog",
				ConstraintFormat: "XDC",
				CreatedTime:      time.Now(),
				LastModified:     time.Now(),
			},
			Assets: SessionProjectAssets{
				HDLSources:    []domain.File{},
				Testbenches:   []domain.File{},
				Constraints:   []domain.File{},
				Documentation: []domain.File{},
			},
			Artifacts: SessionProjectArtifacts{
				Reports:   []domain.File{},
				Waveforms: []domain.File{},
				Logs:      []domain.File{},
			},
		}
	}

	return &domain.Project{
		ID:        pm.activeProject.ID,
		Name:      pm.activeProject.Metadata.Name,
		TopModule: pm.activeProject.Metadata.TopModule,
		CreatedAt: pm.activeProject.Metadata.CreatedTime,
		UpdatedAt: pm.activeProject.Metadata.LastModified,
	}, nil
}

func (pm *SessionProjectManager) SetTopModule(id, topModule string) error {
	pm.mutex.Lock()
	defer pm.mutex.Unlock()

	if pm.activeProject == nil || pm.activeProject.ID != id {
		return fmt.Errorf("project not found or inactive in session")
	}

	pm.activeProject.Metadata.TopModule = topModule
	pm.activeProject.Metadata.LastModified = time.Now()
	pm.broadcaster.Broadcast("project.modified", pm.activeProject.ID)
	return nil
}

// RenameProject renames the active session project.
func (pm *SessionProjectManager) RenameProject(id, newName string) error {
	pm.mutex.Lock()
	defer pm.mutex.Unlock()

	if pm.activeProject == nil || pm.activeProject.ID != id {
		return fmt.Errorf("project not found or inactive in session")
	}

	pm.activeProject.Metadata.Name = newName
	pm.activeProject.Metadata.LastModified = time.Now()

	pm.broadcaster.Broadcast("project.renamed", pm.activeProject.ID)
	return nil
}

// DeleteProject deletes the active session project.
func (pm *SessionProjectManager) DeleteProject(id string) error {
	pm.mutex.Lock()
	defer pm.mutex.Unlock()

	if pm.activeProject == nil || pm.activeProject.ID != id {
		return fmt.Errorf("project not found or inactive in session")
	}

	// Wipe sandbox storage
	_ = pm.sandbox.Remove(filepath.Join("projects", id))

	pm.activeProject = nil
	return nil
}

// CloneProject clones the active project into a new session.
func (pm *SessionProjectManager) CloneProject(sourceID, newName string) (*domain.Project, error) {
	pm.mutex.Lock()
	defer pm.mutex.Unlock()

	if pm.activeProject == nil || pm.activeProject.ID != sourceID {
		return nil, fmt.Errorf("source project not found or inactive in session")
	}

	clonedID := uuid.New().String()
	cloned := &SessionProject{
		ID: clonedID,
		Metadata: SessionProjectMetadata{
			Name:             newName,
			Description:      pm.activeProject.Metadata.Description,
			Version:          pm.activeProject.Metadata.Version,
			TargetBoard:      pm.activeProject.Metadata.TargetBoard,
			TargetFPGA:       pm.activeProject.Metadata.TargetFPGA,
			HDLLanguage:      pm.activeProject.Metadata.HDLLanguage,
			ConstraintFormat: pm.activeProject.Metadata.ConstraintFormat,
			CreatedTime:      time.Now(),
			LastModified:     time.Now(),
		},
		Assets: SessionProjectAssets{
			HDLSources:    append([]domain.File{}, pm.activeProject.Assets.HDLSources...),
			Testbenches:   append([]domain.File{}, pm.activeProject.Assets.Testbenches...),
			Constraints:   append([]domain.File{}, pm.activeProject.Assets.Constraints...),
			Documentation: append([]domain.File{}, pm.activeProject.Assets.Documentation...),
		},
		Artifacts: SessionProjectArtifacts{
			CompilerDiagnostics: pm.activeProject.Artifacts.CompilerDiagnostics,
			SimulationOutputs:   pm.activeProject.Artifacts.SimulationOutputs,
			BehavioralRTL:       pm.activeProject.Artifacts.BehavioralRTL,
			Netlists:            pm.activeProject.Artifacts.Netlists,
			RTLGraph:            pm.activeProject.Artifacts.RTLGraph,
			Reports:             append([]domain.File{}, pm.activeProject.Artifacts.Reports...),
			Waveforms:           append([]domain.File{}, pm.activeProject.Artifacts.Waveforms...),
			Logs:                append([]domain.File{}, pm.activeProject.Artifacts.Logs...),
		},
	}

	pm.activeProject = cloned
	pm.syncAssetsToDisk()

	pm.broadcaster.Broadcast("project.created", pm.activeProject.ID)

	return &domain.Project{
		ID:        pm.activeProject.ID,
		Name:      pm.activeProject.Metadata.Name,
		CreatedAt: pm.activeProject.Metadata.CreatedTime,
		UpdatedAt: pm.activeProject.Metadata.LastModified,
	}, nil
}

// ListProjects lists the active session projects.
func (pm *SessionProjectManager) ListProjects() ([]*domain.Project, error) {
	pm.mutex.RLock()
	defer pm.mutex.RUnlock()

	var projects []*domain.Project
	if pm.activeProject != nil {
		projects = append(projects, &domain.Project{
			ID:        pm.activeProject.ID,
			Name:      pm.activeProject.Metadata.Name,
			CreatedAt: pm.activeProject.Metadata.CreatedTime,
			UpdatedAt: pm.activeProject.Metadata.LastModified,
		})
	}
	return projects, nil
}

// GetWorkspace constructs a Workspace from active assets.
func (pm *SessionProjectManager) GetWorkspace(projectID string) (*domain.Workspace, error) {
	pm.mutex.RLock()
	defer pm.mutex.RUnlock()

	if pm.activeProject == nil || pm.activeProject.ID != projectID {
		return nil, fmt.Errorf("project not found or inactive in session")
	}

	var files []domain.File
	files = append(files, pm.activeProject.Assets.HDLSources...)
	files = append(files, pm.activeProject.Assets.Testbenches...)
	files = append(files, pm.activeProject.Assets.Constraints...)
	files = append(files, pm.activeProject.Assets.Documentation...)

	return &domain.Workspace{
		ProjectID: projectID,
		Files:     files,
	}, nil
}

// SaveWorkspace implements repositories.WorkspaceRepository.
func (pm *SessionProjectManager) SaveWorkspace(workspace *domain.Workspace) error {
	pm.mutex.Lock()
	defer pm.mutex.Unlock()

	if pm.activeProject == nil || pm.activeProject.ID != workspace.ProjectID {
		return fmt.Errorf("project not found or inactive in session")
	}

	pm.activeProject.Assets.HDLSources = []domain.File{}
	pm.activeProject.Assets.Testbenches = []domain.File{}
	pm.activeProject.Assets.Constraints = []domain.File{}
	pm.activeProject.Assets.Documentation = []domain.File{}

	for _, file := range workspace.Files {
		pm.categorizeFile(file.Path, file.Content)
	}

	pm.syncAssetsToDisk()
	return nil
}

// ReadFile returns the content of an asset.
func (pm *SessionProjectManager) ReadFile(projectID, path string) ([]byte, error) {
	pm.mutex.RLock()
	defer pm.mutex.RUnlock()

	if pm.activeProject == nil || pm.activeProject.ID != projectID {
		return nil, fmt.Errorf("project not found or inactive in session")
	}

	all := append([]domain.File{}, pm.activeProject.Assets.HDLSources...)
	all = append(all, pm.activeProject.Assets.Testbenches...)
	all = append(all, pm.activeProject.Assets.Constraints...)
	all = append(all, pm.activeProject.Assets.Documentation...)

	for _, f := range all {
		if f.Path == path {
			return f.Content, nil
		}
	}
	return nil, fmt.Errorf("file %q not found", path)
}

// WriteFile writes a new or updated asset.
func (pm *SessionProjectManager) WriteFile(projectID, path string, content []byte) error {
	pm.mutex.Lock()
	defer pm.mutex.Unlock()

	if pm.activeProject == nil || pm.activeProject.ID != projectID {
		return fmt.Errorf("project not found or inactive in session")
	}

	pm.categorizeFile(path, content)

	subPath := filepath.Join("projects", projectID, "workspace", path)
	err := pm.sandbox.WriteFile(subPath, content)
	if err == nil {
		pm.broadcaster.Broadcast("project.modified", pm.activeProject.ID)
	}
	return err
}

// DeleteFile deletes an asset.
func (pm *SessionProjectManager) DeleteFile(projectID, path string) error {
	pm.mutex.Lock()
	defer pm.mutex.Unlock()

	if pm.activeProject == nil || pm.activeProject.ID != projectID {
		return fmt.Errorf("project not found or inactive in session")
	}

	pm.removeFileFromAssets(path)

	subPath := filepath.Join("projects", projectID, "workspace", path)
	err := pm.sandbox.Remove(subPath)
	if err == nil {
		pm.broadcaster.Broadcast("project.modified", pm.activeProject.ID)
	}
	return err
}

// MoveFile moves/renames an asset.
func (pm *SessionProjectManager) MoveFile(projectID, oldPath, newPath string) error {
	pm.mutex.Lock()
	defer pm.mutex.Unlock()

	if pm.activeProject == nil || pm.activeProject.ID != projectID {
		return fmt.Errorf("project not found or inactive in session")
	}

	content, err := pm.readAssetContentNoLock(oldPath)
	if err != nil {
		return err
	}

	pm.removeFileFromAssets(oldPath)
	pm.categorizeFile(newPath, content)

	absOld, err1 := pm.sandbox.ResolvePath(filepath.Join("projects", projectID, "workspace", oldPath))
	absNew, err2 := pm.sandbox.ResolvePath(filepath.Join("projects", projectID, "workspace", newPath))
	if err1 == nil && err2 == nil {
		_ = os.MkdirAll(filepath.Dir(absNew), 0755)
		_ = os.Rename(absOld, absNew)
	}

	pm.broadcaster.Broadcast("project.modified", pm.activeProject.ID)
	return nil
}

// CopyFile copies an asset.
func (pm *SessionProjectManager) CopyFile(projectID, srcPath, destPath string) error {
	pm.mutex.Lock()
	defer pm.mutex.Unlock()

	if pm.activeProject == nil || pm.activeProject.ID != projectID {
		return fmt.Errorf("project not found or inactive in session")
	}

	content, err := pm.readAssetContentNoLock(srcPath)
	if err != nil {
		return err
	}

	pm.categorizeFile(destPath, content)

	absSrc, err1 := pm.sandbox.ResolvePath(filepath.Join("projects", projectID, "workspace", srcPath))
	absDest, err2 := pm.sandbox.ResolvePath(filepath.Join("projects", projectID, "workspace", destPath))
	if err1 == nil && err2 == nil {
		_ = os.MkdirAll(filepath.Dir(absDest), 0755)
		data, err := os.ReadFile(absSrc)
		if err == nil {
			_ = os.WriteFile(absDest, data, 0644)
		}
	}

	pm.broadcaster.Broadcast("project.modified", pm.activeProject.ID)
	return nil
}

// ExportProject packs the active project files into a downloadable ZIP archive.
func (pm *SessionProjectManager) ExportProject(incBuild, incReports, incWaveforms, incLogs bool) ([]byte, error) {
	pm.mutex.RLock()
	defer pm.mutex.RUnlock()

	if pm.activeProject == nil {
		return nil, fmt.Errorf("no active project")
	}

	var buf bytes.Buffer
	zipWriter := zip.NewWriter(&buf)

	exportedProject := *pm.activeProject
	exportedProject.Artifacts = SessionProjectArtifacts{
		Reports:   []domain.File{},
		Waveforms: []domain.File{},
		Logs:      []domain.File{},
	}

	if incBuild {
		exportedProject.Artifacts.CompilerDiagnostics = pm.activeProject.Artifacts.CompilerDiagnostics
		exportedProject.Artifacts.SimulationOutputs = pm.activeProject.Artifacts.SimulationOutputs
		exportedProject.Artifacts.BehavioralRTL = pm.activeProject.Artifacts.BehavioralRTL
		exportedProject.Artifacts.Netlists = pm.activeProject.Artifacts.Netlists
		exportedProject.Artifacts.RTLGraph = pm.activeProject.Artifacts.RTLGraph
	}

	if incReports {
		exportedProject.Artifacts.Reports = pm.activeProject.Artifacts.Reports
	}
	if incWaveforms {
		exportedProject.Artifacts.Waveforms = pm.activeProject.Artifacts.Waveforms
	}
	if incLogs {
		exportedProject.Artifacts.Logs = pm.activeProject.Artifacts.Logs
	}

	projectJSON, err := json.MarshalIndent(exportedProject, "", "  ")
	if err != nil {
		return nil, err
	}
	w, err := zipWriter.Create("project.json")
	if err != nil {
		return nil, err
	}
	if _, err := w.Write(projectJSON); err != nil {
		return nil, err
	}

	writeFilesToZip := func(files []domain.File, categoryDir string) error {
		for _, f := range files {
			w, err := zipWriter.Create(filepath.Join("src", categoryDir, f.Path))
			if err != nil {
				return err
			}
			if _, err := w.Write(f.Content); err != nil {
				return err
			}
		}
		return nil
	}

	if err := writeFilesToZip(pm.activeProject.Assets.HDLSources, "hdl"); err != nil {
		return nil, err
	}
	if err := writeFilesToZip(pm.activeProject.Assets.Testbenches, "tb"); err != nil {
		return nil, err
	}
	if err := writeFilesToZip(pm.activeProject.Assets.Constraints, "constraints"); err != nil {
		return nil, err
	}
	if err := writeFilesToZip(pm.activeProject.Assets.Documentation, "docs"); err != nil {
		return nil, err
	}

	if err := zipWriter.Close(); err != nil {
		return nil, err
	}

	pm.broadcaster.Broadcast("project.exported", pm.activeProject.ID)
	return buf.Bytes(), nil
}

// ImportProject unpacks a ZIP archive to reconstruct the active SessionProject.
func (pm *SessionProjectManager) ImportProject(zipData []byte) (*SessionProject, error) {
	zipReader, err := zip.NewReader(bytes.NewReader(zipData), int64(len(zipData)))
	if err != nil {
		return nil, fmt.Errorf("invalid zip file: %w", err)
	}

	var projectJSONFile *zip.File
	for _, f := range zipReader.File {
		if f.Name == "project.json" {
			projectJSONFile = f
			break
		}
	}

	if projectJSONFile == nil {
		return nil, fmt.Errorf("missing project.json in zip package")
	}

	r, err := projectJSONFile.Open()
	if err != nil {
		return nil, err
	}
	defer r.Close()

	data, err := io.ReadAll(r)
	if err != nil {
		return nil, err
	}

	var importedProject SessionProject
	if err := json.Unmarshal(data, &importedProject); err != nil {
		return nil, fmt.Errorf("failed to parse project.json: %w", err)
	}

	pm.mutex.Lock()
	pm.activeProject = &importedProject
	pm.activeProject.Metadata.LastModified = time.Now()
	pm.mutex.Unlock()

	pm.syncAssetsToDisk()

	pm.broadcaster.Broadcast("project.imported", importedProject.ID)
	return &importedProject, nil
}

// ProjectDiagnostic holds a diagnostic result.
type ProjectDiagnostic struct {
	Severity string `json:"severity"` // "error" | "warning"
	Message  string `json:"message"`
	File     string `json:"file,omitempty"`
}

// ValidateProject checks active project assets for common design anomalies.
func (pm *SessionProjectManager) ValidateProject() ([]ProjectDiagnostic, error) {
	pm.mutex.RLock()
	defer pm.mutex.RUnlock()

	if pm.activeProject == nil {
		return nil, fmt.Errorf("no active project")
	}

	var diagnostics []ProjectDiagnostic

	if len(pm.activeProject.Assets.HDLSources) == 0 {
		diagnostics = append(diagnostics, ProjectDiagnostic{
			Severity: "error",
			Message:  "Missing HDL source files in the project",
		})
	}

	if len(pm.activeProject.Assets.Testbenches) == 0 {
		diagnostics = append(diagnostics, ProjectDiagnostic{
			Severity: "warning",
			Message:  "Missing testbench files in the project",
		})
	}

	if len(pm.activeProject.Assets.Constraints) == 0 {
		diagnostics = append(diagnostics, ProjectDiagnostic{
			Severity: "warning",
			Message:  "Missing constraint files (XDC/UCF) in the project",
		})
	}

	filenameMap := make(map[string]string)
	allFiles := append([]domain.File{}, pm.activeProject.Assets.HDLSources...)
	allFiles = append(allFiles, pm.activeProject.Assets.Testbenches...)
	allFiles = append(allFiles, pm.activeProject.Assets.Constraints...)
	allFiles = append(allFiles, pm.activeProject.Assets.Documentation...)

	for _, f := range allFiles {
		base := filepath.Base(f.Path)
		if existingPath, ok := filenameMap[base]; ok {
			diagnostics = append(diagnostics, ProjectDiagnostic{
				Severity: "error",
				Message:  fmt.Sprintf("Duplicate filename %q detected: %q and %q", base, existingPath, f.Path),
				File:     f.Path,
			})
		} else {
			filenameMap[base] = f.Path
		}
	}

	for _, f := range pm.activeProject.Assets.Constraints {
		ext := strings.ToLower(filepath.Ext(f.Path))
		if ext != ".xdc" && ext != ".ucf" {
			diagnostics = append(diagnostics, ProjectDiagnostic{
				Severity: "error",
				Message:  fmt.Sprintf("Invalid constraint file format: %q (must be .xdc or .ucf)", f.Path),
				File:     f.Path,
			})
		}
	}

	var allModules []parser.ElaboratedModule
	moduleFiles := make(map[string]string)
	var parseErrors []string

	for _, file := range pm.activeProject.Assets.HDLSources {
		model, err := parser.ElaborateSource(string(file.Content), file.Path)
		if err != nil {
			parseErrors = append(parseErrors, fmt.Sprintf("%s: %v", file.Path, err))
			continue
		}
		if model != nil {
			for _, mod := range model.Modules {
				allModules = append(allModules, mod)
				if existingFile, ok := moduleFiles[mod.Name]; ok {
					diagnostics = append(diagnostics, ProjectDiagnostic{
						Severity: "error",
						Message:  fmt.Sprintf("Duplicate module name %q detected in %q and %q", mod.Name, existingFile, file.Path),
						File:     file.Path,
					})
				} else {
					moduleFiles[mod.Name] = file.Path
				}
			}
		}
	}

	instantiatedModules := make(map[string]bool)
	for _, mod := range allModules {
		for _, inst := range mod.Instances {
			instantiatedModules[inst.ModuleName] = true
			if _, ok := moduleFiles[inst.ModuleName]; !ok {
				diagnostics = append(diagnostics, ProjectDiagnostic{
					Severity: "error",
					Message:  fmt.Sprintf("Broken module reference: instance %q instantiates undefined module %q", inst.InstanceName, inst.ModuleName),
					File:     moduleFiles[mod.Name],
				})
			}
		}
	}

	if len(allModules) > 0 {
		var topModules []string
		for _, mod := range allModules {
			if !instantiatedModules[mod.Name] {
				topModules = append(topModules, mod.Name)
			}
		}
		if len(topModules) == 0 {
			diagnostics = append(diagnostics, ProjectDiagnostic{
				Severity: "error",
				Message:  "Missing top-level module (circular instantiations detected or no top module found)",
			})
		}
	}

	return diagnostics, nil
}

// RecordSessionArtifact handles incoming build/compilation artifacts.
func (pm *SessionProjectManager) RecordSessionArtifact(path string, content []byte) {
	pm.mutex.Lock()
	defer pm.mutex.Unlock()

	if pm.activeProject == nil {
		return
	}

	name := filepath.Base(path)
	switch name {
	case "elaborated.json":
		var model interface{}
		if err := json.Unmarshal(content, &model); err == nil {
			pm.activeProject.Artifacts.CompilerDiagnostics = model
		}
	case "BehavioralRTL.json":
		var model interface{}
		if err := json.Unmarshal(content, &model); err == nil {
			pm.activeProject.Artifacts.BehavioralRTL = model
		}
	case "netlist.json":
		var model interface{}
		if err := json.Unmarshal(content, &model); err == nil {
			pm.activeProject.Artifacts.Netlists = model
		}
	case "rtl_graph.json":
		var model interface{}
		if err := json.Unmarshal(content, &model); err == nil {
			pm.activeProject.Artifacts.RTLGraph = model
		}
	case "compile.log", "simulation.log", "synthesis.log":
		found := false
		for idx, f := range pm.activeProject.Artifacts.Logs {
			if f.Path == name {
				pm.activeProject.Artifacts.Logs[idx].Content = content
				found = true
				break
			}
		}
		if !found {
			pm.activeProject.Artifacts.Logs = append(pm.activeProject.Artifacts.Logs, domain.File{
				Path:    name,
				Content: content,
			})
		}
		pm.broadcaster.Broadcast("logs.updated", pm.activeProject.ID)
	case "behavioral_rtl_report.txt", "elaboration_report.txt", "drc_report.txt":
		found := false
		for idx, f := range pm.activeProject.Artifacts.Reports {
			if f.Path == name {
				pm.activeProject.Artifacts.Reports[idx].Content = content
				found = true
				break
			}
		}
		if !found {
			pm.activeProject.Artifacts.Reports = append(pm.activeProject.Artifacts.Reports, domain.File{
				Path:    name,
				Content: content,
			})
		}
		pm.broadcaster.Broadcast("reports.updated", pm.activeProject.ID)
	case "simulation.vcd":
		found := false
		for idx, f := range pm.activeProject.Artifacts.Waveforms {
			if f.Path == name {
				pm.activeProject.Artifacts.Waveforms[idx].Content = content
				found = true
				break
			}
		}
		if !found {
			pm.activeProject.Artifacts.Waveforms = append(pm.activeProject.Artifacts.Waveforms, domain.File{
				Path:    name,
				Content: content,
			})
		}
		pm.broadcaster.Broadcast("waveforms.updated", pm.activeProject.ID)
	}

	pm.broadcaster.Broadcast("artifacts.updated", pm.activeProject.ID)
}

func (pm *SessionProjectManager) categorizeFile(path string, content []byte) {
	lowerPath := strings.ToLower(path)
	file := domain.File{Path: path, Content: content}

	pm.removeFileFromAssets(path)

	if strings.HasSuffix(lowerPath, ".v") || strings.HasSuffix(lowerPath, ".sv") {
		if strings.Contains(lowerPath, "tb") || strings.Contains(lowerPath, "testbench") || strings.Contains(lowerPath, "_tb") || strings.HasPrefix(lowerPath, "tb_") {
			pm.activeProject.Assets.Testbenches = append(pm.activeProject.Assets.Testbenches, file)
		} else {
			pm.activeProject.Assets.HDLSources = append(pm.activeProject.Assets.HDLSources, file)
		}
	} else if strings.HasSuffix(lowerPath, ".xdc") || strings.HasSuffix(lowerPath, ".ucf") {
		pm.activeProject.Assets.Constraints = append(pm.activeProject.Assets.Constraints, file)
	} else if strings.HasSuffix(lowerPath, ".txt") || strings.HasSuffix(lowerPath, ".md") || strings.HasSuffix(lowerPath, ".pdf") {
		pm.activeProject.Assets.Documentation = append(pm.activeProject.Assets.Documentation, file)
	} else {
		pm.activeProject.Assets.HDLSources = append(pm.activeProject.Assets.HDLSources, file)
	}

	pm.activeProject.Metadata.LastModified = time.Now()
}

func (pm *SessionProjectManager) removeFileFromAssets(path string) {
	removeFromList := func(list []domain.File) []domain.File {
		var newList []domain.File
		for _, f := range list {
			if f.Path != path && filepath.Base(f.Path) != filepath.Base(path) {
				newList = append(newList, f)
			}
		}
		return newList
	}

	pm.activeProject.Assets.HDLSources = removeFromList(pm.activeProject.Assets.HDLSources)
	pm.activeProject.Assets.Testbenches = removeFromList(pm.activeProject.Assets.Testbenches)
	pm.activeProject.Assets.Constraints = removeFromList(pm.activeProject.Assets.Constraints)
	pm.activeProject.Assets.Documentation = removeFromList(pm.activeProject.Assets.Documentation)
}

func (pm *SessionProjectManager) readAssetContentNoLock(path string) ([]byte, error) {
	all := append([]domain.File{}, pm.activeProject.Assets.HDLSources...)
	all = append(all, pm.activeProject.Assets.Testbenches...)
	all = append(all, pm.activeProject.Assets.Constraints...)
	all = append(all, pm.activeProject.Assets.Documentation...)

	for _, f := range all {
		if f.Path == path || filepath.Base(f.Path) == filepath.Base(path) {
			return f.Content, nil
		}
	}
	return nil, fmt.Errorf("file %q not found", path)
}

func (pm *SessionProjectManager) syncAssetsToDisk() {
	if pm.activeProject == nil {
		return
	}
	_ = pm.sandbox.Remove(filepath.Join("projects", pm.activeProject.ID, "workspace"))

	allFiles := append([]domain.File{}, pm.activeProject.Assets.HDLSources...)
	allFiles = append(allFiles, pm.activeProject.Assets.Testbenches...)
	allFiles = append(allFiles, pm.activeProject.Assets.Constraints...)
	allFiles = append(allFiles, pm.activeProject.Assets.Documentation...)

	for _, f := range allFiles {
		subPath := filepath.Join("projects", pm.activeProject.ID, "workspace", f.Path)
		_ = pm.sandbox.WriteFile(subPath, f.Content)
	}
}

// BuildManager handles cleanup and build orchestration.
type BuildManager struct {
	pm *SessionProjectManager
}

// ClearPrevious wipes old artifacts and directories.
func (bm *BuildManager) ClearPrevious(projectID string) {
	bm.pm.mutex.Lock()
	defer bm.pm.mutex.Unlock()

	if bm.pm.activeProject == nil || bm.pm.activeProject.ID != projectID {
		return
	}

	bm.pm.activeProject.Artifacts.Reports = []domain.File{}
	bm.pm.activeProject.Artifacts.Waveforms = []domain.File{}
	bm.pm.activeProject.Artifacts.Logs = []domain.File{}
	bm.pm.activeProject.Artifacts.CompilerDiagnostics = nil
	bm.pm.activeProject.Artifacts.SimulationOutputs = nil
	bm.pm.activeProject.Artifacts.BehavioralRTL = nil
	bm.pm.activeProject.Artifacts.Netlists = nil
	bm.pm.activeProject.Artifacts.RTLGraph = nil

	// Remove physical dirs inside sandbox
	_ = bm.pm.sandbox.Remove(filepath.Join("projects", projectID, "build"))
	_ = bm.pm.sandbox.Remove(filepath.Join("projects", projectID, "reports"))
	_ = bm.pm.sandbox.Remove(filepath.Join("projects", projectID, "waveforms"))
	_ = bm.pm.sandbox.Remove(filepath.Join("projects", projectID, "logs"))

	bm.pm.broadcaster.Broadcast("artifacts.updated", projectID)
}

// LogManager controls the session logs.
type LogManager struct {
	pm *SessionProjectManager
}

// ReplaceLog updates the log in-memory.
func (lm *LogManager) ReplaceLog(name string, content []byte) {
	lm.pm.mutex.Lock()
	defer lm.pm.mutex.Unlock()

	if lm.pm.activeProject == nil {
		return
	}

	found := false
	for idx, f := range lm.pm.activeProject.Artifacts.Logs {
		if f.Path == name {
			lm.pm.activeProject.Artifacts.Logs[idx].Content = content
			found = true
			break
		}
	}
	if !found {
		lm.pm.activeProject.Artifacts.Logs = append(lm.pm.activeProject.Artifacts.Logs, domain.File{
			Path:    name,
			Content: content,
		})
	}
	lm.pm.broadcaster.Broadcast("logs.updated", lm.pm.activeProject.ID)
}

// ClearAllLogs clears all session logs.
func (lm *LogManager) ClearAllLogs() {
	lm.pm.mutex.Lock()
	defer lm.pm.mutex.Unlock()

	if lm.pm.activeProject == nil {
		return
	}

	lm.pm.activeProject.Artifacts.Logs = []domain.File{}
	lm.pm.broadcaster.Broadcast("logs.updated", lm.pm.activeProject.ID)
}

// ReportManager controls report documents.
type ReportManager struct {
	pm *SessionProjectManager
}

// ReplaceReport updates a report file.
func (rm *ReportManager) ReplaceReport(name string, content []byte) {
	rm.pm.mutex.Lock()
	defer rm.pm.mutex.Unlock()

	if rm.pm.activeProject == nil {
		return
	}

	found := false
	for idx, f := range rm.pm.activeProject.Artifacts.Reports {
		if f.Path == name {
			rm.pm.activeProject.Artifacts.Reports[idx].Content = content
			found = true
			break
		}
	}
	if !found {
		rm.pm.activeProject.Artifacts.Reports = append(rm.pm.activeProject.Artifacts.Reports, domain.File{
			Path:    name,
			Content: content,
		})
	}
	rm.pm.broadcaster.Broadcast("reports.updated", rm.pm.activeProject.ID)
}

// WaveformManager controls simulation waveform outputs.
type WaveformManager struct {
	pm *SessionProjectManager
}

// ReplaceWaveform updates a waveform file.
func (wm *WaveformManager) ReplaceWaveform(name string, content []byte) {
	wm.pm.mutex.Lock()
	defer wm.pm.mutex.Unlock()

	if wm.pm.activeProject == nil {
		return
	}

	found := false
	for idx, f := range wm.pm.activeProject.Artifacts.Waveforms {
		if f.Path == name {
			wm.pm.activeProject.Artifacts.Waveforms[idx].Content = content
			found = true
			break
		}
	}
	if !found {
		wm.pm.activeProject.Artifacts.Waveforms = append(wm.pm.activeProject.Artifacts.Waveforms, domain.File{
			Path:    name,
			Content: content,
		})
	}
	wm.pm.broadcaster.Broadcast("waveforms.updated", wm.pm.activeProject.ID)
}
