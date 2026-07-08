import { ElectricalNet } from '../../electronics/electrical/ElectricalNet';

export type ConnectivityEventName = 'rebuild' | 'drc';

export interface ConnectivityEvent {
  type: ConnectivityEventName;
  nets: ElectricalNet[];
  timestamp: number;
  metadata?: any;
}

export type ConnectivityEventListener = (event: ConnectivityEvent) => void;

export class ConnectivityEventEmitter {
  private readonly listeners = new Map<ConnectivityEventName, Set<ConnectivityEventListener>>();

  public addListener(event: ConnectivityEventName, listener: ConnectivityEventListener): () => void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(listener);

    return () => {
      this.listeners.get(event)?.delete(listener);
    };
  }

  public emit(event: ConnectivityEventName, nets: ElectricalNet[], metadata?: any): void {
    const set = this.listeners.get(event);
    if (!set) return;

    const ev: ConnectivityEvent = {
      type: event,
      nets,
      timestamp: Date.now(),
      metadata
    };

    for (const listener of set) {
      try {
        listener(ev);
      } catch (err) {
        console.error(`Error executing connectivity event listener for "${event}":`, err);
      }
    }
  }
}
