import { Wire } from '../../types';
import { Net } from './Net';
import { NetNode } from './NetNode';
import { ConnectivityGraph } from './ConnectivityGraph';
import { ElectricalConnectivityEngine } from './ElectricalConnectivityEngine';

export class NetManager {
  private static instance: NetManager | null = null;

  private lastHash: string = '';
  private readonly _nets = new Map<string, Net>();
  private readonly _nodes = new Map<string, NetNode>();

  private constructor() {
    // Expose on window for easy browser console debug queries
    if (typeof window !== 'undefined') {
      (window as any).__SSVisionLab_NetManager = this;
    }
  }

  public get graph(): ConnectivityGraph {
    return ElectricalConnectivityEngine.getInstance().netBuilder.graph;
  }

  public static getInstance(): NetManager {
    if (!NetManager.instance) {
      NetManager.instance = new NetManager();
    }
    return NetManager.instance;
  }

  /**
   * Rebuild the connectivity graph and nets based on current components and wires.
   */
  public rebuild(components: any[], wires: Wire[]): Net[] {
    this._nets.clear();
    this._nodes.clear();

    // 1. Rebuild the single shared ElectricalConnectivityEngine
    const engine = ElectricalConnectivityEngine.getInstance();
    const electricalNets = engine.rebuild(components, wires);

    // 2. Map ElectricalNets to Nets and RuntimePins to NetNodes
    for (const eNet of electricalNets) {
      const net = new Net(eNet.id);
      for (const pin of eNet.pins) {
        net.addPin(pin.pinKey);
        // Create/store NetNode
        const node = new NetNode(pin.componentId, pin.pinName);
        this._nodes.set(pin.pinKey, node);
      }
      for (const w of eNet.wires) {
        net.addWire(w);
      }
      this._nets.set(eNet.id, net);
    }

    // Log the rebuilt state to the console as requested by DEBUG SUPPORT if it changed
    const currentHash = `${components.length}_${wires.length}_${wires.map(w => w.id).join(',')}_${components.map(c => `${c.id}:${c.transform?.position?.x ?? c.x ?? 0},${c.transform?.position?.y ?? c.y ?? 0}`).join(',')}`;
    if (currentHash !== this.lastHash) {
      this.lastHash = currentHash;
      this.logDebugState();
    }

    return this.getAllNets();
  }

  public getNet(netId: string): Net | undefined {
    return this._nets.get(netId);
  }

  public getAllNets(): Net[] {
    return Array.from(this._nets.values());
  }

  public getPinNet(pinKey: string): Net | undefined {
    for (const net of this._nets.values()) {
      if (net.connectedPins.has(pinKey)) {
        return net;
      }
    }
    return undefined;
  }

  public getWireNet(wireId: string): Net | undefined {
    for (const net of this._nets.values()) {
      for (const w of net.connectedWires) {
        if (w.id === wireId) {
          return net;
        }
      }
    }
    return undefined;
  }

  public getNode(pinKey: string): NetNode | undefined {
    return this._nodes.get(pinKey);
  }

  /**
   * DEBUG SUPPORT: Console logging of Nets, Pins, and Wires.
   */
  public logDebugState(): void {
    if (process.env.NODE_ENV === 'production') return;
    console.group('=== [SSVisionLab] NetManager Connectivity Graph Foundation Debug ===');
    console.log(`Net Count: ${this._nets.size}`);
    
    this._nets.forEach(net => {
      console.group(`Net ID: ${net.id} | Pins Count: ${net.connectedPins.size} | Wires Count: ${net.connectedWires.size}`);
      console.log('Connected Pins (Keys):', Array.from(net.connectedPins).join(', '));
      console.log('Connected Wires (IDs):', Array.from(net.connectedWires).map(w => `${w.id} (${w.from}:${w.fromPin} <-> ${w.to}:${w.toPin})`).join(', '));
      console.groupEnd();
    });
    console.groupEnd();
  }
}
