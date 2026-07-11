# Interaction Engine Freeze: Specifications & Standards

This document establishes the architecture, boundaries, and validation requirements of the SSVisionLab visual interaction and rendering engine. Any future contributions must respect these frozen guidelines.

---

## 1. Core Architecture Principles

### A. Mathematical Singularity (Single Source of Truth)
No renderer, overlay, or handler may calculate its own bounds or pin locations. All structural values must flow from a single mathematical authority:
- **Visible Geometry:** `getVisibleArtworkBounds(component)` in `ComponentTransform.ts`.
- **Pin Position:** `resolvePinWorldPosition(component, pin)` in `ComponentTransform.ts`.
- **Coordinate Conversion:** `transformLocalToWorkspace(...)` and `transformWorkspaceToLocal(...)` in `ComponentTransform.ts`.

### B. Decoupled Visual Layers
Overlays and highlights are rendered externally in `WorkspaceView.tsx` (the central viewport system). Renderers (e.g., `SVGRenderer`) are responsible **only** for translating raw SVG assets and updating state-based node properties.
- To prevent mismatched boundaries and double-borders, built-in `#selection-group` and `#hover-group` elements in loaded SVG assets are dynamically set to `opacity: 0` by `SVGRenderer`. Only the unified overlay layer is rendered.

---

## 2. Rendering Order & Layers

Rendering elements on the workspace canvas are strictly stacked inside `WorkspaceView.tsx` to ensure proper visual overlap and interaction layering:

1. **Grid Layer (`grid-pattern`):** Rendered first behind all assets.
2. **Components Layer (`#components-layer`):** Renders the component SVGs via `SVGRenderer`.
3. **Wires Layer (`#wires-layer`):** Renders connections.
   - Wires terminate exactly at the resolved center of the pin.
   - Wire paths must use `strokeLinecap="round"` and `strokeLinejoin="round"` to eliminate gaps, overlaps, or anti-alias discontinuities.
4. **Pins Layer (`#pins-layer`):** Renders visual contact dots on top of wire terminals to create a professional CAD junction.
5. **Overlays Layer (`#overlays-layer`):** Renders selection/hover bounding boxes and marquee indicators.

---

## 3. centralized Metrics (`SymbolMetrics`)

All visual offsets, spacings, and styles are derived from `SymbolMetrics.ts`:
- **Hover Padding:** `SymbolMetrics.HOVER_PADDING` (2px)
- **Selection Padding:** `SymbolMetrics.SELECTION_PADDING` (2px)
- **Colors:**
  - Selection Fill: `SymbolMetrics.SELECTION_FILL_COLOR` (`rgba(56, 189, 248, 0.08)`)
  - Selection Stroke: `SymbolMetrics.SELECTION_STROKE_COLOR` (`#38BDF8`)
  - Hover Stroke: `SymbolMetrics.HOVER_STROKE_COLOR` (`#22C55E`)

---

## 4. Interaction Validation Checklist

Use the **Interaction Validation** screen (`/src/dev/InteractionValidation.tsx`) to verify any visual changes:
- [ ] **Geometry Identity:** Hover and selection rectangles must hug the exact bounds of the visible artwork.
- [ ] **Interactive Overlap:** The hover bounding box and selection box must match perfectly in dimensions.
- [ ] **Wire Junctions:** Wires must merge seamlessly under pin heads with no gaps or overlaps.
- [ ] **Transform Integrity:** Scaling, mirror-flips, and 90-degree rotations must not introduce bounds calculation drift.
