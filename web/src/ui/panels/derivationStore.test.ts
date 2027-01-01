import assert from 'node:assert/strict';
import test from 'node:test';
import type { StoryboardScene } from '../../core/kernel/EngineeringAPI';
import { formatSceneEquation } from './derivationStore';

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
