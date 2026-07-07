import { PinPosition, PinElectricalType, PinDirection, GPIOMode } from '../pin/PinTypes';
import { PinDefinition } from '../pin/PinDefinition';

export type PortType = 'electrical' | 'digital' | 'analog' | 'power' | 'bus' | 'mechanical' | 'virtual';

/**
 * Abstract class representing a generic input/output/bidirectional port on a Device.
 */
export abstract class Port {
  protected _isConnected: boolean = false;
  protected _isHovered: boolean = false;
  protected _isSelected: boolean = false;
  protected _visibility: boolean = true;
  protected readonly _metadata: Record<string, any> = {};

  constructor(
    public readonly id: string,
    public readonly name: string,
    public readonly type: PortType,
    public readonly position: PinPosition,
    public readonly parentDeviceId: string
  ) {}

  public get isConnected(): boolean {
    return this._isConnected;
  }

  public setConnected(value: boolean): void {
    this._isConnected = value;
  }

  public get isHovered(): boolean {
    return this._isHovered;
  }

  public setHovered(value: boolean): void {
    this._isHovered = value;
  }

  public get isSelected(): boolean {
    return this._isSelected;
  }

  public setSelected(value: boolean): void {
    this._isSelected = value;
  }

  public get visibility(): boolean {
    return this._visibility;
  }

  public setVisibility(value: boolean): void {
    this._visibility = value;
  }

  public get metadata(): Record<string, any> {
    return this._metadata;
  }

  /**
   * Serializes the port state.
   */
  public abstract serialize(): any;
}

/**
 * Specialized port representing an electrical/analog/digital copper pin.
 */
export class ElectricalPort extends Port {
  private _currentVoltage: number = 0;
  private _gpioMode?: GPIOMode;

  constructor(public readonly definition: PinDefinition) {
    super(
      definition.id,
      definition.name,
      'electrical',
      definition.position,
      definition.parentComponentId || ''
    );
    this._gpioMode = definition.gpioMode;
    if (definition.metadata) {
      Object.assign(this._metadata, definition.metadata);
    }
  }

  public get electricalType(): PinElectricalType {
    return this.definition.electricalType;
  }

  public get direction(): PinDirection {
    return this.definition.direction;
  }

  public get currentVoltage(): number {
    return this._currentVoltage;
  }

  public setVoltage(val: number): void {
    this._currentVoltage = val;
  }

  public get gpioMode(): GPIOMode | undefined {
    return this._gpioMode;
  }

  public setGPIOMode(mode: GPIOMode): void {
    this._gpioMode = mode;
  }

  public serialize(): any {
    return {
      id: this.id,
      name: this.name,
      type: this.type,
      isConnected: this.isConnected,
      currentVoltage: this._currentVoltage,
      gpioMode: this._gpioMode,
      position: { ...this.position }
    };
  }
}

/**
 * Port specialized for logic-level digital signals.
 */
export class DigitalPort extends Port {
  private _state: 'LOW' | 'HIGH' | 'HI_Z' = 'HI_Z';

  constructor(id: string, name: string, position: PinPosition, parentDeviceId: string) {
    super(id, name, 'digital', position, parentDeviceId);
  }

  public get state(): 'LOW' | 'HIGH' | 'HI_Z' {
    return this._state;
  }

  public setState(state: 'LOW' | 'HIGH' | 'HI_Z'): void {
    this._state = state;
  }

  public serialize(): any {
    return {
      id: this.id,
      name: this.name,
      type: this.type,
      isConnected: this.isConnected,
      state: this._state
    };
  }
}

/**
 * Port specialized for continuous analog signal transmission.
 */
export class AnalogPort extends Port {
  private _voltage: number = 0;

  constructor(id: string, name: string, position: PinPosition, parentDeviceId: string) {
    super(id, name, 'analog', position, parentDeviceId);
  }

  public get voltage(): number {
    return this._voltage;
  }

  public setVoltage(v: number): void {
    this._voltage = v;
  }

  public serialize(): any {
    return {
      id: this.id,
      name: this.name,
      type: this.type,
      isConnected: this.isConnected,
      voltage: this._voltage
    };
  }
}

/**
 * Port specialized for supply rails and power delivery.
 */
export class PowerPort extends Port {
  private _voltageValue: number = 0;

  constructor(
    id: string,
    name: string,
    position: PinPosition,
    parentDeviceId: string,
    public readonly isSupplySource: boolean = false
  ) {
    super(id, name, 'power', position, parentDeviceId);
  }

  public get voltageValue(): number {
    return this._voltageValue;
  }

  public setVoltageValue(v: number): void {
    this._voltageValue = v;
  }

  public serialize(): any {
    return {
      id: this.id,
      name: this.name,
      type: this.type,
      isConnected: this.isConnected,
      voltageValue: this._voltageValue,
      isSupplySource: this.isSupplySource
    };
  }
}

/**
 * Port specialized for multi-bit bus connections (e.g., Address, Data buses).
 */
export class BusPort extends Port {
  private _width: number = 8;
  private _value: number = 0;

  constructor(id: string, name: string, position: PinPosition, parentDeviceId: string, width: number = 8) {
    super(id, name, 'bus', position, parentDeviceId);
    this._width = width;
  }

  public get width(): number {
    return this._width;
  }

  public get value(): number {
    return this._value;
  }

  public setValue(v: number): void {
    this._value = v;
  }

  public serialize(): any {
    return {
      id: this.id,
      name: this.name,
      type: this.type,
      isConnected: this.isConnected,
      width: this._width,
      value: this._value
    };
  }
}

/**
 * Port representing physical mechanics, limits, or forces.
 */
export class MechanicalPort extends Port {
  private _force: number = 0;

  constructor(id: string, name: string, position: PinPosition, parentDeviceId: string) {
    super(id, name, 'mechanical', position, parentDeviceId);
  }

  public get force(): number {
    return this._force;
  }

  public setForce(f: number): void {
    this._force = f;
  }

  public serialize(): any {
    return {
      id: this.id,
      name: this.name,
      type: this.type,
      isConnected: this.isConnected,
      force: this._force
    };
  }
}

/**
 * Logical port for simulation flow, bus lines, or software interfaces.
 */
export class VirtualPort extends Port {
  private _channelId: string = '';

  constructor(id: string, name: string, position: PinPosition, parentDeviceId: string, channelId: string = '') {
    super(id, name, 'virtual', position, parentDeviceId);
    this._channelId = channelId;
  }

  public get channelId(): string {
    return this._channelId;
  }

  public setChannelId(id: string): void {
    this._channelId = id;
  }

  public serialize(): any {
    return {
      id: this.id,
      name: this.name,
      type: this.type,
      isConnected: this.isConnected,
      channelId: this._channelId
    };
  }
}
