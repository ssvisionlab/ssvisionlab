# SSVisionLab Symbol Library v2.0
## Library Architecture Specification

This document details the software architecture, coordinate standards, loader, and rendering pipelines designed to support the Greenfield Rebuild of the symbol library.

---

### 1. Coordinate Philosophy

To ensure mathematical precision and compatibility across all downstream visual calculations, the library establishes the following origin and dimensional standards:

* **Symmetrical Centering**: All components are modeled and positioned symmetrically around the absolute local coordinate origin $(0, 0)$. This ensures that simple spatial transformations (translation, rotation, flipping) can be calculated without offset-induced drift.
* **Standard ViewBox Limits**: 
  * Simple passive symbols occupy a default viewport boundary centered on $(0, 0)$ with standard aspect ratios (e.g., $50 \times 30$ px mapped as `viewBox="-25 -15 50 30"`).
  * Larger integrated circuits or logic gates occupy corresponding scaled viewports preserving the origin centering (e.g., `viewBox="-25 -25 50 50"` or custom grid-aligned bounds).
* **Grid Alignment**: All visual termination points, connection leads, and terminals are locked onto a virtual grid (e.g., 10px spacing) to align perfectly with schematic wiring buses.

---

### 2. Renderer Responsibilities

The rendering subsystem is strictly decoupled from the library assets and is responsible for:

* **Dynamic Ingestion**: Operating directly on raw SVG text strings parsed from the registered component definitions, transforming them into high-performance SVG DOM elements.
* **Instance Localization**: Mapping global workspace translation, rotation, scaling, and flip matrices onto the local coordinate system of individual component nodes.
* **Overlay Assembly**: Generating interactive hitboxes, selection outlines, hover states, and glow-enhanced pin connection points programmatically without hardcoding these visual decorators into the asset files.
* **State Synchronization**: Re-evaluating styles (such as changing colors dynamically to match Light and Dark themes via standard `currentColor` variable mappings) in response to workspace environment changes.

---

### 3. Loader Responsibilities

The loader acts as the gateway of the component library, adhering to the following core behaviors:

* **Robust Asset Discovery**: Dynamically loading static components listed inside the library index (`index.json`).
* **Asynchronous Resolution**: Independently fetching individual descriptor manifests (`manifest.json`, `metadata.json`, `properties.json`, `simulation.json`) and associated visual/pin assets.
* **Zero-Crash Failure Tolerance**: Operating under a strict "no-crash" design. If `component.svg`, `icon.svg`, or `pins.json` are absent or empty, the loader skips visual parsing, registers the component as having "no artwork", and continues application and simulation execution normally without throwing critical errors or generating placeholder graphics.
* **Structured Verification**: Conducting logical validation on manifest schemas, metadata standards, properties completeness, and simulation parameter compliance.

---

### 4. Family-Based Architecture

The library is organized systematically by component functional category (Families). Each family inherits shared properties and conforms to predictable pin and interface boundaries:

* **Passive Family**: Symmetrical 2-terminal linear and non-linear components (resistors, capacitors, inductors).
* **Logic Family**: Classical Boolean gates and buffers.
* **Sequential Family**: State-holding storage elements (flip-flops, registers, counters).
* **Arithmetic Family**: Mathematical operator modules (adders, comparators, subtractors).
* **Analog Family**: Continuous-state control components.
* **Sources & Instruments**: Voltage, current generators, and measurement utilities.
* **Memory & Complex Signal**: Storage arrays and interface protocols.
* **MCU & FPGA Family**: Highly configurable multi-pin processor stubs.

---

### 5. Future Rebuild Strategy

Moving forward, the symbol library v2.0 will be constructed manually from absolute zero.

* **Incremental Implementation**: Each component's artwork (`component.svg`, `icon.svg`) and pin configuration (`pins.json`) will be authored from scratch per family.
* **No Default Placeholders**: No temporary placeholder graphics or automated approximations will be injected. Components will only render visuals when their production-ready, hand-drawn vector assets are complete.
