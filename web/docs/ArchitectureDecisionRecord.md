# Architecture Decision Record (ADR-01)
## Topic: CAD Component Architecture & Ownership Model
### Status: APPROVED (Frozen v1.0)

---

## Context and Problem Statement

In building the SSVisionLab electronic CAD platform, a clear, scalable boundary was needed between:
1. **Visual appearance** (schematic drawings, symbols, terminal shapes).
2. **Electrical behavior** (pins, simulation models, terminal connectivity).
3. **User interactions** (hovering, selection, grid snapping).

In early revisions, visual representations of pins and selection outlines were sometimes mixed with code, resulting in synchronization bugs and rigid visual styling. We required a modular, standard format that allows graphics to evolve independently of the core spatial and electrical engine.

---

## Decision

We have established a **Three-Tier Separation of Concerns** that governs all electronic components in the platform:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        COMPONENT SYSTEM (v1.0)                         │
└────────────────────────────────────────────────────────────────────────┘
                                    │
         ┌──────────────────────────┼──────────────────────────┐
         ▼                          ▼                          ▼
┌──────────────────┐       ┌──────────────────┐       ┌──────────────────┐
│  SVG GRAPHICS    │       │ ELECTRICAL DATA  │       │ INTERACTIVE UI   │
│  (component.svg) │       │   (pins.json)    │       │ (SVGRenderer/UI) │
├──────────────────┤       ├──────────────────┤       ├──────────────────┤
│ - Symbol Body    │       │ - Pin Identifiers│       │ - Hover Outlines │
│ - Lead Lines     │       │ - Pin Names      │       │ - Selection Glows│
│ - Terminal Dots  │       │ - Logical Coords │       │ - Grid Snap Rings│
│ - Polarity Marks │       │ - Pin Direction  │       │ - Wire Previews  │
│ - Text Labels    │       │ - Pin Elec Type  │       │ - Error Markers  │
└──────────────────┘       └──────────────────┘       └──────────────────┘
```

### 1. SVG Owns All Permanent Graphics (`component.svg`)
The physical schematic symbol artwork is entirely defined in SVG files.
- **Rules**: Everything that should remain permanently visible to the user (the component body, its leads, physical terminal circles, labels, and polarity markers) must be hardcoded inside `component.svg`.
- **Reasoning**: This empowers designers to refine and rebuild components in vector graphics software (like Illustrator, Inkscape, or Figma) without editing any TypeScript code.

### 2. Pins Metadata Owns Electrical Definitions (`pins.json`)
Electrical logical points are defined purely in metadata files.
- **Rules**: `pins.json` dictates only structural information—pin IDs, labels, directions, and logical positions. It never defines fills, strokes, or rendering styles.
- **Reasoning**: Keeps logical connection routing decoupled from visual representation, which is critical for the netlist and simulator engines.

### 3. Rendering Engine Owns Interactions (`SVGRenderer.ts`, `WorkspaceView.tsx`)
The renderer manages temporary states and interaction overlays.
- **Rules**: Visual states like selecting, hovering, dragging, and snapping must be drawn dynamically as workspace overlays. The renderer is forbidden from hardcoding permanent visual component layers.
- **Reasoning**: Simplifies rendering logic and ensures consistent visual presentation of interactive feedback across the entire workspace.

---

## Consequences

- **Pros**:
  - Extremely modular: symbols can be restyled without touching coordinate transforms or routing logic.
  - Performance: permanent graphics are parsed and cached natively by the browser, while interactive highlights are lightweight overlays.
  - Standards Compliance: satisfies strict schematic design guidelines.
- **Cons**:
  - High discipline is required to keep coordinates in `pins.json` exactly aligned with terminal circle centers in `component.svg`. This is mitigated by our validation suites.
