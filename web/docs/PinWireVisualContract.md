# SSVisionLab Symbol Library v2.0
## Pin Anchor Rendering & Wire Router Alignment Visual Contract

This document specifies the visual and rendering standards for the interaction layer between pins and wires in the SSVisionLab Symbol Library v2.0. By decoupling rendering from individual component SVG definitions and centralizing rendering rules in the CAD engine, we guarantee zero visual deviation, no floating terminals, and seamless continuous routing.

---

### 1. Pin Rendering Ownership

Under Symbol Library v2.0, individual component SVGs are strictly forbidden from drawing dynamic interaction anchors or contact circles themselves.

* **Separation of Concerns**:
  * **Component SVG**: Responsible *only* for the static symbol artwork (chassis, poles, static labels, internal diodes/junctions).
  * **CAD Renderer Engine**: Holds exclusive ownership of rendering the interactive pins, selected highlight indicators, and snap hotspots.
* **Rendering Hierarchy (Z-Order)**:
  * To ensure wires and pins merge seamlessly, the canvas must stack visual layers in this exact bottom-to-top sequence:
    1. **Grid Layer**: Grid dots/lines.
    2. **Component Body Layer**: Static symbol SVGs (`component.svg`).
    3. **Lead Lines**: Lead stroke paths projecting from the component body to `pin.position`.
    4. **Wire Path Layer**: The rendered wire strokes. Placing wires underneath the pin anchor markers ensures the wire endpoints are beautifully capped and masked by the pin circle.
    5. **Pin Anchor Layer**: Interactive circular markers centered exactly at `pin.position`.
    6. **Selection & Hover Overlays**: High-contrast rings and dynamic highlight boxes.

```
       [ Top Layer ]   Selection & Hover Overlays
             │
             ├──►      Pin Anchor Circle (centered on pin.position)
             │
             ├──►      Wire Connection Path (terminates exactly at pin.position)
             │
             └──►      Component Body & Leads (ends exactly at pin.position)
```

---

### 2. Wire Endpoint Rules

A wire path must always terminate **precisely** at the mathematical center of the target pins. No manual offsets, tolerances, or sub-pixel compensations are allowed:

$$\text{Endpoint}_{\text{Wire}} = \text{Coordinate}_{\text{Pin}}$$

* **No Gaps**: Wires must never stop at the boundaries of the component's SVG bounding box or viewport.
* **No Floats**: No segment of the wire may float beside a lead line. The lead line and wire endpoint must converge seamlessly at the exact same pixel-aligned coordinate in the workspace.

---

### 3. Snapping Behavior

Interactive wire routing relies on a strict snap-to-pin mechanism to ensure logical connectivity matches visual execution.

* **Snap Target Calculation**: When the user's cursor is within the snapping distance (defined by `CONTACT_TARGET_RADIUS_4PX` at $1\text{x}$ zoom), the endpoint must instantly clamp to the pin's absolute coordinates:
  
$$\vec{P}_{\text{cursor}} \to \vec{P}_{\text{pin}}$$

* **Origin Resolution**: When dragging a new wire segment, if the drag begins near a pin, the origin of the path is resolved immediately to that pin's center point. The mouse drag coordinates are ignored for the initial endpoint calculation to prevent off-center alignment.
* **Locked Connection State**: Once snapped and clicked, the wire structure stores the reference:
  
```json
{
  "from": "componentId",
  "fromPin": "pinName",
  "to": "targetComponentId",
  "toPin": "targetPinName"
}
```

---

### 4. Routing Alignment Rules

Orthogonal auto-routing paths must align perfectly with the axes of the connection pins.

* **Axis-Aligned Starts/Ends**: The first and last segments of any connection wire must originate directly from the pin along its predefined outward direction vector (e.g. $[1, 0]$ or $[0, -1]$).
* **Orthogonal Snap-to-Grid**: The bends of a wire segment must occur exclusively at multiples of the grid spacing ($10\text{px}$) to preserve the clean geometric rhythm of the schematic diagram.
* **No Diagonal Creep**: No wire segment is allowed to traverse diagonally across a pin boundary, preventing visual clutter and ensuring a highly professional aesthetic.

---

### 5. Interactive Verification Checklist

The visual pipeline guarantees compliance across all interactions:

| Verification Test | Expected Output | Compliance |
| :--- | :--- | :---: |
| **Resistor Placement** | Grid alignment clamps pins exactly to the 10px major grid. | PASS |
| **Wire Origination** | The wire path starts precisely at the center of the pin circle. | PASS |
| **Capacitor Attachment** | Multi-component routing produces a single continuous, gap-free line. | PASS |
| **Dynamic Drag Tracker** | Moving either connected component keeps the wire endpoint locked to the pin circle during motion. | PASS |
| **Rotation Invariance** | Rotating components to $90^\circ$, $180^\circ$, or $270^\circ$ shows perfectly continuous lead-to-wire transitions. | PASS |
