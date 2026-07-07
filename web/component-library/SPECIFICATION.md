# Component Package Specification (v1.0.0)

This document defines the standard layout, file format, and dynamic loading specification for external component packages in the SSVisionLab electronics simulator.

## Package Directory Structure

Every component package must be self-contained within a unique folder inside the component library. The expected layout is:

```
<component-id>/
├── component.json            # Strict manifest file describing the component metadata and hooks
├── schematic.svg             # Vector drawing of the component for the schematic editor
├── icon.svg                  # Tiny vector representation for the parts list sidebar
├── documentation.md          # User manual and technical reference guide
├── locales/                  # Localization folder for multi-language display names
│   ├── en.json
│   └── es.json
├── examples/                 # Folder of usage circuits using this component
│   └── simple_circuit.json
└── simulation.js             # JavaScript entrypoint containing simulation logic class (dynamic load)
```

---

## Specification Requirements

### 1. SVG Vector Format (`schematic.svg`, `icon.svg`)
- Must be a scalable vector graphic (`.svg`).
- Bounding wrappers are prohibited. Backgrounds must be transparent.
- Standard styles (strokes, fills) should align with standard CSS classes or tailwind slate color mapping for high-fidelity rendering.

### 2. Physical Port Overlay (`Pins`)
- Pin contact leg coordinates are defined in the manifest file relative to the SVG view box coordinate space (not percentage-based, but exact SVG points).
- The host rendering engine overlays invisible clickable nodes on these exact positions.

### 3. Localization Support (`locales/`)
- All user-facing strings (name, description, pin titles) are externalized into JSON translation files inside the `locales/` directory.
- English (`en.json`) is the fallback default translation.

### 4. Dynamic Simulation Reference (`Simulation`)
- The manifest file references the simulation logic file (`simulation.js`).
- The simulation script exports a class matching the required cycle-accurate event-driven interface.

### 5. Future-Proof Versioning & Plugins (`Versioning`, `Plugin Compatibility`)
- Versioning follows **Semantic Versioning 2.0.0** (`semver`).
- The `compatibility` block in `component.json` specifies:
  - `specVersion`: The version of this specification the package targets.
  - `hostVersion`: The host simulator versions this package is compatible with.
  - `plugins`: List of required or optional host plugins or extensions.
