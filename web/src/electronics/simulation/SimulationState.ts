export type SimulationRunState = 'idle' | 'running' | 'stopped' | 'error';

export interface SimulationState {
  runState: SimulationRunState;
  simulatedTimeNs: number; // Simulated time in nanoseconds
  realTimeMs: number;      // Real world elapsed time in milliseconds
  activeLedsCount: number;
  lastUpdateTime: number;  // timestamp of last engine step
}

export class SimulationStateManager {
  private state: SimulationState;

  constructor() {
    this.state = {
      runState: 'idle',
      simulatedTimeNs: 0,
      realTimeMs: 0,
      activeLedsCount: 0,
      lastUpdateTime: 0,
    };
  }

  public getState(): Readonly<SimulationState> {
    return this.state;
  }

  public setRunState(runState: SimulationRunState): void {
    this.state.runState = runState;
  }

  public updateTime(simNs: number, realMs: number): void {
    this.state.simulatedTimeNs = simNs;
    this.state.realTimeMs = realMs;
  }

  public setActiveLedsCount(count: number): void {
    this.state.activeLedsCount = count;
  }

  public reset(): void {
    this.state = {
      runState: 'idle',
      simulatedTimeNs: 0,
      realTimeMs: 0,
      activeLedsCount: 0,
      lastUpdateTime: Date.now(),
    };
  }
}
