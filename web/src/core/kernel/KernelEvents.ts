export type KernelEventName = 
  | 'log' 
  | 'progress' 
  | 'statusChange' 
  | 'boardConnectionChange' 
  | 'waveformUpdate'
  | 'error'
  | 'warning';

export type KernelEventListener<T = any> = (data: T) => void;

export class KernelEvents {
  private listeners: Map<string, Set<KernelEventListener>> = new Map();

  public subscribe<T = any>(event: KernelEventName, callback: KernelEventListener<T>): void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(callback);
  }

  public unsubscribe<T = any>(event: KernelEventName, callback: KernelEventListener<T>): void {
    const set = this.listeners.get(event);
    if (set) {
      set.delete(callback);
      if (set.size === 0) {
        this.listeners.delete(event);
      }
    }
  }

  public emit<T = any>(event: KernelEventName, data: T): void {
    const set = this.listeners.get(event);
    if (set) {
      set.forEach(cb => {
        try {
          cb(data);
        } catch (err) {
          console.error(`Error in kernel event listener for ${event}:`, err);
        }
      });
    }
  }

  public clearAll(): void {
    this.listeners.clear();
  }
}
