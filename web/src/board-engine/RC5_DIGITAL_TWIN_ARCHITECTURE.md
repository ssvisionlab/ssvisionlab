# RC-5 Digital Twin Architecture

This document describes the strategy and implementation for the interactive FPGA board digital twin.

## 1. Objective
Transform the static FPGA board SVG representation into a fully interactive digital twin where header pins become routing nodes for a virtual electronics simulation.

## 2. Core Separation of Concerns
The engine strictly separates rendering, component logic, connectivity, and FPGA simulation.
*   **Rendering (`DigitalTwinStudio.tsx`, Canvas overlay)**: Strictly responsible for drawing visuals on the screen. It consumes State models but does not mutate logic.
*   **Board Definition (`BoardRegistry`)**: JSON models detailing physical attributes, pin coordinates, and SVG overlays for arbitrary hardware platforms (Basys3, Uno, ESP32).
*   **Electrical Connectivity (`WireManager`, `Net`)**: Tracks paths and orthogonal nodes. A `Net` is a pure data structure that binds multiple `BoardPin` or `ComponentPin` objects together.
*   **Component Logic (`ComponentManager`)**: Independent plugin-style blocks (LEDs, relays, screens) that hook into the Net engine via `ComponentPin`.
*   **Simulation Link (`useSimulationStore`)**: Bridges the raw RTL simulation I/O onto the board's logical `BoardPin` states.

## 3. Data Models

### BoardPin
Represents an interactive header on the physical PCB.
```typescript
interface BoardPin {
  id: string;             // Unique identifier, e.g. "basys3_V17"
  label: string;          // Human-readable, e.g. "SW0"
  x: number;              // Physical coordinate over the SVG
  y: number;              // Physical coordinate over the SVG
  type: 'IO' | 'POWER' | 'GND' | 'CLOCK' | 'NC';
  voltage: number;        // Power domain (e.g. 3.3, 5.0)
  direction: 'IN' | 'OUT' | 'INOUT' | 'NONE';
  connectedNetId: string | null;
  simulationValue: number | null; 
  metadata: Record<string, any>;
}
```

### ComponentPin
Represents an attachment point on external peripherals (breadboard components).
```typescript
interface ComponentPin {
  id: string;
  label: string;
  direction: 'IN' | 'OUT' | 'INOUT';
  voltage: number;
  signal: number | null;
  connectionAnchor: { x: number, y: number };
}
```

### Net
Represents the wire connecting multiple pins. Replaces the direct A-to-B logic with a multi-drop bus model.
```typescript
interface Net {
  id: string;
  sourceId: string | null;
  destinationIds: string[];
  voltage: number;
  logicState: 0 | 1 | 'Z' | 'U';
  color: string;
  wireSegments: Array<{ start: Point, end: Point }>;
}
```

## 4. Wiring and Interaction Strategy
1.  **Anchors**: The renderer parses the `BoardPin` models and overlays an invisible, magnetic SVG `<circle>` over the corresponding `x/y` coordinates.
2.  **Wire Drawing**: Hovering over an anchor triggers a visual glow. Clicking and dragging initiates a `WireManager` routing session.
3.  **Orthogonal Rerouting**: Wires are strictly rendered in Manhattan geometry (90-degree bends).
4.  **Canvas Performance**: To preserve 60fps rendering during high-speed RTL simulation, the wires, anchors, and glows are rendered on an HTML5 `<canvas>` layered directly over the static SVG, separating the heavy SVG DOM from the dynamic interaction layer.

## 5. Extension Strategy
To add a new board (e.g., Raspberry Pi Pico):
1.  Supply a flat SVG graphic for the board.
2.  Create a JSON board definition mapping the header pin physical coordinates to logical IDs.
3.  Register the JSON file in `BoardRegistry`.
The `DigitalTwinStudio` renderer will automatically mount the anchors and wire routing engine on top of the new SVG without requiring any code changes.
