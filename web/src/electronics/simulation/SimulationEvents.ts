import { SimulationState } from './SimulationState';

export type SimulationEventName = 'stateChange' | 'step' | 'reset' | 'ledUpdate' | 'error' | 'SimulationStarted' | 'SimulationStopped' | 'SimulationTick' | 'DeviceStateChanged';

export interface SimulationEvent {
  type: SimulationEventName;
  state: Readonly<SimulationState>;
  timestamp: number;
  details?: Record<string, any>;
}

export type SimulationEventListener = (event: SimulationEvent) => void;

export class SimulationEventEmitter {
  private readonly listeners = new Map<SimulationEventName, Set<SimulationEventListener>>();

  public addListener(event: SimulationEventName, listener: SimulationEventListener): () => void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(listener);

    return () => {
      this.listeners.get(event)?.delete(listener);
    };
  }

  public emit(event: SimulationEventName, state: Readonly<SimulationState>, details?: Record<string, any>): void {
    const set = this.listeners.get(event);
    if (!set) return;

    const ev: SimulationEvent = {
      type: event,
      state,
      timestamp: Date.now(),
      details
    };

    for (const listener of set) {
      try {
        listener(ev);
      } catch (err) {
        console.error(`Error executing simulation event listener for "${event}":`, err);
      }
    }
  }
}
