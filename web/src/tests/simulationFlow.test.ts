import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applySimulationMode } from '../electronics/simulation/simulationFlow.ts';

test('starts the simulation engine when simulation is enabled', () => {
  const calls: string[] = [];
  const engine = {
    setContext: () => calls.push('setContext'),
    run: () => calls.push('run'),
    stop: () => calls.push('stop')
  };

  applySimulationMode(engine as any, {} as any, true);

  assert.deepEqual(calls, ['setContext', 'run']);
});

test('stops the simulation engine when simulation is disabled', () => {
  const calls: string[] = [];
  const engine = {
    setContext: () => calls.push('setContext'),
    run: () => calls.push('run'),
    stop: () => calls.push('stop')
  };

  applySimulationMode(engine as any, {} as any, false);

  assert.deepEqual(calls, ['setContext', 'stop']);
});
