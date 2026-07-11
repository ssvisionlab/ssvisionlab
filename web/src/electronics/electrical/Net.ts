import { Wire } from '../../types';

/**
 * Represents an electrical network containing connected pins (pinKeys) and wires.
 */
export class Net {
  public readonly id: string;
  public readonly connectedPins = new Set<string>(); // Set of pinKeys (e.g., "componentId_PINNAME")
  public readonly connectedWires = new Set<Wire>();
  public name?: string;

  constructor(id: string, name?: string) {
    this.id = id;
    this.name = name;
  }

  public addPin(pinKey: string): void {
    this.connectedPins.add(pinKey);
  }

  public addWire(wire: Wire): void {
    this.connectedWires.add(wire);
  }

  public getDebugInfo() {
    return {
      id: this.id,
      name: this.name,
      connectedPins: Array.from(this.connectedPins),
      connectedWires: Array.from(this.connectedWires).map(w => `${w.id} (${w.from}:${w.fromPin} <-> ${w.to}:${w.toPin})`)
    };
  }
}
