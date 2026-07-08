import { Port } from '../component/Port';

export type NetworkType = 'electrical' | 'uart' | 'spi' | 'i2c' | 'wireless';

/**
 * Base abstraction representing a unified signaling or packet-sharing domain.
 * Multiple Ports connect to a single Network to route analog/digital/serial communications.
 */
export abstract class Network {
  protected readonly _ports = new Set<Port>();

  constructor(
    public readonly id: string,
    public readonly type: NetworkType,
    public name: string
  ) {}

  public get ports(): Port[] {
    return Array.from(this._ports);
  }

  public addPort(port: Port): void {
    this._ports.add(port);
  }

  public removePort(port: Port): void {
    this._ports.delete(port);
  }

  public clear(): void {
    this._ports.clear();
  }

  /**
   * Resolves and evaluates the active signal state or transaction state on this network domain.
   */
  public abstract resolveState(): any;
}

/**
 * Network representing an electrical copper trace or node (net).
 */
export class ElectricalNetwork extends Network {
  private _voltage: number = 0;
  private _state: '0' | '1' | 'High-Z' = 'High-Z';

  constructor(id: string, name: string) {
    super(id, 'electrical', name);
  }

  public get voltage(): number {
    return this._voltage;
  }

  public setVoltage(v: number): void {
    this._voltage = v;
  }

  public get state(): '0' | '1' | 'High-Z' {
    return this._state;
  }

  public setState(s: '0' | '1' | 'High-Z'): void {
    this._state = s;
  }

  public resolveState(): any {
    return {
      voltage: this._voltage,
      state: this._state
    };
  }
}

/**
 * Network specialized for serial point-to-point UART routing.
 */
export class UARTNetwork extends Network {
  private _baudRate: number = 9600;

  constructor(id: string, name: string) {
    super(id, 'uart', name);
  }

  public get baudRate(): number {
    return this._baudRate;
  }

  public setBaudRate(b: number): void {
    this._baudRate = b;
  }

  public resolveState(): any {
    return {
      baudRate: this._baudRate
    };
  }
}

/**
 * Network specialized for standard SPI serial buses.
 */
export class SPINetwork extends Network {
  private _clockSpeed: number = 1000000; // 1MHz default

  constructor(id: string, name: string) {
    super(id, 'spi', name);
  }

  public get clockSpeed(): number {
    return this._clockSpeed;
  }

  public setClockSpeed(c: number): void {
    this._clockSpeed = c;
  }

  public resolveState(): any {
    return {
      clockSpeed: this._clockSpeed
    };
  }
}

/**
 * Network specialized for I2C standard communication.
 */
export class I2CNetwork extends Network {
  private readonly _addressMap = new Map<number, Port>();

  constructor(id: string, name: string) {
    super(id, 'i2c', name);
  }

  public registerAddress(address: number, port: Port): void {
    this._addressMap.set(address, port);
  }

  public resolveState(): any {
    return {
      registeredAddressesCount: this._addressMap.size
    };
  }
}

/**
 * Network specialized for RF or over-the-air communication.
 */
export class WirelessNetwork extends Network {
  private _frequency: number = 2.4e9; // 2.4 GHz default

  constructor(id: string, name: string) {
    super(id, 'wireless', name);
  }

  public get frequency(): number {
    return this._frequency;
  }

  public setFrequency(f: number): void {
    this._frequency = f;
  }

  public resolveState(): any {
    return {
      frequency: this._frequency
    };
  }
}
