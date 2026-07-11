import { SimulationKernel } from '../SimulationKernel';
import { SignalState } from '../SignalState';
import { SignalDriver } from '../SignalDriver';

export interface SimulationStatistics {
  totalComponents: number;
  activeComponents: number;
  totalNets: number;
  drivenNets: number;
  conflictedNets: number;
  simulationTime: number; // in ns
  tickCount: number;
}

export interface SimulationTrace {
  id: string;
  timestamp: number;
  type: 'STARTED' | 'STOPPED' | 'TICK' | 'NET_CHANGED' | 'EVALUATED' | 'COMMITTED' | 'PAUSED' | 'RESUMED' | 'RESET';
  message: string;
}

export interface NetInspectionDetails {
  netId: string;
  state: SignalState;
  driverCount: number;
  drivers: Array<{
    componentId: string;
    pinName: string;
    state: SignalState;
  }>;
  isConflicted: boolean;
}

export interface ComponentInspectionDetails {
  id: string;
  name: string;
  type: string;
  internalState: Record<string, any>;
  pendingOutputs: Record<string, SignalState>;
  inputs: Record<string, SignalState>;
  outputs: Record<string, SignalState>;
  lastEvaluationTick: number;
}

export interface SimulationSnapshot {
  status: 'RUNNING' | 'PAUSED' | 'STOPPED' | 'STEPPING' | 'RESETTING';
  currentTick: number;
  simulationTimeNs: number;
  statistics: SimulationStatistics;
  nets: NetInspectionDetails[];
  components: ComponentInspectionDetails[];
}

export class SimulationDebugger {
  private static instance: SimulationDebugger | null = null;
  private traceLog: SimulationTrace[] = [];
  private readonly maxTraceEntries = 200;
  private listeners: Set<() => void> = new Set();

  private constructor() {
    this.setupListeners();
  }

  public static getInstance(): SimulationDebugger {
    if (!SimulationDebugger.instance) {
      SimulationDebugger.instance = new SimulationDebugger();
    }
    return SimulationDebugger.instance;
  }

  public addChangeListener(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyChange(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch (err) {
        console.error('Error in SimulationDebugger listener:', err);
      }
    }
  }

  private setupListeners(): void {
    if (typeof window === 'undefined') return;

    // We can fetch kernel instance and register listeners
    const kernel = SimulationKernel.getInstance();

    kernel.addListener('SimulationStarted', () => {
      this.addTrace('STARTED', 'Simulation Started');
      this.notifyChange();
    });

    kernel.addListener('SimulationStopped', () => {
      this.addTrace('STOPPED', 'Simulation Stopped');
      this.notifyChange();
    });

    kernel.addListener('SimulationPaused', () => {
      this.addTrace('PAUSED', 'Simulation Paused');
      this.notifyChange();
    });

    kernel.addListener('SimulationResumed', () => {
      this.addTrace('RESUMED', 'Simulation Resumed');
      this.notifyChange();
    });

    kernel.addListener('SimulationReset', () => {
      this.addTrace('RESET', 'Simulation Reset');
      this.notifyChange();
    });

    kernel.addListener('NetStateChanged', (event) => {
      const details = event.details;
      if (details) {
        this.addTrace('NET_CHANGED', `Net ${details.netId} changed from ${details.oldState} to ${details.newState}`);
      }
      this.notifyChange();
    });

    kernel.addListener('TickCompleted', (event) => {
      const tickNum = event.tickCounter;
      this.addTrace('TICK', `Tick Completed: #${tickNum}`);
      this.notifyChange();
    });
  }

  public logComponentEvaluated(componentId: string, type: string): void {
    this.addTrace('EVALUATED', `Component Evaluated: ${componentId} (${type})`);
  }

  public logComponentCommitted(componentId: string, type: string): void {
    this.addTrace('COMMITTED', `Component Committed: ${componentId} (${type})`);
  }

  private addTrace(type: SimulationTrace['type'], message: string): void {
    const entry: SimulationTrace = {
      id: Math.random().toString(36).substring(2, 9),
      timestamp: Date.now(),
      type,
      message
    };

    this.traceLog.push(entry);
    if (this.traceLog.length > this.maxTraceEntries) {
      this.traceLog.shift();
    }
  }

  public getTrace(): SimulationTrace[] {
    return [...this.traceLog];
  }

  public clearTrace(): void {
    this.traceLog = [];
    this.notifyChange();
  }

  public getSnapshot(): SimulationSnapshot {
    const kernel = SimulationKernel.getInstance();
    const context = kernel.getContext();
    const netStateManager = kernel.getNetStateManager();

    const status = kernel.getState() as SimulationSnapshot['status'];
    const currentTick = context?.tickCounter || 0;
    const simulationTimeNs = context?.simulationTime || 0;

    // Gather components
    const workspaceComps = context?.workspace?.componentManager?.getAllComponents() || [];
    const activeComponents = context?.simulationRegistry?.getAllComponents() || [];

    const allNetStates = netStateManager.getAllNetStates();

    const componentsInfo: ComponentInspectionDetails[] = activeComponents.map(comp => {
      const originalComp = workspaceComps.find(wc => wc.id === comp.id);
      
      // Compute Inputs and Outputs based on net states and driver info
      const inputs: Record<string, SignalState> = {};
      const outputs: Record<string, SignalState> = {};
      const pendingOutputs: Record<string, SignalState> = {};

      // Read pin signals
      originalComp?.pins.forEach(pin => {
        const netKey = `${originalComp.id}_${pin.name.toUpperCase()}`;
        const pinNet = context?.netManager?.getPinNet(netKey);
        const resolvedState = pinNet ? netStateManager.getState(pinNet.id) : SignalState.UNKNOWN;
        
        // Find if this component drives this pin
        const pinNetState = pinNet ? allNetStates.find(ans => ans.netId === pinNet.id) : null;
        const pinDrivers = pinNetState ? pinNetState.drivers : [];
        const isDriver = pinDrivers.some((d: SignalDriver) => d.componentId === originalComp.id && d.pinName === pin.name);

        if (isDriver) {
          outputs[pin.name] = resolvedState;
        } else {
          inputs[pin.name] = resolvedState;
        }
      });

      // Fetch pending outputs (stored internally in the component instances if they expose it)
      const compAny = comp as any;
      if (compAny.pendingPositive !== undefined) {
        pendingOutputs['positive'] = compAny.pendingPositive;
      }
      if (compAny.pendingNegative !== undefined) {
        pendingOutputs['negative'] = compAny.pendingNegative;
      }
      if (compAny.pendingOut1 !== undefined) {
        pendingOutputs['p1'] = compAny.pendingOut1;
      }
      if (compAny.pendingOut2 !== undefined) {
        pendingOutputs['p2'] = compAny.pendingOut2;
      }
      if (compAny.pendingOutput !== undefined) {
        pendingOutputs['Y'] = compAny.pendingOutput;
        pendingOutputs['out'] = compAny.pendingOutput;
      }
      if (compAny.pendingState !== undefined) {
        pendingOutputs['Q'] = compAny.pendingState;
      }
      if (compAny.pendingQNState !== undefined) {
        pendingOutputs['QN'] = compAny.pendingQNState;
        pendingOutputs['Q_BAR'] = compAny.pendingQNState;
      }
      if (compAny.pendingOutputsMap !== undefined) {
        Object.assign(pendingOutputs, compAny.pendingOutputsMap);
      }

      const internalState: Record<string, any> = { ...originalComp?.properties };
      if (compAny.currentState !== undefined) {
        internalState['Current State'] = compAny.currentState;
      }
      if (compAny.previousClock !== undefined) {
        internalState['Previous Clock'] = compAny.previousClock;
      }
      if (compAny.pendingState !== undefined) {
        internalState['Pending State'] = compAny.pendingState;
      }
      if (compAny.clockEdge !== undefined) {
        internalState['Clock Edge'] = compAny.clockEdge;
      }
      if (compAny.lastTick !== undefined) {
        internalState['Last Tick'] = compAny.lastTick;
      }
      if (compAny.carry !== undefined) {
        internalState['Carry'] = compAny.carry;
      }
      if (compAny.borrow !== undefined) {
        internalState['Borrow'] = compAny.borrow;
      }
      if (compAny.comparatorResult !== undefined) {
        internalState['Comparator Result'] = compAny.comparatorResult;
      }
      if (compAny.currentTick !== undefined) {
        internalState['Current Tick'] = compAny.currentTick;
      }
      if (compAny.currentValue !== undefined) {
        internalState['Current Value'] = compAny.currentValue;
      }
      if (compAny.binaryRepresentation !== undefined) {
        internalState['Binary Representation'] = compAny.binaryRepresentation;
      }
      if (compAny.overflow !== undefined) {
        internalState['Overflow'] = compAny.overflow;
      }
      if (compAny.tick !== undefined) {
        internalState['Tick'] = compAny.tick;
      } else if (compAny.currentTick !== undefined) {
        internalState['Tick'] = compAny.currentTick;
      } else if (compAny.lastTick !== undefined) {
        internalState['Tick'] = compAny.lastTick;
      }

      return {
        id: comp.id,
        name: originalComp?.name || comp.id,
        type: originalComp?.definitionId || 'unknown',
        internalState,
        pendingOutputs,
        inputs,
        outputs,
        lastEvaluationTick: currentTick
      };
    });

    // Gather nets
    const netsInfo: NetInspectionDetails[] = allNetStates.map(ns => {
      const drivers = ns.drivers.map((d: SignalDriver) => ({
        componentId: d.componentId,
        pinName: d.pinName,
        state: d.state
      }));

      return {
        netId: ns.netId,
        state: ns.state,
        driverCount: drivers.length,
        drivers,
        isConflicted: ns.state === SignalState.CONFLICT
      };
    });

    const totalNets = netsInfo.length;
    const drivenNets = netsInfo.filter(n => n.driverCount > 0).length;
    const conflictedNets = netsInfo.filter(n => n.isConflicted).length;

    const statistics: SimulationStatistics = {
      totalComponents: workspaceComps.length,
      activeComponents: activeComponents.length,
      totalNets,
      drivenNets,
      conflictedNets,
      simulationTime: simulationTimeNs,
      tickCount: currentTick
    };

    return {
      status,
      currentTick,
      simulationTimeNs,
      statistics,
      nets: netsInfo,
      components: componentsInfo
    };
  }
}
