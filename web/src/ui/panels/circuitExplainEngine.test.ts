import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExplainSummary,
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
