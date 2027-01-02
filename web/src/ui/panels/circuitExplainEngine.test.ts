import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExplainSummary,
  buildVisualStepCards,
  isSourceComponent,
  type LiveCircuitSnapshot,
} from './circuitExplainEngine';

test('recognizes signal generators and explains AC phasor current and average real power', () => {
  assert.equal(isSourceComponent('function_generator'), true);

  const snapshot: LiveCircuitSnapshot = {
    sourceVoltageV: 2.5,
    totalCurrentMa: 1.33,
    totalResistanceOhm: 1880,
    totalPowerMw: 0.884,
    isAcPhasor: true,
    loopState: 'closed',
    hasGround: true,
    hasOpenWire: false,
    hasHotPart: false,
    sources: [],
    resistors: [],
    grounds: [],
    loads: [],
    allComponents: [],
  };
  const summary = buildExplainSummary(snapshot, 'student');

  assert.match(summary[0].text, /2\.50V ÷ 1\.9kΩ = 1\.33 mA peak/);
  assert.match(summary[1].text, /P_avg = Σ real branch power.*0\.9 mW/);
});

test('recovers AC source voltage, branch current, and average power from backend AC branches', async () => {
  const { buildLiveCircuitSnapshot } = await import('./circuitExplainEngine');
  const workspace = {
    componentManager: {
      getAllComponents: () => [
        {
          id: 'fg_1',
          name: 'U1',
          definitionId: 'function_generator',
          properties: { amplitudeVpp: 5, frequency: 1, frequencyUnit: 'kHz' },
          pins: [{ id: 'POS', name: 'POS' }, { id: 'NEG', name: 'NEG' }],
        },
        {
          id: 'r_1',
          name: 'R1',
          definitionId: 'resistor',
          properties: { resistance: '1k' },
          pins: [{ id: '1', name: '1' }, { id: '2', name: '2' }],
        },
      ],
    },
    wireManager: { getWires: () => [] },
  };
  const backendResult: any = {
    valid: true,
    mode: 'AC',
    nodeVoltages: { N001: { mag: 2.117, deg: -32.1 }, N002: { mag: 2.5, deg: 0 } },
    branches: {
      R1: {
        v_drop: { mag: 1.33, deg: 32.1 },
        current_n1_to_n2: { mag: 0.00133, deg: 32.1 },
        power_w: 0.000885,
      },
    },
  };
  const snapshot = buildLiveCircuitSnapshot(workspace, backendResult);
  assert.ok(snapshot);
  assert.equal(snapshot.isAcPhasor, true);
  assert.ok(snapshot.sourceVoltageV >= 2.49);
  assert.ok(Math.abs(snapshot.totalCurrentMa - 1.33) < 0.01);
  assert.ok(Math.abs(snapshot.totalPowerMw - 0.885) < 0.01);
});

test('keeps DC power consistent with the displayed source voltage and current', async () => {
  const { buildLiveCircuitSnapshot } = await import('./circuitExplainEngine');
  const workspace = {
    componentManager: {
      getAllComponents: () => [
        {
          id: 'v1',
          name: 'V1',
          definitionId: 'dc_voltage',
          properties: { voltage: 9 },
          pins: [{ id: 'POS', name: 'POS' }, { id: 'NEG', name: 'NEG' }],
        },
        {
          id: 'r1',
          name: 'R1',
          definitionId: 'resistor',
          properties: { resistance: '30k' },
          pins: [{ id: '1', name: '1' }, { id: '2', name: '2' }],
        },
      ],
    },
    wireManager: { getWires: () => [] },
  };
  const snapshot = buildLiveCircuitSnapshot(workspace, {
    valid: true,
    mode: 'DC',
    branches: {
      V1: { current_n1_to_n2: -0.0003, power_w: -0.0018 },
      R1: { current_n1_to_n2: 0.0003, power_w: 0.0018 },
    },
  } as any);

  assert.ok(snapshot);
  assert.equal(snapshot.totalCurrentMa, 0.3);
  assert.ok(Math.abs(snapshot.totalPowerMw - 2.7) < 1e-9);
  assert.match(buildExplainSummary(snapshot, 'student')[1].text, /9\.00V × 300 µA = 2\.7 mW/);
});

test('does not show zero-ohm Ohm’s law math for circuits without a resistive branch', () => {
  const snapshot: LiveCircuitSnapshot = {
    sourceVoltageV: 5,
    totalCurrentMa: 0,
    totalResistanceOhm: 0,
    totalPowerMw: 0,
    isAcPhasor: false,
    loopState: 'open',
    hasGround: true,
    hasOpenWire: false,
    hasHotPart: false,
    sources: [],
    resistors: [],
    grounds: [],
    loads: [],
    allComponents: [],
  };

  assert.match(buildExplainSummary(snapshot, 'student')[0].text, /not applicable/);
  assert.doesNotMatch(buildExplainSummary(snapshot, 'pro')[0].text, /0Ω/);
  assert.doesNotMatch(buildVisualStepCards(snapshot, 'student')[2].headline, /÷ 0Ω/);
});
