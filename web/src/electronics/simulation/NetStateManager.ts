import { NetManager } from '../electrical/NetManager';
import { NetState } from './NetState';
import { SignalState } from './SignalState';
import { SignalDriver } from './SignalDriver';

export class NetStateManager {
  private netStates = new Map<string, NetState>();
  private listeners: ((netId: string, oldState: SignalState, newState: SignalState) => void)[] = [];

  constructor() {
    this.rebuild();
  }

  public addListener(listener: (netId: string, oldState: SignalState, newState: SignalState) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  private emitStateChange(netId: string, oldState: SignalState, newState: SignalState) {
    for (const listener of this.listeners) {
      try {
        listener(netId, oldState, newState);
      } catch (err) {
        console.error('Error in NetStateManager listener:', err);
      }
    }
  }

  /**
   * Rebuilds the net state map from the NetManager.
   * Retains the state of existing nets if they are still present.
   */
  public rebuild(): void {
    const nets = NetManager.getInstance().getAllNets();
    const newNetStates = new Map<string, NetState>();

    for (const net of nets) {
      const existing = this.netStates.get(net.id);
      if (existing) {
        // Keep existing state, but clear temporary drivers
        newNetStates.set(net.id, {
          netId: net.id,
          state: existing.state,
          drivers: [],
          hasConflict: existing.hasConflict
        });
      } else {
        // Create new net state
        newNetStates.set(net.id, {
          netId: net.id,
          state: SignalState.UNKNOWN,
          drivers: [],
          hasConflict: false
        });
      }
    }

    this.netStates = newNetStates;
    this.logDebugState();
  }

  /**
   * Gets the current SignalState of a net.
   */
  public getState(netId: string): SignalState {
    const netState = this.netStates.get(netId);
    return netState ? netState.state : SignalState.UNKNOWN;
  }

  /**
   * Sets the state of a net directly.
   */
  public setState(netId: string, state: SignalState): void {
    const netState = this.netStates.get(netId);
    if (netState) {
      const oldState = netState.state;
      if (oldState !== state) {
        netState.state = state;
        netState.hasConflict = (state === SignalState.CONFLICT);
        this.emitStateChange(netId, oldState, state);
      }
    }
  }

  /**
   * Clears all temporary driver information for the current tick.
   */
  public clear(): void {
    for (const netState of this.netStates.values()) {
      netState.drivers = [];
    }
  }

  /**
   * Resets all net states back to UNKNOWN and clears drivers.
   */
  public reset(): void {
    for (const netState of this.netStates.values()) {
      const oldState = netState.state;
      netState.state = SignalState.UNKNOWN;
      netState.drivers = [];
      netState.hasConflict = false;
      if (oldState !== SignalState.UNKNOWN) {
        this.emitStateChange(netState.netId, oldState, SignalState.UNKNOWN);
      }
    }
  }

  /**
   * Publishes / adds a signal driver to a net.
   */
  public addDriver(netId: string, driver: SignalDriver): void {
    const netState = this.netStates.get(netId);
    if (netState) {
      // Check if driver is already registered to avoid duplicates
      const exists = netState.drivers.some(
        d => d.componentId === driver.componentId && d.pinName === driver.pinName
      );
      if (!exists) {
        netState.drivers.push(driver);
      }
    }
  }

  /**
   * Gets all net states.
   */
  public getAllNetStates(): NetState[] {
    return Array.from(this.netStates.values());
  }

  /**
   * Resolves the final state of every net based on the signal drivers registered in this tick.
   */
  public resolveNets(): void {
    for (const netState of this.netStates.values()) {
      const oldState = netState.state;
      const resolvedState = this.resolveDrivers(netState.drivers);
      
      netState.state = resolvedState;
      netState.hasConflict = (resolvedState === SignalState.CONFLICT);

      if (oldState !== resolvedState) {
        this.emitStateChange(netState.netId, oldState, resolvedState);
      }
    }
  }

  /**
   * Resolves a set of signal drivers to a single SignalState according to the rules:
   * HIGH + HIGH -> HIGH
   * LOW + LOW -> LOW
   * UNKNOWN + HIGH -> HIGH
   * UNKNOWN + LOW -> LOW
   * HIGH + LOW -> CONFLICT
   * HIGH_IMPEDANCE + HIGH -> HIGH
   * HIGH_IMPEDANCE + LOW -> LOW
   * HIGH_IMPEDANCE only -> HIGH_IMPEDANCE
   * Multiple conflicting drivers -> CONFLICT
   */
  private resolveDrivers(drivers: SignalDriver[]): SignalState {
    if (drivers.length === 0) {
      return SignalState.UNKNOWN;
    }

    const activeDrivers = drivers.filter(d => d.state !== SignalState.HIGH_IMPEDANCE);
    if (activeDrivers.length === 0) {
      return SignalState.HIGH_IMPEDANCE;
    }

    let hasHigh = false;
    let hasLow = false;
    let hasUnknown = false;
    let hasConflict = false;

    for (const driver of activeDrivers) {
      if (driver.state === SignalState.HIGH) {
        hasHigh = true;
      } else if (driver.state === SignalState.LOW) {
        hasLow = true;
      } else if (driver.state === SignalState.UNKNOWN) {
        hasUnknown = true;
      } else if (driver.state === SignalState.CONFLICT) {
        hasConflict = true;
      }
    }

    if (hasConflict || (hasHigh && hasLow)) {
      return SignalState.CONFLICT;
    }

    if (hasHigh) {
      return SignalState.HIGH;
    }

    if (hasLow) {
      return SignalState.LOW;
    }

    if (hasUnknown) {
      return SignalState.UNKNOWN;
    }

    return SignalState.UNKNOWN;
  }

  /**
   * Temporarily exposes debug logs to console
   */
  public logDebugState(): void {
    if (process.env.NODE_ENV === 'production') return;
    console.group('=== [SSVisionLab] NetStateManager Current States ===');
    console.log(`Nets Tracked: ${this.netStates.size}`);
    this.netStates.forEach(ns => {
      console.log(
        `Net ID: ${ns.netId} | State: ${ns.state} | Drivers: ${ns.drivers.length} | Has Conflict: ${ns.hasConflict}`
      );
      if (ns.drivers.length > 0) {
        console.log('  Drivers:', ns.drivers.map(d => `${d.componentId}:${d.pinName} (${d.state})`).join(', '));
      }
    });
    console.groupEnd();
  }
}
