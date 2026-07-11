# SSVisionLab Symbol Library v2.0
## Geometry and Coordinate System Specification

This document defines the mathematical coordinate systems, symmetry constraints, alignment grids, and scaling rules designed for the Greenfield Rebuild of the symbol library. These architectural standards ensure visual harmony, exact connector-to-wire matching, and seamless spatial transformations in the simulator workspace.

---

### 1. Unified Local Coordinate Origin

Every component in the symbol library must be authored around a single, consistent local coordinate reference system:

* **Symmetrical Origin $(0, 0)$**: The geometric center of the component body must align exactly with the coordinate $(0, 0)$.
* **Balance and Transformations**: Standard 2D transforms (such as translation, rotation, and mirror-flipping) are computed directly on the local layout matrices. Centering the origin at $(0, 0)$ mathematically guarantees that:
  * 90° and 180° rotations do not cause visual or connectivity offset drift.
  * Horizontal and vertical reflections remain perfectly centered on their origin axes without requiring translation compensations.

---

### 2. Standard Viewport Boundaries

To accommodate different classes of physical and logical components, the library defines standardized viewport aspect ratios and viewbox limits:

* **Passive Viewport Standard**:
  * Default aspect ratio: $50 \times 30$ pixels.
  * Local viewBox representation: `viewBox="-25 -15 50 30"`.
  * Applied to two-terminal symmetrical passives (resistors, non-polar capacitors, etc.).
* **Integrated Circuit & Gate Viewport Standard**:
  * Default aspect ratio: $50 \times 50$ pixels.
  * Local viewBox representation: `viewBox="-25 -25 50 50"`.
  * Applied to multi-terminal logic blocks, op-amps, and standard semiconductor chips.
* **Complex Controller Standard**:
  * Scaled aspect ratio: $120 \times 160$ pixels (or custom grid-aligned dimensions).
  * Centered about the local origin $(0, 0)$ with matching symetrical coordinate bounds.

---

### 3. Grid Alignment & Pin Terminal Standards

To ensure connection leads align perfectly with schematic wiring buses without sub-pixel snapping artifacts, all components must adhere to a strict coordinate grid:

* **Major Alignment Grid**: Pin connection targets, bounding boxes, and terminals must snap exactly to a **10-pixel major grid**.
* **Minor Alignment Grid**: Sub-features, chassis outlines, and decorative internal geometry can snap to a **5-pixel minor grid** if finer resolution is required.
* **Lead Terminal Clamping**: Every connection lead (pin) must terminate precisely on an integer multiple of 10 pixels relative to the origin. For example, pin terminals on a standard 50px wide passive component must be positioned exactly at $x = -20$ and $x = 20$ (with $y = 0$).

---

### 4. Interactive Decorative Overlays

Component asset definitions (such as `component.svg`) must contain only the raw structural schematics and static color cues. All dynamic/interactive states must be managed by the rendering engine programmatically:

* **Interactive Hitboxes**: Hitbox overlays for clicking and dragging must be calculated programmatically from the component's bounding box and pin locations, keeping the static asset files extremely clean.
* **Selection Highlighting**: Selection borders, glow shadows, and bounding rectangles are rendered dynamically using runtime CSS filters and stroke decorators.
* **Pin Visual Connection Indicators**: The rendering engine generates connection glow cues and contact status indicators automatically at the declared pin coordinates.

---

### 5. Architectural Implementation Process

The geometric specifications outlined in this document are strictly advisory for the drawing phase. 
* Future components will be drawn manually to match these precise grid-snapped coordinate files.
* Validation scripts will automatically audit the `pins.json` coordinates and visual viewBox properties against these exact standards to prevent non-conforming offsets or misalignments.
