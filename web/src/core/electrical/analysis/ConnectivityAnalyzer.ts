import { NetBuilder } from '../graph/NetBuilder';
import { Wire } from '../../../types';

export class ConnectivityAnalyzer {
  constructor(private readonly netBuilder: NetBuilder) {}

  /**
   * Checks if two pins are electrically connected.
   */
  public areConnected(pinKeyA: string, pinKeyB: string): boolean {
    const netA = this.netBuilder.getPinNet(pinKeyA);
    const netB = this.netBuilder.getPinNet(pinKeyB);
    if (!netA || !netB) return false;
    return netA.id === netB.id;
  }

  /**
   * Returns all pins that are electrically connected to the target pin.
   */
  public getConnectedPins(pinKey: string): string[] {
    const net = this.netBuilder.getPinNet(pinKey);
    if (!net) return [];
    return net.pins.map(p => p.pinKey);
  }

  /**
   * Uses BFS to find a path of wires connecting pinKeyA and pinKeyB.
   * Returns an array of wires forming the path.
   */
  public getPath(pinKeyA: string, pinKeyB: string): Wire[] {
    const pA = pinKeyA.toUpperCase();
    const pB = pinKeyB.toUpperCase();

    if (pA === pB) return [];

    // Simple BFS on the nets to find the wire path
    const visited = new Set<string>();
    const queue: { currentPinKey: string; path: Wire[] }[] = [
      { currentPinKey: pA, path: [] }
    ];
    visited.add(pA);

    const nets = this.netBuilder.getAllNets();
    // Pre-build adjacency list specifically with wires
    const pinAdjacency = new Map<string, { neighbor: string; wire: Wire }[]>();
    for (const net of nets) {
      for (const wire of net.wires) {
        const wirePinA = `${wire.from}_${wire.fromPin.toUpperCase()}`;
        const wirePinB = `${wire.to}_${wire.toPin.toUpperCase()}`;

        if (!pinAdjacency.has(wirePinA)) pinAdjacency.set(wirePinA, []);
        if (!pinAdjacency.has(wirePinB)) pinAdjacency.set(wirePinB, []);

        pinAdjacency.get(wirePinA)!.push({ neighbor: wirePinB, wire });
        pinAdjacency.get(wirePinB)!.push({ neighbor: wirePinA, wire });
      }
    }

    while (queue.length > 0) {
      const { currentPinKey, path } = queue.shift()!;

      if (currentPinKey === pB) {
        return path;
      }

      const options = pinAdjacency.get(currentPinKey) || [];
      for (const opt of options) {
        if (!visited.has(opt.neighbor)) {
          visited.add(opt.neighbor);
          queue.push({
            currentPinKey: opt.neighbor,
            path: [...path, opt.wire]
          });
        }
      }
    }

    return [];
  }
}
