# Engineering Kernel: Complete Architectural Reference and User Manual (RC-1)

This document serves as the authoritative single source of truth for the **SSVISIONLAB RC-1 Engineering Kernel**. It establishes the strict architectural interfaces, data flows, and integration contracts between the engineering backend (Kernel) and the visualization frontend.

---

## 1. Overall System Architecture

The SSVISIONLAB system adopts a strict **client-server decoupling** model. The frontend acts exclusively as a passive visualization layer, whereas all parsing, elaboration, behavioral compilation, netlist synthesis, simulation, and hardware interactions are performed by the backend **Engineering Kernel**.

### ASCII System Architecture Flow

```
+-------------------------------------------------------------+
|                     Visualization Frontend                  |
+-------------------------------------------------------------+
                              │ (REST API & WebSockets)
                              ▼
+-------------------------------------------------------------+
|                      API Routing Layer                      |
+-------------------------------------------------------------+
                              │
                              ▼
+-------------------------------------------------------------+
|                   Session Project Manager                   |
|  (In-Memory Active Project Store & Event Broadcasts)       |
+-------------------------------------------------------------+
       │               │               │               │
       ▼               ▼               ▼               ▼
+------------+  +------------+  +------------+  +------------+
|   Build    |  |    Log     |  |   Report   |  |  Waveform  |
|  Manager   |  |  Manager   |  |  Manager   |  |  Manager   |
+------------+  +------------+  +------------+  +------------+
       │               │               │               │
       +───────────────┼───────────────┼───────────────+
                       ▼
+-------------------------------------------------------------+
|                     Toolchain Execution                     |
+-------------------------------------------------------------+
                       │ (Sandboxed CLI Execution)
                       ▼
+-------------------------------------------------------------+
|    Compiler  ──►  Behavioral RTL  ──►  Technology Mapper   |
|   (iverilog)          (AST)                (yosys)          |
|        │                                      │             |
|        ▼                                      ▼             |
|   Simulation                              Netlist &         |
|     (vvp)                                 RTL Graph         |
+-------------------------------------------------------------+
                       │
                       ▼
+-------------------------------------------------------------+
|                 Generated Build Artifacts                   |
|         (ast.json, elaborated.json, BehavioralRTL.json,     |
|          netlist.json, rtl_graph.json, simulation.vcd)      |
+-------------------------------------------------------------+
```

---

## 2. Session Project Lifecycle & Storage

The active engineering project resides **entirely in memory** for the duration of the browser session. No database or persistent cloud storage is implemented.

### Project Lifecycle Flow

```
Browser Connects
       │
       ▼
Create / Import Project  ──►  Initializes in-memory SessionProject & unique UUID
       │
       ▼
Manage Files/Folders     ──►  Adds/Updates categorized Assets (in-sync with sandbox)
       │
       ▼
Compile / Simulate       ──►  BuildManager cleans previous runs -> runs toolchains
       │
       ▼
Artifacts Registered     ──►  Populates Logs, Waveforms, and Reports in-memory
       │
       ▼
Export Project (Optional)──►  Generates standard ZIP package (no backend persistence)
       │
       ▼
Browser Disconnects      ──►  Active SessionProject deleted, sandbox directory purged
```

### Folder Layout (Sandboxed Disk Storage)
For external toolchain binaries to operate on the files, the Session Project Manager syncs in-memory assets to a sandbox folder structured as follows:
```
projects/
└── <project-uuid>/
    ├── workspace/              # User source files
    │   ├── top.v               # HDL Source
    │   ├── tb_top.v            # Testbench
    │   └── constraints.xdc     # FPGA Pin Constraints
    ├── build/                  # Generated compile/synthesis JSON files
    ├── reports/                # Generated verification reports
    ├── waveforms/              # Generated simulation waveform tracks
    └── logs/                   # Build execution logs
```
*Note: The backend maintains isolation using the session's own `project-uuid`. It never purges other concurrent session folders on startup, keeping multi-user environments safe.*

---

## 3. Engineering Pipelines & Data Flow

### 3.1 Compilation Pipeline
```
[User HDL Source] ──► [Parser] ──► [AST JSON (ast.json)] ──► [Elaboration] ──► [Elaborated AST JSON (elaborated.json)] ──► [Verification Report]
```
1.  **Parser**: The parser reads SystemVerilog/Verilog source code and directly generates a raw `AST` object and writes `ast.json`. In this stage, all ports and signals have a width of `0`, sensitivity lists are empty, and `bitMetadata` is omitted. The generated `ast.json` serves as the **single source of truth** for all downstream compilation stages.
2.  **Elaboration**: The elaboration engine receives the raw `AST` structure as its sole input (never parsing HDL files or reading workspace files directly). It resolves module hierarchies, parameters, port/signal widths (evaluating MSB/LSB expressions), generates `BitMetadata` array bounds, and resolves procedural block sensitivity lists, producing the `ElaboratedDesignModel` written to `elaborated.json` and generating `elaboration_report.txt`.

### 3.2 Behavioral RTL Pipeline
```
[Elaborated Design Model] ──► [Behavioral Translation] ──► [BehavioralRTL.json] ──► [RTL Translation Report]
```
1.  **Block Translation**: Map continuous assigns to Logic/Arithmetic Units. Map `always` registers to sequential Registers/Counters. Map `case` blocks to Decoders and `if` blocks to Multiplexers. The `ElaboratedDesignModel` serves as the **single source of truth** for this stage (no file/project parsing occurs).
2.  **FSM Detection**: Resolves transition states, case-variable logic, and automatically extracts clock/reset lines from module ports.
3.  **Output**: Registers `BehavioralRTL.json` and writes `behavioral_rtl_report.txt`.

### 3.3 Netlist & RTL Graph Pipeline
```
[HDL Workspace] ──► [Yosys Synthesis] ──► [netlist.json] ──► [rtl_graph.json]
```
1.  **Synthesis**: Yosys parses and translates behavioral logic into technology-independent gate primitives inside `netlist.json`.
2.  **RTL Graph**: Serves as the structural schematic representation of the gate connection paths (`rtl_graph.json`).

### 3.4 Simulation Pipeline
```
[Testbench + Source] ──► [iverilog compiler] ──► [vvp execution] ──► [simulation.vcd]
```
1.  **Compilation**: Compiles Verilog sources with testbenches using `iverilog`.
2.  **Runner**: Executes the compiled output using `vvp` to dump VCD transitions to `simulation.vcd`.

### 3.5 Digital Twin Pipeline
```
[Input Pin Toggles] ──► [Simulation Context] ──► [VVP Run] ──► [Updated Outputs Map]
```
1.  **Toggle**: Client sends toggled hardware inputs (switches, buttons) via the active API.
2.  **Evaluate**: The Digital Twin session calculates state updates and outputs, returning the updated pin map in real-time.

---

## 4. Backend Managers and Services

### 4.1 Services
-   **`ProjectService` / `WorkspaceRepository`**: Managed by the `SessionProjectManager`. Governs active project files and metadata.
-   **`HDLParserService`**: Parses, elaborates, and structures behavioral RTL block models.
-   **`PipelineService`**: Configures executable pipeline stages (compile, simulate, synthesize).
-   **`ToolchainService`**: Executes host OS CLI binaries inside sandboxed environments.
-   **`JobService`**: Directs async workers, job status tracking, and cancellation hooks.
-   **`SessionService`**: Operates interactive Digital Twin board simulations.

### 4.2 Managers (Aggregated by ProjectManager)
-   **`BuildManager`**: Removes old logs, VCDs, reports, and JSON artifacts before starting a compilation run.
-   **`LogManager`**: Clears, replaces, and streams build logs.
-   **`ReportManager`**: Overwrites textual report logs.
-   **`WaveformManager`**: Manages generated VCD waveform files.
-   **`ArtifactManager`**: Serves as the index registry for all generated compile artifacts.

---

## 5. Frontend Integration Contract

> [!IMPORTANT]
> **Strict Dekernelization Rules:**
> 1. The Frontend **MUST NEVER** parse Verilog, calculate port widths, or resolve parameters.
> 2. The Frontend **MUST NEVER** generate RTL blocks, synthesize gates, or compute schematics.
> 3. The Frontend **MUST NEVER** calculate timing budgets, estimate power, or count logic resources.
> 4. The Frontend **MUST NEVER** fabricate placeholder engineering data.
>
> The Frontend's ONLY role is to display and visualize files produced by the Engineering Kernel.

### Engineering Panel to Artifact Mapping

| Frontend Panel | Authoritative Backend Artifact |
| :--- | :--- |
| **HDL Editor** | Source assets (`assets.hdlSources`) |
| **Behavioral RTL Viewer** | `BehavioralRTL.json` & `behavioral_rtl_report.txt` |
| **RTL Viewer (Schematic)** | `rtl_graph.json` |
| **Netlist Viewer** | `netlist.json` |
| **Waveform Viewer** | `simulation.vcd` (parsed via `/api/v1/waveform/:buildId`) |
| **Compiler Console** | `compile.log` |
| **Simulation Console** | `simulation.log` |
| **Synthesis Console** | `synthesis.log` |
| **Reports Panel** | `elaboration_report.txt`, `behavioral_rtl_report.txt`, `drc_report.txt` |
| **Digital Twin / Inspector** | `RuntimeSession` (via `/api/v1/session/`) |

---

## 6. Complete API Reference

### 6.1 Project & Files

#### `POST /api/v1/project/create`
-   **Purpose**: Create a new session project. By default, this initializes an empty workspace containing no HDL files.
-   **Input**:
    ```json
    {
      "name": "My Project",
      "example": "counter"
    }
    ```
-   **Output (`201 Created`)**:
    ```json
    {
      "id": "project-uuid-1234",
      "name": "My Project",
      "topModule": "top",
      "createdAt": "2026-07-15T11:34:00Z",
      "updatedAt": "2026-07-15T11:34:00Z"
    }
    ```

#### `GET /api/v1/project/list`
-   **Purpose**: List active session projects.
-   **Output (`200 OK`)**:
    ```json
    [
      {
        "id": "project-uuid-1234",
        "name": "My Project",
        "topModule": "top",
        "createdAt": "2026-07-15T11:34:00Z",
        "updatedAt": "2026-07-15T11:34:00Z"
      }
    ]
    ```

#### `PUT /api/v1/project/:id/top`
-   **Purpose**: Explicitly select/set the top module for the project.
-   **Input**:
    ```json
    {
      "topModule": "my_top_module"
    }
    ```
-   **Output (`200 OK`)**:
    ```json
    {
      "status": "top module updated"
    }
    ```

#### `POST /api/v1/project/:id/rename`
-   **Purpose**: Rename the active project.
-   **Input**:
    ```json
    {
      "name": "New Project Name"
    }
    ```
-   **Output (`200 OK`)**:
    ```json
    {
      "id": "project-uuid-1234",
      "name": "New Project Name",
      "topModule": "top",
      "createdAt": "2026-07-15T11:34:00Z",
      "updatedAt": "2026-07-15T18:30:00Z"
    }
    ```

#### `POST /api/v1/project/:id/file`
-   **Purpose**: Create an asset file.
-   **Input**:
    ```json
    {
      "path": "hdl/top.v",
      "content": "module top; endmodule"
    }
    ```
-   **Output (`201 Created`)**:
    ```json
    {
      "path": "hdl/top.v",
      "sizeBytes": 21
    }
    ```

#### `PUT /api/v1/project/:id/file`
-   **Purpose**: Update an asset file.
-   **Input**:
    ```json
    {
      "path": "hdl/top.v",
      "content": "module top; // modified\nendmodule"
    }
    ```
-   **Output (`200 OK`)**:
    ```json
    {
      "path": "hdl/top.v",
      "sizeBytes": 34
    }
    ```

---

### 6.2 Pipelines & Logs

#### `POST /api/v1/compile`
-   **Purpose**: Run syntax verification and behavioral RTL compilation.
-   **Input**:
    ```json
    {
      "projectId": "project-uuid-1234",
      "topModule": "top"
    }
    ```
-   **Output (`202 Accepted`)**:
    ```json
    {
      "id": "job-uuid-5678",
      "pipelineId": "compile",
      "projectId": "project-uuid-1234",
      "status": "Queued"
    }
    ```
-   **Validation & Errors**:
    -   If no top module is selected, the compilation job fails with: `"No top module selected."`
    -   If the selected top module does not exist in any workspace HDL file, the compilation job fails with: `"Top module '<name>' not found."`
-   **Artifacts Produced**: `elaborated.json`, `BehavioralRTL.json`, `compile.log`, `elaboration_report.txt`, `behavioral_rtl_report.txt`.

#### `POST /api/v1/simulate`
-   **Purpose**: Run testbench simulation.
-   **Input**:
    ```json
    {
      "projectId": "project-uuid-1234",
      "topModule": "top"
    }
    ```
-   **Output (`202 Accepted`)**:
    ```json
    {
      "id": "job-uuid-9999",
      "pipelineId": "simulate",
      "projectId": "project-uuid-1234",
      "status": "Queued"
    }
    ```
-   **Artifacts Produced**: `simulation.vcd`, `simulation.log`.

#### `GET /api/v1/project/:id/logs`
-   **Purpose**: Get current session logs.
-   **Output (`200 OK`)**:
    ```json
    [
      {
        "path": "compile.log",
        "content": "Stage 1: Read workspace HDL...\nStage 2: Generate AST...\nCompilation completed successfully."
      }
    ]
    ```

#### `DELETE /api/v1/project/:id/logs`
-   **Purpose**: Clear session logs.

---

### 6.3 Verification & Downloads

#### `GET /api/v1/project/:id/validate`
-   **Purpose**: Runs project validation rules (duplicate modules, broken references).
-   **Output**:
    ```json
    [
      {
        "severity": "error",
        "message": "Broken module reference: instance 'u_sub' instantiates undefined module 'sub'",
        "file": "design.v"
      }
    ]
    ```

#### `GET /api/v1/artifact/:id/download`
-   **Purpose**: Download a specific generated build file.
-   **Errors**: Returns `404 Not Found` with `{"error": "Artifact Not Generated"}` if missing.

#### `GET /api/v1/waveform/:buildId`
-   **Purpose**: Stream VCD transitions.
-   **Errors**: Returns `404 Not Found` with `{"error": "Artifact Not Generated"}` if simulation was not run.

#### `POST /api/v1/project/:id/export`
-   **Purpose**: Export project to ZIP.
-   **Input Query**: `includeBuild=true`, `includeLogs=true`, `includeWaveforms=true`, `includeReports=true`.
-   **Output**: Raw binary stream (`application/zip`).

#### `POST /api/v1/project/:id/import`
-   **Purpose**: Import project from ZIP.
-   **Input**: Multipart form file upload.
-   **Output**: Reconstructed `SessionProject` model.

---

## 7. Supported Formats & RC-1 Limitations

### Supported Formats
-   **HDL**: Verilog (IEEE 1364-2005) & SystemVerilog (IEEE 1800-2012) subset.
-   **Constraints**: Xilinx Design Constraints (`.xdc`) & User Constraint Files (`.ucf`).
-   **Simulation Outputs**: Value Change Dump (`.vcd`).
-   **Export Format**: Standard compressed ZIP package.

### RC-1 Limitations
-   **Single Active Project**: One authoritative project exists in memory per browser session at any time.
-   **In-Memory Scope**: Logs, reports, and JSON models are stored in RAM; closing the browser window purges all session workspace files on the backend.
-   **Yosys Gate Library**: Synthesis uses technology-independent logical primitives only. ASIC/FPGA target technology mapping (LUTs) is bypassed in RC-1.

### Future Roadmap
-   **Multi-User Authentication**: Introduce tenancy-scoped database storage.
-   **Real-time Waveform Live Streaming**: Stream waveform transitions during interactive execution.
-   **Vendor Specific Toolchain Support**: Direct integration with AMD Vivado and Intel Quartus command lines.