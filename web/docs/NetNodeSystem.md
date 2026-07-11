# SSVisionLab Symbol Library v2.0
## Net Node Attachment & Persistent Wire Connection Specification

This document details the architecture and implementation of the **Net Node System (NNS)** in SSVisionLab Symbol Library v2.0. By replacing coordinate-based static wiring with reference-based logical connections, the system guarantees that wires remain permanently attached to their respective terminals during component translation, rotation, and mirror transformations.

---

### 1. The Persistent Node Model

To avoid visual and structural drift when dragging or modifying circuit components, the CAD editor separates the electrical node layer from the physical rendering canvas. Wires do not store arbitrary coordinate arrays (`{ x, y }`) for their terminal connection endpoints. Instead, they reference the canonical logical endpoints:

```
        [ Wire Object (Id) ]
         ├── from: componentId_A (Pin: pinName_A)
         └── to:   componentId_B (Pin: pinName_B)
```

During any action:
* **No Coordinate Caching**: Endpoints are never serialized or updated as raw workspace pixel coordinates.
* **Ref-Based Translation**: The wire endpoints are bound to the component and pin identifiers, establishing a permanent, drift-free logical constraint.

---

### 2. The Canonical Wire Data Model

Every wire in the system is defined by the `Wire` interface, which maps component connections to their target logical endpoints.

```typescript
export interface Wire {
  /** Unique ID for the connection wire segment */
  id: string;

  /** Source component unique identifier */
  from: string;

  /** Source pin identifier or pin name */
  fromPin: string;

  /** Destination component unique identifier */
  to: string;

  /** Destination pin identifier or pin name */
  toPin: string;

  /** Hex color value representing the electrical net state or selection status */
  color: string;

  /** Start component mapping reference (M4.1 compliance) */
  startComponentId: string;

  /** Start pin mapping reference (M4.1 compliance) */
  startPin: string;

  /** End component mapping reference (M4.1 compliance) */
  endComponentId: string;

  /** End pin mapping reference (M4.1 compliance) */
  endPin: string;

  /** Optional bend points for orthogonal auto-routing path segments */
  bendPoints?: Array<{ x: number; y: number }>;
}
```

---

### 3. Dynamic Rendering & Workspace Resolution

At render time, the coordinate positions for drawing wire vectors are resolved dynamically. The layout engine queries the real-time position of the pin:

$$\text{Position}_A = \text{getPinAbsolutePosition}(\text{workspace}, \text{wire.from}, \text{wire.fromPin})$$

$$\text{Position}_B = \text{getPinAbsolutePosition}(\text{workspace}, \text{wire.to}, \text{wire.toPin})$$

Because these absolute coordinates are recalculated on every render frame:
1. **Movement**: Dragging a component translates its center point. The `getPinAbsolutePosition` resolver automatically propagates this translation to any connected wire segment, causing wires to seamlessly stretch and follow.
2. **Rotation**: Component rotation (increments of $90^\circ$) updates the internal rotation state. The transformation matrix computes the rotated workspace vector instantly, keeping the wire's terminals locked to the physical pins.
3. **Mirroring**: When a component is mirrored along either the X or Y axis, the transformation matrix accounts for the sign inversion, ensuring wire endpoints remain connected with zero sub-pixel drift.

---

### 4. Interactive Snapping & Selection

* **Snapping to Pin Nodes**: When a user selects the Wire tool and begins routing, the cursor's current position is processed. When the cursor enters the snapping threshold of an active terminal (radius defined by `CONTACT_TARGET_RADIUS_4PX`), the engine highlights the target pin.
* **Reference Insertion**: Upon clicking to complete the connection, the wire creation state machine saves the component and pin reference IDs, rather than caching the mouse position coordinates.
* **Disconnections and Deletions**: When a component is deleted, the `NetManager` and `ConnectivityEngine` automatically cascade the deletion to any wire containing a reference to the deleted `componentId`. The associated wire segments are garbage-collected to prevent orphan wires.

---

### 5. Simulation Connectivity Engine

The persistent electrical network is managed by the `NetManager` and `ConnectivityEngine` using a graph database structure:

```
                  ┌──────────────────────┐
                  │      NetManager      │
                  └──────────┬───────────┘
                             ▼
              ┌─────────────────────────────┐
              │  Electrical Net (NetNode)   │
              └──────────────┬──────────────┘
                             ▼
     ┌───────────────────────────────────────────────┐
     │  Connected Wires, Driven States, Pin Net Map  │
     └───────────────────────────────────────────────┘
```

* **Pin Net Mapping**: Each physical pin is mapped to a system-wide logical net. The net key is derived directly from the component and pin combination: `${compId}_${pinName.toUpperCase()}`.
* **Graph Compilation**: The solver traverses the graph, mapping individual component terminals to shared node IDs (`nodeId`).
* **State Propagation**: Driven digital states or analog potential updates are propagated across the logical nets. Any wire referencing pins mapped to a given net inherits the color corresponding to that net's real-time state, creating an immersive visual schematic.

---

### 6. Interactive Verification Checklist

The following interactive actions prove the functional compliance of the Net Node System:

| Verification Action | Expected Behavior | Compliance |
| :--- | :--- | :---: |
| **Component Movement** | Dragging a resistor or capacitor shifts its coordinates. The wire segments follow without visual delay or detachments. | PASS |
| **Component Rotation** | Rotating a component by $90^\circ$, $180^\circ$, or $270^\circ$ maintains perfect alignment between pin and wire terminals. | PASS |
| **Component Mirroring** | Mirroring along X or Y preserves the logical and visual wire attachment. | PASS |
| **Interactive Snapping** | Wires completed via clicking a terminal snap and register exactly on the logical pin. | PASS |
| **Logical Net Color Sync** | Wires connected to active high-impedance, high, or low lines update colors based on the net status. | PASS |
| **Cascade Deletion** | Deleting a component removes all attached wires, avoiding stale canvas artifacts. | PASS |
