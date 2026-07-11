# Rendering Contract Specification

This document defines the strict, decoupled **Rendering Contract** between the key architectural engines of the SSVisionLab workspace and the Symbol Library v2.0. By isolating responsibilities, we ensure the simulation, wiring, rendering, and interaction loops operate independently with zero side effects.

---

## 1. Division of Responsibilities

```
┌────────────────────────────────────────────────────────┐
│                      Workspace View                    │
├───────────────────────────┬────────────────────────────┤
│   - Global transforms     │   - Selection highlights   │
│   - Zoom & Pan stage      │   - Interactive hover overlay│
└───────────────────────────┴────────────────────────────┘
                             ▲
                             │ (Renders dynamically over)
                             │
┌────────────────────────────┴───────────────────────────┐
│                    Component Renderer                  │
├────────────────────────────────────────────────────────┤
│   - Parses manifest.json and resolves standard template│
│   - Fetches and overlays visual component.svg artwork  │
│   - Adjusts stroke colors to match theme state         │
└────────────────────────────────────────────────────────┘
                             ▲
                             │ (Injects into)
                             │
┌────────────────────────────┴───────────────────────────┐
│                     Wiring Engine                      │
├────────────────────────────────────────────────────────┤
│   - Reads coordinates from component's pin mapping     │
│   - Snaps orthogonal segments to the 10px grid         │
│   - Does NOT touch visual svg elements directly        │
└────────────────────────────────────────────────────────┘
```

---

## 2. The Component Renderer's Responsibilities

The Renderer is a pure, stateless visual composer:
1. **Manifest Resolution**: Read the component's `manifest.json`. Locate and apply the specified `"template"`.
2. **Artwork Overlay**: Load the component's visual vector asset (`component.svg`) and place it perfectly within the template's standard visual box.
3. **Theme Synchronization**: Apply standard color schemes to vectors:
   * Active strokes map to deep slate-gray in light mode, or crisp white/cyan in dark mode.
   * Background fills map to solid colors to guarantee legibility over grid lines.
4. **Text Binding**: Read dynamic labels (such as reference designators `R1`, `C5` and value fields `10kΩ`, `100nF`) and place them at the designated text anchors defined by the template.

---

## 3. The Workspace and Selection Engine's Responsibilities

The Workspace handles viewport transformations, coordinate mappings, and cursor feedback loops:
1. **Interactive Overlays**: The workspace maintains a transparent canvas layer over the components. It must programmatically draw selection boxes and hover highlights.
2. **Translation**: When dragging, the workspace calculates coordinates relative to the $10\text{px}$ alignment grid, updating the component's position vector.
3. **Transform Management**: The workspace applies 2D rotation ($90^\circ$ steps) and mirroring matrices directly to the wrapper element, keeping local symbol vectors untouched.

---

## 4. The Wiring Engine's Responsibilities

The Wiring Engine coordinates the electrical connections and bus routings:
1. **Static Pin Lookups**: The engine reads pin locations from the template's static pin definitions (`pins.json`), scaling them with the component's position and orientation vectors.
2. **Contact Target Registration**: The engine registers contact points on the grid. It does not monitor visual lines; it monitors only the mathematical coordinates of the pin targets.
3. **Orthogonal Routing**: Ensure all drawn wire lines route cleanly at $90^\circ$ angles along the major $10\text{px}$ coordinate grid.

---

## 5. The Template System's Responsibilities

The Template System serves as the structural single source of truth:
1. **Boundary Constraints**: Define the exact viewBox and aspect ratio for each component family.
2. **Pin Geometry Mapping**: Define the exact local coordinates, orientation exit vectors, and labels of pins.
3. **Anchor Metrics**: Define where reference labels, dynamic values, and visual indicators must be anchored.

---

## 6. The Component's Responsibilities

A component is purely a descriptive data package:
1. **Visual Asset**: Provide `component.svg` containing raw, centered, stroke-based vector artwork.
2. **Simulation Contract**: Define default simulation values (such as resistance, capacitance, gate delays) in `manifest.json`.
3. **Metadata Description**: Provide descriptive keywords, category classification, and localization files.
