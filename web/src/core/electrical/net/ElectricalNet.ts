import { RuntimePin } from '../pin/RuntimePin';
import { Wire, SignalState } from '../../../types';

export class ElectricalNet {
  private readonly _pins = new Set<RuntimePin>();
  private readonly _wires = new Set<Wire>();
  private _voltage: number = 0;
  private _state: SignalState = 'High-Z';

  constructor(public readonly id: string) {}

  public get pins(): RuntimePin[] {
    return Array.from(this._pins);
  }

  public get wires(): Wire[] {
    return Array.from(this._wires);
  }

  public addPin(pin: RuntimePin): void {
    this._pins.add(pin);
    pin.setNetId(this.id);
  }

  public addWire(wire: Wire): void {
    this._wires.add(wire);
  }

  public get voltage(): number {
    return this._voltage;
  }

  public setVoltage(v: number): void {
    this._voltage = v;
    for (const pin of this._pins) {
      pin.setVoltage(v);
    }
  }

  public get state(): SignalState {
    return this._state;
  }

  public setState(s: SignalState): void {
    this._state = s;
    for (const pin of this._pins) {
      pin.setState(s);
    }
  }

  /**
   * Helper to print detailed debug information about the net.
   */
  public getDebugInfo() {
    return {
      netId: this.id,
      voltage: this._voltage,
      state: this._state,
      connectedPins: this.pins.map(p => ({
        componentId: p.componentId,
        pinName: p.pinName,
        pinType: p.pinType,
        pinKey: p.pinKey
      })),
      connectedWires: this.wires.map(w => ({
        id: w.id,
        from: `${w.from}:${w.fromPin}`,
        to: `${w.to}:${w.toPin}`,
        color: w.color
      }))
    };
  }

  public serialize() {
    return {
      id: this.id,
      voltage: this._voltage,
      state: this._state,
      pins: this.pins.map(p => p.serialize()),
      wires: this.wires.map(w => w.id)
    };
  }
}
