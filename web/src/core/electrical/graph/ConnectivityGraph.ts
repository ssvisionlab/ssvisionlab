import { Wire } from '../../../types';

export interface Edge {
  neighborPinKey: string;
  wire: Wire;
}

export class ConnectivityGraph {
  private readonly adjacencyList = new Map<string, Set<Edge>>();
  private readonly allPinKeys = new Set<string>();

  public clear(): void {
    this.adjacencyList.clear();
    this.allPinKeys.clear();
  }

  public addPin(pinKey: string): void {
    this.allPinKeys.add(pinKey);
    if (!this.adjacencyList.has(pinKey)) {
      this.adjacencyList.set(pinKey, new Set<Edge>());
    }
  }

  public addWire(wire: Wire): void {
    const pinA = `${wire.from}_${wire.fromPin.toUpperCase()}`;
    const pinB = `${wire.to}_${wire.toPin.toUpperCase()}`;

    this.addPin(pinA);
    this.addPin(pinB);

    // Bidirectional/undirected connection
    const neighborsA = this.adjacencyList.get(pinA)!;
    const neighborsB = this.adjacencyList.get(pinB)!;

    // Avoid duplicate edges
    const alreadyConnectedA = Array.from(neighborsA).some(edge => edge.neighborPinKey === pinB && edge.wire.id === wire.id);
    if (!alreadyConnectedA) {
      neighborsA.add({ neighborPinKey: pinB, wire });
    }

    const alreadyConnectedB = Array.from(neighborsB).some(edge => edge.neighborPinKey === pinA && edge.wire.id === wire.id);
    if (!alreadyConnectedB) {
      neighborsB.add({ neighborPinKey: pinA, wire });
    }
  }

  public getNeighbors(pinKey: string): Edge[] {
    const neighbors = this.adjacencyList.get(pinKey);
    return neighbors ? Array.from(neighbors) : [];
  }

  public getPinKeys(): string[] {
    return Array.from(this.allPinKeys);
  }
}
