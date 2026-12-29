# SSVisionLab Version 1.1 – Core Architecture Specification
This document establishes the permanent architectural reference and freeze-state for **SSVisionLab Version 1.1** following the Phase 8 Consolidation and Cleanup.

---

## 1. System-Level Architecture Diagram
The following conceptual block diagram outlines the high-level boundaries and unidirectional data flow of the SSVisionLab EDA engine.

```
       ┌────────────────────────────────────────────────────────┐
       │                       Web UI                           │
       │    (Simulator.tsx, RightSidebar, LeftSidebar, etc.)    │
       └───────┬───────────────────────▲────────────────────────┘
               │ User actions          │ State updates, renders,
               │ (Place, Wire, Cmd)    │ logic analyzer, signals
               ▼                       │
       ┌───────────────────────────────┴────────────────────────┐
       │                Interactive Editor Workspace            │
       │     (Workspace, Selection, Camera, Viewport, Grid)    │
       └───────┬────────────────────────────────────────────────┘
               │ Updates nodes, wires, properties
               ▼
   ┌────────────────────────────────────────────────────────────────┐
   │                       EDA Engine Core                          │
   │                                                                │
   │   ┌──────────────────────────┐    ┌────────────────────────┐   │
   │   │     Electrical Core      │    │  Component Subsystem   │   │
   │   │  (ElectricalConnectivity)│    │  (ComponentRegistry,   │   │
   │   │  (ERCEngine, NetManager) │    │   AppearanceEngine)    │   │
   │   └───────────┬──────────────┘    └───────────▲────────────┘   │
   │               │ Netlist updates               │ Loads metadata │
   │               ▼                               │                │
   │   ┌───────────────────────────────────────────┴────────────┐   │
   │   │                  Simulation Subsystem                  │   │
   │   │  (SimulationEngine, SimulationKernel, AnalogSolver)    │   │
   │   └────────────────────────────────────────────────────────┘   │
   └────────────────────────────────────────────────────────────────┘
```

---

## 2. Module Relationships & Boundaries
SSVisionLab organizes its full-stack client code under the `/src` folder, utilizing strict separation between UI rendering and electronic solver kernels:

1. **`src/editor`**: Contains visual workspace interaction, selection boundaries, viewports, cameras, shortcuts, and the command infrastructure supporting transaction rollbacks (Undo/Redo).
2. **`src/electronics/component`**: Core model for the component library, containing physical characteristics, logical pin definitions, categories, dynamic configurations, and the `AppearanceEngine` which converts vector specifications into visual feedback.
3. **`src/electronics/electrical`**: High-performance graph traversal engine. Translates layout connections into logical electrical nets, performs Electric Rules Check (ERC), and generates structural netlists.
4. **`src/electronics/simulation`**: Discrete event simulator executing digital gates, registers, microprocessors, and sequential logic concurrently. Uses logical clocks and dynamic scheduling queues.
5. **`src/electronics/analog`**: Non-linear circuit solver (Modified Nodal Analysis - MNA). Sets up and solves matrices containing transistors, diodes, resistors, capacitors, and inductors in the transient time-domain.
6. **`src/core/properties`**: Metadata-driven configuration system storing parameters, parsing units, validating tolerances, and coordinating Inspector UI updates.
7. **`src/core/standards`**: Decoupled standard data lookup (e.g. standard resistor values, LED parameters) preventing hardcoded specifications inside visual components.
8. **`src/ui`**: React application layout implementing standard panels (Explorer sidebar, bottom diagnostic consoles, debugger overlays) styled strictly with Tailwind CSS.

---

## 3. Core Registry Subsystems
Registry classes decouple component, parameter, and simulation specifications from direct module implementation. They expose standard SOLID interfaces enabling decoupled extensibility.

### IComponentRegistry (Consolidated)
```typescript
export interface IComponentRegistry {
  addListener(listener: RegistryListener): () => void;
  registerCategory(category: ComponentCategory): void;
  unregisterCategory(categoryId: string): void;
  registerComponent(definition: ComponentDefinition): void;
  unregisterComponent(definitionId: string): void;
  getComponent(id: string): ComponentDefinition | undefined;
  getCategory(id: string): ComponentCategory | undefined;
  getAllCategories(): ComponentCategory[];
  getAllComponents(): ComponentDefinition[];
  getComponentsByCategory(categoryId: string): ComponentDefinition[];
  search(query: string): ComponentDefinition[];
}
```
* **Status**: Consolidated from dual implementations to a single source at `/src/electronics/component/ComponentRegistry.ts`.

### ISimulationRegistry
```typescript
export interface ISimulationRegistry {
  register(component: SimulationComponent): void;
  unregister(componentId: string): void;
  clear(): void;
  rebuild(context: SimulationContext): void;
  getAllComponents(): SimulationComponent[];
  getComponent(componentId: string): SimulationComponent | undefined;
}
```
* **Status**: Declared and bound in `/src/electronics/simulation/SimulationRegistry.ts`.

### IPropertyRegistry
```typescript
export interface IPropertyRegistry {
  registerComponent(componentId: string, definitionId: string, schema?: PropertySchemaEntry[]): PropertyManager;
  getManager(componentId: string): PropertyManager | undefined;
  removeManager(componentId: string): void;
  getAllManagers(): PropertyManager[];
}
```
* **Status**: Bound in `/src/core/properties/PropertyRegistry.ts`.

### IStandardsManager
```typescript
export interface IStandardsManager {
  registerSeries(series: StandardSeries): void;
  getSeries(id: string): StandardSeries | undefined;
  getSeriesList(): StandardSeries[];
  getSeriesByType(type: string): StandardSeries[];
  getUnit(id: string): string;
  getValues(id: string): any[];
}
```
* **Status**: Bound in `/src/core/standards/StandardsManager.ts`.

---

## 4. Loader Pipeline (Package Loading)
SSVisionLab resolves component descriptions dynamically through the loader pipeline. No static JSON mappings or conditional structures exist within the source.

```
       ┌──────────────────────┐
       │   `component-library`│ (Contains subdirectories for analog, sources,
       │   Package Folders    │  digital gates, microcontrollers, etc.)
       └──────────┬───────────┘
                  │
                  ▼
       ┌────────────────────────┐
       │ `GenericComponentLoader`│ Reads manifest.json and external config:
       │  (or manifest parser)  │ - properties.json
       └──────────┬─────────────┘ - pins.json
                  │               - simulation.json
                  ▼
       ┌────────────────────────┐
       │   ComponentDefinition  │ Resolves vector definitions (component.svg),
       │      Instantiated      │ assigns physical parameters & custom rules
       └──────────┬─────────────┘
                  │
                  ▼
       ┌────────────────────────┐
       │   `ComponentRegistry`  │ Stores active definition ready for
       │    Registration        │ layout drag-and-drop actions
       └────────────────────────┘
```

---

## 5. Dual Simulation Solver Pipeline
Mixed-signal simulation is synchronized at each step interval. The `SimulationEngine` manages both transient analog and event-driven digital solver kernels:

```
                      [ Simulation Engine Tick ]
                                  │
                 ┌────────────────┴────────────────┐
                 ▼ (Analog)                        ▼ (Digital)
       ┌────────────────────┐            ┌────────────────────┐
       │AnalogSimulationMgr │            │  SimulationKernel  │
       │- Sync Digital nets │            │- Process triggers  │
       │- Stamp MNA Matrix  │            │- Compute Boolean   │
       │- Run AnalogSolver  │            │  gate transitions  │
       │- Linearize Non-lin │            │- Queue timed events│
       └─────────┬──────────┘            └─────────┬──────────┘
                 │                                 │
                 └────────────────┬────────────────┘
                                  ▼
                 [ Synchronize Mixed-Signal Bridges ]
                 (Syncs DAC inputs, updates ADC nets)
```

---

## 6. Event System Flow
Interactive communication occurs via strictly typed event systems, ensuring unidirectional signaling and zero state leaks:

* **WorkspaceEvents**: Coordinates camera updates, node placement, selections, dragging, and layout redraws.
* **ConnectivityEvents**: Dispatched by the `ElectricalConnectivityEngine` on wire updates, triggering ERC calculations, node merges/splits, and structural net updates.
* **PropertyEvents**: Fired when parameter modifications take place (e.g., altering a resistor from 1k to 5k), forcing immediate visual update in the workspace and recalculation in the solver matrix.
* **SimulationEvents**: Propagates execution state (Start, Pause, Single Step, Reset) and relays logic analyzer updates.

---

## 7. Public APIs & Core Entry Points
Each directory presents clean boundaries. Instead of deep relative paths, modules interface through top-level index files:

```typescript
// Core registries & standards
import { ComponentRegistry, IComponentRegistry } from './src/electronics/component';
import { PropertyRegistry, IPropertyRegistry } from './src/core/properties';
import { StandardsManager, IStandardsManager } from './src/core/standards';

// Editor interfaces
import { Workspace, Command, ProjectSerializer } from './src/editor/workspace';

// Electronic kernels
import { ElectricalConnectivityEngine } from './src/electronics/electrical';
import { SimulationEngine, SimulationKernel } from './src/electronics/simulation';
import { AnalogSimulationManager } from './src/electronics/analog';
```

---
*Certified frozen state for Version 1.1 codebase.*
