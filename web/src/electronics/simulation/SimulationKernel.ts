import { Workspace } from '../../editor/workspace/Workspace';
import { NetManager } from '../electrical/NetManager';
import { SimulationContext } from './SimulationContext';
import { SimulationScheduler } from './SimulationScheduler';
import { SimulationEvent, SimulationEventName, SimulationStateName } from './SimulationEvent';
import { NetStateManager } from './NetStateManager';
import { AnalogSimulationManager } from '../analog/AnalogSimulationManager';
import { clearComponentSimulationState, clearWireSimulationState } from '../electrical/realWorldSpecs';

export type SimulationKernelListener = (event: SimulationEvent) => void;

export class SimulationKernel {
  private static instance: SimulationKernel | null = null;

  private state: SimulationStateName = 'STOPPED';
  private context: SimulationContext | null = null;
  private scheduler: SimulationScheduler | null = null;
  private readonly listeners: Map<SimulationEventName, Set<SimulationKernelListener>> = new Map();
  private intervalId: any = null;
  private readonly tickIntervalMs: number = 16; // Approx 60 frames per second
  private readonly tickIntervalNs: number = 1000000; // 1 millisecond (1M nanoseconds) simulated time per step
  private readonly netStateManager: NetStateManager = new NetStateManager();

  private constructor() {
    if (typeof window !== 'undefined') {
      (window as any).__SSVisionLab_SimulationKernel = this;
    }

    this.netStateManager.addListener((netId, oldState, newState) => {
      this.emit('NetStateChanged', { netId, oldState, newState });
    });
  }

  public static getInstance(): SimulationKernel {
    if (!SimulationKernel.instance) {
      SimulationKernel.instance = new SimulationKernel();
    }
    return SimulationKernel.instance;
  }

  public getNetStateManager(): NetStateManager {
    return this.netStateManager;
  }

  public setContext(workspace: Workspace): void {
    const netManager = NetManager.getInstance();
    const registry = workspace.componentManager.getRegistry();
    
    this.context = new SimulationContext(workspace, netManager, registry);
    this.context.setNetStateManager(this.netStateManager);
    this.scheduler = new SimulationScheduler(this.context);

    // Bootstrap simulation components from the placed components
    this.syncComponentsWithWorkspace();
  }

  public getContext(): SimulationContext | null {
    return this.context;
  }

  public getScheduler(): SimulationScheduler | null {
    return this.scheduler;
  }

  public getState(): SimulationStateName {
    return this.state;
  }

  public addListener(event: SimulationEventName, listener: SimulationKernelListener): () => void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(listener);

    return () => {
      this.listeners.get(event)?.delete(listener);
    };
  }

  private emit(event: SimulationEventName, details?: Record<string, any>): void {
    const set = this.listeners.get(event);
    if (!set) return;

    const kernelEvent: SimulationEvent = {
      type: event,
      timestamp: Date.now(),
      state: this.state,
      tickCounter: this.context?.tickCounter || 0,
      simulationTime: this.context?.simulationTime || 0,
      details
    };

    for (const listener of set) {
      try {
        listener(kernelEvent);
      } catch (err) {
        console.error(`SimulationKernel event listener error for "${event}":`, err);
      }
    }

    // Bridge the events to the workspace as well
    if (this.context?.workspace) {
      this.context.workspace.emit(event as any, kernelEvent);
    }
  }

  /**
   * Synchronizes workspace component instances into simulation components
   */
  public syncComponentsWithWorkspace(): void {
    if (!this.context || !this.scheduler) return;

    this.netStateManager.rebuild();
    this.context.simulationRegistry.rebuild(this.context);
  }

  /**
   * Starts the simulation kernel execution.
   */
  public start(): void {
    if (!this.context) {
      console.warn('SimulationKernel: cannot start without setting workspace context.');
      return;
    }

    if (this.state === 'RUNNING') return;

    this.state = 'RUNNING';
    this.emit('SimulationStarted');

    // Run active circuit solver for compatibility and instant visual updates
    this.runSolver();

    // Start discrete deterministic tick polling
    this.startTicker();
  }

  /**
   * Stops the simulation kernel execution.
   */
  public stop(): void {
    if (this.state === 'STOPPED') return;

    this.stopTicker();
    this.state = 'STOPPED';
    this.emit('SimulationStopped');
  }

  /**
   * Pauses the simulation kernel execution.
   */
  public pause(): void {
    if (this.state !== 'RUNNING') return;

    this.stopTicker();
    this.state = 'PAUSED';
    this.emit('SimulationPaused');
  }

  /**
   * Resumes the paused simulation kernel execution.
   */
  public resume(): void {
    if (this.state !== 'PAUSED') return;

    this.state = 'RUNNING';
    this.emit('SimulationResumed');
    this.startTicker();
  }

  /**
   * Advances the simulation by a single discrete tick.
   */
  public step(durationNs: number = this.tickIntervalNs): void {
    if (!this.context || !this.scheduler) return;

    const previousState = this.state;
    this.state = 'STEPPING';

    // Synchronize workspace components on manual stepping
    this.syncComponentsWithWorkspace();

    const tick = this.scheduler.tick(durationNs);

    // Solve connections & propagate properties for backwards compatibility
    this.runSolver();

    // Revert/restore state
    if (previousState === 'RUNNING') {
      this.state = 'RUNNING';
    } else {
      this.state = 'PAUSED';
    }

    this.emit('TickCompleted', { tick });
  }

  /**
   * Resets the entire simulation context, time, ticks, and component states.
   */
  public reset(): void {
    if (!this.context || !this.scheduler) return;

    this.stopTicker();
    this.state = 'RESETTING';

    // Reset metrics
    this.context.simulationTime = 0;
    this.context.tickCounter = 0;
    this.context.eventQueue = [];

    // Reset Net states
    this.netStateManager.reset();

    // Reset all components
    const simComponents = this.scheduler.getComponents();
    for (const comp of simComponents) {
      try {
        comp.reset();
      } catch (err) {
        console.error(`Error resetting component "${comp.id}":`, err);
      }
    }

    // Force all components & wires back to clean healthy baseline (repairs broken LEDs, blown fuses, sparks, burned wires, etc.)
    const components = this.context.workspace.componentManager.getAllComponents();
    components.forEach(comp => clearComponentSimulationState(comp));
    const wires = this.context.workspace.wireManager?.getWires?.() || [];
    wires.forEach((w: any) => clearWireSimulationState(w));

    (this.context.workspace as any).simulationSummary = null;
    AnalogSimulationManager.getInstance().reset();

    this.runSolver();

    this.state = 'STOPPED';
    this.emit('SimulationReset');

    // Notify workspace to sync rendering
    this.context.workspace.emit('stateRestore', { reason: 'simulation' });
  }

  private startTicker(): void {
    this.stopTicker();
    this.intervalId = setInterval(() => {
      this.step();
    }, this.tickIntervalMs);
  }

  private stopTicker(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  private runSolver(): void {
    if (!this.context) return;
    try {
      const engine = (window as any).__SSVisionLab_SimulationEngine;
      if (engine && typeof engine.solve === 'function') {
        engine.solve();
      }
    } catch (err) {
      console.error('SimulationKernel solver run failed:', err);
    }
  }
}
