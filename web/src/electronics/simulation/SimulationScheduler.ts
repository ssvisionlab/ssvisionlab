import { SimulationComponent } from './SimulationComponent';
import { SimulationContext } from './SimulationContext';
import { SimulationTick } from './SimulationTick';
import { SimulationDebugger } from './debugger/SimulationDebugger';
import { AnalogSimulationManager } from '../analog/AnalogSimulationManager';
import { ElectricalConnectivityEngine } from '../electrical/ElectricalConnectivityEngine';
import { SignalState } from './SignalState';

export class SimulationScheduler {
  private readonly context: SimulationContext;

  constructor(context: SimulationContext) {
    this.context = context;
  }

  /**
   * Registers a simulation component into the registry.
   */
  public registerComponent(component: SimulationComponent): void {
    this.context.simulationRegistry.register(component);
  }

  /**
   * Unregisters a simulation component by ID.
   */
  public unregisterComponent(componentId: string): void {
    this.context.simulationRegistry.unregister(componentId);
  }

  /**
   * Clears all simulation components.
   */
  public clearComponents(): void {
    this.context.simulationRegistry.clear();
  }

  /**
   * Gets all active simulation components.
   */
  public getComponents(): SimulationComponent[] {
    return this.context.simulationRegistry.getAllComponents();
  }

  /**
   * Run a single discrete tick deterministically.
   */
  public tick(deltaTimeNs: number): SimulationTick {
    const tickNumber = this.context.tickCounter + 1;
    const nextTime = this.context.simulationTime + deltaTimeNs;

    const tick: SimulationTick = {
      tickNumber,
      simulationTime: nextTime,
      deltaTime: deltaTimeNs
    };

    // Update simulation context state
    this.context.tickCounter = tickNumber;
    this.context.simulationTime = nextTime;

    // --- SPRINT W3.0.2 NET STATE ENGINE SIMULATION FLOW ---
    
    // 1. Clear temporary driver information in NetStateManager
    this.context.netStateManager.clear();

    const components = this.context.simulationRegistry.getAllComponents();

    // 2. Evaluate all active simulation components (Read input net states, store pending outputs internally)
    for (const comp of components) {
      try {
        comp.evaluate(this.context);
        SimulationDebugger.getInstance().logComponentEvaluated(comp.id, comp.constructor.name);
      } catch (err) {
        console.error(`Error evaluating simulation component "${comp.id}":`, err);
      }
    }

    // 3. Commit pending outputs to the NetStateManager (Deterministic publish)
    for (const comp of components) {
      try {
        comp.commit(this.context);
        SimulationDebugger.getInstance().logComponentCommitted(comp.id, comp.constructor.name);
      } catch (err) {
        console.error(`Error committing simulation component "${comp.id}":`, err);
      }
    }

    // 3.5. Execute Analog and Mixed-Signal Nodal Matrix Solver
    try {
      AnalogSimulationManager.getInstance().tick(this.context, deltaTimeNs);
    } catch (err: any) {
      console.error("Error executing Analog & Mixed-Signal Solver tick:", err?.message || err, err?.stack);
    }

    // 4. Resolve every Net & Store final Net state
    this.context.netStateManager.resolveNets();

    // Print initial simulation snapshot on first tick without flooding 60fps console logs
    if (tickNumber === 1) {
      console.group(`=== [SSVisionLab] Simulation Tick #${tickNumber} Debug Logs ===`);
      for (const comp of components) {
        const workspaceComp = this.context.workspace.componentManager.getComponent(comp.id);
        if (workspaceComp) {
          if (workspaceComp.definitionId === 'battery') {
            console.log(`Battery [${comp.id}] -> Driving positive (+) pin HIGH, negative (-) pin LOW`);
          } else if (
            workspaceComp.definitionId === 'switch' ||
            workspaceComp.definitionId === 'switch_spst' ||
            workspaceComp.definitionId === 'spst_switch' ||
            workspaceComp.definitionId === 'push_button'
          ) {
            const isClosed = workspaceComp.properties.state === true ||
                             workspaceComp.properties.state === 'on' ||
                             workspaceComp.properties.state === 'closed' ||
                             workspaceComp.properties.state === 1 ||
                             !!workspaceComp.properties.closed;
            console.log(`Switch [${comp.id}] -> State: ${isClosed ? 'CLOSED' : 'OPEN'}`);
          } else if (workspaceComp.definitionId === 'led') {
            console.log(`LED [${comp.id}] -> State: ${workspaceComp.properties.on ? 'ON (Illuminated)' : workspaceComp.properties.broken ? 'BROKEN' : 'OFF'}`);
          }
        }
      }

      const netStates = this.context.netStateManager.getAllNetStates();
      console.log("Net States:");
      netStates.forEach(ns => {
        console.log(`  Net ID: ${ns.netId} -> Resolved State: ${ns.state}`);
      });
      console.groupEnd();
      this.context.netStateManager.logDebugState();
    }

    // --- SPRINT W3.1.2 ARCHITECTURAL TRACE INSTRUMENTATION ---
    if (tickNumber === 1) {
      const workspaceComponents = this.context.workspace.componentManager.getAllComponents();
      const simComponents = this.context.simulationRegistry.getAllComponents();

      // (1) component registration
      if (workspaceComponents.length > 0 && simComponents.length === 0) {
        throw new Error("Architectural Trace Stage (1) Failed: Component registration failed. Workspace has active components, but 0 are registered in the SimulationRegistry.");
      }

      // (2) net graph construction
      const connectivityEngine = ElectricalConnectivityEngine.getInstance();
      const netBuilder = connectivityEngine.netBuilder;
      const graphKeys = netBuilder.graph.getPinKeys();
      if (workspaceComponents.length > 0 && graphKeys.length === 0) {
        throw new Error("Architectural Trace Stage (2) Failed: Net graph construction failed. No pins exist in the shared ConnectivityGraph.");
      }

      // (3) battery driver registration into NetBuilder
      const hasBatteryInWorkspace = workspaceComponents.some(c => c.definitionId === 'battery');
      if (hasBatteryInWorkspace) {
        const batterySimComp = simComponents.find(c => {
          const wsComp = this.context.workspace.componentManager.getComponent(c.id);
          return wsComp && wsComp.definitionId === 'battery';
        });
        if (!batterySimComp) {
          throw new Error("Architectural Trace Stage (1) Failed: Battery is present in workspace but not registered in SimulationRegistry.");
        }
        
        const allNetStates = this.context.netStateManager.getAllNetStates();
        const hasBatteryDriver = allNetStates.some(ns =>
          ns.drivers.some(d => d.componentId === batterySimComp.id)
        );
        if (!hasBatteryDriver) {
          throw new Error("Architectural Trace Stage (3) Failed: Battery driver registration into NetBuilder failed. Battery is active but no drivers were registered in the NetStateManager.");
        }
      }

      // (4) net resolution
      if (hasBatteryInWorkspace) {
        const allStates = this.context.netStateManager.getAllNetStates();
        const activeDrivenNets = allStates.filter(ns =>
          ns.state === SignalState.HIGH || ns.state === SignalState.LOW
        );
        if (activeDrivenNets.length === 0) {
          throw new Error("Architectural Trace Stage (4) Failed: Net resolution failed. Battery is present but 0 nets resolved to HIGH or LOW.");
        }
      }

      // (5) passive component stamping
      const hasAnalogInWorkspace = workspaceComponents.some(c => {
        const id = c.definitionId.toLowerCase();
        return (
          id.includes('analog') ||
          id.includes('voltage') ||
          id.includes('current_source') ||
          id.includes('pulse') ||
          id.includes('sine') ||
          id.includes('triangle') ||
          id.includes('square') ||
          id.startsWith('bjt_') ||
          id.startsWith('mosfet_') ||
          id.startsWith('jfet_') ||
          id.includes('bridge')
        );
      });
      if (hasAnalogInWorkspace) {
        const analogManager = AnalogSimulationManager.getInstance();
        if (analogManager.stampedComponentsCount === 0 || !analogManager.lastSolveSuccess) {
          throw new Error("Architectural Trace Stage (5) Failed: Passive component stamping failed. Analog/mixed-signal components are present but solver did not stamp/solve them.");
        }
      }

      // (6) LED/diode state evaluation
      const ledComponents = simComponents.filter(c => {
        const wsComp = this.context.workspace.componentManager.getComponent(c.id);
        return wsComp && wsComp.definitionId === 'led';
      });
      if (ledComponents.length > 0) {
        for (const led of ledComponents) {
          const wsComp = this.context.workspace.componentManager.getComponent(led.id);
          if (wsComp) {
            const anodePin = wsComp.pins.find(p => {
              const pinId = p.definition?.id || '';
              const pinName = p.name || '';
              const lowerName = pinName.toLowerCase();
              return (
                pinId.endsWith('_anode') ||
                pinId.endsWith('_1') ||
                pinId.endsWith('_a') ||
                lowerName === 'anode' ||
                lowerName === 'a' ||
                lowerName === '1'
              );
            });
            const cathodePin = wsComp.pins.find(p => {
              const pinId = p.definition?.id || '';
              const pinName = p.name || '';
              const lowerName = pinName.toLowerCase();
              return (
                pinId.endsWith('_cathode') ||
                pinId.endsWith('_2') ||
                pinId.endsWith('_k') ||
                lowerName === 'cathode' ||
                lowerName === 'k' ||
                lowerName === '2'
              );
            });
            if (!anodePin || !cathodePin) {
              throw new Error("Architectural Trace Stage (6) Failed: LED component is present but its anode/cathode pins cannot be matched.");
            }
          }
        }
      }
    }

    return tick;
  }
}
