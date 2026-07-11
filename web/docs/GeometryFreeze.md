# Geometry Freeze Specification

This document "freezes" the foundational geometric, canvas, and transform standards for SSVisionLab Symbol Library v2.0. By locking these conceptual specifications before drawing any visual components, we ensure mathematics, alignment, and rendering behaviors are unified across the entire application ecosystem.

---

## 1. Canvas Philosophy

The rendering coordinate system operates in an abstract **2D Vector Space** mapped to standardized SVGs. The canvas is not defined by pixels, but by relative spatial units:
* **The Infinite Grid**: The workspace layout exists on a virtual coordinate grid where distances are measured in integer steps of 10.
* **Sub-pixel Prevention**: To avoid blurry visual rendering on displays, all vectors must be defined using integer coordinates. Fractional coordinates (e.g., $x = 12.35$) are strictly forbidden for layout boundaries.
* **Padding Margin**: Every viewBox must feature a minimum boundary pad of $5\text{px}$ to prevent visual clipping of anti-aliased lines at extreme borders.

---

## 2. Origin Philosophy

* **The Symmetrical Center $(0, 0)$**: The absolute center of every component’s visual body must align exactly to local coordinates $x=0$, $y=0$.
* **Geometric Balance**: Centering the origin guarantees that rotation and mirroring transforms can be calculated using pure linear algebra without shifting the relative coordinate offsets of connection points on the parent canvas.

---

## 3. Pin Philosophy

A pin represents an electrical contact point. It is defined as a point-vector relative to the local origin:
* **Terminal Snap**: Pins must terminate exactly on coordinates that are multiples of $10\text{px}$ relative to the origin.
* **Direction Vector**: Every pin has an associated outward unit vector indicating the exit direction of wires (e.g., $[-1, 0]$ for left-facing pins, $[0, 1]$ for bottom-facing pins).
* **The Connection Target**: The active wire-snapping region is a circle of radius $4\text{px}$ centered exactly on the pin's terminal coordinate.

---

## 4. Body Philosophy

The physical chassis or symbol contour of the component:
* **Symmetry**: Symmetrical body lines must use matching mirror coordinates on either side of the origin axes.
* **Stroke Alignment**: All body lines use a standard $2\text{px}$ stroke width. Outer envelopes use `stroke-width="2"`, and interior decorative lines use `stroke-width="1"` or `stroke-width="1.5"`.
* **Fill Standards**: Transparent backgrounds are prohibited for main bodies to prevent background grid lines from cluttering the symbol. Bodies must be filled with a solid, high-contrast background (e.g., deep dark slate or solid light off-white).

---

## 5. Selection and Hover Philosophy

Interactive indicators must never be drawn inside the component's SVG:
* **Selection Outline**: The workspace rendering engine draws a thin, glowing, dashed bounding box around the component's total bounding coordinates.
* **Hover Footprint**: When a user's cursor approaches a component, the hover overlay is generated programmatically by adding a uniform $4\text{px}$ expansion envelope around the body's geometric bounds.

---

## 6. Wire Philosophy

Wires are pure mathematical lines drawn between the coordinates of connection terminals:
* **Orthogonal Routing**: Wires route along $90^\circ$ steps aligning to the 10px major grid.
* **Terminal Alignment**: Wires must attach perfectly to the pin contact target. Because pin terminals snap to the 10px grid, the wire system never requires sub-pixel alignment algorithms.

---

## 7. Hitbox Philosophy

Click targets must be large, reliable, and decoupled from the thin visual lines of the symbol:
* **Bounding Target**: The hitbox is an invisible rectangular or circular region defined by the template's aspect ratio.
* **Minimum Hit Zone**: For small components, the hitbox expands to a minimum area of $44 \times 44$ interactive units to facilitate touch and mouse selection.

---

## 8. Bounding Philosophy

* **Static Bounds**: The visual boundary box of a component is determined by its template viewport dimensions (e.g., $50 \times 30$).
* **Dynamic Bounds**: When pin labels or variable text blocks (such as value text or designators) are appended, the rendering engine dynamically extends the selection bounds to incorporate the text bounding boxes.

---

## 9. Rotation Philosophy

* **$90^\circ$ Multiples**: Component rotations are limited to $90^\circ$ steps ($0^\circ, 90^\circ, 180^\circ, 270^\circ$).
* **Origin-Centered Matrix**: Rotation calculations are performed about the local coordinate $(0,0)$. Because pins and bodies are perfectly centered, rotation never alters the absolute coordinate relationship to adjacent grid lines.

---

## 10. Mirror Philosophy

* **Horizontal / Vertical Flip**: Mirror transforms are performed by negating the coordinates across the X-axis ($y' = -y$) or Y-axis ($x' = -x$).
* **Asymmetry Handling**: For polar or multi-pin devices, the pin map indexes must invert accordingly (e.g., left and right terminals swap roles visually but maintain correct internal node associations).

---

## 11. Scaling Philosophy

To maintain schematic readability across full layouts:
* **No Arbitrary Scaling**: Scaling of individual components is prohibited. Components must be rendered at exactly $100\%$ scale ($1\text{px} = 1\text{ unit}$).
* **Workspace Zoom**: Scaling is performed globally on the entire canvas stage via CSS transforms, preserving relative aspect ratios and preventing individual element distortion.
