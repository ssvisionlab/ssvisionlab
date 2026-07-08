import { Entity } from '../component/Entity';
import { Port } from '../component/Port';

export type ConnectionType = 'wire' | 'uart' | 'spi' | 'i2c' | 'can' | 'usb' | 'wireless' | 'virtual';

/**
 * Base abstraction representing any form of link or channel between Ports.
 * Inherits from Entity to participate in selection, visiblity, and canvas interactions.
 */
export abstract class Connection extends Entity {
  protected readonly _ports: Port[] = [];

  constructor(
    id: string,
    name: string,
    public readonly type: ConnectionType,
    public color: string = '#888888'
  ) {
    super(id, name);
  }

  public get ports(): Port[] {
    return this._ports;
  }

  public addPort(port: Port): void {
    this._ports.push(port);
  }

  public abstract serialize(): any;
}

/**
 * Specialized point-to-point electrical wire connection, fully backward-compatible with legacy Wire.
 */
export class WireConnection extends Connection {
  constructor(
    id: string,
    public readonly fromComponentId: string,
    public readonly fromPinName: string,
    public readonly toComponentId: string,
    public readonly toPinName: string,
    color: string = '#2563eb'
  ) {
    super(id, `Wire_${fromComponentId}_${fromPinName}_to_${toComponentId}_${toPinName}`, 'wire', color);
  }

  public serialize(): any {
    return {
      id: this.id,
      name: this.name,
      type: this.type,
      color: this.color,
      from: this.fromComponentId,
      fromPin: this.fromPinName,
      to: this.toComponentId,
      toPin: this.toPinName
    };
  }
}

/**
 * Connection specialized for UART serial links.
 */
export class UARTConnection extends Connection {
  constructor(id: string, name: string, color: string = '#ea580c') {
    super(id, name, 'uart', color);
  }

  public serialize(): any {
    return {
      id: this.id,
      name: this.name,
      type: this.type,
      color: this.color
    };
  }
}

/**
 * Connection specialized for SPI standard serial buses.
 */
export class SPIConnection extends Connection {
  constructor(id: string, name: string, color: string = '#16a34a') {
    super(id, name, 'spi', color);
  }

  public serialize(): any {
    return {
      id: this.id,
      name: this.name,
      type: this.type,
      color: this.color
    };
  }
}

/**
 * Connection specialized for I2C serial standard communication buses.
 */
export class I2CConnection extends Connection {
  constructor(id: string, name: string, color: string = '#ca8a04') {
    super(id, name, 'i2c', color);
  }

  public serialize(): any {
    return {
      id: this.id,
      name: this.name,
      type: this.type,
      color: this.color
    };
  }
}

/**
 * Connection specialized for CAN industrial bus systems.
 */
export class CANConnection extends Connection {
  constructor(id: string, name: string, color: string = '#db2777') {
    super(id, name, 'can', color);
  }

  public serialize(): any {
    return {
      id: this.id,
      name: this.name,
      type: this.type,
      color: this.color
    };
  }
}

/**
 * Connection specialized for high-speed USB links.
 */
export class USBConnection extends Connection {
  constructor(id: string, name: string, color: string = '#0284c7') {
    super(id, name, 'usb', color);
  }

  public serialize(): any {
    return {
      id: this.id,
      name: this.name,
      type: this.type,
      color: this.color
    };
  }
}

/**
 * Connection specialized for RF, Bluetooth, Wi-Fi, or over-the-air communication.
 */
export class WirelessConnection extends Connection {
  constructor(id: string, name: string, color: string = '#7c3aed') {
    super(id, name, 'wireless', color);
  }

  public serialize(): any {
    return {
      id: this.id,
      name: this.name,
      type: this.type,
      color: this.color
    };
  }
}

/**
 * Connection specialized for logical software loopbacks or virtual triggers.
 */
export class VirtualConnection extends Connection {
  constructor(id: string, name: string, color: string = '#475569') {
    super(id, name, 'virtual', color);
  }

  public serialize(): any {
    return {
      id: this.id,
      name: this.name,
      type: this.type,
      color: this.color
    };
  }
}
