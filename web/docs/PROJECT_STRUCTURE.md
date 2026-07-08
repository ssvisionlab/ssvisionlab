# SSVisionLab Project Structure Reference

This document defines the canonical file structure, organization principles, and directory roles of the SSVisionLab codebase. Adhering to these structural boundaries ensures clean module imports, high performance, and rapid maintainability.

---

## Repository Rules

To keep the codebase frozen, uniform, and pristine, the following 10 repository organization rules are strictly enforced:

1. **Top-Level Folders**: Never create a new top-level folder without architectural approval.
2. **Subsystem Mapping**: Every new file must belong to an existing subsystem directory.
3. **Component Isolation**: Every electronic component must live strictly inside `component-library/`.
4. **Runtime Code Boundaries**: Runtime source code belongs only inside `src/`.
5. **Documentation Boundaries**: All developer and architecture documentation belongs only inside `docs/`.
6. **Public Assets Boundaries**: Static public assets (SVGs, logos, favicon, robots.txt) belong only inside `public/`.
7. **No Duplication**: Duplicate implementations, double folder packs, or duplicate assets are strictly forbidden.
8. **Index Exports**: Every new major module or directory must export through an `index.ts` barrel file.
9. **Schema Validation**: Every component package must validate cleanly against its corresponding JSON schema inside `/component-library/schemas/`.
10. **File Responsibility**: If a file does not have a clear, unique responsibility, it should not exist.

---

## Workspace Directory Overview

```text
/
├── component-library/         # Official, canonical SSVisionLab Component Library
│   ├── passive/               # Resistors, capacitors, diodes, LEDs, fuses, ground, batteries, etc.
│   ├── power/                 # Power regulators, buck/boost converters, PMICs (Reserved)
│   ├── logic/                 # Logic gates, multiplexers, level shifters (Reserved)
│   ├── mcu/                   # Microcontrollers, SOCs, development boards (Reserved)
│   ├── fpga/                  # Field Programmable Gate Arrays (Reserved)
│   └── schemas/               # Standardized JSON Schemas for validating components
├── docs/                      # Architectural, compliance, and developer documentation
├── public/                    # Static public web assets served by Vite
│   ├── boards/                # PCB rendering SVGs (uno_board.svg, blue_pill.svg, etc.)
│   ├── icons/                 # Public icons collection
│   ├── logos/                 # Corporate and brand logos (logo.png)
│   ├── favicon.svg            # Tab logo
│   └── robots.txt             # Web crawler configuration
├── src/                       # Frontend application source code
│   ├── app/                   # Top-level React container bootstrap (App.tsx, main.tsx)
│   ├── core/                  # Shared services (Asset Loader, State Persistence, Event Bus)
│   │   ├── events/            # Centralized event publishing and subscription systems
│   │   ├── services/          # Dynamic Asset Loader and LocalStorage/Cloud providers (firebase.ts)
│   │   └── standards/         # Core specifications and interfaces
│   ├── editor/                # Workspace schematic editing subsystem
│   │   ├── commands/          # Command Pattern implementations (Undo/Redo, component placements)
│   │   ├── tools/             # Active interactive tools (Wire Tool, Place Tool, Delete Tool)
│   │   └── workspace/         # Visual grid layout canvas rendering and coordination layers
│   ├── electronics/           # Hardware engineering and simulation core engine
│   │   ├── component/         # Component instances, registration registries, and factory builders
│   │   ├── electrical/        # Electrical netlists, node solvers, and connection traces
│   │   └── simulation/        # Numerical transient solver, clock managers, and SPICE parsers
│   ├── tests/                 # Unit and integration test suites
│   ├── types/                 # Static TypeScript types and enum specifications
│   └── ui/                    # Fully styled React user interface views
│       ├── components/        # Standard widgets, toolbar elements, and status bars
│       ├── dialogs/           # Modal dialog frames (Save/Load, configurations)
│       └── panels/            # Layout dashboard structures (Simulator panel, Sidebars, Console)
├── .env.example               # Developer guide for environment variable declarations
├── .gitignore                 # Files excluded from git tracking
├── firebase.json              # Firestore database rules and hosting configuration
├── index.html                 # Primary HTML single-page entry point
├── metadata.json              # Platform-wide application attributes and permissions
├── package.json               # Package declarations and script configurations
├── tsconfig.json              # Static TypeScript compilation guidelines
└── vite.config.ts             # Vite development bundler and middleware configuration
```

---

## Architectural Separation of Concerns

1. **Decoupled Engines (Model-View-Controller)**
   - All physics calculations, circuit mathematics, and netlist solving operate independently inside `/src/electronics/`. They are strictly non-visual, making them fast and easy to test in Node.js or headlessly.
   - All visual layouts, mouse tracing, and snapping calculations are coordinated by `/src/editor/`.
   - The user interface, sliders, buttons, and settings panels are built with React and Tailwind inside `/src/ui/`.

2. **Clean Component Lifecycle**
   - **Specification**: Defined inside `/component-library/` as JSON/SVG files.
   - **Registry**: Loaded into `ComponentRegistry` via `ComponentDefinitionLoader` at start-time.
   - **Instantiation**: The `ComponentFactory` constructs `ComponentInstance`s dynamically based on registry blueprints.
   - **State**: The `ComponentManager` tracks active instances, mapping properties (`properties.json`) and hooking port leg coordinates (`pins.json`) to the visual workspace.

---

## Folder Responsibilities

*   **`/component-library/`**: The absolute single source of truth for component schemas and passive packages. No component definitions may exist outside this folder.
*   **`/docs/`**: Holds developer documentation, architecture guidelines, specifications, and coding standards.
*   **`/public/`**: Assets in this directory are served directly by the web server at the root URL. Divided strictly into subfolders `boards/`, `icons/`, and `logos/` alongside the standard `favicon.svg` and `robots.txt`. No loose files are allowed outside these directories.
*   **`/src/core/`**: Critical application middleware including event communication streams, dynamic package loading engines, and third-party integrations (such as Firebase).
*   **`/src/editor/`**: Controls the interaction grid, rendering offsets, active cursor tools, mouse events, and structural visual coordinates.
*   **`/src/electronics/`**: Independent, pure mathematical simulation algorithms, numerical integration, and component specification registry databases.
*   **`/src/ui/`**: All pure visual views, buttons, layouts, dialog frames, and responsive UI wrappers.

---

## Naming Rules

To maintain high consistency across the codebase, everyone must respect the following naming constraints:

*   **Directories**: Always use lowercase, and separate words with hyphens or underscores (e.g. `component-library`, `zener_diode`, `switch_spst`).
*   **React Components**: PascalCase (e.g. `WorkspaceView.tsx`, `CodeGenerator.tsx`).
*   **TypeScript Utility Files**: camelCase (e.g. `firebase.ts`, `canvasUtils.ts`).
*   **Type Files & Schemas**: Singular, descriptive files (e.g. `AssetTypes.ts`, `manifest.schema.json`).

---

## Import Conventions

*   **Top-Level Imports**: All `import` statements must be declared at the top of the file.
*   **Index Exports (Single Point of Entry)**: Every major module directory (e.g. `/src/core/services/`, `/src/ui/components/`) must have an `index.ts` file acting as the clean export barrel.
*   **No Circular Dependencies**: Circular dependencies are strictly forbidden. Always structure data-flow in a top-down model.
*   **Named Imports**: Prefer specific named imports instead of wildcard imports, and avoid destructuring objects on default module imports.

---

## Component Package Rules

Every component under `/component-library/passive/<component_name>/` is a standardized package and MUST contain the following 14 elements:

1.  **`manifest.json`**: Package identifier metadata, versioning, author, license, and engine compatibilities.
2.  **`metadata.json`**: Localized displaying attributes, classification keywords, physical units, standards, and packaging.
3.  **`pins.json`**: Logical coordinates of schematic pins, types, and labels.
4.  **`properties.json`**: Available component parameters (e.g., resistance, voltage), min/max constraints, default values.
5.  **`simulation.json`**: Physical SPICE model definitions and active runtime output parameters.
6.  **`knowledge.json`**: Educational documentation database of operating guidelines, typical applications, advantages, and mathematical formulae.
7.  **`package.json`**: Local footprint parameters and mounting definitions.
8.  **`component.svg`**: Interactive, responsive visual schematic representation vector file.
9.  **`icon.svg`**: Flat monochrome vector representation for the UI selection sidebar.
10. **`README.md`**: Descriptive markdown detailing specifications, wiring guides, and typical applications.
11. **`CHANGELOG.md`**: Semantic revision history logs.
12. **`examples/`**: Pre-defined configuration setups.
13. **`tests/`**: Unit or verification scripts confirming correct calculations and behaviors.
14. **`datasheets/`**: Reference electrical documentation and hardware specifications.

All package files must validate cleanly against their corresponding schema file located inside `/component-library/schemas/`.

---

## Future File Placement Guidelines

When contributing new features or files to the codebase, developers must adhere to this routing checklist:

1.  **Visual Widgets & Dialogs**:
    *   If creating a shared UI widget or small reusable button, place it inside `/src/ui/components/`.
    *   If creating a popup window or modal config panel, place it inside `/src/ui/dialogs/`.
    *   If creating a major panel layout or dashboard panel, place it inside `/src/ui/panels/`.
2.  **Simulation & Electronics Solver Models**:
    *   New SPICE parsers, numerical calculation solvers, or timing clock drivers belong inside `/src/electronics/simulation/`.
    *   Pure mathematical component definitions or factories belong inside `/src/electronics/component/`.
3.  **Cursor Tools & Interaction Logic**:
    *   New interactive tools (like a zoom tool, rotation tool, or component wire connection trace solver) belong inside `/src/editor/tools/`.
    *   Global visual command triggers (such as Undo, Redo, Clear Workspace) belong inside `/src/editor/commands/`.
4.  **Infrastructure, Providers, & Core Middleware**:
    *   New API connections, offline caches, dynamic loader libraries, or network socket modules belong inside `/src/core/services/`.
5.  **Graphic Models & Boards**:
    *   New physical PCB rendering layouts or background grid images belong inside `/public/boards/`.
