# Validation Framework Specification (v2.0)

This document specifies the validation architecture and checklist designed to audit future symbol submissions before they are merged into the SSVisionLab Symbol Library v2.0. Every component package must satisfy $100\%$ of these requirements to pass registration.

---

## 1. Geometric Validation Rules

To prevent rendering offset drift and viewport misalignment, the component layout must meet the following spatial criteria:

| Parameter | Validation Check | Action on Violation |
| :--- | :--- | :--- |
| **Origin Centering** | The visual body bounds must be balanced symmetrically about $(0,0)$. | Error: Reject registration. |
| **Grid Snap** | Body outer outlines must snap to the $5\text{px}$ minor grid. | Warning: Output line-alignment report. |
| **Safety Margin** | No vector point or path boundary can lie closer than $5\text{px}$ from the viewBox boundaries. | Error: Reject registration. |
| **Stroke Uniformity** | Primary vector lines must be exactly $2\text{px}$ (`stroke-width="2"`). Inner details must be $1\text{px}$ or $1.5\text{px}$. | Warning: Auto-normalizer corrects line weight. |

---

## 2. Pin Placement Validation Rules

Pins provide the mathematical connection coordinates for wires. The validation rules are:

1. **Grid Clamping**: All pin coordinates $(x_p, y_p)$ defined in the template must be exact multiples of $10\text{px}$ relative to $(0,0)$.
2. **Contact Alignment**: The local SVG connection leads must terminate exactly at the declared pin coordinate.
3. **Exit Normal Vector**: Pin exit normal vectors must be unit length, parallel to the primary axes, and point outward from the body:
   * Left-facing pin: $[-1, 0]$
   * Right-facing pin: $[1, 0]$
   * Top-facing pin: $[0, -1]$
   * Bottom-facing pin: $[0, 1]$

---

## 3. SVG Validity and Cleanliness Rules

Static visual vector assets (`component.svg`, `icon.svg`) must be pristine to avoid rendering conflicts:

* **No ViewBox Overrides**: The visual SVG must match the viewBox boundaries defined by its template. Custom scale factors or translated root viewBoxes are rejected.
* **No Inline Styles or CSS Variables**: Styling must be controlled via presentation attributes (`stroke`, `fill`, `stroke-width`). Color values must be left undefined or set to standard tokens to allow dynamic theme adjustment by the renderer.
* **No Embedded Metadata**: Elements like `<metadata>`, `<sodipodi>`, and inkscape-specific attributes must be cleaned out.
* **Transparent Background**: Outer boundaries must remain transparent. No background decorative colored containers are permitted.

---

## 4. Interactive State Audits

### Selection Verification
* **Check**: When selection state is active, the bounding box coordinate matches the physical layout boundaries exactly.
* **Requirement**: The selection box must incorporate text blocks dynamically without overlapping adjacent nodes on the 10px grid.

### Hover Verification
* **Check**: The hover footprint must expand uniformly by $+4\text{px}$ around the component's interactive hitbox.
* **Requirement**: There must be no sub-pixel lag or visual flicker when hovering cursor over component boundaries.

---

## 5. Geometric Transformation Audits

Components must behave predictably during transforms:

* **Rotation Symmetry**: Rotating a component by $90^\circ, 180^\circ,$ or $270^\circ$ about $(0,0)$ must result in terminal coordinates that continue to align exactly to the global 10px major grid.
* **Mirror Integrity**: Horizontal and vertical reflections must preserve contact coordinate alignments. Inverting an asymmetric symbol must correctly swap corresponding pin indices within the schematic logic layer.

---

## 6. Icon and Visual Consistency Rules

Sidebar icons represent the component in the tool selection panel:
* **Dimensions**: Icons use a standard $24 \times 24$ viewbox.
* **Stroke Weight**: Drawn utilizing a standardized $1.5\text{px}$ visual weight.
* **Symmetry**: Centered and scaled so the item occupies at least $80\%$ of the visual frame without clipping.

---

## 7. Accessibility & Color Contrast Rules

* **Text Contrast**: Any text rendered inside or adjacent to the component (pin numbers, labels, values) must exhibit a contrast ratio of at least $4.5:1$ against the background color (conforming to WCAG AA standards).
* **Line Contrast**: Active connection states must utilize high-contrast visual cues (such as glowing or high-saturation colors) distinct from inactive, unplaced components.
