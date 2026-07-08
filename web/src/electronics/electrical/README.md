# Electronics Electrical & Connectivity Subsystem

The **Electrical & Connectivity Subsystem** is responsible for building high-fidelity topological netlist representations of components and wires, running design rule checks (DRC), and driving signal propagation across the platform.

## Directory Structure

```
src/electronics/electrical/
  ├── ElectricalConnectivityEngine.ts   # Central coordination singleton
  ├── NetBuilder.ts                     # Builds netlists from canvas components & wires
  ├── ConnectivityGraph.ts              # Adjacency graph representation of physical pins
  ├── ConnectivityAnalyzer.ts           # Analyzes nets and isolates topological clusters
  ├── DRC.ts                            # Design Rule Check rules and violation engine
  ├── ElectricalNet.ts                  # Group of electrically continuous pins
  ├── NetlistGraph.ts                   # Unified graph mapping pin-to-net connectivity
  ├── WireManager.ts                    # Manages individual wire connections on the layout
  └── RuntimePin.ts                     # Specialized electrical simulation pin state
```

## Connectivity Algorithm

1. **Adjacency Graph Compilation**: `NetBuilder` traverses all active components and wire links to construct an adjacency matrix inside `ConnectivityGraph`.
2. **Breadth-First Net Extraction**: `ConnectivityAnalyzer` performs a Breadth-First Search (BFS) or Depth-First Search (DFS) starting from every unconnected pin. It groups all connected nodes into unified `ElectricalNet` instances.
3. **Signal Evaluation**: Every `ElectricalNet` evaluates the state of its constituent pins. If multiple output pins compete on the same net (e.g., driving `HIGH` and `LOW` simultaneously), a collision state is flagged.
4. **Design Rule Checks (DRC)**:
   - **Floating Inputs**: Pins configured as inputs with no valid driving connections are flagged.
   - **Output Short Circuits**: Connecting multiple output drivers directly without intermediate loads is flagged as a critical violation.
   - **Power Rail Mismatches**: Connecting standard IO pins directly to high-voltage rails.
