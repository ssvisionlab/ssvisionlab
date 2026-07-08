# SSVisionLab Component Framework Specification (v1.0)
## Document ID: SSVL-ARCH-FW-V1.0
## Category: Architecture, Rendering Engine, Layer Separation & Component Lifecycle

---

## 1. Architecture Overview

To scale SSVisionLab from a handful of static vectors to a vast, extensible library of over 500+ microcontrollers, displays, and analog/digital devices, the platform implements a modular **6-Layer Component Architecture**. 

Instead of relying on monolithic, hardcoded SVG strings and direct DOM mutations inside individual renderers, this framework decouples a component into functional concerns. Each concern is modeled as an independent, testable layer. The **Rendering Pipeline** orchestrates these layers to assemble, style, animate, and handle interactions for any component on the workspace.

```mermaid
graph TD
    A[Component Instance] --> L1[Layer 1: Geometry (Static Vector Hull)]
    A --> L2[Layer 2: Appearance (Dynamic Vector Styles)]
    A --> L3[Layer 3: Properties (Electrical Config & Params)]
    A --> L4[Layer 4: Interaction (Transient Editor States)]
    A --> L5[Layer 5: Simulation (Live Electrical telemetry)]
    A --> L6[Layer 6: Metadata (Datasheets & Tags)]
    
    L1 --> RP[Renderer Pipeline]
    L2 --> RP
    L3 --> RP
    L4 --> RP
    L5 --> RP
    
    RP --> SVG[Output: Parsed & Mutated SVG DOM Node]
```

---

## 2. Layer Explanation

### Layer 1: Geometry (Immutable)
*   **Definition**: The structural skeleton of the component. It represents the permanent vector paths that never alter across different component configurations.
*   **Examples**: Bounding enclosures, mounting holes, metal leads, structural subdivisions, and pin location coordinates.
*   **Source**: Loaded from the static `componentSvg` definition or external `.svg` assets.
*   **Rule**: The raw coordinates and core path primitives must never be dynamically mutated.

### Layer 2: Appearance (Dynamic)
*   **Definition**: The visual skin of the component. This layer is responsible for translating the component's internal state into visible styling adjustments.
*   **Examples**: Body color tinting, resistor band color coding, battery charge indicators, LED epoxy opacity, active LCD characters, and custom component package text labels.
*   **Execution**: Driven by the `AppearanceEngine` via registered `AppearanceProcessor` classes.

### Layer 3: Properties (Parameter Store)
*   **Definition**: The configured operating variables and ratings of the component.
*   **Examples**: Resistance ($10\text{ k}\Omega$), Capacitance ($100\ \mu\text{F}$), LED forward voltage ($2.0\text{ V}$), tolerance ($5\%$), current thresholds, package type (THT vs SMD), and manufacturer data.
*   **Interface**: Access is managed through the `ComponentProperties` property store.

### Layer 4: Interaction (Editor State)
*   **Definition**: Temporary, client-side, editor-only feedback overlays.
*   **Examples**: Hover outlines, selection halos, active dragging state, disabled state, terminal-pin focus, and wiring-ready terminal rings.
*   **Rule**: These states exist purely in memory, are controlled by the viewport controller, and are **never** serialized or saved to the project data file.

### Layer 5: Simulation (Live Telemetry)
*   **Definition**: The cycle-accurate real-time electrical state of the component.
*   **Examples**: Voltage drops, current direction flow, terminal logic states, internal device temperatures, or active breakdown faults.
*   **Rule**: Simulation data is applied reactively by the rendering loop but does not affect the permanent underlying physical geometry.

### Layer 6: Metadata (Knowledge base)
*   **Definition**: The immutable information card and search tags used for filtering, catalogs, and documentation.
*   **Examples**: Datasheet URLs, connection logic rules, operational temperatures, and search terms ("optoelectronics", "diode").

---

## 3. Folder Structure

The framework is organized as follows:

```
/src/
  ├── core/
  │   └── services/
  │       └── render/
  │           ├── Renderer.ts              # Core Renderer interface
  │           ├── SVGRenderer.ts           # Decoupled SVG manipulator
  │           └── ComponentRenderer.ts     # Component renderer pool orchestrator
  └── electronics/
      └── component/
          ├── ComponentInstance.ts         # Runtime component entity
          ├── ComponentDefinition.ts       # Immutable static blueprint
          ├── AppearanceEngine.ts          # Orchestrator of Layer 2
          ├── ComponentProperties.ts       # Layer 3 Properties model
          └── processors/                  # Specialized Appearance processors
              ├── ResistorProcessor.ts     # Computes dynamic band colors
              └── LedProcessor.ts          # Updates LED epoxy colors & glow
```

---

## 4. Renderer Pipeline

The **SVGRenderer** acts as the pipeline coordinator. Rather than executing hardcoded component-specific branches, it applies a generalized, phased translation pipeline to render components with optimal efficiency.

```mermaid
sequenceDiagram
    participant C as ComponentInstance
    participant R as SVGRenderer
    participant AE as AppearanceEngine
    participant DOM as SVG DOM Node

    C->>R: Request Render (RenderContext)
    rect rgb(15, 23, 42)
    note right of R: Phase 1: Ensure Geometry (L1)
    end
    R->>DOM: Load / Parse SVG Template
    R->>DOM: Setup Hitbox & Layout Bounds
    
    rect rgb(15, 23, 42)
    note right of R: Phase 2: Apply State Mappings (L2, L3, L5)
    end
    R->>AE: Process Dynamic Appearance(component, svg)
    AE->>DOM: Apply colors, bands, epoxy opacity & active state changes
    
    rect rgb(15, 23, 42)
    note right of R: Phase 3: Apply Interaction Layers (L4)
    end
    R->>DOM: Render Selection and Hover Rects
    R->>DOM: Draw Interactive Pins & Highlight overlays

    rect rgb(15, 23, 42)
    note right of R: Phase 4: Apply Spatial Transforms
    end
    R->>DOM: Apply transform (Translate, Rotate, Scale)
```

---

## 5. Property System (Layer 3)

The Property System is the source of truth for configurable parameters. Properties are defined inside the Component's manifest and are managed by the runtime instance. When a property changes (e.g., resistance is updated from $1\text{ k}\Omega$ to $4.7\text{ k}\Omega$):

1.  The Component Instance triggers an appearance update.
2.  The `AppearanceEngine` queries the updated property.
3.  The specific processor updates the SVG presentation (e.g., changing the resistor color bands).

---

## 6. Appearance System (Layer 2)

The `AppearanceEngine` implements the **Strategy Pattern**. It maintains a registry of component-specific `AppearanceProcessor` classes. 

```typescript
export interface AppearanceProcessor {
  process(
    svg: SVGElement,
    properties: Record<string, any>,
    interaction: { isSelected: boolean; isHovered: boolean },
    simulation: { state: any; active: boolean }
  ): void;
}
```

This prevents the rendering engine from ballooning into a multi-thousand-line class full of conditional branches. To register a new component behavior, a developer simply creates a new processor class and registers it in the engine.

---

## 7. Simulation System (Layer 5)

The simulation engine interacts with Layer 5 via reactive property binding. For example:
*   **LED**: During a simulation tick, if the current through the LED is sufficient, the simulation updates the component's internal state: `properties.on = true`.
*   **Glow Effect**: The appearance processor reads this state and changes the epoxy dome from a translucent red (`opacity: 0.25`, `fill: #EF4444`) to a high-contrast illuminated red (`opacity: 0.95`, `fill: #FF3333`) and applies a subtle vector indicator. No geometry is mutated, keeping rendering extremely fast.

---

## 8. Interaction System (Layer 4)

Interaction states are layered as temporary visual decorators:
1.  **Selection Group**: Appends an outer highlighted rectangle with a primary blue stroke (`#38BDF8`) and a light background overlay.
2.  **Hover Group**: Appends a dotted green highlight (`#22C55E`) around the component boundary.
3.  **Interactive Pins Group**: Renders responsive terminal pin centers that glow cyan (`#06B6D4`) on cursor hover and gold (`#F59E0B`) when selected during connection routing.

---

## 9. Caching & Performance

To support real-time operations on massive schematics containing thousands of elements:
*   **SVG Template Caching**: The raw geometry (Layer 1) of each component is parsed once and cached in memory. Subsequent instances of the same component clone the parsed node via `node.cloneNode(true)`.
*   **Dampened Re-rendering**: If none of the dynamic values in Layer 2, 4, or 5 have changed, the renderer bypasses DOM modifications and only applies spatial translations, saving massive CPU cycles.
*   **Layer Separation**: Interaction overlays are isolated in separate groups (`<g id="pins-interactive-overlay">`, `<g id="selection-group">`), which avoids expensive layout reflows.

---

## 10. Plugin and Extension Support

This architecture allows third-party packages and user-defined components to plug directly into the visual engine:
1.  **Custom Manifest**: A plugin registers its component definitions with custom properties in the `ComponentRegistry`.
2.  **Custom Visual Processors**: Plugins can supply their own `AppearanceProcessor` to handle specialized animations or complex readouts (like rendering a custom OLED screen or a segmented dial).

---

## 11. Class Diagrams

```
   ┌───────────────────┐
   │ComponentInstance  │
   ├───────────────────┤
   │- id: string       │◄───────────────────────┐
   │- properties       │                        │
   │- transform        │                        │
   ├───────────────────┤                        │
   │+ serialize()      │                        │
   └─────────┬─────────┘                        │
             │                                  │
             ▼                                  │
   ┌───────────────────┐             ┌──────────┴──────────┐
   │  DeviceInstance   │             │     SVGRenderer     │
   ├───────────────────┤             ├─────────────────────┤
   │- ports: Port[]    │             │- svgElement: SVG    │
   │- isSelected       │             ├─────────────────────┤
   ├───────────────────┤             │+ render(context)    │
   │+ get simulation() │             └──────────┬──────────┘
   └───────────────────┘                        │
                                                │ delegates L2 mapping
                                                ▼
   ┌──────────────────────────────────────────────────────┐
   │             ComponentAppearanceEngine                │
   ├──────────────────────────────────────────────────────┤
   │- processors: Map<string, AppearanceProcessor>        │
   ├──────────────────────────────────────────────────────┤
   │+ registerProcessor(definitionId, processor)          │
   │+ process(definitionId, svg, properties, states, sim) │
   └────────────────────────────┬─────────────────────────┘
                                │
                                ▼ uses strategy
                   ┌──────────────────────────┐
                   │  AppearanceProcessor     │
                   ├──────────────────────────┤
                   │+ process(svg, properties)│
                   └────────────┬─────────────┘
                                │
                  ┌─────────────┴─────────────┐
                  ▼                           ▼
       ┌─────────────────────┐     ┌─────────────────────┐
       │  ResistorProcessor  │     │    LedProcessor     │
       └─────────────────────┘     └─────────────────────┘
```

---

## 12. Verification and Compliance

Any component claiming compliance with **SSVisionLab Reference Component v1.0** standards must pass the following checks:

- [x] **Strict Layer Decoupling**: Visual manipulation must never be hardcoded into the renderer; it must live in an `AppearanceProcessor`.
- [x] **No SVG Hardcoded Text**: Component labels and values must be injected dynamically via external systems, not embedded in the SVG XML.
- [x] **Theme Neutrality**: Ensure body outlines contrast beautifully at $\ge 4.5:1$ ratios on both dark and light grid systems.
- [x] **Zero DOM Leaks**: When destroyed, the renderer must cleanly detach all event listeners and remove its root SVG node from the DOM layer container.
