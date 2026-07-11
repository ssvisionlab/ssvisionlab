import type { SignalState, Wire, Component } from '../../types';
import { ElectricalConnectivityEngine } from './ElectricalConnectivityEngine';
import { NetManager } from './NetManager';

export class NetlistGraph {
  private pinToNet: Map<string, string> = new Map(); // pinKey -> netId
  private netValues: Map<string, SignalState> = new Map(); // netId -> value
  private netToPins: Map<string, Set<string>> = new Map(); // netId -> Set<pinKey>

  private getPinKey(compId: string, pinName: string): string {
    return `${compId}_${pinName.toUpperCase()}`;
  }

  public clear() {
    this.pinToNet.clear();
    this.netValues.clear();
    this.netToPins.clear();
  }

  public rebuild(wires: Wire[], components: Component[] = []) {
    this.clear();
    let netIdCounter = 0;

    // Trigger our newly introduced Generic Electrical Connectivity Engine
    try {
      ElectricalConnectivityEngine.getInstance().rebuild(components, wires);
      NetManager.getInstance().rebuild(components, wires);
    } catch (err) {
      console.error('Error rebuilding generic electrical connectivity engine:', err);
    }

    wires.forEach(w => {
      const pinA = this.getPinKey(w.from, w.fromPin);
      const pinB = this.getPinKey(w.to, w.toPin);

      const netA = this.pinToNet.get(pinA);
      const netB = this.pinToNet.get(pinB);

      if (!netA && !netB) {
        const netId = `net_${netIdCounter++}`;
        const pinSet = new Set<string>([pinA, pinB]);
        this.netToPins.set(netId, pinSet);
        this.pinToNet.set(pinA, netId);
        this.pinToNet.set(pinB, netId);
        this.netValues.set(netId, 'High-Z');
      } else if (netA && !netB) {
        this.netToPins.get(netA)?.add(pinB);
        this.pinToNet.set(pinB, netA);
      } else if (!netA && netB) {
        this.netToPins.get(netB)?.add(pinA);
        this.pinToNet.set(pinA, netB);
      } else if (netA && netB && netA !== netB) {
        const pinsInB = this.netToPins.get(netB);
        if (pinsInB) {
          pinsInB.forEach(p => {
            this.pinToNet.set(p, netA);
            this.netToPins.get(netA)?.add(p);
          });
        }
        this.netToPins.delete(netB);
        this.netValues.delete(netB);
      }
    });
  }

  public getPinValue(compId: string, pinName: string): SignalState {
    const key = this.getPinKey(compId, pinName);
    const netId = this.pinToNet.get(key);
    if (!netId) return 'High-Z';
    return this.netValues.get(netId) ?? 'High-Z';
  }

  public getConnectedPins(compId: string, pinName: string): string[] {
    const key = this.getPinKey(compId, pinName);
    const netId = this.pinToNet.get(key);
    if (!netId) return [];
    const pins = this.netToPins.get(netId);
    return pins ? Array.from(pins) : [];
  }

  public setPinValue(compId: string, pinName: string, val: SignalState) {
    const key = this.getPinKey(compId, pinName);
    const netId = this.pinToNet.get(key);
    if (netId) {
      this.netValues.set(netId, val);
    }
  }
}
