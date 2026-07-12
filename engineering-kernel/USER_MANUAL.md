# Engineering Kernel API: User Manual (Production v1.0)

## 1. Overview

Welcome to the Engineering Kernel, a production-grade backend service designed to provide a robust, asynchronous, and secure environment for professional FPGA development. This system manages the entire HDL workflow, from project creation and real-time simulation to synthesis and programming.

This manual provides a comprehensive guide for developers on how to set up, configure, and interact with the Engineering Kernel API.

### Key Features

-   **Asynchronous Job System**: All HDL operations are non-blocking jobs, processed by a concurrent worker pool.
-   **Stateful Build Pipelines**: The system manages a dependency graph, automatically passing artifacts from one build stage to the next.
-   **Immutable Build History**: Every job creates a permanent, numbered build record containing all logs, artifacts, and metadata.
-   **Automated Toolchain**: The backend automatically detects top modules and testbenches from the project's file structure.
-   **Secure, Containerized Execution**: All tools are run inside sandboxed Docker containers with strict resource limits.
-   **Full Project Management**: Supports a complete project lifecycle, including cloning, ZIP import/export, and versioning.

### API Versioning and Headers

The API is versioned under `/api/v1`.
For debugging and deployment tracking, all API responses will include the following headers:
-   `X-Engineering-Kernel-Version`: The API version (e.g., `1.0.0`)
-   `X-Engineering-Kernel-Build`: The build identifier
-   `X-Engineering-Kernel-Commit`: The Git commit hash
-   `X-Engineering-Kernel-Toolchain`: Information about the toolchain used to build the service

## 2. The Asynchronous Workflow

All engineering actions are **asynchronous jobs**. When you make a request to an endpoint like `/compile`, you will get an immediate `202 Accepted` response containing a job ID.

```json
{
  "jobId": "job-a1b2c3d4-e5f6-g7h8"
}
```

You must then use the **WebSocket API** or poll the `GET /api/v1/job/:id` endpoint to track the job's progress.

### WebSocket API

Connect to the `/ws` endpoint to receive real-time updates on job status, progress, and generated artifacts.

### Scheduler Behavior

The Engineering Kernel uses a sophisticated scheduler to manage concurrent jobs. The scheduler maintains a queue of pending tasks and executes them as resources become available, up to a configurable concurrency limit. This ensures that the system remains stable and responsive, even under heavy load.

The scheduler's behavior has been rigorously tested to ensure that it can handle a large number of concurrent tasks without deadlocking or exceeding the concurrency limit.

## 3. API Endpoints

### 3.1 Project Management

-   `POST /api/v1/project/create`: Create a new project.
    Input JSON:
    ```json
    {
      "name": "string",
      "description": "string"
    }
    ```
-   `POST /api/v1/project/open`: Open an existing project.
    Input JSON:
    ```json
    {
      "projectId": "string"
    }
    ```
-   `POST /api/v1/project/save`: Save project changes. (Deprecated in favor of File API)
    Input JSON:
    ```json
    {
      "projectId": "string",
      "files": [
        {
          "path": "string",
          "content": "string"
        }
      ]
    }
    ```
-   `GET /api/v1/project/list`: List all projects.
    Input JSON: None
-   `GET /api/v1/project/recent`: Get recently accessed projects.
    Input JSON: None
-   `POST /api/v1/project/:id/rename`: Rename a project.
    Input JSON:
    ```json
    {
      "newName": "string"
    }
    ```
-   `POST /api/v1/project/:id/clone`: Clone a project.
    Input JSON:
    ```json
    {
      "newProjectName": "string"
    }
    ```
-   `DELETE /api/v1/project/:id`: Delete a project.
    Input JSON: None (ID is in path)
-   `GET /api/v1/project/:id/export`: Export a project.
    Input JSON: None (ID is in path)
-   `POST /api/v1/project/import`: Import a project.
    Input JSON:
    ```json
    {
      "zipFileBase64": "string",
      "projectName": "string"
    }
    ```
-   `GET /api/v1/project/:id/tree`: Get project file tree.
    Input JSON: None (ID is in path)

### 3.2 File API (Per-file operations)

These endpoints allow granular file operations within a project, enabling IDE-like behavior for saving individual files.

-   `GET /api/v1/project/:id/file`: Retrieve the content of a specific file.
    Query Parameters: `path` (string, absolute path within the project).
    Output: File content (text/plain) or JSON `{ "content": "string" }`.
-   `POST /api/v1/project/:id/file`: Create a new file within the project.
    Input JSON:
    ```json
    {
      "path": "string",
      "content": "string"
    }
    ```
-   `PUT /api/v1/project/:id/file`: Update the content of an existing file.
    Input JSON:
    ```json
    {
      "path": "string",
      "content": "string"
    }
    ```
-   `DELETE /api/v1/project/:id/file`: Delete a file from the project.
    Query Parameters: `path` (string, absolute path within the project).
-   `MOVE /api/v1/project/:id/file`: Move or rename a file within the project.
    Input JSON:
    ```json
    {
      "oldPath": "string",
      "newPath": "string"
    }
    ```
-   `COPY /api/v1/project/:id/file`: Copy a file within the project.
    Input JSON:
    ```json
    {
      "sourcePath": "string",
      "destinationPath": "string"
    }
    ```

### 3.3 Build and Artifacts

-   `GET /api/v1/job/:id`: Retrieve the status of an asynchronous job (pipeline).
    Input JSON: None (ID is in path)
-   `POST /api/v1/job/:id/cancel`: Cancel a running job.
    Input JSON: None (ID is in path)
-   `GET /api/v1/build/:id`: Retrieve the detailed status and metadata of a permanent build.
    Input JSON: None (ID is in path)
    Output: JSON object containing build details, status, associated job ID, artifacts, and logs.
-   `GET /api/v1/project/:id/builds`: Get the complete build history for a project.
    Input JSON: None (ID is in path)
-   `GET /api/v1/build/:id/artifacts`: Get a list of all artifacts for a specific build.
    Input JSON: None (ID is in path)
-   `GET /api/v1/artifact/:id/download`: Download the raw artifact file.
    Input JSON: None (ID is in path)

### 3.4 Engineering Actions (Pipelines)

These endpoints trigger stateful pipelines and only require the `projectId` in the request body.

-   `POST /api/v1/compile`: Trigger compilation pipeline.
    Input JSON:
    ```json
    {
      "projectId": "string"
    }
    ```
-   `POST /api/v1/simulate`: Trigger simulation pipeline.
    Input JSON:
    ```json
    {
      "projectId": "string"
    }
    ```
-   `POST /api/v1/synthesize`: Trigger synthesis pipeline.
    Input JSON:
    ```json
    {
      "projectId": "string"
    }
    ```
-   `POST /api/v1/place-route`: Trigger place and route pipeline.
    Input JSON:
    ```json
    {
      "projectId": "string"
    }
    ```
-   `POST /api/v1/program`: Trigger programming pipeline.
    Input JSON:
    ```json
    {
      "projectId": "string"
    }
    ```

### 3.5 Waveform API

This API provides efficient access to waveform data, allowing for partial retrieval and advanced viewing features without downloading large VCD files.

-   `GET /api/v1/waveform/:buildId`: Retrieve waveform data for a specific build.
    Query Parameters:
    -   `signals`: (Optional) Comma-separated list of signal names to retrieve. If omitted, all signals are returned.
    -   `timeStart`: (Optional) Start time for the waveform data (float, in simulation time units).
    -   `timeEnd`: (Optional) End time for the waveform data (float, in simulation time units).
    -   `zoom`: (Optional) Zoom level for data sampling (float).
    -   `cursor`: (Optional) Current cursor position (float, for context).
    Output: JSON object containing sampled waveform data (e.g., `{ "signals": { "clk": [ { "time": 0, "value": "0" }, ... ] } }`).

### 3.6 Diagnostics API

This API provides real-time feedback on code quality, syntax errors, and other issues without requiring a full compilation.

-   `POST /api/v1/diagnostics`: Request diagnostics for a given file content.
    Input JSON:
    ```json
    {
      "projectId": "string",
      "filePath": "string",
      "content": "string"
    }
    ```
    Output: JSON array of diagnostic messages. Each message includes:
    ```json
    [
      {
        "severity": "ERROR" | "WARNING" | "INFO",
        "message": "string",
        "line": "integer",
        "column": "integer",
        "code": "string"
      }
    ]
    ```
    Additionally, it may return:
    -   `moduleList`: Array of detected module names.
    -   `ports`: Array of detected port definitions.
    -   `definitions`: Array of detected symbol definitions.

### 3.7 Symbol Index API

This API provides semantic information about the HDL code, enabling advanced IDE features like "Go to Definition," "Find References," and auto-completion.

-   `GET /api/v1/project/:id/symbols`: Retrieve symbol information for a project or specific file/location.
    Query Parameters:
    -   `filePath`: (Optional) Path to a specific file to get symbols from.
    -   `line`: (Optional) Line number for context (used with `filePath`).
    -   `column`: (Optional) Column number for context (used with `filePath`).
    -   `name`: (Optional) Filter symbols by name.
    Output: JSON array of symbol objects. Each object includes:
    ```json
    [
      {
        "name": "string",
        "type": "module" | "instance" | "signal" | "parameter" | "port",
        "filePath": "string",
        "line": "integer",
        "column": "integer",
        "definition": "string" // e.g., "input wire [7:0] data"
      }
    ]
    ```

### 3.8 Session API (Digital Twin)

This API enables interactive, real-time simulation sessions, allowing users to toggle inputs and receive immediate outputs without recompiling.

-   `POST /api/v1/session/create`: Create a new interactive simulation session.
    Input JSON:
    ```json
    {
      "projectId": "string",
      "buildId": "string" // The build ID of a successful simulation build
    }
    ```
    Output:
    ```json
    {
      "sessionId": "string",
      "initialOutputs": {
        "signalName": "value",
        ...
      }
    }
    ```
-   `POST /api/v1/session/:id/keep-alive`: Extend the lifetime of an active session.
    Input JSON: None (ID is in path)
    Output: `200 OK`
-   `POST /api/v1/session/:id/toggle-inputs`: Change input signals and get immediate outputs.
    Input JSON:
    ```json
    {
      "inputs": {
        "signalName1": "value1",
        "signalName2": "value2"
      }
    }
    ```
    Output:
    ```json
    {
      "outputs": {
        "outputSignal1": "valueA",
        "outputSignal2": "valueB"
      }
    }
    ```
-   `DELETE /api/v1/session/:id`: Terminate an interactive simulation session.
    Input JSON: None (ID is in path)
    Output: `200 OK`

### 3.9 Metrics API

This endpoint provides system-level metrics for monitoring and observability.

-   `GET /api/v1/metrics`: Retrieve system performance and health metrics.
    Input JSON: None
    Output: Text-based metrics, typically in Prometheus exposition format. Includes:
    -   `queue_depth`: Current number of pending jobs.
    -   `worker_utilization`: Percentage of workers actively processing jobs.
    -   `build_times_seconds`: Histogram/summary of build durations.
    -   `cache_hit_rate`: Percentage of cache hits for various operations.
    -   `active_sessions`: Number of currently active interactive sessions.
    -   `memory_usage_bytes`: Current memory consumption of the service.

### 3.10 Plugin API

This API allows the frontend to dynamically discover supported hardware boards, toolchains, and other plugins.

-   `GET /api/v1/plugins/boards`: List all supported FPGA boards.
    Input JSON: None
    Output: JSON array of board objects.
    ```json
    [
      {
        "id": "string",
        "name": "string",
        "vendor": "string",
        "family": "string",
        "partNumber": "string"
      }
    ]
    ```
-   `GET /api/v1/plugins/toolchains`: List all available HDL toolchains.
    Input JSON: None
    Output: JSON array of toolchain objects.
    ```json
    [
      {
        "id": "string",
        "name": "string",
        "version": "string",
        "supportedLanguages": ["Verilog", "VHDL"],
        "capabilities": ["synthesis", "simulation", "place_route"]
      }
    ]
    ```
-   `GET /api/v1/plugins`: List all installed plugins (boards, toolchains, custom extensions).
    Input JSON: None
    Output: JSON array of generic plugin objects.
    ```json
    [
      {
        "id": "string",
        "name": "string",
        "type": "board" | "toolchain" | "custom",
        "version": "string",
        "description": "string"
      }
    ]
    ```

## 4. Example Workflow: Full Asynchronous Simulation

1.  **Create a Project**:
    ```sh
    curl -X POST -d '{"name": "My Sim Project"}' http://localhost:8080/api/v1/project/create
    ```

2.  **Save HDL Files (using new File API)**:
    ```sh
    curl -X POST -d '{"path": "hdl/top.v", "content": "module top(); endmodule"}' http://localhost:8080/api/v1/project/<your-project-id>/file
    curl -X POST -d '{"path": "tb/tb.v", "content": "module tb(); endmodule"}' http://localhost:8080/api/v1/project/<your-project-id>/file
    ```

3.  **Connect WebSocket Client** to `ws://localhost:8080/ws`.

4.  **Trigger the Simulation Pipeline**:
    ```sh
    curl -X POST -d '{"projectId": "<your-project-id>"}' http://localhost:8080/api/v1/simulate
    ```

5.  **Monitor Progress**: Your WebSocket client will receive a stream of events for `job.running`, `stage.completed`, `artifact.generated`, and finally `job.completed`.

6.  **Download the Waveform (or use Waveform API)**:
    Once the job is complete, get the build history to find the artifact ID for the `dump.vcd` file.
    ```sh
    # First, find the build and artifact IDs
    curl http://localhost:8080/api/v1/project/<your-project-id>/builds

    # Then, download the artifact
    curl -o waveform.vcd http://localhost:8080/api/v1/artifact/<your-vcd-artifact-id>/download
    ```
    Alternatively, use the new Waveform API for partial data:
    ```sh
    curl "http://localhost:8080/api/v1/waveform/<your-build-id>?signals=clk,reset&timeStart=0&timeEnd=1000"
    ```

## 5. Development and Testing Setup

### 5.1 Running Integration Tests

Some tests (such as scheduler integration tests) are tagged with the `integration` build constraint. To run these tests from the command line, use the `-tags=integration` flag:

```sh
go test -tags=integration ./...
```

### 5.2 IDE and Language Server Setup

If your IDE or Go Language Server (`gopls`) displays errors like `No packages found for open file` or fails to recognize autocomplete/types inside files starting with `//go:build integration`, you must configure your editor to include the integration build tag.

For VS Code, this has been configured automatically at the workspace level in `.vscode/settings.json`:

```json
{
  "gopls": {
    "build.buildFlags": [
      "-tags=integration"
    ]
  }
}
```

If your IDE does not pick this up automatically, try restarting the Go Language Server (in VS Code: command palette -> `Go: Restart Language Server`).