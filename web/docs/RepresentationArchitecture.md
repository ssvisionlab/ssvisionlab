# SSVisionLab v2.0 — Unified Representation Architecture (URA)
## Technical Specification & Architectural Blueprint

---

### 1. Philosophy & Architectural Vision

Electronic computer-aided design (ECAD) platforms historically suffer from tight coupling between logic, symbols, and physical representations. A schematic symbol in legacy platforms is typically hard-coded to a single visual representation, which breaks down when migrating between different abstraction levels (e.g., highly stylized Educational visuals, high-density Professional layouts, PCB footprint layouts, MCU pinout models, FPGA block symbols, and physical 3D STEP files).

The **Unified Representation Architecture (URA)** resolves this by treating the physical component definition as a central registry node, while abstracting all visual, physical, and behavioral representations into decoupled domain layers.

#### Core Tenets:
1. **Multi-Domain Decoupling**: A component's logical interface (Pins, Properties, Simulation Models) remains immutable, while its outward manifestations (Representations) are dynamically selected depending on the active design mode.
2. **Domain Extensibility**: Adding a new design module (such as FPGA Studio or 3D WebGL Viewer) must require zero modification to the core CAD application or other existing modules.
3. **Graceful Degradation & Fallbacks**: If a specialized representation is missing (e.g., no educational symbol), the engine seamlessly falls back to a primary default representation.
4. **Data-Driven Declarations**: All symbols are described through standardized file-system hierarchies and declarative JSON models rather than hard-coded rendering scripts.

---

### 2. Folder Hierarchy

Under URA, each element in the `component-library/` is structured as a self-contained package. It separates universal electrical metadata from specific domain representations:

```text
component-library/
└── <category>/
    └── <component-id>/
        ├── manifest.json             # Core module definitions, identity, & registration
        ├── properties.json           # Declarative default parameters & limits
        ├── pins.json                 # Logical electrical contacts and pin IDs
        ├── simulation.json           # Analog/Digital spice/behavioral models
        │
        ├── representations/          # visual and physical representation registry
        │   ├── schematic/            # 2D schematic representations
        │   │   ├── professional.svg  # High-density, IEC/IEEE compliant standard
        │   │   └── educational.svg   # High-contrast, visual learning layout
        │   │
        │   ├── pcb/                  # Physical board designs
        │   │   ├── copper.svg        # Solder pads & trace connectors (2D)
        │   │   ├── assembly.svg      # Component outline/polarity markers (Silk)
        │   │   └── manufacturing.gbr # Gerber coordinates & apertures
        │   │
        │   ├── mcu/                  # Microcontroller packages
        │   │   ├── package.json      # Mapping logical pins to physical packages (LQFP, BGA)
        │   │   └── pinout.svg        # Rich interactive vector pinout label map
        │   │
        │   ├── fpga/                 # FPGA IO banks & structures
        │   │   ├── floorplan.json    # IO bank assignments and logic blocks
        │   │   └── pinout.svg        # Symmetrical pin multiplexing layout
        │   │
        │   └── 3d/                   # Physical spatial geometries
        │       ├── model.step        # CAD-exchange step file for manufacturing
        │       └── model.glb         # Low-overhead WebGL glTF asset for 3D Viewer
        │
        ├── documentation/            # Automatically parsed assets for doc-gen
        │   ├── datasheet.md          # Markdown product brief & pinout description
        │   └── timing_diagrams.json  # Declarative waveforms for doc rendering
        │
        └── metadata.json             # Search tags, pricing, footprints, & category indexes
```

---

### 3. Loading & Registry Workflow

The platform dynamically loads these packages during initialization using a standardized, promise-based workflow.

```
[System Startup]
       │
       ▼
[AssetLoader scans /component-library/ directories]
       │
       ▼
[GenericComponentDefinitionLoader parses manifest.json]
       │
       ├─── Validate pins.json & properties.json
       │
       ▼
[Build UnifiedComponentRegistry entry]
       │
       ├─► Schema Registry Cache
       │
       ▼
[Active Viewport Mode Selection (e.g., MCU Studio / Schematic Professional)]
       │
       ▼
[Loader fetches matching representation file from representations/ directory]
       │
       ▼
[Injected into DOM / WebGL Render Pipeline]
```

1. **Discovery**: The `AssetLoader` scans the component library directory for valid folders containing a `manifest.json`.
2. **Parsing**: The `GenericComponentDefinitionLoader` loads the manifest, validating references to pins, properties, and core configuration JSON files.
3. **Registration**: A virtual `UnifiedComponentRegistry` model is populated. This model caches the metadata, pin geometries, and simulation parameters.
4. **On-Demand Representation Binding**: Representations are loaded lazily. If the user shifts the canvas from **Schematic Designer** to **PCB Board Layout**, the workspace calls the loader to fetch the `/representations/pcb/copper.svg` asset on-the-fly and caches it.

---

### 4. Renderer & Viewport Responsibilities

To maintain strict modularity, renderers must follow a unidirectional, presentation-only data flow.

- **Logical Core Independent of View**: The engine maintains the coordinate state, node connectivity, and electrical attributes in a pure TypeScript coordinate space (the "Model").
- **Viewports as Observers**: Viewports (such as the SVG Schematic Canvas, Three.js 3D Viewer, or WebGL Copper Tracer) are observers of the logical core.
- **Dynamic Asset Injection**: When rendering a component:
  1. The viewport requests the active representation path from the Component Registry.
  2. The viewport downloads/loads the target format (SVG elements, STEP matrices, or glTF models).
  3. The viewport maps the component's logical coordinates and rotation onto the canvas, binding interactive handlers (such as select, hover, pin drag) to the active visual shell.
  4. The renderer is strictly forbidden from mutating the underlying electrical state or modifying logical connectivity.

---

### 5. Future Extensibility Specs

Adding support for complex domains like FPGA or MCU relies on defining new representation sub-folders and matching JSON schemas.

#### MCU Studio Representation Spec:
The MCU representation translates logic into physical mapping. It defines the mapping of logical microcontroller functions to mechanical packages (e.g., DIP-28, LQFP-48) inside `representations/mcu/package.json`:

```json
{
  "componentId": "atmega328p",
  "packages": {
    "LQFP-32": {
      "physicalPins": 32,
      "mapping": {
        "1": { "logicalId": "PC6", "alternateFunctions": ["RESET", "PCINT14"] },
        "2": { "logicalId": "PD0", "alternateFunctions": ["RXD", "PCINT16"] },
        "3": { "logicalId": "PD1", "alternateFunctions": ["TXD", "PCINT17"] }
      }
    }
  }
}
```

#### FPGA Studio Representation Spec:
For multi-bank, high-pin-count chips, the FPGA representation describes IO blocks, constraints mapping, and multi-bank graphics:

```json
{
  "componentId": "artix7_xc7a35t",
  "banks": {
    "BANK_14": {
      "voltageRange": "1.2V-3.3V",
      "pins": ["P14", "P15", "R13", "R15"]
    },
    "BANK_15": {
      "voltageRange": "1.5V-2.5V",
      "pins": ["C11", "C12", "D11", "D12"]
    }
  }
}
```

---

### 6. Backward Compatibility & Fallback Rules

To guarantee uninterrupted operation of older components during schema transitions:

1. **SVG Hierarchy Matching**: The system expects the coordinate origin `(0,0)` to reside at the optical center of all representations across domains.
2. **Explicit Fallback Cascade**: If a requested representation mode is unavailable, the loader queries the fallback sequence:
   $$\text{Requested} \longrightarrow \text{Professional Schematic} \longrightarrow \text{Default SVG in manifest} \longrightarrow \text{Generic Box Overlay}$$
3. **Pin Alignment Tolerance**: All representation pins must align perfectly with coordinates defined in `pins.json`. If a visual representation features pins out of sync with `pins.json` by more than 0.1mm, the loader throws a warning and auto-scales/aligns pin indicators to force electrical correctness.

---

### 7. Migration & Rollout Plan

To ensure seamless rollout without freezing ongoing development:

- **Phase 1: Blueprint & Asset Scaffolding**: Create the `docs/RepresentationArchitecture.md` definition. Introduce the folder structures and register the `/representations` routing handles.
- **Phase 2: Hybrid Loader Implementation**: Upgrade `GenericComponentDefinitionLoader` to prioritize the `/representations/schematic` assets, fallback to legacy relative files, and maintain full backward compatibility with older `/component.svg` schemas.
- **Phase 3: Category Migration**: Convert all component library categories (passives, active semiconductors, logic gates) to the subfolder structure in sequential weekly sprints.
- **Phase 4: Multi-Viewport Release**: Enable the high-resolution 3D, MCU, and PCB design toggles within the main SSVisionLab Workspace interface.
