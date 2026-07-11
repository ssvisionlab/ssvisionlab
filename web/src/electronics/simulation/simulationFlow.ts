interface SimulationEngineLike {
  setContext(workspace: unknown): void;
  run(): void;
  stop(): void;
}

export function applySimulationMode(
  engine: SimulationEngineLike,
  workspace: unknown,
  isSimulating: boolean
): void {
  engine.setContext(workspace);

  if (isSimulating) {
    engine.run();
  } else {
    engine.stop();
  }
}
