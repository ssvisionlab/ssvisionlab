# Core Abstractions Folder

This directory contains the core domain-agnostic abstractions for the SSVisionLab CAD system.

For a comprehensive explanation of our Entity, Device, Port, Connection, and Network models and how they relate, please read the [ARCHITECTURE.md](../../../ARCHITECTURE.md) at the root of the project.

## Directory Contents

- **`Entity.ts`**: The ultimate root class of all workspace items. Manages selection, visibility, and locking.
- **`Device.ts`**: Implements `DeviceDefinition` and `DeviceInstance`, which generalize components.
- **`Port.ts`**: Base abstract `Port` class with specialized `ElectricalPort`, `DigitalPort`, `AnalogPort`, `PowerPort`, `BusPort`, `MechanicalPort`, and `VirtualPort` definitions.
- **`Connection.ts`**: Base abstract `Connection` with specialized `WireConnection`, `UARTConnection`, `SPIConnection`, `I2CConnection`, etc.
- **`Network.ts`**: Defines signals propagation domains like `ElectricalNetwork`, `UARTNetwork`, `SPINetwork`, `I2CNetwork`, etc.
