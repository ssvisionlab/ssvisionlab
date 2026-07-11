# SSVisionLab Platform Architecture Specification v1.0
## Constitutional Platform Architecture & Design Manual

This document serves as the permanent constitutional architecture of the **SSVisionLab** platform. It defines the modules, structural layouts, compiler interfaces, design principles, and technological roadmaps that will govern SSVisionLab's evolution.

---

## SECTION 1: Product Vision

### 1.1 The Integrated Electronics Design Platform (IEDP)
SSVisionLab is conceptualized not as a collection of disjointed utilities, but as a fully **Integrated Electronics Design Platform (IEDP)**. It bridges the historical and structural divides between distinct hardware design disciplines:

*   **Beyond CAD**: Traditional CAD suites are passive drawing systems that generate schematic netlists and physical board layouts but remain isolated from HDL synthesis or firmware compilation. SSVisionLab integrates logical schematic capturing with live compilation and simulation.
*   **Beyond FPGA IDEs**: Standard FPGA IDEs (such as Vivado or Quartus) excel at logic synthesis and hardware implementation but lack integrated analog simulation, direct schematic-to-HDL modeling, and firmware deployment.
*   **Beyond Embedded IDEs**: Conventional firmware IDEs compile code for a microchip but have zero context regarding the circuit board, schematic connections, or programmable logic surrounding that microchip.

SSVisionLab integrates these three domains into **one unified engineering platform**. Within the same workspace, an engineer can design a schematic, configure an FPGA, write firmware for an embedded microcontroller, run mixed-signal simulations, analyze waveforms, and program physical hardware.

```
       ┌────────────────────────────────────────────────────────┐
       │                SSVisionLab Unified IEDP                │
       └───────────────────────────┬────────────────────────────┘
                                   │
         ┌─────────────────────────┼─────────────────────────┐
         ▼                         ▼                         ▼
  ┌─────────────┐           ┌─────────────┐           ┌─────────────┐
  │  Schematic  │◄─────────►│  FPGA HDL   │◄─────────►│  Embedded   │
  │   & Analog  │           │  Synthesis  │           │   Firmware  │
  └─────────────┘           └─────────────┘           └─────────────┘
```

---

## SECTION 2: Platform Modules

SSVisionLab is structured into twelve permanent core modules, each with dedicated and non-overlapping responsibilities:

### 2.1 CAD
*   **Responsibility**: Manages schematic capture, netlisting, and logical routing. It translates interactive visual component arrangements and wire connections into formal logical graphs. It operates strictly on the Unified Representation Architecture (URA) to maintain mathematical and topological correctness of the schematic.

### 2.2 Component Libraries
*   **Responsibility**: The central registry for all logical symbols, footprint designs, pin maps, and simulation models (SPICE/Verilog). It ensures visual standard compliance (e.g., symmetrical centering, standard viewBoxes, `currentColor` theme compliance) and logical verification.

### 2.3 Project Manager
*   **Responsibility**: Orchestrates workspace directory structures, multi-module configurations, toolchain bindings, and project-level settings. It maps a single workspace directory into distinct design targets (HDL, Firmware, PCB, Simulation).

### 2.4 FPGA Platform
*   **Responsibility**: Manages the hardware description language (HDL) workflow. It provides facilities for HDL editing, module instantiation, constraint mapping, testbench generation, synthesis routing, and direct hardware bitstream compilation.

### 2.5 Embedded Platform
*   **Responsibility**: Manages firmware development for microcontrollers. It interfaces with external toolchains to compile, link, flash, and debug microchip source code.

### 2.6 Simulation Platform
*   **Responsibility**: Handles execution engines for both digital behavior (Verilog via Icarus) and analog circuits (Mixed-Signal/SPICE models). It manages transient, AC, and DC sweep calculations and formats outputs for visualization.

### 2.7 Waveform Viewer
*   **Responsibility**: A high-performance digital logic analyzer and analog oscilloscope visualization module. It ingests standard dump files (e.g., `.vcd`, `.lxt2`, `.csv`) and renders fluid, interactive, zoomable waveforms.

### 2.8 Package Manager
*   **Responsibility**: Automatically tracks and resolves dependencies, downloads third-party verified IP blocks, and handles versioning of component libraries, HDL modules, and firmware packages.

### 2.9 AI Assistant
*   **Responsibility**: Provides contextual software intelligence without direct coupling to the UI or rendering loops. It acts on the abstract syntax trees (AST) of HDL, firmware, or schematic graphs to generate code, explain errors, review board layouts, and document design intentions.

### 2.10 Documentation System
*   **Responsibility**: A Markdown-based technical documentation engine integrated directly into the workspace. It supports live code block evaluation, rendering of active schematic snippets, and embedding of simulation waveform traces.

### 2.11 Future PCB Platform
*   **Responsibility**: Physical board design. It maps schematic netlists onto 2D board coordinates, enabling interactive manual routing, automated routing assistance, multi-layer stackup configuration, and real-time Design Rule Checks (DRC).

### 2.12 Future 3D Platform
*   **Responsibility**: Generates full 3D models of the designed PCB, mechanical components, and target enclosures. It enables spatial clash detection, thermal heatmap mapping, and exports standard mechanical formats (e.g., STEP, OBJ).

---

## SECTION 3: Technology Stack

The permanent technology stack is selected for multiplatform performance, strict type safety, low runtime overhead, and modular toolchain integration.

```
┌────────────────────────────────────────────────────────────────────────┐
│                        FRONTEND (Flutter / Dart)                       │
│  - High-fps 2D Rendering Engine  - Interactive Canvas  - Responsive UI │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ IPC (gRPC over HTTP/2)
┌───────────────────────────────────▼────────────────────────────────────┐
│                         BACKEND (Go Core Daemon)                       │
│  - Concurrency Orchestrator   - Netlister   - Toolchain Subprocess Mgr │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ CLI Executions
┌───────────────────────────────────▼────────────────────────────────────┐
│                    EXTERNAL COMPILED TOOLCHAINS                        │
│   - Digital/Simulation: iverilog, vvp, yosys, nextpnr, openFPGALoader  │
│   - Embedded (Future): GCC, ESP-IDF, OpenOCD, Vivado, Quartus          │
└────────────────────────────────────────────────────────────────────────┘
```

### 3.1 Frontend: Flutter
*   **Scope**: High-fidelity user interface, rendering canvas, interactive editors, waveform visualizers, and overall UX window orchestration.
*   **Rationale**: Flutter compiles to highly optimized native code for Desktop (Linux, macOS, Windows) and Web (using CanvasKit/WebGPU), ensuring responsive multi-layer canvas rendering (60+ FPS) under heavy workloads. Its reactive layout model aligns with the requirements of dynamic CAD rendering.

### 3.2 Backend: Go (Golang)
*   **Scope**: Multi-threading simulation controller, netlist generation engine, project manager server, background compiler runner, file system watcher, and external CLI/toolchain subprocess orchestrator.
*   **Rationale**: Go provides low-latency execution, clean concurrency primitives (goroutines and channels), and static compilation. It operates as a local background daemon that handles CPU-intensive AST generation and toolchain invocation, completely decoupled from the UI process.

### 3.3 External Toolchains
SSVisionLab coordinates established open-source and commercial hardware-software toolchains via a standardized subprocess executor:

*   **Digital Simulation**:
    *   `iverilog`: Compiles Verilog syntax and synthesizes digital behavior models.
    *   `vvp`: Executes simulated compiled netlists to generate Waveform Change Dump (`.vcd` or `.lxt2`) outputs.
*   **Synthesis & Implementation**:
    *   `yosys`: Synthesizes RTL (Register Transfer Level) Verilog models into logical gate netlists.
    *   `nextpnr`: Executes gate place-and-route optimization on target FPGA architectures (e.g., Lattice iCE40, ECP5).
    *   `openFPGALoader`: Communicates directly with target hardware boards to flash bistreams over JTAG/SPI.
*   **Future Toolchains (Modular Adapters)**:
    *   *FPGA Vendor Tools*: `Vivado` (Xilinx/AMD), `Quartus` (Intel/Altera) for enterprise-grade hardware synthesis.
    *   *Embedded Compiler Toolchains*: `GCC` (for ARM, RISC-V, AVR, Xtensa), `ESP-IDF` (Espressif IoT development framework).
    *   *Debugging & Programming*: `OpenOCD` (Open On-Chip Debugger) for real-time firmware execution control and JTAG boundary-scan debugging.

---

## SECTION 4: Project Structure

A single SSVisionLab project represents a unified engineering workspace. Rather than breaking project files across distinct firmware repos, CAD folders, and HDL files, everything is managed in a single, standard directory structure:

```
my_electronics_project/
├── .ssvision/                      # Platform cache, indexing, and lockfiles
│   ├── toolchain_lock.json         # Absolute paths to confirmed local toolchains
│   └── cache/                      # Pre-compiled symbol geometries & parsed ASTs
├── project.json                    # Main workspace manifest (metadata, board ID, target MCU)
├── toolchain.json                  # Workspace toolchain configurations and flags
├── schematics/                     # Schematic layouts (Source of truth)
│   ├── main_board.sch              # Primary system schematic
│   └── power_supply.sch            # Sub-circuit/hierarchical sheet
├── hdl/                            # Hardware Description Language (FPGA)
│   ├── main_logic.v                # Top-level Verilog code
│   ├── modules/                    # Sub-modules (IP blocks, debouncers, UART)
│   │   └── baud_generator.v
│   └── testbenches/                # Digital testbenches for verification
│       └── main_logic_tb.v
├── constraints/                    # Physical hardware mapping files
│   ├── physical_pins.pcf           # Lattice physical constraint format
│   └── timing_rules.sdc            # Synopsys design constraints
├── firmware/                       # Embedded microcontroller source code
│   ├── src/                        # Core firmware source files
│   │   ├── main.c
│   │   └── drivers/
│   │       └── sensor_i2c.h
│   ├── include/                    # Header specifications
│   └── Makefile                    # Custom compilation directives
├── sim/                            # Simulation inputs, setups, and outputs
│   ├── transient_setup.sp          # SPICE simulation script
│   └── waveforms/                  # Dump files for wave visualizer
│       ├── testbench_output.vcd
│       └── scope_trace.lxt2
├── pcb/                            # Future physical PCB layout configurations
│   ├── main_board.pcb              # Multi-layer PCB routing files
│   └── footprints/                 # Custom pad layouts and footprints
├── docs/                           # Integrated workspace documentation
│   ├── specification.md            # Markdown architecture for the circuit
│   └── assets/                     # Embedded diagrams and waveform screen caps
├── lib/                            # Project-specific local components & IP packages
│   └── vendor_chips/
└── build/                          # Auto-generated compilation artifacts (git-ignored)
    ├── synthetic_netlist.v
    ├── hardware_bitstream.bin
    └── firmware_binary.elf
```

---

## SECTION 5: Compiler Architecture

To guarantee representation independence and prevent platform lock-in, the compiler architecture isolates hardware/firmware execution from visual client structures. The Go backend daemon coordinates compilation through a pipeline that relies on modular, abstract wrappers.

```
   ┌────────────────────────────────────────────────────────┐
   │                       UI CLIENT                        │
   │           Interactive Code/Canvas Editors              │
   └───────────────────────────▲────────────────────────────┘
                               │ JSON RPC / gRPC Stream
   ┌───────────────────────────▼────────────────────────────┐
   │                   GO COMPILER DAEMON                   │
   └───────────────────────────┬────────────────────────────┘
                               │ Core Pipelines
         ┌─────────────────────┼─────────────────────┐
         ▼                     ▼                     ▼
  ┌─────────────┐       ┌─────────────┐       ┌─────────────┐
  │ Netlisting  │       │ Subprocess  │       │  Waveform   │
  │   Engine    │       │ Orchestrator│       │ Ingestion   │
  └─────────────┘       └─────────────┘       └─────────────┘
         │                     │                     │
         ▼                     ▼                     ▼
  ┌─────────────┐       ┌─────────────┐       ┌─────────────┐
  │  RTL / SPICE│       │ CLI Toolchain│       │ LXT2/VCD to │
  │ Generation  │       │ Execution   │       │ Stream Conv │
  └─────────────┘       └─────────────┘       └─────────────┘
```

### 5.1 Decoupled Subprocess Orchestration
1.  **Command-Driven Execution**: The UI Client sends standard RPC messages (e.g., `CompileFPGACommand`, `SimulateAnalogCommand`) containing project configurations and parameters.
2.  **Abstract Toolchain Executors**: The Go Backend parses the command, instantiates the corresponding abstract toolchain handler, resolves actual executable locations on the host system, and spins up sub-processes safely using isolated, non-blocking execution threads.
3.  **Streamed Progress Forwarding**: Output from standard error (`stderr`) and standard out (`stdout`) of external tools like `yosys` or `nextpnr` is continuously piped into active Go channels. It is immediately forwarded to the UI terminal panels over standard gRPC/WebSocket text streams, allowing real-time compiler log updates.
4.  **Signal Interruption Safety**: If a user cancels a simulation or flashing run, the Go daemon intercepts the action and sends system-level kill signals (e.g., `SIGINT`, `SIGKILL`) directly to the active subprocess trees to avoid orphan background tasks.

### 5.2 Representation Independence via URA
The schematic canvas coordinates are completely independent of compilation. The compiler does not understand pixel positions. It acts entirely on the **Unified Representation Architecture (URA)**:
*   A topological connectivity map (Netlist Graph).
*   The raw properties of nodes (e.g., resistance, capacitance, IC pin configs).
*   The compiler dynamically parses these topological maps and formats them directly into `.sp` SPICE files, Verilog modules, or register definitions.

---

## SECTION 6: FPGA Platform

The permanent FPGA development workflow coordinates synthesis, implementation, and routing through a highly integrated, step-by-step pipeline.

```
  ┌─────────────┐      ┌─────────────┐      ┌─────────────┐
  │   Project   ├─────►│   Verilog   ├─────►│  Testbench  │
  │  Workspace  │      │ Source (.v) │      │  (.tb.v)    │
  └─────────────┘      └──────┬──────┘      └──────┬──────┘
                              │                    │
                              │ ┌──────────────────┘
                              ▼ ▼
                       ┌─────────────┐
                       │ Simulation  │
                       │   (vvp)     │
                       └──────┬──────┘
                              ▼
                       ┌─────────────┐
                       │  Waveform   │
                       │   (.vcd)    │
                       └──────┬──────┘
                              ▼
                       ┌─────────────┐
                       │  Synthesis  │
                       │   (yosys)   │
                       └──────┬──────┘
                              ▼
                       ┌─────────────┐
                       │  Place &    │
                       │  Route      │
                       └──────┬──────┘
                              ▼
                       ┌─────────────┐
                       │  Bitstream  │
                       │  Generation │
                       └──────┬──────┘
                              ▼
                       ┌─────────────┐
                       │ Programming │
                       │ (Hardware)  │
                       └─────────────┘
```

### 6.1 Logical Phase Responsibilities
*   **Verilog Source (`.v`)**: Synthesizable RTL descriptions of digital behavior and timing modules.
*   **Testbench (`.tb.v`)**: Behavioral description defining simulation stimuli, clocks, and assertions. It is compiled alongside the core source file by the simulation sub-system.
*   **Digital Simulation**: Digital logic checks are computed by standard `iverilog` compiles. It packages the simulated results and outputs `.vcd` or `.lxt2` formats.
*   **Waveform Analysis**: Dynamic logical analyzer lines are loaded asynchronously by the Waveform Viewer, which lets the designer measure timing delays between edge transitions.
*   **Synthesis**: Yosys reads the `.v` source file, verifies semantic rules, optimizes logical gate counts, and maps the design into target primitive cells (generating a synthetic structural netlist).
*   **Implementation (Place & Route)**: Nextpnr reads the gate netlist and physically maps it onto target FPGA fabric blocks, honoring exact physical pin layouts outlined in `.pcf` constraint sheets.
*   **Bitstream & Programming**: The resulting physical binary is verified, compiled into a hardware-compatible `.bin` bitstream, and written to the physical board’s configuration flash memory via openFPGALoader.

---

## SECTION 7: Embedded Platform

The embedded pipeline coordinates bare-metal and RTOS firmware lifecycle stages. Like the FPGA workflow, it abstracts away local file paths and handles dependencies programmatically.

```
  ┌─────────────┐      ┌─────────────┐      ┌─────────────┐
  │   Project   ├─────►│ Embedded C  ├─────►│ Compilation │
  │  Workspace  │      │/ C++ Source │      │ (GCC/Make)  │
  └─────────────┘      └─────────────┘      └──────┬──────┘
                                                   ▼
                       ┌─────────────┐      ┌─────────────┐
                       │  Debugging  │◄─────┤  Flashing   │
                       │ (OpenOCD)   │      │ (Bootloader)│
                       └─────────────┘      └──────┬──────┘
                                                   ▼
                                            ┌─────────────┐
                                            │   Serial    │
                                            │   Monitor   │
                                            └─────────────┘
```

### 7.1 Lifecycle Phases & Capabilities
*   **Embedded Source**: Writing standards-compliant, memory-safe C, C++, or assembly instructions targeting microprocessors.
*   **Compilation**: The Go compiler daemon invokes the appropriate cross-compiler (e.g., `arm-none-eabi-gcc`, `xtensa-esp32-elf-gcc`) with standard optimization and architectural flags, compiling files into physical machine code binaries (`.elf`, `.hex`, `.bin`).
*   **Flashing (Deployment)**: Microcontroller bootloaders or dedicated physical JTAG modules flash compiled files over active communication links (USB-to-Serial, ST-LINK, J-Link).
*   **Serial Monitor**: The UI client connects directly to the system USB-to-UART ports, spinning up dedicated background terminal monitors capable of printing runtime serial data, raw telemetry, or diagnostic statements.
*   **Debug & Analysis**: Connecting to on-chip JTAG debug boundaries via GDB (GNU Debugger) or OpenOCD, enabling step-by-step firmware debugging, active memory reads, and breakpoints.

### 7.2 Core Chipsets Architecture Matrix
The platform’s hardware abstraction layer is architected to scale across six major target microcontroller architectures:

1.  **ESP32 Series (Xtensa & RISC-V)**: Focuses on IoT operations, requiring dual-core multitasking, Wi-Fi/Bluetooth stacks, and native ESP-IDF/cmake configuration.
2.  **STM32 Series (ARM Cortex-M)**: Industry-standard industrial controllers, demanding high-frequency timers, analog-to-digital conversions, and robust interrupt handlers.
3.  **AVR Series (8-bit RISC)**: Simple, low-power, single-cycle architectures (e.g., ATmega328P) requiring lean binaries and absolute memory footprint minimization.
4.  **PIC Series (Harvard Architecture)**: Traditional automotive and appliance hardware, requiring precise hardware control registers and low-power standby optimization.
5.  **RP2040 (ARM Cortex-M0+)**: High-speed, dual-core, low-cost microcontroller featuring Programmable I/O (PIO) blocks, requiring custom PIO compilation pipelines.
6.  **8051 Legacy (Intel 8-bit CISC)**: Deep historical and educational industrial microcontrollers, demanding absolute backward-compatibility and simple instruction compilers.

---

## SECTION 8: AI Integration

The SSVisionLab AI assistant operates strictly as an **intelligent analytical co-pilot**, operating entirely outside the real-time graphics thread.

```
┌────────────────────────────────────────────────────────────────────────┐
│                        INTERACTIVE RENDERING ENGINE                    │
│                      Renders CAD Canvas & UI Forms                     │
└───────────────────────────────────▲────────────────────────────────────┘
                                    │ Decoupled Updates
┌───────────────────────────────────┴────────────────────────────────────┐
│                        UNIFIED REPRESENTATION (URA)                    │
│      Abstract Syntax Trees (AST)  -  Logical Schematics  -  Netlists   │
└───────────────────────────────────▲────────────────────────────────────┘
                                    │ Read/Write Operations
┌───────────────────────────────────┴────────────────────────────────────┐
│                          AI ASSISTANT ENGINE                           │
│        - Code Generator  - Logical Reviewer  - Trace Analyzer          │
└────────────────────────────────────────────────────────────────────────┘
```

### 8.1 Decoupled Operations Pipeline
To prevent slow network request times from interrupting real-time graphics rendering or editor feedback (60 FPS), the AI module is completely isolated:
*   The AI assistant **never** communicates with or directly edits the visual canvas objects.
*   Instead, the AI engine is a **pure data-to-data processor**. It consumes structural data formats (e.g., schematic netlists, JSON representations, Verilog files, firmware codebases) and returns structured text outputs.
*   The system then translates these structural data outputs back into visual files (e.g., writing a new `.v` file or updating a pin property). The rendering engine subsequently consumes these updated files and redraws the UI, ensuring smooth canvas operations.

### 8.2 Practical Capabilities
*   **Generate HDL**: Creates highly optimized, synthesizable Verilog modules based on functional system prompts (e.g., "Create a SPI controller with CPOL=0 and CPHA=1").
*   **Generate Testbench**: Parses a given `.v` file, constructs its structural inputs, declares mock test signals, clocks, and assertions, and outputs a valid `.tb.v` testbench.
*   **Explain Waveforms**: Analyzes timing and event logic dumps to isolate timing violations, write collisions, or setup/hold failures, explaining them in simple plain-text formats.
*   **Review Schematics**: Audits schematic netlist topologies to flag critical design oversights (e.g., missing pull-up resistors on an I2C bus, floating input pins on logic gates, unmatched power rails).
*   **Generate Documentation**: Compiles architectural specifications, state diagrams, Pinout charts, and functional system specifications from active schematic and HDL code layouts.
*   **Explain Errors**: Automatically intercepts compiler outputs (from GCC, Yosys, or SPICE) and analyzes syntax errors, suggesting direct, code-specific corrections.

---

## SECTION 9: Design Principles

The design principles of SSVisionLab are structural mandates that guarantee reliability, scalability, and system performance.

### 9.1 One Project, One Workspace
Every schematic, firmware project, constraints file, simulated benchmark, asset, and documentation sheet lives in a single, predictable, self-contained directory. Moving a project from one computer to another is as simple as copying a single directory.

### 9.2 Flutter for UI
The user interface, graphics canvas, timeline graphs, and editors are built entirely with Flutter. No web frames, DOM hacks, or electron containers are allowed in native desktop builds. This guarantees low memory footprints and consistent, hardware-accelerated 60 FPS drawing.

### 9.3 Go for Engineering
All backend, CPU-bound parsing, compiler calls, serial monitoring, file manipulations, and simulation scheduling tasks are executed by the Go core daemon. The UI never runs blocking calculations on the main graphics thread.

### 9.4 Modular Toolchains
No compiler, synthesizer, or simulator is hardcoded into the platform's core code. Every external toolchain (Yosys, GCC, iverilog, etc.) is managed via an abstract command adapter layer, making it easy to swap toolchains or add support for custom chips and systems.

### 9.5 Representation Independence via URA
The core logic of a schematic exists as a clean, spatial-independent logical graph (URA). Visual layouts are simply one representation of this logical topology. The system can synthesize, compile, simulate, or analyze the graph even if the visual canvas configuration is missing.

### 9.6 Offline First
SSVisionLab is fully functional without any internet connection. Synthesis, compilation, simulation, and programming are executed locally on the developer's computer. Cloud features (like package synchronization or remote collaboration) act strictly as optional overlays.

### 9.7 Extensible Plugin Architecture
The platform behaves as an extensible kernel. Third-party packages can register custom schematic components, simulation engines, specific microcontroller profiles, or custom design rules without modifying the platform's core codebase.

### 9.8 Platform before Features
Reliable, fast core architectures are prioritized over a large volume of fragile, shallow features. Every visual component, simulation module, and file tool is built on robust foundational architectures to ensure long-term stability.

---

## SECTION 10: Development Roadmap

The deployment and evolution of the SSVisionLab Integrated Electronics Design Platform are organized into four strategic phases:

```
┌────────────────────────────────────────────────────────┐
│                        v1.0                            │
│              Digital Design Platform                   │
│  - Schematic Capture   - Verilog Editing & Simulation  │
│  - Yosys Synthesis     - Nextpnr Place & Route         │
└───────────────────────────┬────────────────────────────┘
                            │
┌───────────────────────────▼────────────────────────────┐
│                        v1.1                            │
│                 Embedded Platform                      │
│  - Bare-metal C/C++    - Cross-Compilers (GCC)         │
│  - Flashing Over USB   - Live Serial Console Monitoring│
└───────────────────────────┬────────────────────────────┘
                            │
┌───────────────────────────▼────────────────────────────┐
│                        v1.2                            │
│                   PCB Platform                         │
│  - Schematic-to-PCB    - Multi-layer 2D Routing        │
│  - Design Rules (DRC)  - Footprint Mapping & Gerber Gen│
└───────────────────────────┬────────────────────────────┘
                            │
┌───────────────────────────▼────────────────────────────┐
│                        v2.0                            │
│          Complete Electronics Design Platform          │
│  - 3D Enclosure Visual - Mixed-Signal Simulation       │
│  - Real-time Collab    - AI Design Audits & Copilot    │
└────────────────────────────────────────────────────────┘
```

### Phase v1.0: Digital Design Platform (Current Baseline)
*   **Core Goals**: Complete schematic capture (CAD), open-source FPGA workflows, and digital simulation.
*   **Key Capabilities**: Unified Representation Architecture (URA), Verilog editing, testbench creation, Icarus Verilog digital simulations, live interactive Waveform Viewer, Yosys RTL synthesis, nextpnr place-and-route compilation, and direct FPGA bitstream flashing via openFPGALoader.

### Phase v1.1: Embedded Platform
*   **Core Goals**: Microcontroller development suite integration.
*   **Key Capabilities**: Full C/C++ code editors, cross-compiler toolchain management (GCC for ARM/RISC-V/Xtensa), flashing interface via USB-to-UART/JTAG, integrated real-time interactive serial console monitors, and code-completion.

### Phase v1.2: PCB Platform
*   **Core Goals**: Full physical board layout integration.
*   **Key Capabilities**: Schematic-to-PCB footprint synchronization, multi-layer board trace routing, footprint editors, physical design rules check (DRC) engines, automatic component placement suggestions, and production-ready manufacturing file exporters (Gerber, NC Drill, BOM).

### Phase v2.0: Complete Electronics Design Platform
*   **Core Goals**: Mixed-signal simulation, 3D modeling, and collaborative cloud integrations.
*   **Key Capabilities**: Combined SPICE/digital simulation, 3D PCB visualization, enclosure collision analysis, AI-driven schematic review co-pilot, project package manager, real-time cooperative cloud design systems, and advanced hardware debug interfaces.

---

## SECTION 11: Architecture Reference & Analysis

### 11.1 Module Relationship Matrix
The table below illustrates the structural interfaces and data flow between the core modules of the SSVisionLab platform:

| Source Module | Target Module | Data/Interface Passed | Purpose |
| :--- | :--- | :--- | :--- |
| **CAD (2.1)** | **FPGA Platform (2.4)** | URA Netlist Logic & Port Maps | Allows hardware description modules to bind to physical chip footprints and schematic logic gates. |
| **CAD (2.1)** | **Simulation Platform (2.6)** | Structured SPICE / Netlist Topology | Generates the structural circuit description needed for analog/mixed-signal simulations. |
| **Component Libraries (2.2)** | **CAD (2.1)** | Vector Geometries, Pins & Property Schemas | Provides the physical symbols, visual anchors, and electrical parameters needed for schematic capture. |
| **FPGA Platform (2.4)** | **Simulation Platform (2.6)** | Verilog Source Code & Testbenches | Passes the RTL digital design files to the simulation compiler to compute functional behavior. |
| **Simulation Platform (2.6)** | **Waveform Viewer (2.7)** | Dump Files (`.vcd` / `.lxt2` / `.csv`) | Streams computed digital/analog value changes over time to be plotted visually. |
| **Embedded Platform (2.5)** | **CAD (2.1)** | Register Definitions & I/O Mapping | Automatically maps software variables in code directly to the physical microcontroller pins configured on the schematic. |
| **AI Assistant (2.9)** | **All Modules** | Abstract Syntax Trees (AST) & JSON | Analyzes structures without touching the visual canvas thread, returning text/code suggestions. |

---

### 11.2 Future Expansion Strategy
To ensure that adding new platforms or toolchains does not bloat or break the existing codebase, SSVisionLab adopts an **Abstract Interface Adapter Strategy**:

```
                  ┌───────────────────────────────┐
                  │      Go Toolchain Adapter     │
                  │         Base Class            │
                  └───────────────┬───────────────┘
                                  │ Inherits
         ┌────────────────────────┼────────────────────────┐
         ▼                        ▼                        ▼
┌──────────────────┐     ┌──────────────────┐     ┌──────────────────┐
│  Vivado Adapter  │     │ GCC Arm Adapter  │     │  ESP-IDF Adapter │
│  (Xilinx FPGA)   │     │  (STM32/ARM MCUs)│     │  (ESP32 Xtensa)  │
└──────────────────┘     └──────────────────┘     └──────────────────┘
```

1.  **Abstract Toolchain Base**: Define a unified interface for toolchains in Go that includes standard lifecycle hooks: `ValidateEnvironment()`, `CompileSource()`, `ProgramHardware()`, and `MonitorRuntime()`.
2.  **Metadata-Driven Capabilities**: Component models and target boards use standard JSON schemas to declare their toolchain compatibility (e.g., `compiler: "arm-none-eabi-gcc"`, `board_programmer: "openocd"`).
3.  **Dynamic Discovery**: On system startup, the Go backend scans predefined environment directories and paths to detect installed compilers and synthesis tools, registering available adapters dynamically. If a tool is missing, the corresponding platform capability is gracefully disabled in the UI instead of crashing the system.

---

### 11.3 Technical Risks & Mitigations

#### Risk 1: Browser Environment Limitations (WASM / Iframe Sandboxing)
*   **The Issue**: Running a complete local engineering workspace directly inside web browsers presents serious security sandboxing, local file access, and USB hardware programming limitations.
*   **Mitigation Strategy**: The web platform operates as an interactive client that routes compute-heavy tasks to a lightweight local companion daemon (written in Go) running on the developer's computer. Communication is maintained over secure local connections (WebSocket/gRPC on `localhost`). This allows developers to use the web client interface while maintaining the ability to read/write local project files and compile/flash physical hardware.

#### Risk 2: Toolchain Fragmentation and Environment Configuration
*   **The Issue**: Open-source EDA tools (such as Yosys, nextpnr, iverilog, GCC compilers) can have varying installation paths and version differences across operating systems (Linux, Windows, macOS).
*   **Mitigation Strategy**:
    *   **Pre-packaged Distributions**: Desktop builds of SSVisionLab ship with pre-compiled, tested, static versions of open-source toolchains.
    *   **Loose Toolchain Decoupling**: The platform does not rely on specific tool versions. The backend daemon runs automated syntax audits and environment checks, adapting compiler flags dynamically to match the local toolchain.

#### Risk 3: Open-Source Copyleft License Compliance
*   **The Issue**: Integrating tools governed by GNU GPL or other copyleft licenses can create compliance issues for proprietary commercial software.
*   **Mitigation Strategy**: SSVisionLab maintains a strict separation of processes. The Go backend never links directly with or embeds copyleft codebases. All compiler, synthesis, and programmer tools are run as independent command-line subprocesses over clear OS interfaces. Standard outputs are read through standard OS pipes, ensuring full license compliance.

---

### 11.4 Core Engineering Recommendations

1.  **Protocol-Driven Architectures**: All client-server communications must use structured, strongly typed protocols (such as Protocol Buffers/gRPC or JSON-RPC 2.0). Avoid raw, unstructured string-based commands or ad-hoc WebSockets to ensure clean, predictable data synchronization.
2.  **Strict Process Isolation**: Subprocess execution should always use resource-limited OS wrappers with timeouts and structured CPU limits to prevent compile-run tasks from freezing the host computer.
3.  **Complete Visual Decoupling**: Keep component metadata, logical graphs, and schematic properties separate from rendering configurations. Canvas styles, grid coordinates, and themes should exist solely as a presentation layer built on top of the mathematical circuit model (URA).
4.  **Comprehensive Automated Test Harnesses**: Implement extensive integration testing for netlist compilers and simulation parsers. Use automated test cases to verify that generated SPICE models and synthesizable Verilog code remain syntactically valid across design iterations.
