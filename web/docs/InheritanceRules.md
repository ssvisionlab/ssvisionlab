# Inheritance Rules

To maintain absolute structural integrity across the SSVisionLab Symbol Library v2.0, all component definitions must comply with the strict **Inheritance Rules** detailed in this document. Violations of these rules will trigger compile-time and runtime loader errors, blocking component registration.

---

## 1. Single Family Constraint

* **Rule**: Every component must belong to exactly **ONE** designated family.
* **Constraint**: Multi-class categorization is forbidden. A device cannot declare itself as both a `passive` and an `analog` block. If a device exhibits traits of multiple families (such as a multi-channel logic gate with a built-in power rail regulator), it must be classified under the parent package family (e.g., `rectangular_ic`).

---

## 2. Direct Template Inheritance

* **Rule**: Every component must explicitly inherit from **ONE** base template.
* **Enforcement**: This is declared in the component's `manifest.json` via the `"template"` property:
  ```json
  {
    "name": "E12 Resistor",
    "template": "two_terminal",
    "category": "passives"
  }
  ```
* **Inherited Attributes**: The child component automatically inherits and registers:
  * ViewBox bounds and aspect ratio.
  * Standard pin terminals and coordinates.
  * Active collision hitboxes and selection envelopes.

---

## 3. Visual Separation of Concerns

A component is permitted to define and bundle **ONLY** custom aesthetic artwork:
* **Allowed Additions**:
  * Visual vector paths (such as Zig-zags, coils, arcs, semiconductor junctions).
  * Decorative interior labels (e.g., drawing the internal `&` symbol for an AND gate, or a `+` symbol on a polarized capacitor plate).
  * Color styling properties (stroke and fill styles matching standard workspace color themes).

---

## 4. Forbidden Overrides

A component is strictly prohibited from redefining or overriding core architectural systems. The following properties belong exclusively to the parent template:

### A. Coordinate System
* **Forbidden**: Modifying the local viewBox origin or custom shifting coordinates away from $(0, 0)$.
* **Forbidden**: Defining custom transformation scale factors inside the symbol's root SVG element.

### B. Pin Philosophy
* **Forbidden**: Altering standard pin terminal coordinates. For example, a Resistor cannot move its connection terminals to $y = -5$ or $x = 18$.
* **Forbidden**: Redefining pin direction vectors (wires must always exit along the standard template-specified vectors).

### C. Interactive Behaviors
* **Forbidden**: Declaring custom highlight overlays, selection rings, or cursor hover states.
* **Forbidden**: Adding custom mouse interactions, dragging calculations, or hit-detection boundaries within the child's files.

### D. Transform Operations
* **Forbidden**: Creating custom rotation centers or axis offsets. Rotation must always pivot around $(0,0)$.

---

## 5. Architectural Enforcement Matrix

| Feature | Defined by Template | Defined by Component | Allowed Overrides |
| :--- | :---: | :---: | :---: |
| **Grid Snap** | Yes | No | None |
| **ViewBox Bounds** | Yes | No | None |
| **Pin Terminals** | Yes | No | None |
| **Visual Artwork** | No | Yes | Full customization |
| **Internal Styling**| Yes | Yes | Custom visual indicators |
| **Selection / Hover**| Yes | No | None |
| **Hitbox Area** | Yes | No | None |
| **Simulation Logic**| Yes | Yes | Values, parameters |
