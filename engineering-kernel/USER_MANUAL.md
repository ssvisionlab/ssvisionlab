# Engineering Kernel API: User Manual (Production v1.0)

## 1. Overview

Welcome to the Engineering Kernel, the core backend service powering the FPGA IDE. The service is designed to manage the full lifecycle of FPGA projects and hardware workflows: compiling, simulating, synthesizing, placing/routing, and flashing hardware. It provides a robust, stateful, and secure environment under clean architecture guidelines.

### Core Subsystems

-   **Asynchronous Job Scheduler**: Handles long-running compilations and toolchain workflows using a concurrent worker pool with configurable capacity and clean job cancellation.
-   **Stateful Build System**: Automatically saves build histories and logs, preserving build output folders and artifact definitions.
-   **Digital Twin Interactive Simulation**: Leverages session management to dynamically toggle board inputs and capture real-time computed outputs.
-   **Sandboxed Filesystem Operations**: Restricts all workspaces to a dedicated root directory via a secure sandbox layer to prevent directory traversal attacks.

### API Versioning and Common Headers
All REST and WebSocket endpoints are versioned under `/api/v1`. To assist with version control and tracking, the API returns the following response headers on every request:
-   `X-Engineering-Kernel-Version`: The release version of the API (e.g. `1.0.0`)
-   `X-Engineering-Kernel-Build`: The individual compilation build ID
-   `X-Engineering-Kernel-Commit`: The Git commit hash of the deployed binary
-   `X-Engineering-Kernel-Toolchain`: The Go toolchain version used to build the service

---

## 2. Asynchronous Job Control & WebSocket Events

All compilation, simulation, and synthesis actions are non-blocking **Jobs**. When a client triggers an action (e.g., `POST /api/v1/compile`), the server returns an immediate `202 Accepted` response with job metadata. Clients must listen to real-time status updates via the WebSocket API or poll the `/api/v1/job/:id` endpoint.

### WebSocket Connection
Clients connect to:
`ws://<host>:<port>/ws`

### Event Schema
All broadcasts over the WebSocket connection utilize the following structured JSON wrapper:
```json
{
  "version": "1.0",
  "type": "string",
  "payload": {}
}
```

The system broadcasts the following versioned event types:
-   `job.running`: Broadcast when a job begins execution.
    ```json
    {
      "version": "1.0",
      "type": "job.running",
      "payload": {
        "id": "job-uuid",
        "projectId": "project-uuid",
        "pipelineId": "compile",
        "status": "Running",
        "createdAt": "2026-07-12T11:44:00Z"
      }
    }
    ```
-   `stage.completed`: Broadcast when a single stage within a pipeline completes.
    ```json
    {
      "version": "1.0",
      "type": "stage.completed",
      "payload": {
        "jobId": "job-uuid",
        "projectId": "project-uuid",
        "stage": "compile_verilog",
        "tool": "iverilog",
        "success": true
      }
    }
    ```
-   `artifact.generated`: Broadcast when a new log, waveform, or binary artifact is successfully saved.
    ```json
    {
      "version": "1.0",
      "type": "artifact.generated",
      "payload": {
        "id": "artifact-uuid",
        "buildId": "build-uuid",
        "tool": "iverilog",
        "type": "log",
        "path": "compile.log"
      }
    }
    ```
-   `job.completed`: Broadcast upon overall successful pipeline completion.
    ```json
    {
      "version": "1.0",
      "type": "job.completed",
      "payload": {
        "id": "job-uuid",
        "projectId": "project-uuid",
        "pipelineId": "compile",
        "status": "Completed"
      }
    }
    ```
-   `job.failed`: Broadcast if any pipeline stage returns a failure.
    ```json
    {
      "version": "1.0",
      "type": "job.failed",
      "payload": {
        "jobId": "job-uuid",
        "error": "iverilog compilation failed with exit code 1"
      }
    }
    ```
-   `job.cancelled`: Broadcast if a user manually cancels a queued or running job.
    ```json
    {
      "version": "1.0",
      "type": "job.cancelled",
      "payload": {
        "id": "job-uuid",
        "projectId": "project-uuid",
        "status": "Cancelled"
      }
    }
    ```

---

## 3. Complete API Reference

### 3.1 Health & Environment
-   `GET /api/v1/health`: Simple status check. Returns `{"status": "ok"}`.
-   `GET /api/v1/tools`: Dynamically checks the installation availability of compiler executables on the server.
    Output:
    ```json
    {
      "iverilog": true,
      "vvp": true,
      "yosys": false,
      "nextpnr": false,
      "openFPGALoader": false
    }
    ```

### 3.2 Project Management
-   `POST /api/v1/project/create`: Create a new project.
    Input: `{"name": "My Project"}`
    Output: `201 Created` with project entity.
-   `POST /api/v1/project/open`: Retrieve metadata and workspace source file list for a project.
    Input: `{"projectId": "project-uuid"}`
    Output: `200 OK` with project metadata and file tree list.
-   `POST /api/v1/project/save`: Persist multiple modified files in the project workspace (legacy loop support).
    Input: `{"projectId": "uuid", "files": [{"path": "top.v", "content": "module top;..."}]}`
-   `GET /api/v1/project/list`: Returns a JSON array of all saved projects.
-   `POST /api/v1/project/:id/rename`: Rename project. Input: `{"name": "New Name"}`.
-   `POST /api/v1/project/:id/clone`: Clone a project and its workspace. Input: `{"name": "Clone Project"}`.
-   `DELETE /api/v1/project/:id`: Delete a project and purge its workspace folder.
-   `GET /api/v1/project/:id/builds`: Retrieve the list of all immutable builds completed for the project.

### 3.3 Workspace File Management
All file interactions are restricted to the project's sandboxed path `projects/:id/workspace/`.
-   `GET /api/v1/project/:id/file?path=hdl/top.v`: Retrieve file content as plain text.
-   `POST /api/v1/project/:id/file`: Create a file. Input: `{"path": "hdl/top.v", "content": "..."}`.
-   `PUT /api/v1/project/:id/file`: Update file content. Input: `{"path": "hdl/top.v", "content": "..."}`.
-   `DELETE /api/v1/project/:id/file?path=hdl/top.v`: Delete a file from the workspace.
-   `MOVE /api/v1/project/:id/file`: Move/rename a file. Input: `{"oldPath": "old.v", "newPath": "new.v"}`.
-   `COPY /api/v1/project/:id/file`: Copy a file. Input: `{"sourcePath": "old.v", "destinationPath": "new.v"}`.
-   `GET /api/v1/project/:id/tree`: Retrieve a flat array of all source files in the project workspace.

### 3.4 Diagnostics & Symbol Navigation
-   `POST /api/v1/diagnostics`: Runs a non-destructive dry-run compilation using `iverilog -t null` to return compiler warnings and Monaco-compatible error markers.
    Input:
    ```json
    {
      "projectId": "uuid",
      "filePath": "top.v",
      "content": "module top; wrong_syntax; endmodule"
    }
    ```
    Output: Monaco-compatible diagnostics array:
    ```json
    {
      "diagnostics": [
        {
          "line": 1,
          "column": 13,
          "endLine": 1,
          "endColumn": 18,
          "severity": "error",
          "message": "syntax error",
          "code": "HDL_COMPILER"
        }
      ],
      "modules": ["top"],
      "ports": [],
      "definitions": []
    }
    ```
-   `GET /api/v1/project/:id/symbols`: Parse workspace source files to return index tokens (modules, instances, ports, and registers) for "Go to Definition" support.
    Query Parameters: `filePath` (optional), `line` (optional), `column` (optional), `name` (optional filter).

### 3.5 Build & Artifact Management
-   `GET /api/v1/build/:id`: Retrieve build status, timestamp, and details.
-   `GET /api/v1/build/:id/artifacts`: List all immutable files (logs, VCD waveforms, bitstreams) generated by the build.
-   `GET /api/v1/artifact/:id/download`: Download the binary content of a specific build artifact.
-   `GET /api/v1/waveform/:buildId`: Read VCD waveform files and stream raw transitions.
    Query Parameters: `signals` (optional comma-separated filter), `timeStart` (optional start boundary), `timeEnd` (optional end boundary).

### 3.6 Job Management
-   `GET /api/v1/job/:id`: Retrieve the current queue status of the job (`Queued`, `Running`, `Completed`, `Failed`, `Cancelled`).
-   `POST /api/v1/job/:id/cancel`: Signal cancellation to a queued or running job worker thread.

### 3.7 Digital Twin Session (Interactive Simulation)
-   `POST /api/v1/session/create`: Initialize a session. Analyzes Verilog inputs/outputs and sets up initial values.
    Input: `{"projectId": "uuid"}`
    Output: Session object with `inputs` and `outputs` map.
-   `POST /api/v1/session/:id/keep-alive`: Refreshes session last-seen timestamp to prevent garbage collection.
-   `POST /api/v1/session/:id/toggle-inputs`: Set input pin values and calculate combinational logic results immediately.
    Input: `{"inputs": {"sw0": 1, "sw1": 0}}`
    Output: Current session outputs map: `{"sessionId": "uuid", "inputs": {...}, "outputs": {"led0": 1}}`.
-   `DELETE /api/v1/session/:id`: Cleanly destroy session.

### 3.8 Engineering Actions (Trigger Pipelines)
Triggers async jobs and returns a 202 Accepted response.
-   `POST /api/v1/compile`: Trigger standard Verilog syntax check and build output.
-   `POST /api/v1/simulate`: Compile Verilog testbenches and run VVP to generate VCD waveforms.
-   `POST /api/v1/synthesize`: Run Yosys netlist synthesis.
-   `POST /api/v1/place-route`: Run nextpnr place-and-route to generate FPGA configuration bitstreams.
-   `POST /api/v1/program`: Program/flash target FPGA boards.

### 3.9 Metrics & Extensibility
-   `GET /api/v1/metrics`: Retrieve system metrics including scheduler depth, active workers, active Digital Twin session counts, and memory allocation.
-   `GET /api/v1/plugins/boards`: List target boards (`ice40_hx8k`, `upduino_v3`, `arty_a7`).
-   `GET /api/v1/plugins/toolchains`: List compiler and runner capability profiles.
-   `GET /api/v1/plugins`: Combined summary profile of all extensions.

---

## 4. End-to-End Workflow Example (Simulation)

To simulate a custom Verilog module and retrieve transitions:

1.  **Create Project**:
    ```sh
    curl -X POST -H "Content-Type: application/json" -d '{"name": "Simulate LED"}' http://localhost:8080/api/v1/project/create
    # Response yields "id" (e.g. "proj-uuid-1234")
    ```
2.  **Write Verilog Module**:
    ```sh
    curl -X POST -H "Content-Type: application/json" -d '{"path": "top.v", "content": "module top(input sw, output led); assign led = ~sw; endmodule"}' http://localhost:8080/api/v1/project/proj-uuid-1234/file
    ```
3.  **Establish WebSocket Listeners** at `ws://localhost:8080/ws`.
4.  **Run Simulation Pipeline**:
    ```sh
    curl -X POST -H "Content-Type: application/json" -d '{"projectId": "proj-uuid-1234"}' http://localhost:8080/api/v1/simulate
    # Returns: {"id": "job-uuid-5678", "status": "Queued", ...}
    ```
5.  **Monitor Events**: Listen on the WebSocket channel for `stage.completed` and `job.completed` events.
6.  **Query Waveform Transitions**:
    ```sh
    # Retrieve waveform updates for the generated build
    curl "http://localhost:8080/api/v1/waveform/build-uuid-abcd?signals=sw,led"
    ```

---

## 5. Development and Testing Setup

### 5.1 Command Line Verification

To run all unit tests:
```sh
go test ./...
```

To run integration tests:
```sh
go test -tags=integration ./...
```

To verify thread safety and detect data races under simulated load (highly recommended for any scheduler/socket modifications):
```sh
go test -race ./...
go test -race -tags=integration ./...
```

For general compiler verification and static syntax check:
```sh
go vet ./...
go build ./...
```

### 5.2 IDE Integration
To enable type checking and syntax verification for integration test suites (which use the `//go:build integration` tag), ensure your `.vscode/settings.json` includes:
```json
{
  "gopls": {
    "build.buildFlags": [
      "-tags=integration"
    ]
  }
}
```

### 5.3 Concurrency and Sandbox Development Guidelines

When modifying this repository, developers must adhere to the following architecture principles:
1.  **Thread-Safe Repositories**: In-memory repositories (like the job database) must return and store **copies** of struct objects to prevent read-write data races between different execution goroutines.
2.  **Unshared Job Pointers**: The scheduler state must maintain its own copy of job data. Never share the same pointer between the async scheduler engine, WebSockets, and background run worker context without explicit cloning.
3.  **Resource Teardown**: Any service spawning ticker loops or background loops (e.g. WebSocket Hub, Session Cleaner) must implement a `Close()` method and listen to context cancellation to release goroutines, preventing leaks during tests.
4.  **Sandboxed Writes**: Always use relative paths for sandbox operations. Resolving paths to absolute paths before calling `sandbox.WriteFile` will fail traversal bounds validation.