# SSVISIONLAB RC-1 Compiler Architecture Reference

This document serves as the authoritative specification of the compiler pipeline architecture in the **SSVISIONLAB RC-1 Engineering Kernel**. It establishes the strict decoupling, dependency ordering, and single-source-of-truth semantics for all compilation, elaboration, translation, synthesis, and simulation stages.

---

## 1. Compiler Stage Pipeline Reference

The compilation pipeline executes as a strictly decoupled linear chain. Each stage consumes **only** the artifact produced by the immediate previous stage, preventing cyclic dependencies or re-parsing.

The entire compilation pipeline is driven by the selected **`Project.TopModule`**:
- The project manager checks that `Project.TopModule` has been explicitly selected. If empty, compilation terminates with `"No top module selected."`
- The compiler verifies that the selected module exists within one of the Verilog/SystemVerilog workspace files. If not found, compilation terminates with `"Top module '<name>' not found."`
- Stage 1 (HDL Parser Audit) resolves the workspace file containing the top module definition and performs strict SHA-256 freshness audits. All downstream stages process this elaborated hierarchy.

```
+-------------------------------------------------------------+
|                      HDL Source Files                       |
+-------------------------------------------------------------+
                               │
                               ▼
+-------------------------------------------------------------+
|                       1. HDL Parser                         |
+-------------------------------------------------------------+
                               │
                               ▼ [ast.json] (Raw AST)
+-------------------------------------------------------------+
|                    2. Elaboration Engine                    |
+-------------------------------------------------------------+
                               │
                               ▼ [elaborated.json] (Elaborated Model)
+-------------------------------------------------------------+
|               3. Behavioral RTL Translator                  |
+-------------------------------------------------------------+
                               │
                               ▼ [BehavioralRTL.json]
+-------------------------------------------------------------+
|                 4. Netlist Generator (Native)               |
+-------------------------------------------------------------+
                               │
                               ▼ [netlist.json] (Primitive Netlist)
+-------------------------------------------------------------+
|                   5. RTL Graph Generator                    |
+-------------------------------------------------------------+
                               │
                               ▼ [rtl_graph.json] (Schematic Graph)
```

---

## 2. Comprehensive Stage Details

### Stage 1: HDL Parser
*   **Description**: Scans and parses the Verilog/SystemVerilog source files in the project workspace, constructing the raw Abstract Syntax Tree (AST).
*   **Input**: `workspace/` containing raw Verilog sources (`.v` files).
*   **Output**: `ast.json` (the raw AST representation).
*   **Source of Truth**: The user's HDL source files.
*   **Decoupling Constraints**:
    *   This is the **only** stage permitted to read the raw HDL source files for AST compilation.
    *   Generates a raw AST with port and signal widths set to `0`, empty sensitivity lists (`""`), and omitted bitMetadata.

### Stage 2: Elaboration Engine
*   **Description**: Evaluates parameters, resolves module hierarchies, computes port and signal bit widths from MSB/LSB ranges, generates bitMetadata arrays, and infers sensitivity lists for always blocks.
*   **Input**: The raw `AST` in-memory object parsed from `ast.json`.
*   **Output**: `elaborated.json` (the elaborated design model) and `elaboration_report.txt`.
*   **Source of Truth**: `ast.json` (the raw AST representation).
*   **Decoupling Constraints**:
    *   **Must never** parse raw HDL files.
    *   **Must never** read workspace files directly.
    *   Consumes the AST object from Stage 1 as its sole input.

### Stage 3: Behavioral RTL Translator
*   **Description**: Translates the elaborated design into a high-level behavioral RTL block representation (registers, multiplexers, decoders, arithmetic/logic units, and FSM controllers).
*   **Input**: `elaborated.json` (the elaborated design model).
*   **Output**: `BehavioralRTL.json` and `behavioral_rtl_report.txt`.
*   **Source of Truth**: `elaborated.json`.
*   **Decoupling Constraints**:
    *   **Must never** invoke the parser or elaboration engine internally.
    *   Operates as a pure, side-effect-free transformation of the `ElaboratedDesignModel`.

### Stage 4: Technology-Independent Netlist Generator
*   **Description**: Synthesizes the high-level behavioral RTL model into technology-independent gate primitives (AND, OR, XOR, Inverters, and D Flip-Flops).
*   **Input**: `BehavioralRTL.json`.
*   **Output**: `netlist.json` and `netlist_report.txt`.
*   **Source of Truth**: `BehavioralRTL.json`.
*   **Decoupling Constraints**:
    *   Consumes only the `BehavioralRTLModel` to produce the schematic netlist.

### Stage 5: RTL Graph Generator
*   **Description**: Connects netlist ports, wires, and cell pins into a directed graph structure for schematic rendering.
*   **Input**: `netlist.json`.
*   **Output**: `rtl_graph.json` and `rtl_graph_report.txt`.
*   **Source of Truth**: `netlist.json`.
*   **Decoupling Constraints**:
    *   Translates the gate primitive netlist into a node-and-edge layout.

---

## 3. Sandboxed Toolchain Pipeline

Sandboxed CLI toolchains execute concurrently or conditionally as separate host OS binaries, using the workspace files for simulation and hardware target builds.

### Stage A: Simulation (iverilog + vvp)
*   **Description**: Compiles and simulates Verilog code and testbenches natively.
*   **Input**: Verilog source files and testbenches.
*   **Output**: `compile.out` binary, `compile.log`, `simulation.vcd` (waveform tracks), and `simulation.log`.
*   **Source of Truth**: Workspace source files.

### Stage B: Yosys Synthesis
*   **Description**: Synthesizes Verilog design into technology synthesis representations (independent of the native visual gate mapper).
*   **Input**: Verilog source files.
*   **Output**: `yosys_netlist.json` (the Yosys synthesis netlist) and `synthesis.log`.
*   **Source of Truth**: Workspace source files.
*   **Artifact Separation Constraint**:
    *   Produces `yosys_netlist.json` to prevent collisions with the native visual netlist (`netlist.json`).

### Stage C: Place & Route (nextpnr)
*   **Description**: Performs placement and routing for target FPGA configurations.
*   **Input**: `yosys_netlist.json`.
*   **Output**: `pnr.asc`/`pnr.config` (FPGA bitstreams) and `place-route.log`.
*   **Source of Truth**: `yosys_netlist.json`.

---

## 4. Artifact Ownership & Directory Layout

Build artifacts are tracked, generated, and managed within a sandboxed directory layout:

| Stage / Tool | Primary Output File | Category | In-Memory Registry Field |
| :--- | :--- | :--- | :--- |
| **Parser** | `ast.json` | AST | `pm.activeProject.Artifacts.AST` |
| **Elaboration** | `elaborated.json` | Elaborated AST | `pm.activeProject.Artifacts.Elaborated` |
| **Behavioral RTL** | `BehavioralRTL.json` | Behavioral RTL | `pm.activeProject.Artifacts.BehavioralRTL` |
| **Netlist (Native)** | `netlist.json` | Netlist | `pm.activeProject.Artifacts.Netlists` |
| **RTL Graph** | `rtl_graph.json` | RTL Graph | `pm.activeProject.Artifacts.RTLGraph` |
| **Yosys** | `yosys_netlist.json` | Yosys Netlist | *Registered build file* |
| **nextpnr** | `pnr.asc` / `pnr.config` | Bitstream | *Registered build file* |
| **vvp** | `simulation.vcd` | Waveform | `pm.activeProject.Artifacts.Waveforms` |
