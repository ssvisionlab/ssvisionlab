import { Wire } from '../../types';

export class WireManager {
  private readonly _wires = new Map<string, Wire>();

  public clear(): void {
    this._wires.clear();
  }

  public registerWire(wire: Wire): void {
    if (!wire.bendPoints) {
      wire.bendPoints = [];
    }
    this._wires.set(wire.id, wire);
  }

  public unregisterWire(id: string): void {
    this._wires.delete(id);
  }

  public getWires(): Wire[] {
    return Array.from(this._wires.values());
  }

  public getWire(id: string): Wire | undefined {
    return this._wires.get(id);
  }
}
