import { Workspace } from '../../editor/workspace/Workspace';
import { ElectricalConnectivityEngine } from '../electrical/ElectricalConnectivityEngine';
import { SimulationStateManager, SimulationState } from './SimulationState';
import { SimulationEventEmitter } from './SimulationEvents';
import { SimulationContext } from './SimulationContext';

export class SimulationEngine {
  private static instance: SimulationEngine | null = null;

  public readonly stateManager = new SimulationStateManager();
  public readonly events = new SimulationEventEmitter();
  private context: SimulationContext | null = null;
  private animationFrameId: number | null = null;

  private constructor() {
    // Registered on window for dynamic browser console debug query accessibility
    if (typeof window !== 'undefined') {
      (window as any).__SSVisionLab_SimulationEngine = this;
    }
  }

  public static getInstance(): SimulationEngine {
    if (!SimulationEngine.instance) {
      SimulationEngine.instance = new SimulationEngine();
    }
    return SimulationEngine.instance;
  }

  public setContext(workspace: Workspace): void {
    const comps = workspace.componentManager.getAllComponents();
    const wires = workspace.wireManager ? workspace.wireManager.getWires() : [];
    this.context = new SimulationContext(workspace, comps, wires);
  }

  public getContext(): SimulationContext | null {
    return this.context;
  }

  public get state(): Readonly<SimulationState> {
    return this.stateManager.getState();
  }

  /**
   * Run the simulation immediately and start stepping.
   */
  public run(): void {
    if (!this.context) {
      console.warn('SimulationEngine: Run called without setting workspace context first.');
      return;
    }

    this.stateManager.setRunState('running');
    this.events.emit('stateChange', this.state, { reason: 'run' });
    this.events.emit('SimulationStarted', this.state);
    if (this.context.workspace) {
      this.context.workspace.emit('SimulationStarted', { state: this.state });
    }

    // Force an immediate solver cycle
    this.solve();

    // Start a simple real-time elapsed scheduler update loop
    this.startLoop();
  }

  /**
   * Stop the simulation. Keep current values intact.
   */
  public stop(): void {
    this.stateManager.setRunState('stopped');
    this.stopLoop();
    this.events.emit('stateChange', this.state, { reason: 'stop' });
    this.events.emit('SimulationStopped', this.state);
    if (this.context && this.context.workspace) {
      this.context.workspace.emit('SimulationStopped', { state: this.state });
    }
  }

  /**
   * Reset the simulation. Reset simulated time, turn all LEDs off, clear active events.
   */
  public reset(): void {
    this.stopLoop();
    this.stateManager.reset();

    if (this.context) {
      const components = this.context.components;
      components.forEach(comp => {
        if (comp.definitionId === 'led') {
          comp.properties.on = false;
        }
      });
      // Force workspace visual sync
      this.context.workspace.emit('stateRestore', { reason: 'simulation' });
    }

    this.events.emit('reset', this.state);
    this.events.emit('stateChange', this.state, { reason: 'reset' });
  }

  /**
   * Single solver / step action. Can be invoked manually.
   */
  public step(durationNs = 1000): void {
    if (!this.context) return;

    const currentNs = this.state.simulatedTimeNs;
    const realMs = this.state.realTimeMs;

    this.stateManager.updateTime(currentNs + durationNs, realMs + (durationNs / 1000000));
    
    // Run the solver to resolve any passive path changes
    this.solve();

    this.events.emit('step', this.state, { stepDurationNs: durationNs });
    this.events.emit('SimulationTick', this.state, { durationNs });
    if (this.context.workspace) {
      this.context.workspace.emit('SimulationTick', { state: this.state, durationNs });
    }
  }

  /**
   * Solves the connected circuit using double-directed BFS.
   * Updates properties of LED components immediately and triggers rendering update.
   */
  public solve(): Set<string> {
    if (!this.context) return new Set();

    const components = this.context.workspace.componentManager.getAllComponents();
    this.context.setComponents(components);

    const wires = this.context.workspace.wireManager ? this.context.workspace.wireManager.getWires() : [];
    this.context.setWires(wires);

    const connectivityEngine = ElectricalConnectivityEngine.getInstance();
    connectivityEngine.rebuild(components as any, wires);

    const adj = new Map<string, string[]>();

    const addEdge = (u: string, v: string) => {
      u = u.toUpperCase();
      v = v.toUpperCase();
      if (!adj.has(u)) adj.set(u, []);
      if (!adj.has(v)) adj.set(v, []);
      adj.get(u)!.push(v);
    };

    const getNetIdOfPin = (compId: string, pinName: string): string | null => {
      const pinKey = `${compId}_${pinName.toUpperCase()}`;
      const net = connectivityEngine.netBuilder.getPinNet(pinKey);
      return net ? net.id : null;
    };

    // First, map ground nodes to a virtual GND_REF net node
    components.forEach(comp => {
      if (comp.definitionId === 'ground') {
        const netGnd = getNetIdOfPin(comp.id, 'gnd');
        if (netGnd) {
          addEdge(netGnd, 'GND_REF');
          addEdge('GND_REF', netGnd);
        }
      }
    });

    components.forEach(comp => {
      if (comp.definitionId === 'resistor') {
        const net1 = getNetIdOfPin(comp.id, 'p1');
        const net2 = getNetIdOfPin(comp.id, 'p2');
        if (net1 && net2) {
          addEdge(net1, net2);
          addEdge(net2, net1);
        }
      } else if (comp.definitionId === 'switch') {
        if (comp.properties.closed) {
          const net1 = getNetIdOfPin(comp.id, 'p1');
          const net2 = getNetIdOfPin(comp.id, 'p2');
          if (net1 && net2) {
            addEdge(net1, net2);
            addEdge(net2, net1);
          }
        }
      } else if (comp.definitionId === 'led') {
        const netAnode = getNetIdOfPin(comp.id, 'anode');
        const netCathode = getNetIdOfPin(comp.id, 'cathode');
        if (netAnode && netCathode) {
          if (!adj.has(netAnode.toUpperCase())) {
            adj.set(netAnode.toUpperCase(), []);
          }
          adj.get(netAnode.toUpperCase())!.push(netCathode.toUpperCase());
        }
      }
    });

    const batteries = components.filter(c => c.definitionId === 'battery');
    const onLeds = new Set<string>();

    batteries.forEach(bat => {
      const netPos = getNetIdOfPin(bat.id, 'positive');
      const netNeg = getNetIdOfPin(bat.id, 'negative');

      if (!netPos || !netNeg) return;

      const posStart = netPos.toUpperCase();
      const negTarget = netNeg.toUpperCase();

      // If Battery Negative is connected to ground, we also connect negative pin net to GND_REF
      // (This makes ground work as a return path to battery negative!)
      const isNegativeConnectedToGround = Array.from(adj.keys()).includes('GND_REF');
      if (isNegativeConnectedToGround) {
        addEdge(negTarget, 'GND_REF');
        addEdge('GND_REF', negTarget);
      }

      // BFS 1: Find all nets reachable from Battery +
      const reachableFromPos = new Set<string>();
      const queuePos: string[] = [posStart];
      reachableFromPos.add(posStart);

      while (queuePos.length > 0) {
        const curr = queuePos.shift()!;
        const neighbors = adj.get(curr) || [];
        neighbors.forEach(n => {
          if (!reachableFromPos.has(n)) {
            reachableFromPos.add(n);
            queuePos.push(n);
          }
        });
      }

      // BFS 2: Backwards BFS from Battery - (reversing directional edges)
      const revAdj = new Map<string, string[]>();
      for (const [u, neighbors] of adj.entries()) {
        neighbors.forEach(v => {
          if (!revAdj.has(v)) revAdj.set(v, []);
          revAdj.get(v)!.push(u);
        });
      }

      const reachableToNeg = new Set<string>();
      const queueNeg: string[] = [negTarget];
      reachableToNeg.add(negTarget);

      while (queueNeg.length > 0) {
        const curr = queueNeg.shift()!;
        const neighbors = revAdj.get(curr) || [];
        neighbors.forEach(n => {
          if (!reachableToNeg.has(n)) {
            reachableToNeg.add(n);
            queueNeg.push(n);
          }
        });
      }

      components.forEach(comp => {
        if (comp.definitionId === 'led') {
          const netAnode = getNetIdOfPin(comp.id, 'anode');
          const netCathode = getNetIdOfPin(comp.id, 'cathode');
          if (netAnode && netCathode) {
            const anodeNetUpper = netAnode.toUpperCase();
            const cathodeNetUpper = netCathode.toUpperCase();
            if (reachableFromPos.has(anodeNetUpper) && reachableToNeg.has(cathodeNetUpper)) {
              onLeds.add(comp.id);
            }
          }
        }
      });
    });

    // Update LED visual state immediately
    components.forEach(comp => {
      if (comp.definitionId === 'led') {
        const nextOn = onLeds.has(comp.id);
        if (comp.properties.on !== nextOn) {
          comp.properties.on = nextOn;
          this.events.emit('DeviceStateChanged', this.state, { componentId: comp.id, key: 'on', value: nextOn });
          if (this.context && this.context.workspace) {
            this.context.workspace.emit('DeviceStateChanged', { componentId: comp.id, key: 'on', value: nextOn });
          }
        }
      }
    });

    this.stateManager.setActiveLedsCount(onLeds.size);
    this.events.emit('ledUpdate', this.state, { onLeds: Array.from(onLeds) });

    // Sync rendering
    this.context.workspace.emit('stateRestore', { reason: 'simulation' });

    return onLeds;
  }

  private startLoop(): void {
    this.stopLoop();
    let lastTime = Date.now();

    const tick = () => {
      if (this.state.runState !== 'running') return;
      const now = Date.now();
      const dtMs = now - lastTime;
      lastTime = now;

      // 1 millisecond real time = 1000 nanoseconds simulated time (scaled for convenience)
      this.step(dtMs * 1000);

      this.animationFrameId = requestAnimationFrame(tick);
    };

    this.animationFrameId = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
  }
}
