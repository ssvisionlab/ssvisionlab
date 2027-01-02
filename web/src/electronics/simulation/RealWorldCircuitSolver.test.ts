import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { solveRealWorldCircuit } from './RealWorldCircuitSolver';

describe('solveRealWorldCircuit transient capacitor current', () => {
  it('keeps capacitor current consistent with the series resistor during charging', () => {
    const components = [
      {
        id: 'BAT1',
        definitionId: 'battery',
        properties: { voltage: 5, internalResistance: 0 },
        pins: [{ id: 'POS', name: 'POS' }, { id: 'NEG', name: 'NEG' }],
      },
      {
        id: 'R1',
        definitionId: 'resistor',
        properties: { resistance: 1000 },
        pins: [{ id: '1', name: '1' }, { id: '2', name: '2' }],
      },
      {
        id: 'C1',
        definitionId: 'capacitor',
        properties: { capacitance: 100e-6 },
        pins: [{ id: '1', name: '1' }, { id: '2', name: '2' }],
      },
    ];
    const wires = [
      { id: 'W1', from: 'BAT1', fromPin: 'POS', to: 'R1', toPin: '1' },
      { id: 'W2', from: 'R1', fromPin: '2', to: 'C1', toPin: '1' },
      { id: 'W3', from: 'C1', fromPin: '2', to: 'BAT1', toPin: 'NEG' },
    ];
    const history = new Map<string, number>();
    const options = { dtSeconds: 1e-3, preserveHistory: history };

    solveRealWorldCircuit(components, wires, options);
    const next = solveRealWorldCircuit(components, wires, options);
    const resistorCurrentMa = Math.abs(next.componentMetrics.R1.currentMa);
    const capacitorCurrentMa = Math.abs(next.componentMetrics.C1.currentMa);

    assert.ok(resistorCurrentMa > 0);
    assert.ok(
      Math.abs(resistorCurrentMa - capacitorCurrentMa) < resistorCurrentMa * 0.01,
      `series current mismatch: R1=${resistorCurrentMa}mA, C1=${capacitorCurrentMa}mA`,
    );
  });
});
