# SSVisionLab Component Library

Welcome to the canonical SSVisionLab Component Library. This repository contains the official, verified components used across all SSVisionLab schematics, simulations, and editors.

## Purpose
The purpose of this library is to maintain a single, standardized, and highly structured source of truth for all hardware component representations. Each component is fully modeled to support:
1. **Schematic Entry**: Interactive visual rendering using SVG definitions.
2. **Simulation**: Standard SPICE or numerical simulator configuration primitives.
3. **Information Retrieval & Design Reference**: Knowledge bases containing typical applications, working principles, formulae, and datasheets.
4. **Validation & Manufacturing**: Real package foot-print compatibility checks, BOM validation test-suites, and manufacturer linkage.

---

## Folder Organization
The library is divided into logical folders based on component functionality:

```text
component-library/
├── passive/       # Resistors, Capacitors, Inductors, Batteries, Ground, Diodes, etc.
├── power/         # Power regulators, PMICs, voltage converters (Reserved)
├── logic/         # Gates, multiplexers, level shifters (Reserved)
├── mcu/           # Microcontrollers and processors (Reserved)
├── fpga/          # Programmable logic devices (Reserved)
└── schema/        # Future JSON schemas for component standardization
```

---

## Naming Conventions
To keep the directory clean and uniform:
* **Directory Names**: All folder names must be lowercase and use snake_case (e.g., `zener_diode`, `push_button`).
* **Component Identifiers**: Component IDs should follow the reverse domain style (e.g., `com.ssvisionlab.passive.resistor`).
* **Pin Naming**: Pins should use clear, functional names (e.g., `Anode`, `Cathode`, `P1`, `P2`, `GND`).

---

## Required File Structure
Every component package must be self-contained and strictly include:

| File / Folder | Purpose |
| :--- | :--- |
| `manifest.json` | Core component metadata (version, author, license, tags, category). |
| `metadata.json` | Display metadata including descriptive tags, package options, and units. |
| `pins.json` | Electrical characteristics, layout positions, and direction of all pins. |
| `properties.json` | User-configurable properties (resistance, capacitance, voltage ratings, etc.). |
| `simulation.json` | SPICE primitive mappings and physical boundary variables for simulations. |
| `knowledge.json` | Educational documentation, engineering equations, applications, and failure modes. |
| `package.json` | Physical packaging and footprint specifications (e.g., SMD, Through-Hole sizes). |
| `component.svg` | SVG vector graphic of the schematic symbol. |
| `icon.svg` | SVG icon for library panel selection. |
| `README.md` | Human-readable overview and quickstart guide. |
| `CHANGELOG.md` | Version history tracking updates and fixes. |
| `examples/` | Circuit design examples showcasing common integration configurations. |
| `tests/` | Standardized test-suites verifying functional correctness, schema, and transient analysis. |
| `datasheets/` | Manufacturer datasheet PDFs or links to physical specifications. |

---

## Validation Process
To guarantee schematic compatibility and simulator reliability, all components undergo a multi-stage validation suite:
1. **Schema Check**: Validates that all key parameters in `properties.json` and `pins.json` conform to the strict JSON definitions.
2. **Simulation Check**: Tests the component under simple transient conditions (e.g., current limiters, charge curves) using SPICE primitives.
3. **Integration Check**: Ensures sample circuits in the `examples/` directory load successfully without floating nodes or infinite current loops.

---

## Future Expansion
The library is designed for scalable growth. Future expansions will introduce:
* Fully automated GitHub Actions validating schema compatibility on every pull request.
* Relational database matching between generic models and physical manufacturer part numbers (MPNs).
* Expanded collections inside the `power/`, `logic/`, `mcu/`, and `fpga/` folders.
