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

describe('op-amp DC solving', () => {
  it('solves an LM741 inverting summer from connected split supplies', () => {
    const source = (id: string, voltage: number) => ({
      id,
      definitionId: 'dc_voltage',
      properties: { voltage, internalResistance: 0.1 },
      pins: [{ id: 'POS', name: 'POS' }, { id: 'NEG', name: 'NEG' }],
    });
    const resistor = (id: string) => ({
      id,
      definitionId: 'resistor',
      properties: { resistance: 1000 },
      pins: [{ id: '1', name: '1' }, { id: '2', name: '2' }],
    });
    const components = [
      source('V1', 2),
      source('V2', 4),
      source('VP', 12),
      source('VN', -12),
      resistor('R1'),
      resistor('R2'),
      resistor('RF'),
      {
        id: 'U1',
        definitionId: 'op_amp',
        properties: { openLoopGain: 200000, icPartNumber: 'LM741' },
        pins: ['IN+', 'IN-', 'OUT', 'V+', 'V-'].map((name) => ({ id: name, name })),
      },
      { id: 'GND', definitionId: 'ground', pins: [{ id: 'GND', name: 'GND' }] },
    ];
    const wire = (id: string, from: string, fromPin: string, to: string, toPin: string) => ({
      id,
      from,
      fromPin,
      to,
      toPin,
    });
    const wires = [
      wire('W1', 'V1', 'POS', 'R1', '1'),
      wire('W2', 'R1', '2', 'U1', 'IN-'),
      wire('W3', 'V2', 'POS', 'R2', '1'),
      wire('W4', 'R2', '2', 'U1', 'IN-'),
      wire('W5', 'RF', '1', 'U1', 'OUT'),
      wire('W6', 'RF', '2', 'U1', 'IN-'),
      wire('W7', 'U1', 'IN+', 'GND', 'GND'),
      wire('W8', 'VP', 'POS', 'U1', 'V+'),
      wire('W9', 'VP', 'NEG', 'GND', 'GND'),
      wire('W10', 'VN', 'POS', 'U1', 'V-'),
      wire('W11', 'VN', 'NEG', 'GND', 'GND'),
      wire('W12', 'V1', 'NEG', 'GND', 'GND'),
      wire('W13', 'V2', 'NEG', 'GND', 'GND'),
    ];

    const result = solveRealWorldCircuit(components, wires, { mutateComponents: false });
    assert.ok(
      Math.abs(result.componentMetrics.U1.voltageAcrossV + 6) < 0.2,
      JSON.stringify(result.componentMetrics.U1)
    );
    assert.ok(Math.abs(result.componentMetrics.U1.nodeAVoltageV + 6) < 0.2);
  });

  it('uses the connected single-supply rails for a voltage follower', () => {
    const source = (id: string, voltage: number) => ({
      id,
      definitionId: 'dc_voltage',
      properties: { voltage, internalResistance: 0.1 },
      pins: [{ id: 'POS', name: 'POS' }, { id: 'NEG', name: 'NEG' }],
    });
    const components = [
      source('VCC', 5),
      source('VIN', 2.5),
      {
        id: 'U1',
        definitionId: 'op_amp',
        properties: { openLoopGain: 100000, outputHeadroom: 0.2, outputResistance: 50 },
        pins: ['IN+', 'IN-', 'OUT', 'V+', 'V-'].map((name) => ({ id: name, name })),
      },
      { id: 'GND', definitionId: 'ground', pins: [{ id: 'GND', name: 'GND' }] },
    ];
    const wire = (id: string, from: string, fromPin: string, to: string, toPin: string) => ({
      id,
      from,
      fromPin,
      to,
      toPin,
    });
    const wires = [
      wire('W1', 'VCC', 'POS', 'U1', 'V+'),
      wire('W2', 'VCC', 'NEG', 'GND', 'GND'),
      wire('W3', 'U1', 'V-', 'GND', 'GND'),
      wire('W4', 'VIN', 'POS', 'U1', 'IN+'),
      wire('W5', 'VIN', 'NEG', 'GND', 'GND'),
      wire('W6', 'U1', 'OUT', 'U1', 'IN-'),
    ];

    const result = solveRealWorldCircuit(components, wires, { mutateComponents: false });
    assert.ok(
      Math.abs(result.componentMetrics.U1.voltageAcrossV - 2.5) < 0.05,
      JSON.stringify(result.componentMetrics.U1)
    );
  });
});
