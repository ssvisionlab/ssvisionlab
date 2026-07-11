# Engineering Kernel API: User Manual

## 1. Overview

The Engineering Kernel is a backend service designed to support FPGA and ASIC development workflows. It provides a RESTful API for managing projects, compiling Verilog code, running simulations, and synthesizing designs. The application is built in Go and uses a sandboxed filesystem to ensure that all operations are secure and isolated.

This manual provides a comprehensive guide to setting up, configuring, and using the Engineering Kernel API.

## 2. Setup and Configuration

Follow these steps to get the Engineering Kernel running on your local machine.

### Prerequisites

- Go (version 1.24.0 or later)
- A C compiler (like GCC) for Go to build dependencies

### Installation

1.  **Clone the Repository**:
    ```sh
    git clone <your-repository-url>
    cd engineering-kernel
    ```

2.  **Install Dependencies**:
    Run the following command to download and install the necessary Go modules:
    ```sh
    go mod tidy
    ```

### Configuration

The application is configured using environment variables. You can create a `.env` file in the root of the project to manage these settings. An example is provided in `.env.example`.

| Variable          | Description                                                              | Default                                                                          |
| ----------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| `PORT`            | The port the server will listen on.                                      | `8080`                                                                           |
| `ENV`             | The application environment. Can be `development` or `production`.       | `development`                                                                    |
| `WORKSPACE_ROOT`  | The root directory where all project files and build artifacts are stored. | `jobs`                                                                           |
| `ALLOWED_ORIGINS` | A comma-separated list of origins to allow for CORS requests.            | `http://localhost:3000,http://localhost:5173,https://ssvisionlab.web.app,https://ssvisionlab.onrender.com` |

To create your own configuration, copy the example file:
```sh
cp .env.example .env
```
Then, edit the `.env` file to match your desired setup.

### Running the Application

To start the server, run the following command from the project root:
```sh
go run ./cmd/server
```
The server will start and listen on the configured port.

## 3. API Endpoints

The API is versioned under `/api/v1`. All endpoints are documented below.

### 3.1 Health and Information

#### `GET /api/v1/health`

Returns the health status of the server.

-   **Response `200 OK`**:
    ```json
    {
      "status": "ok"
    }
    ```

#### `GET /api/v1/tools`

Returns the availability status of the required FPGA development tools.

-   **Response `200 OK`**:
    ```json
    {
      "iverilog": true,
      "nextpnr": true,
      "openFPGALoader": false,
      "vvp": true,
      "yosys": true
    }
    ```

#### `GET /api/v1/boards`

Lists the FPGA boards that are supported for synthesis and programming.

-   **Response `200 OK`**:
    ```json
    [
      {
        "id": "icebreaker",
        "name": "iCEBreaker",
        "fpga": "iCE40UP5K-SG48"
      }
    ]
    ```

### 3.2 Project Management

#### `POST /api/v1/project/create`

Creates a new, empty project.

-   **Request Body**:
    ```json
    {
      "name": "My New Project"
    }
    ```
-   **Response `201 Created`**:
    ```json
    {
      "id": "a1b2c3d4-e5f6-g7h8-i9j0-k1l2m3n4o5p6",
      "name": "My New Project",
      "createdAt": "2023-10-27T10:00:00Z"
    }
    ```

#### `POST /api/v1/project/open`

Opens an existing project and lists its files.

-   **Request Body**:
    ```json
    {
      "projectId": "a1b2c3d4-e5f6-g7h8-i9j0-k1l2m3n4o5p6"
    }
    ```
-   **Response `200 OK`**:
    ```json
    {
      "project": {
        "id": "a1b2c3d4-e5f6-g7h8-i9j0-k1l2m3n4o5p6",
        "name": "My New Project",
        "createdAt": "2023-10-27T10:00:00Z"
      },
      "files": [
        {
          "path": "top.v",
          "content": "module top;\nendmodule;"
        }
      ]
    }
    ```

#### `POST /api/v1/project/save`

Saves one or more files to a project's workspace.

-   **Request Body**:
    ```json
    {
      "projectId": "a1b2c3d4-e5f6-g7h8-i9j0-k1l2m3n4o5p6",
      "files": [
        {
          "path": "top.v",
          "content": "module top (output o);\n  assign o = 1'b1;\nendmodule;"
        }
      ]
    }
    ```
-   **Response `200 OK`**:
    ```json
    {
      "status": "project files saved"
    }
    ```

#### `GET /api/v1/project/list`

Lists all available projects.

-   **Response `200 OK`**:
    ```json
    [
      {
        "id": "a1b2c3d4-e5f6-g7h8-i9j0-k1l2m3n4o5p6",
        "name": "My New Project",
        "createdAt": "2023-10-27T10:00:00Z"
      }
    ]
    ```

### 3.3 Job Control

#### `GET /api/v1/job/:id`

Retrieves the status of a specific job.

-   **URL Parameter**: `id` (string, required) - The ID of the job.
-   **Response `200 OK`**:
    ```json
    {
      "id": "j1b2c3d4-e5f6-g7h8-i9j0-k1l2m3n4o5p6",
      "status": "completed",
      "tool": "iverilog",
      "logs": "iverilog output...",
      "artifacts": [
        {
          "id": "art-123",
          "type": "output.vvp"
        }
      ]
    }
    ```

#### `POST /api/v1/job/:id/cancel`

Cancels a running job.

-   **URL Parameter**: `id` (string, required) - The ID of the job.
-   **Response `200 OK`**:
    ```json
    {
      "cancelled": true
    }
    ```

### 3.4 Artifact Management

#### `GET /api/v1/artifacts/:id`

Retrieves an artifact and its content.

-   **URL Parameter**: `id` (string, required) - The ID of the artifact.
-   **Response `200 OK`**:
    ```json
    {
      "artifact": {
        "id": "art-123",
        "type": "log.txt"
      },
      "content": "Log file content..."
    }
    ```

#### `GET /api/v1/artifacts/:id/metadata`

Retrieves only the metadata for an artifact.

-   **URL Parameter**: `id` (string, required) - The ID of the artifact.
-   **Response `200 OK`**:
    ```json
    {
      "id": "art-123",
      "type": "log.txt"
    }
    ```

#### `GET /api/v1/artifacts/:id/download`

Downloads the raw content of an artifact.

-   **URL Parameter**: `id` (string, required) - The ID of the artifact.
-   **Response**: The raw file with `Content-Disposition: attachment`.

### 3.5 Engineering Actions

#### `POST /api/v1/compile`

Compiles a project's Verilog files using Icarus Verilog (`iverilog`).

-   **Request Body**:
    ```json
    {
      "projectId": "a1b2c3d4-e5f6-g7h8-i9j0-k1l2m3n4o5p6",
      "files": [
        {
          "path": "top.v",
          "content": "module top; endmodule;"
        }
      ]
    }
    ```
-   **Response `202 Accepted`**: Returns a job object.

#### `POST /api/v1/simulate`

Runs a simulation on a compiled output file using `vvp`.

-   **Request Body**:
    ```json
    {
      "projectId": "a1b2c3d4-e5f6-g7h8-i9j0-k1l2m3n4o5p6",
      "executablePath": "output.vvp"
    }
    ```
-   **Response `202 Accepted`**: Returns a job object.

#### `POST /api/v1/synthesize`

Synthesizes a project's Verilog files into a netlist using Yosys.

-   **Request Body**:
    ```json
    {
      "projectId": "a1b2c3d4-e5f6-g7h8-i9j0-k1l2m3n4o5p6",
      "files": [
        {
          "path": "top.v",
          "content": "module top; endmodule;"
        }
      ],
      "topModule": "top"
    }
    ```
-   **Response `202 Accepted`**: Returns a job object.

#### `POST /api/v1/place-route`

Performs place-and-route on a synthesized netlist using nextpnr.

-   **Request Body**:
    ```json
    {
      "projectId": "a1b2c3d4-e5f6-g7h8-i9j0-k1l2m3n4o5p6",
      "netlistPath": "netlist.json"
    }
    ```
-   **Response `202 Accepted`**: Returns a job object.

#### `POST /api/v1/program`

Programs a target FPGA board with a bitstream file using openFPGALoader.

-   **Request Body**:
    ```json
    {
      "projectId": "a1b2c3d4-e5f6-g7h8-i9j0-k1l2m3n4o5p6",
      "bitstreamPath": "bitstream.bin"
    }
    ```
-   **Response `202 Accepted`**: Returns a job object.

## 4. Example Workflow

Here is a complete workflow for creating, compiling, and simulating a simple Verilog project.

1.  **Create a Project**:
    ```sh
    curl -X POST -H "Content-Type: application/json" \
      -d '{"name": "My Simulation Project"}' \
      http://localhost:8080/api/v1/project/create
    ```
    *(Save the `id` from the response for the next steps.)*

2.  **Save Verilog Files**:
    Create a `top.v` and a testbench `tb.v`. Then, save them to the project.
    ```sh
    curl -X POST -H "Content-Type: application/json" \
      -d '{
        "projectId": "<your-project-id>",
        "files": [
          {"path": "top.v", "content": "module top(output o); assign o = 1; endmodule;"},
          {"path": "tb.v", "content": "module tb; reg clk; initial begin $dumpfile(\"dump.vcd\"); $dumpvars(0, tb); #100 $finish; end endmodule;"}
        ]
      }' \
      http://localhost:8080/api/v1/project/save
    ```

3.  **Compile the Code**:
    ```sh
    curl -X POST -H "Content-Type: application/json" \
      -d '{
        "projectId": "<your-project-id>",
        "files": [
          {"path": "top.v", "content": "module top(output o); assign o = 1; endmodule;"},
          {"path": "tb.v", "content": "module tb; reg clk; initial begin $dumpfile(\"dump.vcd\"); $dumpvars(0, tb); #100 $finish; end endmodule;"}
        ]
      }' \
      http://localhost:8080/api/v1/compile
    ```
    *(Save the job ID from the response to check its status.)*

4.  **Check Job Status**:
    Poll the job endpoint until the status is `completed`.
    ```sh
    curl http://localhost:8080/api/v1/job/<your-job-id>
    ```

5.  **Simulate the Compiled Output**:
    Once the compile job is done, an `output.vvp` artifact will be available. Use its path to start a simulation.
    ```sh
    curl -X POST -H "Content-Type: application/json" \
      -d '{
        "projectId": "<your-project-id>",
        "executablePath": "output.vvp"
      }' \
      http://localhost:8080/api/v1/simulate
    ```

6.  **Download the Waveform**:
    After the simulation job is complete, a `dump.vcd` artifact will be created. You can download it to view the waveform in a tool like GTKWave.
    ```sh
    curl -o waveform.vcd http://localhost:8080/api/v1/artifacts/<your-vcd-artifact-id>/download
    ```
