# Wire Visual Alignment & Strict Layer Order Specification

This document specifies the architecture, layer ordering, coordinate transformation, and snapping behavior implemented in the SSVisionLab Symbol Library to ensure perfect, gap-free wire-to-pin alignment under all zoom scales, translations, and component rotations.

---

## 1. Strict Layer Render Ordering

To prevent wires from overlapping or visually obscuring pin heads, the application enforces a strict, layered SVG rendering pipeline. The Z-index hierarchy is defined sequentially as follows:

1. **Component SVG Artwork & Lead Lines**: Rendered inside the global `#components-layer`. This contains the component's schematic artwork and physical leads.
2. **Wire Paths**: Rendered inside the global `#wires-layer`. This contains all placed electrical wire routing paths.
3. **Pin Connection Markers**: Rendered inside the global `#pins-layer`. This contains the active pin glows, solid heads, and precision trigger bounds. Because this sits above the wire paths layer, the pin head always overlays the wire endpoint cleanly.
4. **Hover & Selection Overlays**: Rendered inside the global `#overlays-layer`. This contains CAD-style selection highlights and hovered outlines.

---

## 2. Coordinate Transformation Math & Cancellation Proof

Components are defined inside their own local coordinate space using `viewBox` attributes (e.g., `viewBox="-25 -15 50 30"`).

### Mathematical Coordinate Authority (`transformLocalToWorkspace`)
The coordinate system is anchored around the visual center `(cx, cy)` of the component's `viewBox`:
$$cx = minX + \frac{width}{2}$$
$$cy = minY + \frac{height}{2}$$

The world position of any local pin coordinate $P = (px, py)$ is mapped dynamically via:
$$P_{world} = \text{Rotate}(P - C, \theta) + \text{Translate}(P_{component})$$

Where $C = (cx, cy)$.

### Layout Space Alignments & Perfect Cancellation
Because the browser maps nested `<svg>` coordinates to its layout dimensions, the local center is offset by $(minX, minY)$. The renderer scales, rotates, and scales again around the layout center $(lcx, lcy)$:
$$lcx = cx - minX$$
$$lcy = cy - minY$$

Under this visual transformation center, the inner coordinate mapping $(px - minX)$ translates perfectly:
$$(px - minX) - lcx = px - cx$$

This matches the relative offset used by `transformLocalToWorkspace`. Consequently, the viewport-offset terms $(minX, minY)$ cancel out completely, yielding a 100% gap-free visual termination at the pin center across all rotations, flips, and camera zooms:
$$P_{screen} = P_{world} \times \text{Zoom} + \text{Offset}$$

---

## 3. Wire Endpoint Resolution & Pin Ownership

1. **Endpoint Resolution**: All wire paths must terminate exactly at the coordinates resolved by `getPinAbsolutePosition(workspace, componentId, pinName)`. This acts as the single source of truth for visual rendering.
2. **Dynamic Redirection**: When a component moves or rotates, the wire endpoints dynamically update, re-rendering the orthogonal path in real-time. No static absolute coordinates are stored on the wire itself.

---

## 4. Snapping & Target Visualization

During active wire routing (`wire` mode):
- **Dynamic Snapping**: If the cursor enters a pin's active trigger area, the preview wire endpoint snaps directly to the pin center.
- **Snapping Visual Indicators**:
  - An **Inner Target Circle** is rendered at the pin center to signify focus.
  - An **Outer Pulsing Ring** (`animate-ping`) radiates outward to provide visual feedback.
