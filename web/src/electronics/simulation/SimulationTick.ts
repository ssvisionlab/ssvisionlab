export interface SimulationTick {
  readonly tickNumber: number;
  readonly simulationTime: number; // Simulated time in nanoseconds
  readonly deltaTime: number;      // Simulated duration in nanoseconds
}
