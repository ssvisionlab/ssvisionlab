# SSVisionLab Core Abstraction Layer Architecture

This document describes the generic **Core Abstraction Layer** designed to transition the SSVisionLab platform from a specialized digital logic board simulator to a highly modular, multi-domain physics, electronics, and cyber-physical engineering studio.

---

## 1. Pillars of the Core Architecture

The architecture is built on five core pillars, each representing an essential abstraction level of the system.

```
       +---------------------------------------------+
       |                   Entity                    |
       +---------------------------------------------+
                              |
              +---------------+---------------+
              |                               |
       +------+------+                 +------+------+
       |   Device    |                 | Connection  |
       +-------------+                 +-------------+
              |                               |
       +------+------+                 +------+------+
       |    Port     |                 |   Network   |
       +-------------+                 +-------------+
```

### 1.1 Entity
`Entity` is the root base class of all workspace objects rendered on the canvas or tracked dynamically. Any item that can be selected, locked, hidden, or carrying custom runtime properties inherits from `Entity`.
- **Key Responsibilities**:
  - Uniquely identifies elements (`id`).
  - Manages name updates (`name`, `setName()`).
  - Coordinates active UI selection (`isSelected`).
  - Manages canvas/workspace visibility (`visibility`).
  - Controls edit-locking state (`locked`).
  - Carries runtime dynamic metadata dictionaries (`metadata`).
- **Standard Subclasses**: `DeviceInstance`, `Connection`.
- **Future Additions**: `Annotation`, `Sheet`, `VisualGroup`.

### 1.2 Device
`Device` constitutes the primary physical or logical engineering asset on the layout grid. It decouples immutable specifications (blueprints) from mutable, high-speed active simulation states.
- **`DeviceDefinition` (Specification)**: Immutable blueprint templates loaded from asset packages detailing basic I/O requirements, category sections, SVG asset files, description metadata, and reference classes to the simulation engines.
- **`DeviceInstance` (Runtime)**: Realized, mutable instances carrying visual positioning, active property state overlays, associated I/O ports list, and live simulation loops wrapper.
- **Backward Compatibility**: `ComponentDefinition` is bridged as a direct subset/implementation of `DeviceDefinition`, and `ComponentInstance` directly inherits from `DeviceInstance`, keeping all original simulation modules and menus functioning perfectly.

### 1.3 Port
`Port` represents an explicit gateway for digital signaling, electrical power, continuous analog waves, mechanical interfaces, or high-level software packets.
- **Key Responsibilities**:
  - Tracks port connection states (`isConnected`).
  - Handles visual interactive highlights (`isHovered`).
  - Encapsulates parent device mappings.
- **Specialized Concrete Implementations**:
  - **`ElectricalPort`**: Handles standard copper pin simulation, voltages, current limits, and GPIO pin modes. (Existing `Pin` directly inherits from `ElectricalPort`).
  - **`DigitalPort`**: Represents discrete logic states (`HIGH`, `LOW`, `HI_Z`).
  - **`AnalogPort`**: Represents continuous physical signal frequencies or voltages.
  - **`PowerPort`**: Specialized for routing high-energy sources and common ground rails.
  - **`BusPort`**: Groups parallel signaling wires into unified multi-bit words.
  - **`MechanicalPort`**: Bridges kinetic/kinematic forces and positions.
  - **`VirtualPort`**: Logical loopbacks for inter-device software hooks.

### 1.4 Connection
`Connection` is the base abstraction representing point-to-point links or wider logical multi-point pathways between ports.
- **Key Responsibilities**:
  - Tracks connected port sets (`ports`).
  - Defines visual properties (color, style, tracing).
- **Specialized Concrete Implementations**:
  - **`WireConnection`**: Modernized model of the legacy `Wire` interface representing standard point-to-point physical copper wiring.
  - **Bus Protocols**: `UARTConnection`, `SPIConnection`, `I2CConnection`, `CANConnection`, `USBConnection`.
  - **Virtual/Over-the-Air**: `WirelessConnection`, `VirtualConnection`.

### 1.5 Network
`Network` represents the physical or logical signaling/routing domain. Rather than point-to-point connections, a `Network` coordinates the actual propagation of signals, current, and protocol transactions across all connected nodes.
- **Specialized Concrete Implementations**:
  - **`ElectricalNetwork`**: Encapsulates electrical netnodes (copper traces) to propagate voltage and High-Z values.
  - **`UARTNetwork`**: Manages baud rates and serial serial data lines.
  - **`SPINetwork`**: Coordinates master/slave sync clocks, MOSI, and MISO lines.
  - **`I2CNetwork`**: Tracks slave address allocations and bidirectional data buses.
  - **`WirelessNetwork`**: Operates on specific radio frequency channels.

---

## 2. Structural Relationships

```
+-------------------------------------------------------------+
| DeviceInstance                                              |
|  - id: string                                               |
|  - ports: Port[]                                            |
|  - properties: Record<string, any>                          |
|  - transform: ComponentTransform                            |
+------------------------------+------------------------------+
                               | 1
                               |
                               | *
+------------------------------v------------------------------+
| Port (ElectricalPort, DigitalPort, etc.)                    |
|  - id: string                                               |
|  - parentDeviceId: string                                   |
|  - isConnected: boolean                                     |
+------------------------------+------------------------------+
                               | *
                               |
                               | *
+------------------------------v------------------------------+
| Connection (WireConnection, SPIConnection, etc.)            |
|  - id: string                                               |
|  - ports: Port[]                                            |
|  - color: string                                            |
+-------------------------------------------------------------+
```

---

## 3. Backward Compatibility Strategy

Our implementation achieves zero-overhead backward compatibility using clean TypeScript class inheritance structures:
1. **Inheritance over Overwrites**: Existing classes like `Pin` and `ComponentInstance` do not duplicate code or break existing APIs. Instead, they inherit from the generic abstractions (`ElectricalPort` and `DeviceInstance`), wrapping existing properties and listeners.
2. **Backward-Compatible Interfaces**: Legacy interfaces (like `Wire`) remain fully supported, while the canvas internally parses them into `WireConnection` structures under the hood.
3. **No Simulation Breakage**: All rendering logic and simulation engines continue targeting the standard methods seamlessly.
