# RC-20: SSVisionLab Engineering Workbench
## Official Architecture Specification — Frozen Reference

> **Status:** ARCHITECTURE FINAL — Do not redesign without a new RC revision.
> **Applies to:** All Sprints from FP-01 onwards.

---

## 1. Philosophy & Design Mandate

SSVisionLab is a **professional Hardware-First EDA IDE**, NOT a code editor with hardware plugins.

The mental model is inspired by **Vivado**, **Quartus Prime**, **STM32CubeIDE**, and **Altium Designer**:

- The **Digital Twin Board** is the centrepiece — not a text file.
- Engineering perspectives (Waveform, RTL, Timing, Floorplan) are **first-class citizens**.
- The toolbar drives an **engineering pipeline** (`Compile → Simulate → Synthesize → Program`) — not generic file actions.
- Every panel is **domain-specific**: Pin Planner, Hardware Manager, Resource Utilization, Timing Analyzer.

### Core Tenets
| Rule | Description |
|------|-------------|
| **Professional & Minimal** | Dark, compact, optimized for long sessions. Zero decorative animations. |
| **Hardware-First** | The Digital Twin board drives UX, not a code editor. |
| **Pipeline-Centric Toolbar** | Top bar shows contextual `Compile → Simulate → Synthesize → Route → Program` flow. |
| **Perspective-Based Navigation** | Switching views is a Perspective change, not opening a window. |
| **API-Backed** | All compilation, simulation, and synthesis is delegated to the Engineering Kernel backend. |
| **No VS Code Patterns** | No generic "New File" / "New Folder" buttons in the main toolbar. No command palette as primary UX. |

---

## 2. Platform Hierarchy

```
SSVisionLab
    │
    ├── Engineering Workbench (FPGA)     ← ACTIVE
    ├── Engineering Workbench (Embedded) ← Planned
    ├── Engineering Workbench (PCB)      ← Future
    │
    └── Engineering Canvas
            │
            ├── Digital Twin Studio       (board perspective)
            ├── HDL Editor Studio         (hdl perspective)
            ├── Waveform Studio           (simulation perspective)
            ├── RTL Schematic Viewer      (timing sub-view)
            ├── Timing Analyzer           (timing sub-view)
            ├── Resource Floorplan        (timing sub-view)
            ├── Pin Planner               (programming sub-view)
            └── Programming Studio        (programming perspective)
```

---

## 3. Application Layout Diagram

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                       Top Domain Toolbar (FPGAToolbar)                       │
│  [Breadcrumb: projects › name › file]   [Pipeline]   [Perspective Switcher] │
├──┬──────────────────┬──────────────────────────────────────────┬────────────┤
│  │  Left Sidebar    │                                          │            │
│A │  (FPGAExplorer)  │         Engineering Canvas               │  Right     │
│c │                  │         (EngineeringCanvas.tsx)          │  Panel     │
│t │  ┌────────────┐  │                                          │  (future)  │
│i │  │ Project    │  │  Switches based on activePerspective:    │            │
│v │  │ Name       │  │                                          │            │
│i │  │ board id   │  │  • board        → DigitalTwinStudio      │            │
│t │  ├────────────┤  │  • hdl          → HDLEditor              │            │
│y │  │ Sources/   │  │  • simulation   → WaveformViewer         │            │
│  │  │ top.v      │  │  • timing       → RTL/Timing/Floorplan   │            │
│B │  │ top_tb.v   │  │  • programming  → PinPlanner/ProgStudio  │            │
│a │  │ top.xdc    │  │  • debug        → HardwareDebugStudio    │            │
│r │  ├────────────┤  │                                          │            │
│  │  │ Constraints│  │                                          │            │
│  │  │ top.xdc    │  │                                          │            │
│  │  └────────────┘  │                                          │            │
├──┴──────────────────┴──────────────────────────────────────────┴────────────┤
│                        Bottom Panel (JobMonitor / Console)                   │
├─────────────────────────────────────────────────────────────────────────────┤
│  Status Bar: [Board: Basys3]  [Toolchain: iverilog]  [Job: Idle]  [Clock]   │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Component Hierarchy (React)

```
App
└── IDEShell
    ├── ActivityBar          (leftmost 48px icon strip)
    ├── SideBar              (resizable, hosts FPGA-aware panels)
    │   ├── [explorer]  → FPGAExplorer        (Project tree, file CRUD)
    │   ├── [hardware]  → HardwareManager     (JTAG chains, USB boards)
    │   ├── [search]    → SearchPanel         (file search)
    │   └── [settings]  → SettingsPanel       (future)
    │
    └── FPGAWorkbench                         (domain workspace)
        ├── FPGAToolbar                       (pipeline + perspective switcher)
        │
        ├── [Left Sidebar — FPGAExplorer]     (w-52, inside workbench)
        │
        ├── EngineeringCanvas                 (center — all perspectives)
        │   ├── DigitalTwinStudio             (board)
        │   ├── HDLEditor                     (hdl)
        │   ├── WaveformViewer                (simulation)
        │   ├── RTLViewer                     (timing → rtl_viewer)
        │   ├── TimingStudio                  (timing → timing_studio)
        │   ├── FloorplanStudio               (timing → floorplan_studio)
        │   ├── PinPlanner                    (programming → pin_planner)
        │   └── ProgrammingStudio             (programming → hardware_manager)
        │
        └── JobMonitor                        (bottom, job status + logs)
```

---

## 5. Engineering Canvas — Perspective Routing

The `EngineeringCanvas` renders the correct Studio based on `activePerspective` from `usePerspectiveStore`.

```typescript
// Perspective → Default Canvas View mapping
const PERSPECTIVE_VIEW_MAP: Record<PerspectiveType, CanvasView> = {
  board:       'digital_twin',
  hdl:         'monaco',
  simulation:  'waveform',
  timing:      'rtl_viewer',    // sub-tabs: rtl_viewer | timing_studio | floorplan_studio
  programming: 'pin_planner',  // sub-tabs: pin_planner | hardware_manager
  debug:       'hardware_debug',
};
```

**Perspective switching rule:** When the user clicks a perspective in `FPGAToolbar`, `setActivePerspective(id)` is called which ALSO automatically sets the correct `activeCanvasView` default for that perspective.

---

## 6. The FPGAToolbar — Top Domain Bar

The top bar has three zones:

```
[ Breadcrumb: projects › ProjectName › filename › module ]  |  [ Pipeline Buttons ]  |  [ Perspective Switcher ]
```

### Pipeline Buttons (Contextual by Perspective)
| Perspective | Pipeline shown |
|---|---|
| `board` | Compile → Program → Debug |
| `hdl` | Compile → Simulate → Analyze |
| `simulation` | Compile → Simulate → Analyze |
| `timing` | Synthesize → Place & Route |
| `programming` | Program Board → Verify |
| `debug` | Connect Debugger |

### Perspective Switcher (Right)
All 6 perspectives always visible as icon+label toggle buttons:
`Digital Twin | HDL Editor | Simulation | RTL/Timing | Programmer | Hardware Debug`

---

## 7. The FPGAExplorer — Left Sidebar (Project Context)

Renders as the `w-52` left panel inside `FPGAWorkbench`. Provides:

- **Project name** with inline rename (click pencil icon on hover)
- **Board ID** shown below project name
- **Sources** tree group: all HDL files (`.v`, `.sv`)
- **Constraints** tree group: all constraint files (`.xdc`, `.pcf`)
- **File context menu**: Rename, Delete
- **Header actions**: New Project (FolderPlus), Save (Save icon), New File (FilePlus2)
- **Dirty indicator**: `●` dot on files with unsaved changes
- **Testbench badge**: `tb` label on testbench files

The explorer calls `setProject`, `handleSave`, `handleRename` from `useFPGAContext()`.
File operations are purely local state — synced to backend on next compile/simulate.

---

## 8. Engineering Kernel & API Contract

All toolchain operations are delegated to the backend at `https://ssvisionlab.onrender.com`.

### API Base
```
Base URL (dev):  https://ssvisionlab.onrender.com
Base URL (prod): window.location.origin
```

### Endpoints
| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/api/v1/health` | Backend health check |
| `POST` | `/api/v1/project` | Create project → returns `{ id }` |
| `POST` | `/api/v1/project/:id/file` | Upload a source file |
| `POST` | `/api/v1/compile` | Start compilation job → `{ id }` |
| `POST` | `/api/v1/simulate` | Start simulation job → `{ id }` |
| `POST` | `/api/v1/synthesize` | Start synthesis job → `{ id }` |
| `POST` | `/api/v1/place-route` | Start place & route job → `{ id }` |
| `POST` | `/api/v1/program` | Start FPGA programming job → `{ id }` |
| `GET` | `/api/v1/job/:id` | Poll job status → `{ id, status, progress, artifacts?, logs? }` |

### Job Lifecycle
```
POST /api/v1/compile  →  { id: "abc123" }
                               │
               GET /api/v1/job/abc123  ← poll every 800ms
                               │
               { status: "Running", progress: 42 }
                               │
               { status: "Completed", artifacts: [...] }
                               │
          decode base64 log artifact → display in console
```

### Artifact Schema
```typescript
interface Artifact {
  type: 'log' | 'vcd' | 'bitstream' | 'netlist';
  content: string;  // base64 encoded
  filename?: string;
}
```

---

## 9. Toolchain Adapter (TAL — Toolchain Abstraction Layer)

`FPGAToolchainAdapter` is the **single interface** between the React UI and the backend pipeline.

```typescript
interface IFPGAToolchainAdapter {
  compile(project: FPGAProject): Promise<CompilationResult>;
  simulate(project: FPGAProject): Promise<SimulationResult>;
  synthesize(project: FPGAProject): Promise<SynthesisResult>;
  placeAndRoute(project: FPGAProject): Promise<PNRResult>;
  program(project: FPGAProject, onProgress: (p: number) => void): Promise<ProgrammingResult>;
}
```

### Two-Phase Execution Pattern
```
Phase 1: ensureProject()       → creates server-side project if local ID
Phase 2: syncFilesToBackend()  → uploads all files via POST /project/:id/file
Phase 3: POST /api/v1/<job>    → triggers job, gets jobId from response.id
Phase 4: pollJob(jobId)        → polls GET /api/v1/job/:id every 800ms
Phase 5: decode artifacts      → base64 decode logs/VCD from response
```

---

## 10. State Architecture — Zustand Stores

| Store | File | Responsibility |
|---|---|---|
| `useWorkbenchStore` | `useWorkbenchStore.ts` | Layout geometry, panel visibility, sidebar width |
| `useProjectStore` | `useProjectStore.ts` | Active project ID, project name |
| `usePerspectiveStore` | `usePerspectiveStore.ts` | `activePerspective`, `activeCanvasView` |
| `FPGAWorkbenchContext` | `FPGAWorkbenchContext.tsx` | Project files, job state, waveform signals, action handlers |

> **Rule:** FPGAWorkbenchContext is a React Context Provider (not a global Zustand store) because it contains ephemeral per-session state (compile jobs, open files). Global layout and hardware state live in Zustand.

### Perspective Store — Key Types
```typescript
type PerspectiveType = 'board' | 'hdl' | 'simulation' | 'timing' | 'programming' | 'debug';

type CanvasView =
  | 'digital_twin' | 'board'
  | 'monaco'
  | 'waveform'
  | 'rtl_viewer' | 'timing_studio' | 'floorplan_studio'
  | 'pin_planner' | 'hardware_manager'
  | 'hardware_debug';
```

---

## 11. FPGAProject Type

```typescript
interface FPGAProject {
  id: string;              // Server-side UUID (after ensureProject) or local placeholder
  name: string;            // User-facing project name
  boardId: string;         // Target board (e.g. 'basys3', 'arty-a35t')
  componentId: string;     // FPGA component ID
  files: Record<string, HDLFile>;  // path → HDLFile
  activeFilePath: string | null;
  openFilePaths: string[];
  settings: {
    optimization: 'size' | 'speed' | 'balanced';
    timescale: string;
    maxDurationNs: number;
    frequencyHz: number;
  };
}

interface HDLFile {
  name: string;
  path: string;             // e.g. 'hdl/top.v'
  content: string;
  language: 'verilog' | 'systemverilog' | 'vhdl' | 'xdc' | 'pcf';
  isDirty: boolean;
  isTestbench?: boolean;
}
```

---

## 12. Engineering Studios — Implemented Views

| Studio | Component | Perspective | Status |
|--------|-----------|-------------|--------|
| Digital Twin | `DigitalTwinStudio.tsx` | board | ✅ Implemented |
| HDL Editor | `HDLEditor.tsx` | hdl | ✅ Implemented (Monaco) |
| Waveform Viewer | `WaveformViewer.tsx` | simulation | ✅ Implemented |
| RTL Viewer | `RTLViewer.tsx` | timing | ✅ Implemented |
| Timing Studio | `TimingStudio.tsx` | timing | ✅ Implemented |
| Resource Floorplan | `FloorplanStudio.tsx` | timing | ✅ Implemented |
| Pin Planner | `PinPlanner.tsx` | programming | ✅ Implemented |
| Programming Studio | `ProgrammingStudio.tsx` | programming | ✅ Implemented |
| Hardware Manager | `HardwareManager.tsx` | sidebar (hardware) | ✅ Implemented |
| Console Panel | `ConsolePanel.tsx` | bottom bar | ✅ Implemented |

---

## 13. Sidebar Panel Registry

The ActivityBar has 4 nav items. The `SideBar.tsx` renders content based on `activeSidebarPanel`:

| Activity ID | Icon | Panel Rendered |
|-------------|------|----------------|
| `explorer` | Files | `FPGAExplorer` (FPGA-aware project tree) |
| `search` | Search | `SearchPanel` |
| `hardware` | Box | `HardwareManager` |
| `settings` | Settings | Settings (future) |

---

## 14. Bottom Panel (JobMonitor)

The `JobMonitor` renders at the bottom of `FPGAWorkbench` and shows:
- Active job stage, progress bar
- Log streaming with type colors (info/warning/error/success)
- Tab isolation per job type

---

## 15. Status Bar

`StatusBar.tsx` shows:
- Connected board name + port
- Active toolchain name
- Global build status (idle/running/ok/error)
- Current time

---

## 16. Engineering Kernel Notes (from User Manual)

- Projects are identified by a server-assigned UUID from `POST /api/v1/project`
- Local IDs prefixed `fpga_` or `local_` MUST be upgraded to server IDs before any job submission
- Files MUST be uploaded via `POST /api/v1/project/:id/file` BEFORE triggering a job
- The compile body is `{ projectId, topModule }` — **do NOT include file content in the compile body**
- Job status polling uses the `id` field (not `jobId`) from the job creation response
- Artifact content is **base64 encoded** — always `atob()` before use
- VCD artifacts have `type: "vcd"`; log artifacts have `type: "log"`

---

## 17. Development Rules (MANDATORY)

These rules are FINAL. Violations require a new RC revision.

1. **DO NOT redesign the application layout.** The architecture above is final.
2. **DO NOT refactor Zustand stores** unless opening a new RC sprint.
3. **DO NOT add generic IDE patterns** (command palette as primary UX, "New File" in main toolbar).
4. **DO NOT change existing Engineering Studios** unless the sprint spec explicitly targets them.
5. **DO NOT send file content in compile/simulate POST bodies.** Upload separately first.
6. **ALWAYS use the FPGAToolchainAdapter** — never call `EngineeringAPI` directly from a React component.
7. **ALWAYS check `raw.id` (not `raw.jobId`)** when extracting the job ID from backend responses.
8. **ALWAYS `atob()` artifact content** before display or parsing.
9. **The `FPGAWorkbench` is the active workspace.** IDEShell locked to `fpga` until Embedded sprint.
10. **Top toolbar = pipeline + perspective only.** Project management lives in FPGAExplorer sidebar.
