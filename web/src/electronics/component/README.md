# Electronics Component Subsystem

The **Component Subsystem** forms the primary hardware and layout abstraction layer of SSVisionLab. It decouples immutable package templates and component definitions from the mutable runtime component state and visual instances on the simulator workspace.

## Object Hierarchy

```
            +------------------------------+
            |            Entity            |  <- Base identity & metadata
            +--------------+---------------+
                           |
            +--------------v---------------+
            |        DeviceInstance        |  <- Base class for active hardware devices
            +--------------+---------------+
                           |
            +--------------v---------------+
            |      ComponentInstance       |  <- Realized component instance on the canvas
            +------------------------------+
```

## Directory Structure

```
src/electronics/component/
  ├── Entity.ts                  # Base physical/logical item representation
  ├── Device.ts                  # Core DeviceInstance and Device abstractions
  ├── ComponentInstance.ts       # Main runtime wrapper for active canvas components
  ├── ComponentDefinition.ts     # Immutable package templates and metadata
  ├── ComponentFactory.ts        # Dynamic instantiation, serialization & cloning
  ├── ComponentRegistry.ts       # Global package/definition registry
  ├── Port.ts                    # Physical/logical hardware interface port
  ├── Pin.ts                     # Runtime wire/solder terminal pin
  ├── PinDefinition.ts           # Spec sheet Pin configuration details
  └── PinTypes.ts                # Typings for electrical pins & GPIO modes
```

## Design Patterns

1. **Flyweight Pattern**: Component packages and definitions (`ComponentDefinition`) are stored in the `ComponentRegistry` and loaded once. `ComponentInstance` references these shared blueprints while keeping layout-specific parameters (`ComponentTransform`, `ComponentProperties`) locally.
2. **Factory Pattern**: `ComponentFactory` centralizes all instantiation, duplication, and JSON serialization routines to guarantee consistent states and avoid deep-clone regressions.
3. **Event-Driven Signaling**: Ports and Pins propagate signal updates locally using the central `PinEvents` subsystem without creating circular reference chains with the visual renderers.
