import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SimulateResponsePayload } from '../core/api/simulateClient';
import { getLabVisualFamily, resolveLabLedState } from './labDutVisualModel';

describe('Component Lab visual model', () => {
  it('uses the editor component family for renderer selection', () => {
    assert.equal(getLabVisualFamily({
      id: 'bjt_npn',
      displayName: 'NPN transistor',
      category: 'semiconductor',
      ports: [],
      defaultParams: {},
    }), 'transistor');
  });

  it('lights an LED from solver current and shows open faults as broken', () => {
    const solved = {
      source: 'backend',
      durationSec: 0,
      sampleCount: 0,
      dtSec: 0,
      croTraces: [],
      logicTracks: [],
      componentMetrics: { DUT: { currentMa: 8 } },
      dmm: {
        mode: 'a',
        value: null,
        unit: 'mA',
        display: '---',
        continuityBeep: false,
        redNodeLabel: 'A',
        blackNodeLabel: 'K',
      },
      nodeTelemetry: {},
      wireTelemetry: {},
      diagnostics: [],
      timestampMs: 0,
    } as SimulateResponsePayload;
    assert.deepEqual(resolveLabLedState(solved, 'none'), { on: true, broken: false, currentMa: 8 });
    assert.deepEqual(resolveLabLedState(solved, 'open'), { on: false, broken: true, currentMa: 8 });
  });
});
