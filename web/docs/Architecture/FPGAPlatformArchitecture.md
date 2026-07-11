# SSVisionLab FPGA Platform Architecture Specification v1.0
## Constitutional FPGA Platform Architecture & Design Manual

This document serves as the permanent constitutional architecture for the **FPGA Platform** inside the **SSVisionLab** Integrated Electronics Design Platform (IEDP). It outlines the foundational vision, workspace topology, module managers, Toolchain Abstraction Layer (TAL), supported compiler ecosystems, hardware board description systems, development pipelines, and the roadmaps for future extensibility. 

---

## SECTION 1: Overall FPGA Vision

The SSVisionLab FPGA Platform integrates programmable logic design as a **first-class, native engineering workflow**. Rather than functioning as a passive text editor or a wrapping utility for external tools, the FPGA Platform is designed to bridge the gap between high-level visual circuit designs, hardware description language (HDL) modeling, simulation, and physical execution on hardware.

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        SSVisionLab Unified Canvas                       │
│                                                                         │
│   ┌────────────────────────┐           ┌────────────────────────────┐   │
│   │   Schematic Editor     │◄─────────►│     HDL Source Editor      │   │
│   │ (Analog & Digital URA) │           │  (Real-Time Linter & AST)  │   │
│   └───────────┬────────────┘           └─────────────┬──────────────┘   │
│               │                                      │                  │
│               ▼                                      ▼                  │
│   ┌────────────────────────┐           ┌────────────────────────────┐   │
│   │ Mixed-Signal Simulator │◄─────────►│   Digital logic Analyzer   │   │
│   │    (SPICE Co-Sim)      │           │     (Waveform Viewer)      │   │
│   └────────────────────────┘           └────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────┘
```

### 1.1 First-Class Engineering Workflow
Within the SSVisionLab ecosystem, the FPGA workflow is defined by three core tenets:
1. **Interactive Hardware-Software Co-Design**: Users can combine discrete analog/digital schematics and HDL blocks on the same logical canvas. This allows co-simulation where digital logic written in Verilog drives analog circuitry simulated via mixed-signal SPICE kernels.
2. **Zero-Friction Toolchain Orchestration**: The platform abstracts command-line tool complexity (e.g., parameter flags, path setups, and intermediate log compiling) into structured background tasks, presenting users with rich graphical feedbacks, timing analytics, and step-by-step progress metrics.
3. **Bidirectional Hardware-in-the-Loop (HIL) Integration**: The platform connects directly with physical developer boards over USB/JTAG interfaces. Signals can be captured and routed back into the platform's Waveform Viewer, allowing real-time, side-by-side behavioral-to-physical timing comparisons.

---

## SECTION 2: Project Structure

A single SSVisionLab project acts as a unified workspace. To maintain organizational clarity and support fully reproducible builds, the FPGA workspace enforces a strict, standardized directory layout.

```text
my_electronics_project/
├── project.json                        # Main workspace manifest (board configuration, target SoC)
├── toolchain.json                      # Local developer compiler/adapter mapping definitions
├── hdl/                                # Hardware Description Language (HDL) sources
│   ├── top.v                           # Primary top-level logic module entrypoint
│   ├── modules/                        # Sub-module source files
│   │   ├── debounce.v                  # Input button debouncing logic
│   │   └── uart_tx.v                   # UART transmitter logic module
│   └── include/                        # Global parameters, macros, and header definitions
│       └── global_defs.vh              # Global state parameters and constants
├── testbench/                          # Behavioral validation and simulation scripts
│   ├── top_tb.v                        # Testbench stimulating the top-level module
│   └── modules/                        # Sub-module localized testbenches
│       └── debounce_tb.v               # Direct logic test stimulus for debounce.v
├── constraints/                        # Hardware-specific physical mapping rules
│   ├── pins.pcf                        # Physical Constraint Format (Lattice devices)
│   ├── basys3.xdc                      # Xilinx Design Constraints (Xilinx devices)
│   └── physical_timing.sdc             # Synopsys Design Constraints (timing goals)
├── simulation/                         # Simulated test setups and environments
│   ├── sim_config.json                 # Target simulator parameters (timescale, runs)
│   └── scripts/                        # Automated compiler script wrappers
├── waveforms/                          # Logic analyzer trace outputs
│   ├── top_behavioral.vcd              # Standard Value Change Dump trace file
│   └── uart_sim.fst                    # High-efficiency Fast Simulation Trace (FST)
├── generated/                          # Intermediary compilation outputs
│   ├── netlist.json                    # Yosys-synthesized JSON schema netlist
│   ├── top_synth.v                     # Post-synthesis structural Verilog code
│   └── pnr_placed.asc                  # nextpnr placement routing mapping file
├── bitstream/                          # Deployable hardware images
│   ├── configuration.bin               # Raw binary image for direct SPI Flash writes
│   ├── top.bit                         # Standard configuration bitstream (SRAM target)
│   └── test_pattern.svf                # Serial Vector Format for automated boundary-scans
├── boards/                             # Board support configurations and metadata
│   └── custom_target_definition.json   # Custom board overlay parameters
├── logs/                               # Compile-time logs, warnings, and resource stats
│   ├── linter.log                      # Static parsing and code checks output
│   ├── synthesis.log                   # Yosys translation and resource utilization report
│   ├── placement.log                   # nextpnr routing statistics and critical path reports
│   └── flash_programmer.log            # Target board flash process logs
└── settings/                           # IDE-specific local compiler profiles
    └── workspace_profile.json          # Tool bindings, logging levels, and optimization flags
```

### 2.1 Reusable HDL Library Framework
To accommodate scaling complexity, the project structure natively reserves a `libraries/` directory mapping to reusable HDL components. 
* **Package Manifests**: Standardized package manifests (`package.json`) define individual library targets, source lists, top-level parameters, and dependencies.
* **Namespace Isolation**: Source directories are mapped under scoped compiler paths (e.g., `import libraries::ssvision_uart::uart_tx`) to prevent structural name collisions.
* **Lockfile Integrity**: A `package.lock` file pins library versions, matching upstream releases against local file hashes for reliable build replication across workspaces.

---

## SECTION 3: FPGA Module Architecture

The SSVisionLab FPGA Platform decomposes complex logic pipelines into independent manager modules. Each manager possesses a single responsibility, communicating via standardized API payloads through the Go backend core.

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           Go Backend Core                               │
│                                                                         │
│  ┌───────────────────┐    ┌───────────────────┐    ┌─────────────────┐  │
│  │  Project Manager  │◄───►│    HDL Manager    │◄───►│Board/Pkg Manager│  │
│  └─────────┬─────────┘    └─────────┬─────────┘    └────────┬────────┘  │
│            │                        │                       │           │
│            ▼                        ▼                       ▼           │
│  ┌───────────────────┐    ┌───────────────────┐    ┌─────────────────┐  │
│  │Constraint Manager │◄───►│Simulation Manager │◄───►│Synthesis Manager│  │
│  └─────────┬─────────┘    └─────────┬─────────┘    └────────┬────────┘  │
│            │                        │                       │           │
│            ▼                        ▼                       ▼           │
│  ┌───────────────────┐    ┌───────────────────┐    ┌─────────────────┐  │
│  │ Bitstream Manager │◄───►│Programmer Manager │◄───►│Waveform Manager │  │
│  └───────────────────┘    └───────────────────┘    └─────────────────┘  │
└─────────────────────────────────────────────────────────────────────────┘
```

### 3.1 Manager Specification

#### Project Manager
* **Responsibility**: Orchestrates workspace manifests, handles relative-to-absolute path translations, loads project target files, and serves as the transactional controller for multi-stage build states.

#### HDL Manager
* **Responsibility**: Executes active file-system watchers over the `hdl/` directory, compiles code trees, parses Abstract Syntax Trees (ASTs) for parameter and port structure discovery, and formats structural warning diagnostics to the editor canvas.

#### Testbench Manager
* **Responsibility**: Inspects design modules, auto-generates logical clock generator loops, and sets up Unit Under Test (UUT) structural instantiations. Manages automated stimulus scripts and registers programmatic assertions.

#### Simulation Manager
* **Responsibility**: Coordinates local simulation runs. It translates simulation settings into precise CLI commands for compilation tools, tracks runtime process boundaries, terminates runaway infinite simulation loops, and collects standard output logs.

#### Waveform Manager
* **Responsibility**: Formats and parses logic trace files (`.vcd`, `.fst`). Manages signal bus definitions, virtual grouping, radix translation (Hex, Oct, Bin, Dec, ASCII), and streams large timeline slices efficiently into the UI canvas.

#### Constraint Manager
* **Responsibility**: Interfaces high-level design nets to target hardware pins. Validates physical pin mappings against active board templates, checks electrical standard compliance (e.g., LVCMOS33 vs LVDS), and exports formatted constraint files (.pcf, .xdc).

#### Synthesis Manager
* **Responsibility**: Invokes structural synthesizers. It translates Verilog sources into netlists, controls area-vs-speed trade-off settings, checks macro allocations, and parses logs to display detailed resource utilization matrices (e.g., LUT, flip-flop, block RAM counts).

#### Bitstream Manager
* **Responsibility**: Orchestrates spatial physical fitting (Place and Route). Translates logical gates into physical fabric coordinates, analyzes post-routing static timing, validates timing slack requirements, and packs routing tables into platform bitstreams.

#### Programmer Manager
* **Responsibility**: Detects external programmer hardware via USB JTAG interfaces. Manages target clock speeds, maps JTAG daisy-chains, drives writing processes, and verifies uploaded byte images.

#### Board Manager
* **Responsibility**: Maintains the global database of developer boards. It loads board profiles, maps layouts, indexes pin configurations, and formats boilerplate projects tailored to designated physical platforms.

#### Package Manager
* **Responsibility**: Resolves third-party IP block dependencies, manages packages from local or network registries, handles local downloads, and maintains lockfile constraints.

---

## SECTION 4: Toolchain Abstraction Layer (TAL)

To insulate SSVisionLab from vendor-specific tool implementations and licensing drift, the platform enforces a strict, unified **Toolchain Abstraction Layer (TAL)**. The core rendering engine, editor, and manager systems never execute direct tool binaries. Instead, all operations pass through a standardized interface contract.

```
                            ┌───────────────────┐
                            │  Go Backend Core  │
                            └─────────┬─────────┘
                                      │
                        Uses TAL Interface Definitions
                                      │
                                      ▼
                            ┌───────────────────┐
                            │    TAL Engine     │
                            └────┬─────────┬────┘
                                 │         │
                 ┌───────────────┘         └───────────────┐
                 ▼                                         ▼
     ┌───────────────────────┐                 ┌───────────────────────┐
     │  Open Source Adapter  │                 │    Vivado Adapter     │
     │ (iverilog/yosys/next) │                 │  (AMD/Xilinx Tool)    │
     └───────────────────────┘                 └───────────────────────┘
```

### 4.1 Interface Contract (TypeScript Specification)

The following type definitions represent the permanent contract that any compiler adapter must fulfill:

```typescript
export enum ToolchainType {
  OPEN_SOURCE = "OPEN_SOURCE",
  AMD_VIVADO = "AMD_VIVADO",
  INTEL_QUARTUS = "INTEL_QUARTUS",
  LATTICE_RADIANT = "LATTICE_RADIANT",
  LATTICE_DIAMOND = "LATTICE_DIAMOND"
}

export enum DiagnosticSeverity {
  INFO = "INFO",
  WARNING = "WARNING",
  ERROR = "ERROR",
  FATAL = "FATAL"
}

export interface IDiagnosticMessage {
  file: string;
  line: number;
  column: number;
  severity: DiagnosticSeverity;
  code?: string;
  message: string;
  rawLine?: string;
}

export interface IResourceUtilization {
  luts: { used: number; total: number };
  registers: { used: number; total: number };
  blockRams: { used: number; total: number; bits: number };
  dsps: { used: number; total: number };
  ioPins: { used: number; total: number };
  rawMetrics: Record<string, string>;
}

export interface ITimingReport {
  achievedFrequencyHz: number;
  targetFrequencyHz: number;
  setupSlackNs: number;
  holdSlackNs: number;
  criticalPath: {
    source: string;
    destination: string;
    delayNs: number;
    stages: Array<{
      node: string;
      incrementalDelayNs: number;
      cumulativeDelayNs: number;
    }>;
  };
  passed: boolean;
}

// core compilation/simulation input payloads
export interface ICompileRequest {
  sources: string[];
  includePaths: string[];
  defines: Record<string, string>;
  outputBinary: string;
  languageStandard: "v2001" | "v2005" | "sv2012" | "sv2017";
}

export interface ISimulateRequest {
  compiledBinary: string;
  waveformOutput: string;
  waveformFormat: "vcd" | "fst";
  maxDurationNs: number;
  parameters: Record<string, string | number>;
}

export interface ISynthesizeRequest {
  topModule: string;
  sources: string[];
  defines: Record<string, string>;
  outputNetlist: string;
  optimizationGoal: "area" | "speed" | "balanced";
}

export interface IImplementRequest {
  inputNetlist: string;
  constraintsFile: string;
  outputPlacedRouted: string;
  targetDevice: string;
  targetPackage: string;
  targetSpeedGrade: string;
}

export interface IGenerateBitstreamRequest {
  inputPlacedRouted: string;
  outputBitstream: string;
  compression: boolean;
  securitySettings?: Record<string, boolean>;
}

export interface IProgramRequest {
  bitstreamFile: string;
  programmerId: string;
  targetMemory: "volatile" | "non_volatile";
  frequencyHz: number;
}

// standard response contracts
export interface ITALResponse<T> {
  success: boolean;
  diagnostics: IDiagnosticMessage[];
  executionTimeMs: number;
  stdout: string;
  stderr: string;
  data?: T;
}

/**
 * IFPGAToolchainAdapter Interface
 * Any vendor adapter must implement this interface in full.
 */
export interface IFPGAToolchainAdapter {
  getId(): string;
  getName(): string;
  getToolchainType(): ToolchainType;
  
  // Verification & Checks
  checkAvailability(): Promise<boolean>;
  
  // Pipeline Commands
  compile(request: ICompileRequest): Promise<ITALResponse<void>>;
  simulate(request: ISimulateRequest): Promise<ITALResponse<void>>;
  synthesize(request: ISynthesizeRequest): Promise<ITALResponse<IResourceUtilization>>;
  implement(request: IImplementRequest): Promise<ITALResponse<ITimingReport>>;
  generateBitstream(request: IGenerateBitstreamRequest): Promise<ITALResponse<string>>;
  programDevice(request: IProgramRequest): Promise<ITALResponse<void>>;
}
```

---

## SECTION 5: Supported Toolchains

Adapters translate abstract high-level operations into precise local CLI invocations, capturing output streams to feed diagnostics back to the platform.

### 5.1 Open-Source Suite (FOSS Adapter)
The baseline open-source compilation flow is mapped to standard UNIX/Windows binaries:

*   **Compilation (`iverilog`)**:
    *   Command: `iverilog -g2012 -I {includePaths} -o {outputBinary} {sources}`
    *   Regex Parser: `^(?<file>.+?):(?<line>\d+):(?<severity>error|warning): (?<message>.+)$`
*   **Simulation (`vvp`)**:
    *   Command: `vvp {compiledBinary} -{waveformFormat} +fst +max_time={maxDurationNs}`
    *   Details: Executes compiled Verilog models and writes signals directly into waves under `/waveforms`.
*   **Synthesis (`yosys`)**:
    *   Command: `yosys -p "read_verilog -sv {sources}; synth_ice40 -top {topModule} -json {outputNetlist}"`
    *   Resource Parser: Scans standard output streams to extract logic allocations, mapping LUT4, SB_DFF, and SB_RAM40_4K primitives into unified metric fields.
*   **Implementation (`nextpnr`)**:
    *   Command: `nextpnr-ice40 --json {inputNetlist} --pcf {constraintsFile} --asc {outputPlacedRouted} --device {targetDevice} --package {targetPackage}`
    *   Timing Parser: Scans placement reports for strings like `Max frequency: {freq} MHz` or `Slack: {slack} ns` to extract the longest physical net path delays.
*   **Programming (`openFPGALoader`)**:
    *   Command: `openFPGALoader --board {boardId} --write-sram {bitstreamFile}`
    *   Details: Connects to targets via USB JTAG interfaces and monitors write/erase cycles.

### 5.2 Enterprise Adapters (Future Implementations)
Enterprise tools follow equivalent patterns, running headless command lines and scripts dynamically:

#### AMD/Xilinx Vivado Adapter
*   **Scripting Model**: Generates a headless TCL compiler script (`compile.tcl`) executing the design sequence:
    ```tcl
    create_project -in_memory -part {targetDevice}
    add_files {sources}
    read_xdc {constraintsFile}
    synth_design -top {topModule} -part {targetDevice}
    opt_design
    place_design
    route_design
    write_bitstream -force {outputBitstream}
    ```
*   **Parser**: Parses output tables for logical reports (e.g., `CRITICAL WARNING`, `LUT as Logic`, and Slack variables).

#### Intel Altera Quartus Adapter
*   **Modular Executables**: Invokes sequential command-line binary pipelines:
    1.  `quartus_map {project} --source={sources} --family={family}`
    2.  `quartus_fit {project} --part={part}`
    3.  `quartus_asm {project}`
*   **Parser**: Evaluates report outputs to fetch logic cell structures and PLL locks.

#### Lattice Radiant & Diamond Adapters
*   **Lattice Compilers**: Initiates specialized LSE (Lattice Synthesis Engine) commands:
    *   Command: `pnmainc {project_file}.rdf -task Jedecgen` (or synthesis macros).

---

## SECTION 6: Board Support Architecture

The Board Support Architecture is entirely configuration-driven. To add a new board to SSVisionLab, a developer creates a standard `board.json` manifest. There is no requirement to rebuild the platform binaries or modify source code.

### 6.1 Board Definition Schema (`board.json`)

```json
{
  "$schema": "https://ssvisionlab.com/schemas/board.schema.json",
  "boardId": "basys3",
  "name": "Basys 3",
  "vendor": "Digilent",
  "category": "FPGA Development Board",
  "target": {
    "fpgaFamily": "Artix-7",
    "fpgaPart": "xc7a35tcpg236-1",
    "package": "cpg236",
    "speedGrade": "-1"
  },
  "clock": {
    "pin": "W5",
    "frequencyHz": 100000000,
    "voltageStandard": "LVCMOS33"
  },
  "programmer": {
    "defaultInterface": "digilent_adept",
    "supportedProtocols": ["jtag"],
    "cliTool": "openFPGALoader",
    "driverArgs": ["--cable", "ft2232"]
  },
  "peripherals": [
    {
      "id": "led_0",
      "name": "LED 0",
      "type": "output",
      "physicalPin": "U16",
      "activeLevel": "high",
      "voltageStandard": "LVCMOS33"
    },
    {
      "id": "sw_0",
      "name": "Switch 0",
      "type": "input",
      "physicalPin": "V17",
      "activeLevel": "high",
      "voltageStandard": "LVCMOS33"
    },
    {
      "id": "btn_c",
      "name": "Button Center",
      "type": "input",
      "physicalPin": "U18",
      "activeLevel": "high",
      "voltageStandard": "LVCMOS33"
    },
    {
      "id": "seg_a",
      "name": "7-Segment A",
      "type": "output",
      "physicalPin": "W7",
      "activeLevel": "low",
      "voltageStandard": "LVCMOS33"
    }
  ],
  "expansionHeaders": [
    {
      "name": "JA",
      "pins": {
        "JA1": "J1", "JA2": "L2", "JA3": "J2", "JA4": "G2",
        "JA7": "H1", "JA8": "K2", "JA9": "H2", "JA10": "G3"
      }
    }
  ]
}
```

### 6.2 Target Architecture Library

Standard pre-configured stubs are registered for foundational boards:

1.  **Spartan-6 (e.g., Mojo V3)**:
    *   Target: `xc6slx9-2tqg144`
    *   Programming Mode: `avrdude` or custom serial programmer configs.
2.  **Artix-7 (Basys-3, Arty A7)**:
    *   Target: `xc7a35tcpg236-1` / `xc7a35tcsg324-1`
    *   Features default Adept runtime configurations.
3.  **Lattice iCE40 (iCEStick, Icebreaker)**:
    *   Target: `ice40hx1k-tq144` / `ice40up5k-sg48`
    *   Fully integrated with the open-source Yosys/nextpnr toolchains.
4.  **Intel Cyclone (e.g., Cyclone IV EP4CE6)**:
    *   Target: `EP4CE6E22C8`
    *   Wired via USB-Blaster protocols for direct JTAG uploads.

---

## SECTION 7: Development Workflow

The engineering pipeline in SSVisionLab ensures that logical configurations compile, trace, and flash in a highly disciplined sequence.

```
       ┌────────────────────────┐
       │   1. Project Creation  │
       └───────────┬────────────┘
                   │
                   ▼
       ┌────────────────────────┐
       │   2. HDL Verification  │
       └───────────┬────────────┘
                   │
                   ▼
       ┌────────────────────────┐
       │ 3. Testbench Selection │
       └───────────┬────────────┘
                   │
                   ▼
       ┌────────────────────────┐
       │ 4. Compile/Sim (VVP)   │
       └───────────┬────────────┘
                   │
                   ▼
       ┌────────────────────────┐
       │ 5. Waveform Validation │
       └───────────┬────────────┘
                   │
                   ▼
       ┌────────────────────────┐
       │  6. RTL Synthesis      │
       └───────────┬────────────┘
                   │
                   ▼
       ┌────────────────────────┐
       │  7. Placement & Route  │
       └───────────┬────────────┘
                   │
                   ▼
       ┌────────────────────────┐
       │  8. Bitstream Packing  │
       └───────────┬────────────┘
                   │
                   ▼
       ┌────────────────────────┐
       │  9. Hardware Flash     │
       └───────────┬────────────┘
                   │
                   ▼
       ┌────────────────────────┐
       │  10. HIL Diagnostic    │
       └────────────────────────┘
```

### 7.1 Pipeline Stages

1.  **Project Creation**: The user initiates a project, selecting a hardware board configuration. The Board Manager provisions the workspace and injects targeted template codes (e.g., top-level module placeholders and baseline physical constraints).
2.  **HDL Verification**: The user writes Verilog or SystemVerilog designs. The HDL Manager monitors the files, continuously running static linter checks in the background and populating the editor with line-by-line syntax diagnostics.
3.  **Testbench Selection**: The user links the design module to a dedicated verification testbench. The platform can auto-scaffold test templates based on the design's input/output ports.
4.  **Compile & Simulation**: The Simulation Manager compiles the source and testbench files. If successful, the compiled binary is executed inside a local sandbox process, writing logic change data to disk.
5.  **Waveform Validation**: The Waveform Manager reads the trace file, populating the interactive Waveform Viewer with trace timelines. The user verifies state sequences, measures pulse timings, and traces signal values.
6.  **RTL Synthesis**: Upon behavioral verification, the Synthesis Manager maps the high-level RTL code into structural netlists. Resource allocations (LUT, flip-flop, block RAM, and DSP counts) are calculated and displayed in a resource utilization dashboard.
7.  **Placement and Routing**: The Bitstream Manager executes physical place-and-route passes based on the board constraints. Real-time logging maps physical delays, computes timing slack values, and alerts the user of critical path violations.
8.  **Bitstream Packing**: Once routing and timing goals are satisfied, the compiler packs the logical routing tables into deployable target-specific hardware image formats.
9.  **Hardware Flash**: The Programmer Manager establishes connection with the physical programmer, validates the board's signature, and flashes the hardware image over USB JTAG/SPI.
10. **Hardware-in-the-Loop Diagnostics**: The system initiates virtual control panels (e.g., switches, LEDs, serial terminals) in the workspace to monitor and interact with the physical device in real time.

---

## SECTION 8: Future Expansion

The FPGA platform architecture is structurally modular, facilitating future functional expansions without requiring changes to core subsystem APIs.

```
┌────────────────────────────────────────────────────────────────────────┐
│                        FPGA Subsystem Interface                        │
├────────────────────────────────────────────────────────────────────────┤
│                                                                        │
│  ┌───────────────────────┐  ┌─────────────────────┐  ┌──────────────┐  │
│  │ Static Timing Analyzer│  │ Verilator Linter    │  │ IP Wizard    │  │
│  │     (icetime, STA)    │  │ (AST static checks) │  │ (PLLs, RAMs) │  │
│  └───────────────────────┘  └─────────────────────┘  └──────────────┘  │
│                                                                        │
│  ┌───────────────────────┐  ┌─────────────────────┐  ┌──────────────┐  │
│  │  Co-Sim Engine        │  │ HDL Package Registry│  │ Cloud Synthes│  │
│  │   (GHDL, Verilator)   │  │   (IP Core Registry)│  │ (Remote Synt)│  │
│  └───────────────────────┘  └─────────────────────┘  └──────────────┘  │
└────────────────────────────────────────────────────────────────────────┘
```

### 8.1 Extensibility Roadmaps

#### Static Timing Analysis (STA)
*   **Expansion Mechanism**: Connects static timing evaluation engines (such as `icetime` or OpenSTA) to the Bitstream Manager. After place-and-route, critical physical paths are mapped directly onto the source editor canvas, highlighting delay paths in red.

#### Code Linting & AST Checking
*   **Expansion Mechanism**: Integrates static analysers (e.g., `Verilator` with `-lint-only` flags) directly into the HDL Manager. The editor alerts the user to critical design faults—such as unintended latches, combinational feedback loops, or uninitialized registers—prior to synthesis.

#### SystemVerilog / VHDL Mixed-Simulation
*   **Expansion Mechanism**: Extends the Simulation Manager with GHDL and Verilator co-compiling routines. Uses a standard Verilog Procedural Interface (VPI) bridge to enable seamless mixed-language simulations.

#### Graphical IP Block Wizards
*   **Expansion Mechanism**: Embeds interactive parameter configuration views inside the Board Manager. Users can generate optimized, customized blocks—such as PLL clock multipliers, FIFO queues, dual-port RAMs, and DSP multipliers—which are directly appended to the project directories.

#### Shared IP Core Registry
*   **Expansion Mechanism**: Extends the Package Manager to interface with community-driven IP core indexes, allowing users to fetch, install, and update standard modular blocks (e.g., SPI controllers, SDRAM drivers, and RISC-V processor cores) on the fly.

#### Cloud Compilation Capabilities
*   **Expansion Mechanism**: Extends the Toolchain Abstraction Layer (TAL) to route synthesis workloads to secure remote cloud compilation servers. This enables resource-intensive Vivado or Quartus builds to compile instantly on high-performance cloud clusters, downloading the completed bitstream back to the local workspace for programming.
