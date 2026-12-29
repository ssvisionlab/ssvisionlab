import { Workspace } from '../../editor/workspace/Workspace';
import { SimulationStateManager, SimulationState } from './SimulationState';
import { SimulationEventEmitter } from './SimulationEvents';
import { SimulationContext } from './SimulationContext';
import { SimulationKernel } from './SimulationKernel';

export class SimulationEngine {
  private static instance: SimulationEngine | null = null;

  public readonly stateManager = new SimulationStateManager();
  public readonly events = new SimulationEventEmitter();
  private context: SimulationContext | null = null;
  private isSolving = false;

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
    const kernel = SimulationKernel.getInstance();
    kernel.setContext(workspace);
    this.context = kernel.getContext();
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
    const kernel = SimulationKernel.getInstance();
    if (!kernel.getContext() && this.context && this.context.workspace) {
      kernel.setContext(this.context.workspace);
    }

    this.stateManager.setRunState('running');
    kernel.start();

    this.events.emit('stateChange', this.state, { reason: 'run' });
    this.events.emit('SimulationStarted', this.state);
    if (this.context && this.context.workspace) {
      this.context.workspace.emit('SimulationStarted', { state: this.state });
    }
  }

  /**
   * Stop the simulation. Keep current values intact.
   */
  public stop(): void {
    const kernel = SimulationKernel.getInstance();
    kernel.stop();

    if (this.context && this.context.workspace) {
      const comps = this.context.workspace.componentManager.getAllComponents();
      comps.forEach((comp) => {
        if (comp.definitionId === 'led' && comp.properties) {
          comp.properties.on = false;
          comp.properties.brightness = 0;
        }
      });
      const prevSummary = (this.context.workspace as any).simulationSummary;
      if (prevSummary) {
        const idleFlows: Record<string, any> = {};
        for (const [wid, wf] of Object.entries<any>(prevSummary.wireFlows || {})) {
          idleFlows[wid] = { ...wf, currentMa: 0, state: 'idle' };
        }
        (this.context.workspace as any).simulationSummary = {
          ...prevSummary,
          loopState: 'IDLE',
          statusLabel: 'IDLE',
          totalCurrentMa: 0,
          activeLedsCount: 0,
          wireFlows: idleFlows,
        };
      }
      this.context.workspace.emit('stateRestore', { reason: 'simulation' });
    }

    this.stateManager.setRunState('stopped');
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
    const kernel = SimulationKernel.getInstance();
    kernel.reset();

    this.stateManager.reset();

    this.events.emit('reset', this.state);
    this.events.emit('stateChange', this.state, { reason: 'reset' });
  }

  /**
   * Single solver / step action. Can be invoked manually.
   */
  public step(durationNs = 1000): void {
    const kernel = SimulationKernel.getInstance();
    if (!kernel.getContext() && this.context && this.context.workspace) {
      kernel.setContext(this.context.workspace);
    }

    kernel.step(durationNs);

    const currentNs = kernel.getContext()?.simulationTime || 0;
    const realMs = (kernel.getContext()?.tickCounter || 0) * 16;

    this.stateManager.updateTime(currentNs, realMs);

    // Run solver to resolve any passive path changes and get illuminated LEDs
    const onLeds = this.solve();
    this.stateManager.setActiveLedsCount(onLeds.size);

    this.events.emit('step', this.state, { stepDurationNs: durationNs });
    this.events.emit('SimulationTick', this.state, { durationNs });
    if (this.context && this.context.workspace) {
      this.context.workspace.emit('SimulationTick', { state: this.state, durationNs });
    }
  }

  /**
   * Solves the connected circuit using the unified event-driven simulation kernel.
   * Updates properties of LED components immediately and triggers rendering update.
   */
  public solve(): Set<string> {
    const onLeds = new Set<string>();
    if (!this.context || !this.context.workspace) {
      return onLeds;
    }

    if (this.stateManager.getState().runState === 'stopped') {
      // Do not execute any scheduler ticks when stopped
      const components = this.context.workspace.componentManager.getAllComponents();
      components.forEach(comp => {
        if (comp.definitionId === 'led' && comp.properties.on) {
          onLeds.add(comp.id);
        }
      });
      return onLeds;
    }

    if (this.isSolving) {
      // Prevent recursive / nested tick calls
      const components = this.context.workspace.componentManager.getAllComponents();
      components.forEach(comp => {
        if (comp.definitionId === 'led' && comp.properties.on) {
          onLeds.add(comp.id);
        }
      });
      return onLeds;
    }

    this.isSolving = true;
    try {
      const kernel = SimulationKernel.getInstance();
      if (!kernel.getContext()) {
        kernel.setContext(this.context.workspace);
      }

      // Synchronize workspace components with the simulation registry
      kernel.syncComponentsWithWorkspace();

      // Tick the scheduler to run evaluate() and commit() lifecycle methods
      const scheduler = kernel.getScheduler();
      if (scheduler) {
        scheduler.tick(1000);
      }

      // Collect the resulting LED active states
      const components = this.context.workspace.componentManager.getAllComponents();
      components.forEach(comp => {
        if (comp.definitionId === 'led' && comp.properties.on) {
          onLeds.add(comp.id);
        }
      });

      this.stateManager.setActiveLedsCount(onLeds.size);
      this.events.emit('ledUpdate', this.state, { onLeds: Array.from(onLeds) });

      // Synchronize workspace visual state
      this.context.workspace.emit('stateRestore', { reason: 'simulation' });

      return onLeds;
    } finally {
      this.isSolving = false;
    }
  }
}

