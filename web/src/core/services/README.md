# Core Services Subsystem

The **Core Services Subsystem** forms the backbone of the platform's execution, layout, and rendering engines. It is responsible for multi-package asset resolution, canvas coordinate snapping, microsecond-accurate task scheduling, and vectorized rendering pipelines.

## Directory Structure

```
src/core/services/
  ├── AssetLoader.ts      # Lazy-loads, parses, and caches external SVG templates
  ├── AssetManifest.ts    # Central registry listing all available component assets
  ├── AssetTypes.ts       # Type definitions for package specifications and pins
  ├── GridEngine.ts       # Coordinate conversion, snap-to-grid, and zoom metrics
  ├── Scheduler.ts        # Dynamic simulation task scheduling and frame loops
  └── render/             # Unified canvas rendering pipeline
```

## Core Service Pillars

### 1. GridEngine
Decouples absolute layout pixels from virtual coordinate units used in logic boards and PCBs.
- **Bi-directional Mapping**: Seamlessly converts `(pixelX, pixelY)` to `(gridX, gridY)` and back.
- **Snapping**: Snaps cursor and wire vertices to standard layout coordinates to guarantee alignment.

### 2. Scheduler
A microsecond-accurate simulation queue.
- **Task Prioritization**: Prioritizes latency-sensitive hardware simulation cycles (e.g., clocks, microcontrollers) ahead of visual trace rendering.
- **Dynamic Throttle**: Throttles task execution when background canvas tabs lose focus, conserving CPU cycles.

### 3. Render Pipeline (render/)
Highly optimized vector rendering subsystem using custom double-buffer layers.
- **ComponentRenderer**: Handles custom interactive boundary boxes, rotation transforms, and status highlights.
- **SVGRenderer & SVGParser**: Parses raw external component package vectors, injecting live dynamically calculated state fills (e.g., LED color, 7-Segment display states).
