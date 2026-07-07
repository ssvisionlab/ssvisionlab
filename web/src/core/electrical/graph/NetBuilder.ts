import { Component, Wire } from '../../../types';
import { RuntimePin } from '../pin/RuntimePin';
import { ElectricalNet } from '../net/ElectricalNet';
import { ConnectivityGraph } from './ConnectivityGraph';

export class NetBuilder {
  private readonly pinsMap = new Map<string, RuntimePin>();
  private readonly netsMap = new Map<string, ElectricalNet>();
  private readonly graph = new ConnectivityGraph();

  /**
   * Rebuilds all electrical networks using BFS graph traversal.
   * Ensures every pin is part of a discovered net and handles mergers of multiple wire junctions correctly.
   */
  public rebuild(components: Component[], wires: Wire[]): ElectricalNet[] {
    this.pinsMap.clear();
    this.netsMap.clear();
    this.graph.clear();

    // 1. Instantiate and map all RuntimePins
    for (const comp of components) {
      if (!comp.pins) continue;
      for (const p of comp.pins) {
        const rPin = new RuntimePin(comp.id, p.name, p.type);
        this.pinsMap.set(rPin.pinKey, rPin);
        this.graph.addPin(rPin.pinKey);
      }
    }

    // 2. Add edges to the connectivity graph
    for (const wire of wires) {
      const pinAKey = `${wire.from}_${wire.fromPin.toUpperCase()}`;
      const pinBKey = `${wire.to}_${wire.toPin.toUpperCase()}`;

      // In case wires refer to components or pins that do not exist (deleted components)
      if (!this.pinsMap.has(pinAKey)) {
        // Create an ad-hoc or virtual RuntimePin to handle invalid configurations gracefully
        const adHocPin = new RuntimePin(wire.from, wire.fromPin, 'io');
        this.pinsMap.set(pinAKey, adHocPin);
        this.graph.addPin(pinAKey);
      }
      if (!this.pinsMap.has(pinBKey)) {
        const adHocPin = new RuntimePin(wire.to, wire.toPin, 'io');
        this.pinsMap.set(pinBKey, adHocPin);
        this.graph.addPin(pinBKey);
      }

      this.graph.addWire(wire);
    }

    // 3. Traversal (BFS) to find connected components
    const visited = new Set<string>();
    let netIdCounter = 0;

    for (const pinKey of this.pinsMap.keys()) {
      if (visited.has(pinKey)) continue;

      // Start a new BFS queue for this disconnected node/pin
      const queue: string[] = [pinKey];
      visited.add(pinKey);

      const netPins: RuntimePin[] = [];
      const netWires = new Set<Wire>();

      while (queue.length > 0) {
        const currentPinKey = queue.shift()!;
        const rPin = this.pinsMap.get(currentPinKey)!;
        netPins.push(rPin);

        const edges = this.graph.getNeighbors(currentPinKey);
        for (const edge of edges) {
          netWires.add(edge.wire);

          if (!visited.has(edge.neighborPinKey)) {
            visited.add(edge.neighborPinKey);
            queue.push(edge.neighborPinKey);
          }
        }
      }

      // Create a net only if there is a connection (either multiple pins or at least one wire associated)
      // Every pin belongs to at least its own trivial net, but to make it clean:
      // Pins with no wires are kept in their single-pin nets, or ignored, but the prompt says:
      // "Every RuntimePin belongs to exactly one ElectricalNet."
      // So even single unconnected pins get a unique ElectricalNet!
      const netId = `net_${netIdCounter++}`;
      const net = new ElectricalNet(netId);

      for (const pin of netPins) {
        net.addPin(pin);
      }
      for (const wire of netWires) {
        net.addWire(wire);
      }

      this.netsMap.set(netId, net);
    }

    return Array.from(this.netsMap.values());
  }

  public getPin(pinKey: string): RuntimePin | undefined {
    return this.pinsMap.get(pinKey);
  }

  public getNet(netId: string): ElectricalNet | undefined {
    return this.netsMap.get(netId);
  }

  public getAllNets(): ElectricalNet[] {
    return Array.from(this.netsMap.values());
  }

  public getPinNet(pinKey: string): ElectricalNet | undefined {
    const pin = this.pinsMap.get(pinKey);
    if (!pin || !pin.netId) return undefined;
    return this.netsMap.get(pin.netId);
  }
}
