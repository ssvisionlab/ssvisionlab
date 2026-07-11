# Golden Template System Specification

## 1. Why Templates Exist

The SSVisionLab Symbol Library v2.0 scales to support hundreds of components across diverse electronic categories. In legacy systems, each component definition was authored independently, leading to divergent coordinate scales, inconsistent padding, overlapping visual lines, and pin-offset drift. 

The **Golden Template System** solves this by establishing a strict architectural contract. Templates provide standardized schemas, rigid layout bounds, pre-calculated pin grids, and unified transform matrices. All specific symbols are classified under a unified template, inheriting structural constraints while remaining decoupled from their specific visual representation (the artwork).

This division of concerns ensures:
* **Guaranteed Interoperability**: Every component's connection pins terminate precisely on standard grid vertices, allowing wires to snap perfectly without complex interpolation.
* **Unified Visual Language**: All elements present a cohesive stroke weight, sizing ratio, hover footprint, and visual density.
* **Scale and Maintenance**: Bug fixes or refinements applied to a template (such as adjusting selection padding or hover hitboxes) instantly cascade to hundreds of child symbols.

---

## 2. Family Inheritance Philosophy

Components are not treated as independent design files. Instead, they exist within an **Object-Oriented Schematic Hierarchy**. Every device or gate is a specialized instance of a parent **Family Template**:

```
                 [ Base Template ]
                         │
        ┌────────────────┴────────────────┐
        ▼                                 ▼
[ Two-Terminal ]                  [ Logic Gate ]
   (Family A)                        (Family C)
        │                                 │
  ┌─────┴─────┐                     ┌─────┴─────┐
  ▼           ▼                     ▼           ▼
Resistor  Capacitor              AND Gate    OR Gate
```

The parent template dictates the **rules of space and connection** (bounds, grid-snaps, contact coordinates, click bounds). The child component provides only the **distinguishing visual brand** (the custom inline path representing a zig-zag resistor coil, a parallel-plate capacitor gap, or a curved logic-gate body).

---

## 3. Symbol Consistency Philosophy

To achieve professional-grade CAD visualization, every symbol must present an absolute standard of quality across multiple dimensions:

| Dimension | Standard Requirement |
| :--- | :--- |
| **Grid Snap** | Pin connections must fall on the $10\text{px}$ major grid. Body margins must conform to the $5\text{px}$ minor grid. |
| **Line Weight** | All structural paths utilize a uniform $2\text{px}$ stroke width. Outer envelopes use $2\text{px}$, inner details use $1\text{px}$ or $1.5\text{px}$. |
| **Borders** | Elements never touch the boundary of their viewBox; a mandatory safety margin of $5\text{px}$ must exist on all outer boundaries. |
| **Typography** | Font faces are mapped dynamically via CSS styles, maintaining unified sizing and weights across labels and pin numbers. |

---

## 4. Mandatory Template Inheritance

Every single component loaded into the SSVisionLab registry **MUST** inherit from exactly one template. A component definition is rejected by the dynamic loader if it attempts to:
1. Define custom terminal pins that violate parent terminal positions.
2. Override the standard family aspect ratio.
3. Reposition the local origin $(0,0)$ away from the center of mass.

By enforcing inheritance at the loader level, the application ensures that the schematic canvas can render any arbitrary selection of old and new devices with zero layout disruption.

---

## 5. Absolute Prohibition of Geometry Duplication

Copy-pasting geometric layouts, hardcoded coordinate matrices, and manual hit-detection rectangles is strictly forbidden:
* **No Redundant Pin Files**: Pin offset structures belong strictly to the template config. A resistor definition file does not specify the coordinate coordinates of its pins; it simply requests the `two_terminal` template.
* **No Inline Click Outlines**: Static SVGs must not contain invisible touch regions, collision boxes, or custom highlight strokes. Doing so duplicates code and breaks visual unity during scale transforms.
* **Single-Source Math**: If the physical spacing of a family changes, it is updated in a single template file, instantly propagating to every inheritor.
