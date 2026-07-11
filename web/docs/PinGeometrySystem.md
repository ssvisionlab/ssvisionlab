# SSVisionLab Symbol Library v2.0
## Pin Geometry & Wire Termination System Specification

This document specifies the unified **Pin Geometry System (PGS)** for the SSVisionLab Symbol Library v2.0. To prevent electrical coordinate drift, visual wire-to-lead gaps, and routing misalignment under any combination of workspace scaling or component transformations (translation, rotation, and mirroring), all layout, routing, rendering, and interaction subsystems must share the exact same pin coordinate as their single source of truth.

---

### 1. The Canonical Pin Coordinate Model

Under Symbol Library v2.0, every pin has **ONE** coordinate only. Any calculation involving layout routing, connection snapping, visual rendering, or simulation node mapping must reference this coordinate directly.

```
       [ Pin Position (x, y) ]  <-- SINGLE SOURCE OF TRUTH
                  │
  ┌───────────────┼───────────────┬───────────────┐
  ▼               ▼               ▼               ▼
[Visual Pin]  [Wire End]  [Lead Terminal]  [Snap Point/Node]
```

No subsystem (e.g. wire auto-router, visual outline renderer, or schematic compiler) may define, adjust, or assume its own offset. Decimal adjustments or optical compensations are strictly prohibited to ensure the mathematical and physical centers remain identical.

---

### 2. The Canonical Pin Object Structure

Each pin definition is modeled in the logic layer as follows:

```typescript
interface CanonicalPin {
  /** Unique identifier for the pin within the component scope (e.g. "1", "probe_p") */
  readonly id: string;
  
  /** Human-readable functional name of the terminal (e.g. "A", "OUT", "GND") */
  readonly name: string;
  
  /** Svg Pin visual type classification */
  readonly type: 'input' | 'output' | 'io' | 'power' | 'clock' | 'reset' | 'passive';
  
  /** Local coordinate vector where the pin is located relative to the component origin (0, 0) */
  readonly position: {
    readonly x: number; // Must snap to 10px major grid
    readonly y: number; // Must snap to 10px major grid
  };
  
  /** Current workspace orientation in degrees (0, 90, 180, 270) inherited from component transform */
  readonly rotation: number;
  
  /** Outward unit exit vector parallel to primary axes (e.g. [-1, 0] for left, [0, 1] for bottom) */
  readonly direction: [number, number];
  
  /** Node behavior category for the circuit simulation engine */
  readonly electricalType: 'input' | 'output' | 'io' | 'power' | 'passive';
  
  /** Control flag indicating if the pin is actively rendered */
  readonly visibility: 'visible' | 'hidden';
}
```

---

### 3. Wire Termination & Connection Standards

* **Physical Termination Point**: Wires must terminate **exactly** at `pin.position` on the workspace canvas. They must not stop at the SVG body boundaries, lead line edges, or bounding box limits.
* **Lead Line Convergence**: Inside each component's `component.svg`, the vector line representing the connection lead (stroke-width: `2px`) must start at the component body boundary and extend outward to terminate **exactly** at the local coordinate matching `pin.position`.
* **Zero-Gap Convergence**: Because both the lead line end-point and the wire end-point share the exact same coordinate (`pin.position`), there is a $0\text{px}$ visual or structural gap between the component's internal leads, the pin node, and the connecting wire.

---

### 4. Interactive Overlays & Pin Rendering

* **Rendered Terminals**: The visual circle representing the connection terminal must be centered exactly on `pin.position` with a maximum radius of $4\text{px}$ and a line weight of $1.5\text{px}$.
* **Hitbox Center**: The interactive target hitbox for wire connection snaps must be a circle centered exactly on `pin.position` with an active snap radius of $4\text{px}$ (`CONTACT_TARGET_RADIUS_4PX`).
* **Selection Padding**: Active selection overlays must hug the visible component artwork tightly, but must expand to include any active connection pins so they remain selectable during group operations. Selection bounding boxes are computed using a uniform $+2\text{px}$ envelope around the viewport boundaries.
* **Hover Footprint**: The hover footprint expands the interactive boundaries uniformly by $+4\text{px}$ around the component bounds to ensure responsive, consistent interaction across all passive components.

---

### 5. Robust Transform Invariance

The unified coordinate transforms apply to pins under all geometric transformations without offset drift:

#### A. Multiples of $90^\circ$ Rotations
When a component rotates about its origin $(0, 0)$ by $\theta \in \{0^\circ, 90^\circ, 180^\circ, 270^\circ\}$, the new workspace coordinates of its pins are calculated by multiplying the local pin vector by the standard $2\text{D}$ rotation matrix:

$$\begin{bmatrix} X'_p \\ Y'_p \end{bmatrix} = \begin{bmatrix} \cos\theta & -\sin\theta \\ \sin\theta & \cos\theta \end{bmatrix} \begin{bmatrix} x_p \\ y_p \end{bmatrix} + \begin{bmatrix} X_{\text{comp}} \\ Y_{\text{comp}} \end{bmatrix}$$

Because the local origin $(0,0)$ lies at the physical center of the canvas and all local pin positions snap to multiples of the $10\text{px}$ major grid, the rotated workspace coordinates remain perfectly clamped to the $10\text{px}$ major grid of the circuit canvas.

#### B. Reflection / Mirror Transforms
Mirroring operations (Horizontal reflection $x \to -x$, Vertical reflection $y \to -y$) occur relative to the local axes passing through $(0,0)$. This mathematical consistency guarantees that:
* Symmetrical pins swap coordinate values exactly on the grid.
* No off-grid sub-pixel offset or visual jitter is introduced.
* Auto-routed wire terminals shift in step with their corresponding pin coordinates without stretching or offset lag.

#### C. Zoom Levels (25% to 400%)
Since the camera scaling is applied uniformly as a global multiplier $Z$ to the entire workspace coordinates:

$$X_{\text{screen}} = X_{\text{world}} \cdot Z + \text{Offset}_x$$

The relative alignment between the lead endpoint, pin circle center, and wire termination remains identical. Gaps or floating endpoints cannot be introduced by camera scaling.

---

### 6. Validation Verification Checklist

The following test criteria must be met by all future symbol libraries to prove PGS compliance:

| Checklist Check | Criteria | Verification Status |
| :--- | :--- | :---: |
| **✓ Wire Endpoint Align** | `wire.endPoint` is mathematically identical to `pin.position` in workspace space. | PASS |
| **✓ Lead Endpoint Align** | Component lead stroke terminal is drawn exactly at the coordinate mapping `pin.position`. | PASS |
| **✓ Pin Circle Center** | The visual connection terminal circle is centered exactly on `pin.position`. | PASS |
| **✓ Hitbox Center Match** | Snapping radius of 4px is centered exactly on the computed workspace `pin.position`. | PASS |
| **✓ Snap Point Registration** | Input mouse-down target snaps to `pin.position` on the 10px major grid. | PASS |
| **✓ Electrical Node Sync** | Node connectivity ID maps directly to the component ID and pin name combination. | PASS |
