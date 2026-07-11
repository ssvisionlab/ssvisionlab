import type { Component, SimEvent, SignalState } from '../../types';
import type { NetlistGraph } from '../../electronics/electrical/NetlistGraph';
import { SimulationKernel } from '../../electronics/simulation/SimulationKernel';

export class Scheduler {
  private eventQueue: SimEvent[] = [];
  private currentTime: number = 0; // nanoseconds
  public netlist: NetlistGraph;
  public components: Component[] = [];
  private prevPinStates: Map<string, SignalState> = new Map();

  constructor(netlist: NetlistGraph) {
    this.netlist = netlist;
  }

  public setComponents(components: Component[]) {
    this.components = components;
    this.prevPinStates.clear();
  }

  public getCurrentTime(): number {
    return this.currentTime;
  }

  public reset() {
    this.eventQueue = [];
    this.currentTime = 0;
    this.prevPinStates.clear();
    SimulationKernel.getInstance().reset();
  }

  public queueEvent(event: SimEvent) {
    let insertIdx = this.eventQueue.length;
    for (let i = 0; i < this.eventQueue.length; i++) {
      if (this.eventQueue[i].timestamp > event.timestamp) {
        insertIdx = i;
        break;
      }
    }
    this.eventQueue.splice(insertIdx, 0, event);
  }

  public step(durationNs: number) {
    const kernel = SimulationKernel.getInstance();

    // Ensure kernel is synchronized with the latest workspace
    const engine = (window as any).__SSVisionLab_SimulationEngine;
    if (engine && engine.getContext() && engine.getContext().workspace) {
      if (!kernel.getContext()) {
        kernel.setContext(engine.getContext().workspace);
      }
    }

    kernel.step(durationNs);
    this.currentTime = kernel.getContext()?.simulationTime || 0;
  }
}

