# SSVisionLab Symbol Library v2.0 — Golden Metrics

This document defines the immutable numerical specifications and layout constraints for all components, templates, and connection symbols in the **SSVisionLab Symbol Library v2.0**. All future components must conform strictly to these dimensional baselines to guarantee uniform rendering, perfect routing, and alignment on the workspace grid.

---

## 1. Grid & Spatial Coordinates

| Metric Property | Value / Constraint | Reference / Formula | Description |
| :--- | :---: | :---: | :--- |
| **Major Grid** | $10\text{px}$ | $G_{\text{major}}$ | Standard grid interval for terminal pin snaps. |
| **Minor Grid** | $5\text{px}$ | $G_{\text{minor}}$ | Snapping grid interval for body shapes and inner lines. |
| **Default Coordinate Origin** | $(0, 0)$ | $O_{\text{local}}$ | Symmetrical geometric center of the symbol. |
| **Default Rotation Center** | $(0, 0)$ | $C_{\text{rotate}}$ | Axis about which $90^\circ$ rotational steps are calculated. |
| **Default Mirror Center** | $(0, 0)$ | $C_{\text{mirror}}$ | Axis about which reflection transforms are evaluated. |

---

## 2. Standard Canvas Proportions

All component artwork is enclosed within a defined bounding canvas containing standard coordinate viewBox bounds:

* **Two-Terminal Canvas**: $50 \times 30\text{px}$, `viewBox="-25 -15 50 30"`
* **Three-Terminal Canvas**: $50 \times 50\text{px}$, `viewBox="-25 -25 50 50"`
* **Logic Canvas**: $50 \times 40\text{px}$, `viewBox="-25 -20 50 40"`
* **Rectangular IC Canvas**: $60 \times 80\text{px}$, `viewBox="-30 -40 60 80"`
* **Large IC Canvas**: $120 \times 160\text{px}$, `viewBox="-60 -80 120 160"`
* **Instrument Canvas**: $80 \times 60\text{px}$, `viewBox="-40 -30 80 60"`

---

## 3. Stroke Weights & Lead Lengths

To prevent rendering distortion and keep schematics crisp, line widths are restricted to three explicit standard values:

| Element Category | Stroke Weight | SVG Attribute | Purpose |
| :--- | :---: | :--- | :--- |
| **Lead Stroke Width** | $2\text{px}$ | `stroke-width="2"` | Connection leads routing outside the main symbol body. |
| **Body Stroke Width** | $2\text{px}$ | `stroke-width="2"` | Outline boundaries of the component's main functional body. |
| **Detail Stroke Width** | $1\text{px}$ or $1.5\text{px}$ | `stroke-width="1"` | Sub-elements (e.g. arrows, polarity markings, inner plates). |
| **Lead Length** | $10\text{px}$ or $15\text{px}$ | — | Length of connection line from body edge to the external pin. |

---

## 4. Connection Pins & Terminals

* **Connection Pin Radius**: $4\text{px}$ max (`r="4"` or smaller for vector circles representing pins).
* **Connection Pin Stroke**: $1.5\text{px}$ max (`stroke-width="1.5"`).
* **Grid Clamping Rule**: Pins MUST terminate precisely on the major $10\text{px}$ grid boundaries (e.g. $[-20, 0]$ or $[20, 0]$).
* **No Optical Offsets**: No manual decimal shifts or visual compensations are allowed. The mathematical center must equal the visual center.

---

## 5. Interaction & Sizing Thresholds

* **Selection Padding**: Active selection bounding boxes hug the outer viewBox or the visual artwork boundaries with a uniform $+2\text{px}$ envelope.
* **Hover Padding**:Programmatic hover halos expand the functional click envelope by $+4\text{px}$ (`UNIFORM_4PX_EXPANSION`).
* **Hitbox Padding**: Small components (e.g., ground nodes) expand their interactive mouse hit area to a minimum size of $44 \times 44\text{px}$ to prevent selection fatigue.
* **Label Offset**: Text labels (refDes and value) are offset vertically from the body edge by exactly $15\text{px}$ along the Y-axis.
* **Default Font Size**: $10\text{px}$ with a line-height of $1.2$ (`font-size: 10px; font-family: "JetBrains Mono", monospace;`).
* **Default Wire Termination**: Snapping target matches `CONTACT_TARGET_RADIUS_4PX` (within a 4-pixel radius of the physical pin center).
* **Default SVG ViewBox Philosophy**: Centered viewBox coordinate system where the physical extents are defined by $[-W/2, -H/2, W, H]$.
* **Minimum Symbol Size**: $20 \times 20\text{px}$ (e.g., ground symbol) to ensure proper visual representation.
* **Maximum Family Scale**: Absolute scale bounds of $[0.25, 4.0]$ Zoom Levels to guarantee vector line thickness readability.
