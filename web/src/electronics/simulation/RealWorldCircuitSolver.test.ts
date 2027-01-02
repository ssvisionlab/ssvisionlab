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

describe('NE555 supply limits', () => {
  it('keeps a 9V NE555 powered and trips only above its 16V maximum', () => {
    const source = {
      id: 'V1',
      definitionId: 'dc_voltage',
      properties: { voltage: 9 },
      pins: [{ id: 'POS', name: 'POS' }, { id: 'NEG', name: 'NEG' }],
    };
    const timer = {
      id: 'U1',
      definitionId: 'ne555',
      properties: {},
      pins: [
        { id: 'VCC', name: 'VCC' },
        { id: 'GND', name: 'GND' },
        { id: 'TRIG', name: 'TRIG', direction: 'in' },
        { id: 'THRS', name: 'THRS', direction: 'in' },
      ],
    };
    const wires = [
      { id: 'W1', from: 'V1', fromPin: 'POS', to: 'U1', toPin: 'VCC' },
      { id: 'W2', from: 'V1', fromPin: 'NEG', to: 'U1', toPin: 'GND' },
    ];

    const nineVolt = solveRealWorldCircuit([source, timer], wires, { mutateComponents: false });
    assert.equal(nineVolt.componentMetrics.U1.broken, false);
    assert.equal(nineVolt.activeFaults.some((fault) => fault.componentId === 'U1' && fault.code === 'OV'), false);

    source.properties.voltage = 17;
    const overvoltage = solveRealWorldCircuit([source, timer], wires, { mutateComponents: false });
    assert.equal(overvoltage.componentMetrics.U1.faultCode, 'OV');
    assert.equal(overvoltage.activeFaults.some((fault) => fault.componentId === 'U1' && fault.code === 'OV'), true);
  });
});
