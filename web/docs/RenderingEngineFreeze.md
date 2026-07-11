# Rendering Engine Freeze (v1.0)
## Status: FROZEN

This document establishes the official freeze for **Rendering Engine v1.0** of the SSVisionLab platform. As of Sprint W6.4, the core CAD rendering and interaction mechanics are frozen to ensure a stable, robust foundation. Future changes to files under this freeze are restricted to critical bug fixes only.

---

## 1. Rendering Pipeline

The CAD workspace operates a unified vector-based rendering pipeline with distinct layers to separate permanent component graphics from transient interaction indicators.
- **Stage (SVG Viewport)**: Root element handling standard pan and zoom operations.
- **Components Layer (`#components-layer`)**: Dynamically mounts vector nodes representing the actual schematic components.
- **Wires Layer (`#wires-layer`)**: Handles rendering of schematic connections (orthogonal wire segments).
- **Overlays Layer (`#overlays-layer`)**: Houses high-contrast, temporary graphics that are rendered contextually based on user state (hover, selection, snapping, errors).

---

## 2. Camera System

The camera maintains view-state parameters to transform between screen pixels and CAD world units:
- **State Properties**: `zoom` (scale factor) and `pan` offset `(x, y)`.
- **View Bounds**: Dynamically calculated on container resize using a `ResizeObserver`.
- **Viewport Limits**: Clamped zoom limits to prevent extreme scaling, accompanied by viewport centering algorithms.

---

## 3. Coordinate Authority

The workspace maintains a strict, unified hierarchy of coordinate systems:
1. **Screen Coordinates**: Physical pixel coordinates relative to the browser window or viewport container.
2. **Workspace (World) Coordinates**: The continuous 2D space where component placement, wiring, snapping, and grid alignments occur.
3. **Local Component Coordinates**: The internal coordinates of a component relative to its origin `(0, 0)`, as specified in the component's SVG viewBox.

Transforms are handled mathematically and are frozen against structural revisions:
- `transformLocalToWorkspace(localPoint, componentState)`
- `transformWorkspaceToLocal(workspacePoint, componentState)`

---

## 4. Pin Geometry System

Pins represent logical connection points. Their coordinates are governed by a robust, deterministic system:
- **Logical Mapping**: Defined in `pins.json` relative to the component's internal coordinate origin.
- **World Resolution**: Pin world coordinates are dynamically resolved by applying the parent component's transform matrix (translation, rotation, mirroring).
- **Concentric Terminals**: Wire endpoints must terminate exactly at the mathematical center of the pin. The visual terminal circles embedded inside `component.svg` are concentric with these resolved logical points.

---

## 5. Wire Routing

The wiring engine handles automatic routing and visual rendering:
- **Orthogonal Paths**: All connections are mapped using a manhattan-style orthogonal routing grid.
- **Connection Snapping**: Pins project snap-affinity vectors to guide wire end-points directly onto terminal coordinates during placement.
- **State Integrity**: Wire paths are managed as logical netlists, which are recalculated when components are moved, rotated, or mirrored.

---

## 6. Interaction Model

The interaction model specifies how user events map to CAD actions:
- **Selection**: Selecting a component draws a high-contrast selection overlay.
- **Hover**: Hovering over a component renders a subtle neutral-colored, dashed outline.
- **Drag & Rotate**: Components can be moved and rotated with grid alignment. State changes are published to the database or state-engine sequentially.

---

## 7. Overlay Ownership

To prevent clutter in the permanent SVG drawings, the rendering engine enforces a strict overlay separation policy:
- **Permanent Visuals (Component SVG)**: Body, leads, polarity markers, and terminal circles are part of the static SVG asset.
- **Transient Visuals (Overlays Layer)**: Hover rectangles, selection highlights, snap rings, wire routing previews, and error markers are injected exclusively by the Renderer into the `#overlays-layer` and are never baked into the component definition.

---

## 8. Allowed Future Changes

The following modifications are permissible under v1.0:
- **Visual Asset Upgrades**: Editing `component.svg` files to improve icon design or branding.
- **Pin Definitions**: Enhancing `pins.json` to include additional electrical metadata or secondary attributes that do not modify position math.
- **Critical Bug Fixes**: Patches addressing performance bottlenecks, coordinate math edge cases, or rendering artifacts.

---

## 9. Forbidden Changes

The following modifications are strictly prohibited:
- Redefining the viewport coordinate math.
- Modifying the translation, rotation, or mirroring matrix algorithms in `ComponentTransform.ts`.
- Changing standard snap-to-grid spacing.
- Altering the default logical-to-world pin coordinate translation pipeline.

---

## 10. Version History

- **v1.0 (Current)**: Solidified the core coordinate transformations, camera panning/zooming, SVG parsing/rendering, and overlay separation model. Marked as **FROZEN** as of Sprint W6.4.
