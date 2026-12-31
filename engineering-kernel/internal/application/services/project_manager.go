package services

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"ssvisionlab/engineering-kernel/internal/domain"
	"ssvisionlab/engineering-kernel/internal/engineering/parser"
	"ssvisionlab/engineering-kernel/internal/infrastructure/cleanup"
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
	mutex           sync.RWMutex
	projects        map[string]*SessionProject
	projectOwners   map[string]string
	activeProjectID string
	sandbox         *filesystem.Sandbox
	broadcaster     Broadcaster
	metadataStore   *ProjectMetadataStore

	BuildManager    *BuildManager
	LogManager      *LogManager
	ReportManager   *ReportManager
	WaveformManager *WaveformManager
}

// AttachMetadataStore enables durable persistence & startup rehydration of
// project metadata and ownership maps (PostgreSQL in production, local manifest in dev).
func (pm *SessionProjectManager) AttachMetadataStore(store *ProjectMetadataStore) {
	pm.mutex.Lock()
	defer pm.mutex.Unlock()
	pm.metadataStore = store
}

// Rehydrate restores persisted projects and ownership mappings into memory on startup.
// Skips any metadata entry whose project directory no longer exists on disk.
func (pm *SessionProjectManager) Rehydrate(ctx context.Context) error {
	pm.mutex.Lock()
	store := pm.metadataStore
	sandbox := pm.sandbox
	pm.mutex.Unlock()
	if store == nil {
		return nil
	}
	records, err := store.LoadAll(ctx)
	if err != nil {
		return err
	}
	pm.mutex.Lock()
	defer pm.mutex.Unlock()
	for _, rec := range records {
		if rec.ProjectID == "" {
			continue
		}
		if sandbox != nil {
			if projDir, rErr := sandbox.ResolvePath(filepath.Join("projects", rec.ProjectID)); rErr == nil {
				if info, sErr := os.Stat(projDir); sErr != nil || !info.IsDir() {
					continue // orphaned metadata entry — directory removed from disk
				}
			}
		}
		if pm.projects[rec.ProjectID] == nil {
			pm.projects[rec.ProjectID] = &SessionProject{
				ID: rec.ProjectID,
				Metadata: SessionProjectMetadata{
					Name:         rec.Name,
					CreatedTime:  rec.CreatedAt,
					LastModified: rec.LastAccessedAt,
				},
			}
		}
		if rec.OwnerID != "" {
			pm.projectOwners[rec.ProjectID] = rec.OwnerID
		}
	}
	return nil
}

func (pm *SessionProjectManager) touchActivityNoLock(projectID string) {
	now := time.Now().UTC()
	if proj := pm.projects[projectID]; proj != nil {
		proj.Metadata.LastModified = now
	}
	if pm.sandbox != nil {
		if projDir, err := pm.sandbox.ResolvePath(filepath.Join("projects", projectID)); err != nil {
			slog.Warn("failed to resolve project directory for activity update", "project_id", projectID, "error", err)
		} else if err := cleanup.TouchProjectActivity(projDir, now); err != nil {
			slog.Warn("failed to update project activity file", "project_id", projectID, "error", err)
		}
	}
	if pm.metadataStore != nil {
		if err := pm.metadataStore.Touch(context.Background(), projectID, now); err != nil {
			slog.Warn("failed to update project activity in metadata store", "project_id", projectID, "error", err)
		}
	}
}

// NewSessionProjectManager initializes the SessionProjectManager.
func NewSessionProjectManager(sandbox *filesystem.Sandbox, broadcaster Broadcaster) *SessionProjectManager {
	pm := &SessionProjectManager{
		projects:      make(map[string]*SessionProject),
		projectOwners: make(map[string]string),
		sandbox:       sandbox,
		broadcaster:   broadcaster,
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
	return pm.projects[pm.activeProjectID]
}

func (pm *SessionProjectManager) GetProject(id string) *SessionProject {
	pm.mutex.RLock()
	defer pm.mutex.RUnlock()
	return pm.projects[id]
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

	project := &SessionProject{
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
	pm.projects[project.ID] = project
	pm.activeProjectID = project.ID

	pm.broadcaster.Broadcast("project.created", project.ID)

	// Write files to disk if we loaded an example design
	if example != "" {
		_ = pm.sandbox.Remove(filepath.Join("projects", project.ID, "workspace"))
		for _, f := range append(hdlSources, testbenches...) {
			subPath := filepath.Join("projects", project.ID, "workspace", f.Path)
			_ = pm.sandbox.WriteFile(subPath, f.Content)
		}
	}
	pm.touchActivityNoLock(project.ID)
	if pm.metadataStore != nil {
		if err := pm.metadataStore.Upsert(context.Background(), ProjectMetadataRecord{
			ProjectID:      project.ID,
			OwnerID:        pm.projectOwners[project.ID],
			Name:           project.Metadata.Name,
			CreatedAt:      project.Metadata.CreatedTime,
			LastAccessedAt: project.Metadata.LastModified,
		}); err != nil {
			return nil, fmt.Errorf("failed to persist project metadata: %w", err)
		}
	}

	return &domain.Project{
		ID:        project.ID,
		Name:      project.Metadata.Name,
		TopModule: project.Metadata.TopModule,
		CreatedAt: project.Metadata.CreatedTime,
		UpdatedAt: project.Metadata.LastModified,
	}, nil
}

// OpenProject retrieves or initializes the active session project.
func (pm *SessionProjectManager) OpenProject(id string) (*domain.Project, error) {
	pm.mutex.Lock()
	defer pm.mutex.Unlock()

	project := pm.projects[id]
	if project == nil {
		project = &SessionProject{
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
		pm.projects[id] = project
	}
	pm.activeProjectID = id

	return &domain.Project{
		ID:        project.ID,
		Name:      project.Metadata.Name,
		TopModule: project.Metadata.TopModule,
		CreatedAt: project.Metadata.CreatedTime,
		UpdatedAt: project.Metadata.LastModified,
	}, nil
}

func (pm *SessionProjectManager) SetTopModule(id, topModule string) error {
	pm.mutex.Lock()
	defer pm.mutex.Unlock()

	project := pm.projects[id]
	if project == nil {
		return fmt.Errorf("project not found or inactive in session")
	}

	project.Metadata.TopModule = topModule
	project.Metadata.LastModified = time.Now()
	pm.broadcaster.Broadcast("project.modified", project.ID)
	return nil
}

// RenameProject renames the active session project.
func (pm *SessionProjectManager) RenameProject(id, newName string) error {
	pm.mutex.Lock()
	defer pm.mutex.Unlock()

	project := pm.projects[id]
	if project == nil {
		return fmt.Errorf("project not found or inactive in session")
	}

	now := time.Now()
	// Persist before mutating in-memory state so a failed write never leaves
	// memory out of sync with storage.
	if pm.metadataStore != nil {
		if err := pm.metadataStore.Upsert(context.Background(), ProjectMetadataRecord{
			ProjectID:      project.ID,
			OwnerID:        pm.projectOwners[project.ID],
			Name:           newName,
			CreatedAt:      project.Metadata.CreatedTime,
			LastAccessedAt: now,
		}); err != nil {
			return fmt.Errorf("failed to persist project rename: %w", err)
		}
	}
	project.Metadata.Name = newName
	project.Metadata.LastModified = now

	pm.broadcaster.Broadcast("project.renamed", project.ID)
	return nil
}

// DeleteProject deletes the active session project.
func (pm *SessionProjectManager) DeleteProject(id string) error {
	pm.mutex.Lock()
	defer pm.mutex.Unlock()

	if pm.projects[id] == nil {
		return fmt.Errorf("project not found or inactive in session")
	}

	// Wipe sandbox storage
	if err := pm.sandbox.Remove(filepath.Join("projects", id)); err != nil {
		return err
	}

	delete(pm.projects, id)
	delete(pm.projectOwners, id)
	if pm.activeProjectID == id {
		pm.activeProjectID = ""
	}
	if pm.metadataStore != nil {
		if err := pm.metadataStore.Delete(context.Background(), id); err != nil {
			return fmt.Errorf("failed to delete project metadata: %w", err)
		}
	}
	return nil
}

// CloneProject clones the active project into a new session.
func (pm *SessionProjectManager) CloneProject(sourceID, newName string) (*domain.Project, error) {
	pm.mutex.Lock()
	defer pm.mutex.Unlock()

	source := pm.projects[sourceID]
	if source == nil {
		return nil, fmt.Errorf("source project not found or inactive in session")
	}

	clonedID := uuid.New().String()
	cloned := &SessionProject{
		ID: clonedID,
		Metadata: SessionProjectMetadata{
			Name:             newName,
			Description:      source.Metadata.Description,
			Version:          source.Metadata.Version,
			TargetBoard:      source.Metadata.TargetBoard,
			TargetFPGA:       source.Metadata.TargetFPGA,
			HDLLanguage:      source.Metadata.HDLLanguage,
			ConstraintFormat: source.Metadata.ConstraintFormat,
			TopModule:        source.Metadata.TopModule,
			CreatedTime:      time.Now(),
			LastModified:     time.Now(),
		},
		Assets: SessionProjectAssets{
			HDLSources:    append([]domain.File{}, source.Assets.HDLSources...),
			Testbenches:   append([]domain.File{}, source.Assets.Testbenches...),
			Constraints:   append([]domain.File{}, source.Assets.Constraints...),
			Documentation: append([]domain.File{}, source.Assets.Documentation...),
		},
		Artifacts: SessionProjectArtifacts{
			CompilerDiagnostics: source.Artifacts.CompilerDiagnostics,
			SimulationOutputs:   source.Artifacts.SimulationOutputs,
			BehavioralRTL:       source.Artifacts.BehavioralRTL,
			Netlists:            source.Artifacts.Netlists,
			RTLGraph:            source.Artifacts.RTLGraph,
			Reports:             append([]domain.File{}, source.Artifacts.Reports...),
			Waveforms:           append([]domain.File{}, source.Artifacts.Waveforms...),
			Logs:                append([]domain.File{}, source.Artifacts.Logs...),
		},
	}

	pm.projects[clonedID] = cloned
	pm.activeProjectID = clonedID
	pm.syncAssetsToDisk(cloned)

	pm.broadcaster.Broadcast("project.created", cloned.ID)

	return &domain.Project{
		ID:        cloned.ID,
		Name:      cloned.Metadata.Name,
		CreatedAt: cloned.Metadata.CreatedTime,
		UpdatedAt: cloned.Metadata.LastModified,
	}, nil
}

// ListProjects lists the active session projects.
func (pm *SessionProjectManager) ListProjects() ([]*domain.Project, error) {
	pm.mutex.RLock()
	defer pm.mutex.RUnlock()

	projects := make([]*domain.Project, 0, len(pm.projects))
	for _, project := range pm.projects {
		projects = append(projects, &domain.Project{
			ID:        project.ID,
			Name:      project.Metadata.Name,
			TopModule: project.Metadata.TopModule,
			CreatedAt: project.Metadata.CreatedTime,
			UpdatedAt: project.Metadata.LastModified,
		})
	}
	return projects, nil
}

func (pm *SessionProjectManager) SetProjectOwner(projectID, userID string) error {
	pm.mutex.Lock()
	defer pm.mutex.Unlock()

	if pm.projects[projectID] == nil {
		return fmt.Errorf("project not found or inactive in session")
	}
	if owner, exists := pm.projectOwners[projectID]; exists && owner != userID {
		return fmt.Errorf("project owner cannot be changed")
	}
	// Persist before mutating in-memory ownership map so a failed write never
	// leaves memory out of sync with storage.
	if pm.metadataStore != nil {
		proj := pm.projects[projectID]
		if err := pm.metadataStore.Upsert(context.Background(), ProjectMetadataRecord{
			ProjectID:      projectID,
			OwnerID:        userID,
			Name:           proj.Metadata.Name,
			CreatedAt:      proj.Metadata.CreatedTime,
			LastAccessedAt: proj.Metadata.LastModified,
		}); err != nil {
			return fmt.Errorf("failed to persist project owner: %w", err)
		}
	}
	pm.projectOwners[projectID] = userID
	return nil
}

func (pm *SessionProjectManager) CanAccessProject(projectID, userID string) bool {
	pm.mutex.RLock()
	defer pm.mutex.RUnlock()

	if pm.projects[projectID] == nil {
		return false
	}
	return pm.projectOwners[projectID] == userID
}

func (pm *SessionProjectManager) ListProjectsForOwner(userID string) ([]*domain.Project, error) {
	pm.mutex.RLock()
	defer pm.mutex.RUnlock()

	projects := make([]*domain.Project, 0)
	for id, project := range pm.projects {
		if pm.projectOwners[id] != userID {
			continue
		}
		projects = append(projects, &domain.Project{
			ID:        project.ID,
			Name:      project.Metadata.Name,
			TopModule: project.Metadata.TopModule,
			CreatedAt: project.Metadata.CreatedTime,
			UpdatedAt: project.Metadata.LastModified,
		})
	}
	return projects, nil
}

// GetWorkspace constructs a Workspace from active assets.
func (pm *SessionProjectManager) GetWorkspace(projectID string) (*domain.Workspace, error) {
	pm.mutex.RLock()
	defer pm.mutex.RUnlock()

	project := pm.projects[projectID]
	if project == nil {
		return nil, fmt.Errorf("project not found or inactive in session")
	}

	var files []domain.File
	files = append(files, project.Assets.HDLSources...)
	files = append(files, project.Assets.Testbenches...)
	files = append(files, project.Assets.Constraints...)
	files = append(files, project.Assets.Documentation...)

	return &domain.Workspace{
		ProjectID: projectID,
		Files:     files,
	}, nil
}

// SaveWorkspace implements repositories.WorkspaceRepository.
func (pm *SessionProjectManager) SaveWorkspace(workspace *domain.Workspace) error {
	pm.mutex.Lock()
	defer pm.mutex.Unlock()

	project := pm.projects[workspace.ProjectID]
	if project == nil {
		return fmt.Errorf("project not found or inactive in session")
	}

	project.Assets.HDLSources = []domain.File{}
	project.Assets.Testbenches = []domain.File{}
	project.Assets.Constraints = []domain.File{}
	project.Assets.Documentation = []domain.File{}

	for _, file := range workspace.Files {
		pm.categorizeFile(project, file.Path, file.Content)
	}

	pm.syncAssetsToDisk(project)
	return nil
}

// ReadFile returns the content of an asset.
func (pm *SessionProjectManager) ReadFile(projectID, path string) ([]byte, error) {
	pm.mutex.RLock()
	defer pm.mutex.RUnlock()

	project := pm.projects[projectID]
	if project == nil {
		return nil, fmt.Errorf("project not found or inactive in session")
	}

	all := append([]domain.File{}, project.Assets.HDLSources...)
	all = append(all, project.Assets.Testbenches...)
	all = append(all, project.Assets.Constraints...)
	all = append(all, project.Assets.Documentation...)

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

	project := pm.projects[projectID]
	if project == nil {
		return fmt.Errorf("project not found or inactive in session")
	}

	pm.categorizeFile(project, path, content)

	subPath := filepath.Join("projects", projectID, "workspace", path)
	err := pm.sandbox.WriteFile(subPath, content)
	if err == nil {
		pm.touchActivityNoLock(projectID)
		pm.broadcaster.Broadcast("project.modified", project.ID)
	}
	return err
}

// DeleteFile deletes an asset.
func (pm *SessionProjectManager) DeleteFile(projectID, path string) error {
	pm.mutex.Lock()
	defer pm.mutex.Unlock()

	project := pm.projects[projectID]
	if project == nil {
		return fmt.Errorf("project not found or inactive in session")
	}

	pm.removeFileFromAssets(project, path)

	subPath := filepath.Join("projects", projectID, "workspace", path)
	err := pm.sandbox.Remove(subPath)
	if err == nil {
		pm.broadcaster.Broadcast("project.modified", project.ID)
	}
	return err
}

// MoveFile moves/renames an asset.
func (pm *SessionProjectManager) MoveFile(projectID, oldPath, newPath string) error {
	pm.mutex.Lock()
	defer pm.mutex.Unlock()

	project := pm.projects[projectID]
	if project == nil {
		return fmt.Errorf("project not found or inactive in session")
	}

	content, err := pm.readAssetContentNoLock(project, oldPath)
	if err != nil {
		return err
	}

	pm.removeFileFromAssets(project, oldPath)
	pm.categorizeFile(project, newPath, content)

	absOld, err1 := pm.sandbox.ResolvePath(filepath.Join("projects", projectID, "workspace", oldPath))
	absNew, err2 := pm.sandbox.ResolvePath(filepath.Join("projects", projectID, "workspace", newPath))
	if err1 == nil && err2 == nil {
		_ = os.MkdirAll(filepath.Dir(absNew), 0755)
		_ = os.Rename(absOld, absNew)
	}

	pm.broadcaster.Broadcast("project.modified", project.ID)
	return nil
}

// CopyFile copies an asset.
func (pm *SessionProjectManager) CopyFile(projectID, srcPath, destPath string) error {
	pm.mutex.Lock()
	defer pm.mutex.Unlock()

	project := pm.projects[projectID]
	if project == nil {
		return fmt.Errorf("project not found or inactive in session")
	}

	content, err := pm.readAssetContentNoLock(project, srcPath)
	if err != nil {
		return err
	}

	pm.categorizeFile(project, destPath, content)

	absSrc, err1 := pm.sandbox.ResolvePath(filepath.Join("projects", projectID, "workspace", srcPath))
	absDest, err2 := pm.sandbox.ResolvePath(filepath.Join("projects", projectID, "workspace", destPath))
	if err1 == nil && err2 == nil {
		_ = os.MkdirAll(filepath.Dir(absDest), 0755)
		data, err := os.ReadFile(absSrc)
		if err == nil {
			_ = os.WriteFile(absDest, data, 0644)
		}
	}

	pm.broadcaster.Broadcast("project.modified", project.ID)
	return nil
}

// ExportProject packs the active project files into a downloadable ZIP archive.
func (pm *SessionProjectManager) ExportProject(projectID string, incBuild, incReports, incWaveforms, incLogs bool) ([]byte, error) {
	pm.mutex.RLock()
	defer pm.mutex.RUnlock()

	project := pm.projects[projectID]
	if project == nil {
		return nil, fmt.Errorf("project not found or inactive in session")
	}

	var buf bytes.Buffer
	zipWriter := zip.NewWriter(&buf)

	exportedProject := *project
	exportedProject.Artifacts = SessionProjectArtifacts{
		Reports:   []domain.File{},
		Waveforms: []domain.File{},
		Logs:      []domain.File{},
	}

	if incBuild {
		exportedProject.Artifacts.CompilerDiagnostics = project.Artifacts.CompilerDiagnostics
		exportedProject.Artifacts.SimulationOutputs = project.Artifacts.SimulationOutputs
		exportedProject.Artifacts.BehavioralRTL = project.Artifacts.BehavioralRTL
		exportedProject.Artifacts.Netlists = project.Artifacts.Netlists
		exportedProject.Artifacts.RTLGraph = project.Artifacts.RTLGraph
	}

	if incReports {
		exportedProject.Artifacts.Reports = project.Artifacts.Reports
	}
	if incWaveforms {
		exportedProject.Artifacts.Waveforms = project.Artifacts.Waveforms
	}
	if incLogs {
		exportedProject.Artifacts.Logs = project.Artifacts.Logs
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

	if err := writeFilesToZip(project.Assets.HDLSources, "hdl"); err != nil {
		return nil, err
	}
	if err := writeFilesToZip(project.Assets.Testbenches, "tb"); err != nil {
		return nil, err
	}
	if err := writeFilesToZip(project.Assets.Constraints, "constraints"); err != nil {
		return nil, err
	}
	if err := writeFilesToZip(project.Assets.Documentation, "docs"); err != nil {
		return nil, err
	}

	if err := zipWriter.Close(); err != nil {
		return nil, err
	}

	pm.broadcaster.Broadcast("project.exported", project.ID)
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
	if importedProject.ID == "" || pm.projects[importedProject.ID] != nil {
		importedProject.ID = uuid.New().String()
	}
	importedProject.Metadata.LastModified = time.Now()
	pm.projects[importedProject.ID] = &importedProject
	pm.activeProjectID = importedProject.ID
	pm.mutex.Unlock()

	pm.syncAssetsToDisk(&importedProject)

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
func (pm *SessionProjectManager) ValidateProject(projectID string) ([]ProjectDiagnostic, error) {
	pm.mutex.RLock()
	defer pm.mutex.RUnlock()

	project := pm.projects[projectID]
	if project == nil {
		return nil, fmt.Errorf("project not found or inactive in session")
	}

	var diagnostics []ProjectDiagnostic

	if len(project.Assets.HDLSources) == 0 {
		diagnostics = append(diagnostics, ProjectDiagnostic{
			Severity: "error",
			Message:  "Missing HDL source files in the project",
		})
	}

	if len(project.Assets.Testbenches) == 0 {
		diagnostics = append(diagnostics, ProjectDiagnostic{
			Severity: "warning",
			Message:  "Missing testbench files in the project",
		})
	}

	if len(project.Assets.Constraints) == 0 {
		diagnostics = append(diagnostics, ProjectDiagnostic{
			Severity: "warning",
			Message:  "Missing constraint files (XDC/UCF) in the project",
		})
	}

	filenameMap := make(map[string]string)
	allFiles := append([]domain.File{}, project.Assets.HDLSources...)
	allFiles = append(allFiles, project.Assets.Testbenches...)
	allFiles = append(allFiles, project.Assets.Constraints...)
	allFiles = append(allFiles, project.Assets.Documentation...)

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

	for _, f := range project.Assets.Constraints {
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

	for _, file := range project.Assets.HDLSources {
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
func (pm *SessionProjectManager) RecordSessionArtifact(projectID, path string, content []byte) {
	pm.mutex.Lock()
	defer pm.mutex.Unlock()

	project := pm.projects[projectID]
	if project == nil {
		return
	}

	name := filepath.Base(path)
	switch name {
	case "elaborated.json":
		var model interface{}
		if err := json.Unmarshal(content, &model); err == nil {
			project.Artifacts.CompilerDiagnostics = model
		}
	case "BehavioralRTL.json":
		var model interface{}
		if err := json.Unmarshal(content, &model); err == nil {
			project.Artifacts.BehavioralRTL = model
		}
	case "netlist.json":
		var model interface{}
		if err := json.Unmarshal(content, &model); err == nil {
			project.Artifacts.Netlists = model
		}
	case "rtl_graph.json":
		var model interface{}
		if err := json.Unmarshal(content, &model); err == nil {
			project.Artifacts.RTLGraph = model
		}
	case "compile.log", "simulation.log", "synthesis.log":
		found := false
		for idx, f := range project.Artifacts.Logs {
			if f.Path == name {
				project.Artifacts.Logs[idx].Content = content
				found = true
				break
			}
		}
		if !found {
			project.Artifacts.Logs = append(project.Artifacts.Logs, domain.File{
				Path:    name,
				Content: content,
			})
		}
		pm.broadcaster.Broadcast("logs.updated", project.ID)
	case "behavioral_rtl_report.txt", "elaboration_report.txt", "drc_report.txt":
		found := false
		for idx, f := range project.Artifacts.Reports {
			if f.Path == name {
				project.Artifacts.Reports[idx].Content = content
				found = true
				break
			}
		}
		if !found {
			project.Artifacts.Reports = append(project.Artifacts.Reports, domain.File{
				Path:    name,
				Content: content,
			})
		}
		pm.broadcaster.Broadcast("reports.updated", project.ID)
	case "simulation.vcd":
		found := false
		for idx, f := range project.Artifacts.Waveforms {
			if f.Path == name {
				project.Artifacts.Waveforms[idx].Content = content
				found = true
				break
			}
		}
		if !found {
			project.Artifacts.Waveforms = append(project.Artifacts.Waveforms, domain.File{
				Path:    name,
				Content: content,
			})
		}
		pm.broadcaster.Broadcast("waveforms.updated", project.ID)
	}

	pm.broadcaster.Broadcast("artifacts.updated", project.ID)
}

func (pm *SessionProjectManager) categorizeFile(project *SessionProject, path string, content []byte) {
	lowerPath := strings.ToLower(path)
	file := domain.File{Path: path, Content: content}

	pm.removeFileFromAssets(project, path)

	if strings.HasSuffix(lowerPath, ".v") || strings.HasSuffix(lowerPath, ".sv") {
		if strings.Contains(lowerPath, "tb") || strings.Contains(lowerPath, "testbench") || strings.Contains(lowerPath, "_tb") || strings.HasPrefix(lowerPath, "tb_") {
			project.Assets.Testbenches = append(project.Assets.Testbenches, file)
		} else {
			project.Assets.HDLSources = append(project.Assets.HDLSources, file)
		}
	} else if strings.HasSuffix(lowerPath, ".xdc") || strings.HasSuffix(lowerPath, ".ucf") {
		project.Assets.Constraints = append(project.Assets.Constraints, file)
	} else if strings.HasSuffix(lowerPath, ".txt") || strings.HasSuffix(lowerPath, ".md") || strings.HasSuffix(lowerPath, ".pdf") {
		project.Assets.Documentation = append(project.Assets.Documentation, file)
	} else {
		project.Assets.HDLSources = append(project.Assets.HDLSources, file)
	}

	project.Metadata.LastModified = time.Now()
}

func (pm *SessionProjectManager) removeFileFromAssets(project *SessionProject, path string) {
	removeFromList := func(list []domain.File) []domain.File {
		var newList []domain.File
		for _, f := range list {
			if f.Path != path && filepath.Base(f.Path) != filepath.Base(path) {
				newList = append(newList, f)
			}
		}
		return newList
	}

	project.Assets.HDLSources = removeFromList(project.Assets.HDLSources)
	project.Assets.Testbenches = removeFromList(project.Assets.Testbenches)
	project.Assets.Constraints = removeFromList(project.Assets.Constraints)
	project.Assets.Documentation = removeFromList(project.Assets.Documentation)
}

func (pm *SessionProjectManager) readAssetContentNoLock(project *SessionProject, path string) ([]byte, error) {
	all := append([]domain.File{}, project.Assets.HDLSources...)
	all = append(all, project.Assets.Testbenches...)
	all = append(all, project.Assets.Constraints...)
	all = append(all, project.Assets.Documentation...)

	for _, f := range all {
		if f.Path == path || filepath.Base(f.Path) == filepath.Base(path) {
			return f.Content, nil
		}
	}
	return nil, fmt.Errorf("file %q not found", path)
}

func (pm *SessionProjectManager) syncAssetsToDisk(project *SessionProject) {
	_ = pm.sandbox.Remove(filepath.Join("projects", project.ID, "workspace"))

	allFiles := append([]domain.File{}, project.Assets.HDLSources...)
	allFiles = append(allFiles, project.Assets.Testbenches...)
	allFiles = append(allFiles, project.Assets.Constraints...)
	allFiles = append(allFiles, project.Assets.Documentation...)

	for _, f := range allFiles {
		subPath := filepath.Join("projects", project.ID, "workspace", f.Path)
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

	project := bm.pm.projects[projectID]
	if project == nil {
		return
	}

	project.Artifacts.Reports = []domain.File{}
	project.Artifacts.Waveforms = []domain.File{}
	project.Artifacts.Logs = []domain.File{}
	project.Artifacts.CompilerDiagnostics = nil
	project.Artifacts.SimulationOutputs = nil
	project.Artifacts.BehavioralRTL = nil
	project.Artifacts.Netlists = nil
	project.Artifacts.RTLGraph = nil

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
func (lm *LogManager) ReplaceLog(projectID, name string, content []byte) {
	lm.pm.mutex.Lock()
	defer lm.pm.mutex.Unlock()

	project := lm.pm.projects[projectID]
	if project == nil {
		return
	}

	found := false
	for idx, f := range project.Artifacts.Logs {
		if f.Path == name {
			project.Artifacts.Logs[idx].Content = content
			found = true
			break
		}
	}
	if !found {
		project.Artifacts.Logs = append(project.Artifacts.Logs, domain.File{
			Path:    name,
			Content: content,
		})
	}
	lm.pm.broadcaster.Broadcast("logs.updated", project.ID)
}

// ClearAllLogs clears all session logs.
func (lm *LogManager) ClearAllLogs(projectID string) {
	lm.pm.mutex.Lock()
	defer lm.pm.mutex.Unlock()

	project := lm.pm.projects[projectID]
	if project == nil {
		return
	}

	project.Artifacts.Logs = []domain.File{}
	lm.pm.broadcaster.Broadcast("logs.updated", project.ID)
}

// ReportManager controls report documents.
type ReportManager struct {
	pm *SessionProjectManager
}

// ReplaceReport updates a report file.
func (rm *ReportManager) ReplaceReport(projectID, name string, content []byte) {
	rm.pm.mutex.Lock()
	defer rm.pm.mutex.Unlock()

	project := rm.pm.projects[projectID]
	if project == nil {
		return
	}

	found := false
	for idx, f := range project.Artifacts.Reports {
		if f.Path == name {
			project.Artifacts.Reports[idx].Content = content
			found = true
			break
		}
	}
	if !found {
		project.Artifacts.Reports = append(project.Artifacts.Reports, domain.File{
			Path:    name,
			Content: content,
		})
	}
	rm.pm.broadcaster.Broadcast("reports.updated", project.ID)
}

// WaveformManager controls simulation waveform outputs.
type WaveformManager struct {
	pm *SessionProjectManager
}

// ReplaceWaveform updates a waveform file.
func (wm *WaveformManager) ReplaceWaveform(projectID, name string, content []byte) {
	wm.pm.mutex.Lock()
	defer wm.pm.mutex.Unlock()

	project := wm.pm.projects[projectID]
	if project == nil {
		return
	}

	found := false
	for idx, f := range project.Artifacts.Waveforms {
		if f.Path == name {
			project.Artifacts.Waveforms[idx].Content = content
			found = true
			break
		}
	}
	if !found {
		project.Artifacts.Waveforms = append(project.Artifacts.Waveforms, domain.File{
			Path:    name,
			Content: content,
		})
	}
	wm.pm.broadcaster.Broadcast("waveforms.updated", project.ID)
}
