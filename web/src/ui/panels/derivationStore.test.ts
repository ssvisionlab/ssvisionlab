import assert from 'node:assert/strict';
import test from 'node:test';
import type { StoryboardScene } from '../../core/kernel/EngineeringAPI';
import { formatSceneEquation, formatSolveParameterValue } from './derivationStore';

test('formats derivation equations with readable component references and no duplicate result', () => {
  const workspace = {
    componentManager: {
      getAllComponents: () => [{
        id: 'dc_voltage_123',
        definitionId: 'dc_voltage_source',
        properties: { reference: 'V1' },
      }],
    },
  };
  const scene: StoryboardScene = {
    id: 'step-1',
    duration_ms: 1000,
    highlight_ids: [],
    kids_caption: '',
    student_caption: '',
    pro_caption: '',
    equation_tokens: [{
      label: 'Current',
      symbol: 'I(dc_voltage_123)',
      value: '10.0000 V',
      result: '10.0000 V',
    }],
  };

  assert.equal(formatSceneEquation(scene, workspace), 'I(V1) = 10.0000 V');
});

test('scales AC parameter phasors into readable current units', () => {
  assert.equal(
    formatSolveParameterValue({ mag: 0.00133, deg: 57.9 }, 'A'),
    '1.330 mA ∠57.9°'
  );
  assert.equal(
    formatSolveParameterValue({ mag: 0.0002, deg: -32.1 }, 'A'),
    '200.00 µA ∠-32.1°'
  );
});
