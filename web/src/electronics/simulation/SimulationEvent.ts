export type SimulationStateName = 'STOPPED' | 'RUNNING' | 'PAUSED' | 'STEPPING' | 'RESETTING';

export type SimulationEventName =
  | 'SimulationStarted'
  | 'SimulationStopped'
  | 'SimulationPaused'
  | 'SimulationResumed'
  | 'TickCompleted'
  | 'SimulationReset'
  | 'NetStateChanged';

export interface SimulationEvent {
  readonly type: SimulationEventName;
  readonly timestamp: number;
  readonly state: SimulationStateName;
  readonly tickCounter: number;
  readonly simulationTime: number;
  readonly details?: Record<string, any>;
}
