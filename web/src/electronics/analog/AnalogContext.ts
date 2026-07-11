export class AnalogContext {
  // Map from netId to node index (0 is GND)
  public netToNode = new Map<string, number>();
  public nodeToNet = new Map<number, string>();
  public numNodes = 1; // node 0 is always GND

  // Extra branch equations/current variables for voltage sources, op-amps, etc.
  public numVoltSources = 0;
  public voltSourceBranchMap = new Map<string, number>(); // compId -> branch index (0-indexed offset in voltage source equations)

  // Current solutions
  public nodeVoltages: number[] = []; // index maps to node index
  public branchCurrents: number[] = []; // index maps to branch offset

  // Historical simulation values (e.g. capacitor voltage, inductor current, wave phase)
  public history = new Map<string, any>();

  // Simulation time parameters
  public time = 0; // seconds
  public dt = 1e-4; // transient time step (100us)

  public reset(): void {
    this.netToNode.clear();
    this.nodeToNet.clear();
    this.numNodes = 1;
    this.numVoltSources = 0;
    this.voltSourceBranchMap.clear();
    this.nodeVoltages = [];
    this.branchCurrents = [];
    this.history.clear();
    this.time = 0;
  }

  public getOrCreateNode(netId: string): number {
    const upperId = netId.toUpperCase();
    if (upperId === 'GND' || upperId.includes('GND') || upperId === 'GND_REF') {
      return 0;
    }
    if (this.netToNode.has(netId)) {
      return this.netToNode.get(netId)!;
    }
    const idx = this.numNodes++;
    this.netToNode.set(netId, idx);
    this.nodeToNet.set(idx, netId);
    return idx;
  }

  public getNodeOfPin(compId: string, pinName: string, _context: any, connectivityEngine: any): number {
    const pinKey = `${compId}_${pinName.toUpperCase()}`;
    
    let net: any = undefined;

    try {
      const builder = connectivityEngine?.netBuilder;
      if (builder && typeof builder.getPinNet === 'function') {
        net = builder.getPinNet(pinKey);
      }
    } catch (err) {
      console.warn("getNodeOfPin connectivityEngine.netBuilder check error:", err);
    }

    try {
      if (!net && connectivityEngine && typeof connectivityEngine.getPinNet === 'function') {
        net = connectivityEngine.getPinNet(pinKey);
      }
    } catch (err) {
      console.warn("getNodeOfPin connectivityEngine.getPinNet check error:", err);
    }

    try {
      const netMgr = _context?.netManager;
      if (!net && netMgr && typeof netMgr.getPinNet === 'function') {
        net = netMgr.getPinNet(pinKey);
      }
    } catch (err) {
      console.warn("getNodeOfPin _context.netManager check error:", err);
    }

    try {
      if (!net && typeof window !== 'undefined') {
        const globalEngine = (window as any).__SSVisionLab_ConnectivityEngine;
        const builder = globalEngine?.netBuilder;
        if (builder && typeof builder.getPinNet === 'function') {
          net = builder.getPinNet(pinKey);
        }
      }
    } catch (err) {
      console.warn("getNodeOfPin globalEngine.netBuilder check error:", err);
    }

    try {
      if (!net && typeof window !== 'undefined') {
        const globalNetManager = (window as any).__SSVisionLab_NetManager;
        if (globalNetManager && typeof globalNetManager.getPinNet === 'function') {
          net = globalNetManager.getPinNet(pinKey);
        }
      }
    } catch (err) {
      console.warn("getNodeOfPin globalNetManager check error:", err);
    }

    if (!net) {
      // Create a virtual isolated net for floating pins
      return this.getOrCreateNode(`FLOAT_${compId}_${pinName}`);
    }
    return this.getOrCreateNode(net.id);
  }

  public getVoltage(node: number): number {
    if (node === 0) return 0;
    return this.nodeVoltages[node] || 0;
  }

  public getPinVoltage(compId: string, pinName: string, context: any, connectivityEngine: any): number {
    const node = this.getNodeOfPin(compId, pinName, context, connectivityEngine);
    return this.getVoltage(node);
  }
}
