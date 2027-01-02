import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SimulateResponsePayload } from '../core/api/simulateClient';
import { formatIcTesterStatusLine } from './HandheldIcTester';
import {
  buildLabWireAppearanceSvg,
  getLabVisualFamily,
  resolveLabDutOutputCurrentMa,
  resolveLabLedState,
  resolveLabPsuCurrentA,
} from './labDutVisualModel';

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
    assert.deepEqual(resolveLabLedState({ ...solved, componentMetrics: {} }, 'none', 26.06), {
      on: true,
      broken: false,
      currentMa: 26.06,
    });
    assert.deepEqual(resolveLabLedState(solved, 'none', 26.06), {
      on: true,
      broken: false,
      currentMa: 26.06,
    });
  });

  it('renders a wire as a conductor and responds to gauge and open faults', () => {
    const thinWire = buildLabWireAppearanceSvg({ awg: 36, material: 'nichrome', lengthMeters: 2 }, 'none', 'physical');
    const thickWire = buildLabWireAppearanceSvg({ awg: 10, material: 'copper' }, 'none', 'physical');
    const openWire = buildLabWireAppearanceSvg({ awg: 22 }, 'open', 'physical');

    assert.match(thinWire, /36 AWG · NICHROME/);
    assert.match(thinWire, /2 m/);
    assert.doesNotMatch(thinWire, /WIRE \(/);
    assert.match(thickWire, /stroke-width="12"/);
    assert.match(openWire, /M151 45l8 8-7 5 8 7/);
  });

  it('resolves LED current from wireTelemetry when componentMetrics and DMM are voltage-only', () => {
    const solved = {
      source: 'backend',
      durationSec: 0,
      sampleCount: 0,
      dtSec: 0,
      croTraces: [],
      logicTracks: [],
      componentMetrics: {},
      dmm: {
        mode: 'vdc',
        value: 2.3909,
        unit: 'V',
        display: '2.3909 V',
        continuityBeep: false,
        redNodeLabel: 'A',
        blackNodeLabel: 'K',
      },
      nodeTelemetry: {},
      wireTelemetry: {
        LAB_W_LIMIT_DUT: { currentMa: 26.06 } as any,
      },
      diagnostics: [],
      timestampMs: 0,
    } as SimulateResponsePayload;
    assert.deepEqual(resolveLabLedState(solved, 'none'), {
      on: true,
      broken: false,
      currentMa: 26.06,
    });
  });

  describe('IC tester LCD status line', () => {
    it('keeps the complete Half Adder name on its PASS result', () => {
      assert.equal(formatIcTesterStatusLine('HALF ADDER', 'PASS').trim(), 'HALF ADDER PASS');
      assert.equal(formatIcTesterStatusLine('HALF ADDER', 'STUCK LOW').trim(), 'HALF ADDE STUCK');
    });
  });

  it('uses solved source and diode branch currents for PSU telemetry and LED glow', () => {
    const solved = {
      source: 'backend',
      durationSec: 0,
      sampleCount: 0,
      dtSec: 0,
      croTraces: [],
      logicTracks: [],
      componentMetrics: {},
      branchCurrents: { PSU: -500, DUT: 500 },
      dmm: {
        mode: 'vdc',
        value: 5,
        unit: 'V',
        display: '5 V',
        continuityBeep: false,
        redNodeLabel: 'A',
        blackNodeLabel: 'K',
      },
      nodeTelemetry: {
        'DUT.1': { nodeKey: 'DUT.1', voltageV: 0, currentA: 0, digitalState: 'LOW' },
      },
      wireTelemetry: {},
      diagnostics: [],
      timestampMs: 0,
    } as SimulateResponsePayload;

    assert.equal(resolveLabPsuCurrentA(solved), 500);
    assert.deepEqual(resolveLabLedState(solved, 'none', 0), {
      on: true,
      broken: false,
      currentMa: 500000,
    });
  });

  it('reports regulator output current rather than its quiescent supply current', () => {
    const solved = {
      source: 'backend',
      durationSec: 0,
      sampleCount: 0,
      dtSec: 0,
      croTraces: [],
      logicTracks: [],
      componentMetrics: {},
      branchCurrents: { DUT__IQ: 0.005, DUT__OPEN: 1e-10 },
      dmm: {
        mode: 'vdc',
        value: 0,
        unit: 'V',
        display: '0 V',
        continuityBeep: false,
        redNodeLabel: 'OUT',
        blackNodeLabel: 'GND',
      },
      nodeTelemetry: {},
      wireTelemetry: {},
      diagnostics: [],
      timestampMs: 0,
    } as SimulateResponsePayload;

    assert.ok(Math.abs(resolveLabDutOutputCurrentMa(solved, {
      id: 'lm7805',
      displayName: 'LM7805 Regulator',
      category: 'Standard ICs',
      ports: [],
      defaultParams: {},
    })! - 1e-7) < 1e-15);
  });
});
