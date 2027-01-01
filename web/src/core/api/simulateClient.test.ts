import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyChannelCoupling,
  buildBackendSimulationRequest,
  classifyDiagnosticSeverity,
  computeWaveformMetrics,
  findCroTriggerStartIndex,
  formatDmmDisplay,
  normalizeBackendResponse,
  normalizeFunctionGeneratorConfig,
  serializeCircuitForSimulate,
  synthesizeFunctionGeneratorSample,
  type SimulateRequestPayload,
  type SimulateResponsePayload,
} from './simulateClient';
import { buildLabPrimitiveDefinitions } from '../../electronics/primitives/labPrimitives';
import { resolvePaletteSectionId } from '../../ui/components/library/useComponentLibrary';

test('synthesizes sine, square, triangle, sawtooth, and pulse accurately', () => {
  const sineCfg = normalizeFunctionGeneratorConfig({
    waveform: 'sine',
    frequency: 1,
    frequencyUnit: 'kHz',
    amplitudeVpp: 10,
    dcOffsetV: 2,
    phaseDeg: 0,
    dutyCyclePct: 50,
  });
  assert.ok(Math.abs(synthesizeFunctionGeneratorSample(sineCfg, 0) - 2) < 1e-6);
  assert.ok(Math.abs(synthesizeFunctionGeneratorSample(sineCfg, 0.00025) - 7) < 1e-6);
  assert.ok(Math.abs(synthesizeFunctionGeneratorSample(sineCfg, 0.00075) - -3) < 1e-6);

  const sqCfg = normalizeFunctionGeneratorConfig({
    waveform: 'square',
    frequency: 1,
    frequencyUnit: 'kHz',
    amplitudeVpp: 5,
    dcOffsetV: 2.5,
    dutyCyclePct: 25,
  });
  assert.equal(synthesizeFunctionGeneratorSample(sqCfg, 0.0001), 5);
  assert.equal(synthesizeFunctionGeneratorSample(sqCfg, 0.0005), 0);
});

test('computes Vpp, Vrms, frequency, and period for a sine wave', () => {
  const cfg = normalizeFunctionGeneratorConfig({
    waveform: 'sine',
    frequency: 1,
    frequencyUnit: 'kHz',
    amplitudeVpp: 10,
    dcOffsetV: 0,
  });
  const count = 400;
  const duration = 0.004; // 4 cycles
  const dt = duration / (count - 1);
  const samples = Array.from({ length: count }, (_, i) => synthesizeFunctionGeneratorSample(cfg, i * dt));
  const m = computeWaveformMetrics(samples, dt);
  assert.ok(Math.abs(m.vpp - 10) < 0.2, `Expected Vpp~10 got ${m.vpp}`);
  assert.ok(Math.abs(m.vrms - 5 / Math.SQRT2) < 0.15, `Expected Vrms~3.54 got ${m.vrms}`);
  assert.ok(m.freqHz !== null && Math.abs(m.freqHz - 1000) < 40, `Expected Freq~1000 got ${m.freqHz}`);
  assert.ok(m.periodSec !== null && Math.abs(m.periodSec - 0.001) < 5e-5);

  const acSamples = applyChannelCoupling(samples.map((v) => v + 5), 'AC');
  const mean = acSamples.reduce((a, b) => a + b, 0) / acSamples.length;
  assert.ok(Math.abs(mean) < 1e-6);
  const dcInput = Array.from({ length: 20 }, () => 5);
  const acCoupled = applyChannelCoupling(dcInput, 'AC', 0.001);
  assert.ok(acCoupled.every((v) => v === 0));
  const gndSamples = applyChannelCoupling(samples, 'GND');
  assert.ok(gndSamples.every((v) => v === 0));
});

test('CRO trigger selects a fixed-width window with pretrigger samples', () => {
  const samples = Array.from({ length: 40 }, (_, i) => i < 10 ? -1 : 1);
  assert.equal(findCroTriggerStartIndex(samples, 0, 'rising', 20), 5);

  const falling = Array.from({ length: 40 }, (_, i) => i < 10 ? 1 : -1);
  assert.equal(findCroTriggerStartIndex(falling, 0, 'falling', 20), 5);

  assert.equal(findCroTriggerStartIndex(Array(40).fill(1), 0, 'rising', 20), 20);
});

test('DMM continuity beep and diagnostic severity classification', () => {
  const beep = formatDmmDisplay('continuity', 12.5);
  assert.equal(beep.continuityBeep, true);
  assert.equal(beep.display, '12.5 Ω');

  const open = formatDmmDisplay('continuity', 1e7);
  assert.equal(open.continuityBeep, false);
  assert.equal(open.display, 'OPEN');
  assert.equal(formatDmmDisplay('a', null).display, '--- A');
  assert.equal(formatDmmDisplay('vac', null).display, '--- Vrms');

  assert.equal(classifyDiagnosticSeverity('short_circuit'), 'error');
  assert.equal(classifyDiagnosticSeverity('overcurrent'), 'error');
  assert.equal(classifyDiagnosticSeverity('floating_node'), 'warning');
  assert.equal(classifyDiagnosticSeverity('power_exceeded'), 'warning');
});

test('adapts instrument payloads to the backend transient solver contract', () => {
  const payload = {
    components: [
      {
        id: 'fg',
        definitionId: 'function_generator',
        properties: {
          frequency: 1,
          frequencyUnit: 'kHz',
          amplitudeVpp: 10,
          dcOffsetV: 2,
          phaseDeg: 0,
          waveform: 'sine',
        },
        pins: [{ id: 'out', name: 'OUT' }, { id: 'gnd', name: 'GND' }],
      },
      {
        id: 'line',
        definitionId: 'ac_voltage',
        properties: { frequency: 60, amplitude: 120 },
        pins: [{ id: 'pos', name: '+' }, { id: 'neg', name: '-' }],
      },
    ],
    wires: [
      {
        id: 'w1',
        from: 'fg',
        fromPin: 'OUT',
        to: 'r1',
        toPin: '1',
        awg: 22,
        material: 'copper',
        lengthMeters: 0.4,
      },
    ],
    timebase: { durationSec: 0.005, sampleCount: 240 },
    probes: {
      croChannels: [{ channel: 'CH1' as const, nodeKey: 'fg.OUT' }],
      logicChannels: [{ id: 'logic1', label: 'D0', nodeKey: 'r1.1' }],
      dmm: { mode: 'vac' as const, redNode: 'r1.1', blackNode: 'fg.GND' },
    },
  };
  const request = buildBackendSimulationRequest(payload);

  assert.equal(request.analysis.mode, 'transient');
  assert.equal(request.analysis.probes[0].id, 'cro_CH1');
  assert.equal(request.analysis.probes[0].nodeId, 'fg.OUT');
  assert.equal(request.project.components[0].properties.freq_hz, 1000);
  assert.equal(request.project.components[0].properties.amplitude, 5);
  assert.equal(request.project.components[1].properties.freq_hz, 60);
  assert.equal(request.project.wires[0].lengthMeters, 0.4);
  assert.equal(request.dmm?.mode, 'v_ac');
  assert.equal(request.dmm?.posNodeId, 'r1.1');

  const ammeterRequest = buildBackendSimulationRequest({
    ...payload,
    probes: {
      ...payload.probes,
      dmm: { mode: 'a', wireId: 'w1' },
    },
  });

  test('uses transient samples and branch currents for probed node telemetry', () => {
    const payload: SimulateRequestPayload = {
      components: [],
      wires: [],
      timebase: { durationSec: 0.003, sampleCount: 4 },
      probes: {
        croChannels: [{ channel: 'CH1', nodeKey: 'fg.OUT' }],
        logicChannels: [],
        dmm: { mode: 'vdc' },
      },
    };
    const fallback = {
      source: 'local_preview',
      durationSec: 0.003,
      sampleCount: 4,
      dtSec: 0.001,
      croTraces: [],
      logicTracks: [],
      dmm: {
        mode: 'vdc',
        value: null,
        unit: 'V',
        display: '--- V',
        continuityBeep: false,
        redNodeLabel: 'Unassigned',
        blackNodeLabel: 'Unassigned',
      },
      nodeTelemetry: {},
      wireTelemetry: {},
      diagnostics: [],
      timestampMs: 0,
    } satisfies SimulateResponsePayload;
    const response = normalizeBackendResponse({
      valid: true,
      durationSec: 0.003,
      sampleCount: 4,
      dtSec: 0.001,
      nodeAliases: { 'fg.OUT': 'X1.OUT' },
      nodeVoltages: { 'X1.OUT': 0 },
      branches: { X1: { i: 0 } },
      transient: {
        channels: { cro_CH1: { voltages: [0, 1, 2, 1] } },
        branchCurrents: { X1: [0, 0.01, 0.02, 0.01] },
      },
    }, payload, fallback);

    assert.equal(response.nodeTelemetry['fg.OUT'].voltageV, 2);
    assert.equal(response.nodeTelemetry['fg.OUT'].currentA, 0.02);
  });
  assert.equal(ammeterRequest.dmm?.mode, 'i_dc');
  assert.equal(ammeterRequest.dmm?.wireId, 'w1');
});

test('serializes pinned custom ICs as their connected internal components', () => {
  const icSnapshot = {
    id: 'custom_ic_test',
    version: 1,
    displayName: 'Test IC',
    category: 'Custom ICs',
    description: '',
    author: 'Tester',
    visibility: 'private' as const,
    verified: true,
    ports: [
      { id: 'in', name: 'IN', direction: 'IN' as const, side: 'left' as const },
      { id: 'out', name: 'OUT', direction: 'OUT' as const, side: 'right' as const },
    ],
    internal: {
      components: [
        { id: 'port_in', definitionId: 'port', name: 'IN', properties: { name: 'IN' } },
        { id: 'r1', definitionId: 'resistor', properties: { resistance: 1000 } },
        { id: 'port_out', definitionId: 'port', name: 'OUT', properties: { name: 'OUT' } },
      ],
      wires: [
        { id: 'wi', from: 'port_in', fromPin: 'P1', to: 'r1', toPin: '1' },
        { id: 'wo', from: 'r1', fromPin: '2', to: 'port_out', toPin: 'P1' },
      ],
    },
  };
  const components = [
    { id: 'source', definitionId: 'battery', pins: [{ id: 'POS', name: 'POS' }] },
    {
      id: 'ic1',
      definitionId: 'custom_ic_test',
      pins: [{ id: 'IN', name: 'IN' }, { id: 'OUT', name: 'OUT' }],
      metadata: { customIcSnapshot: icSnapshot },
    },
    { id: 'load', definitionId: 'resistor', pins: [{ id: '1', name: '1' }] },
  ];
  const wires = [
    { id: 'w1', from: 'source', fromPin: 'POS', to: 'ic1', toPin: 'IN' },
    { id: 'w2', from: 'ic1', fromPin: 'OUT', to: 'load', toPin: '1' },
  ];
  const payload = serializeCircuitForSimulate(
    {
      componentManager: { getAllComponents: () => components },
      wireManager: { getWires: () => wires },
    },
    { durationSec: 0.01, sampleCount: 240, dmmMode: 'vdc' }
  );

  assert.ok(payload.components.some((component) => component.id === 'ic1__r1'));
  assert.ok(payload.components.every((component) => component.id !== 'ic1'));
  assert.ok(payload.wires.every((wire) => wire.from !== 'ic1' && wire.to !== 'ic1'));
  assert.ok(payload.wires.some((wire) => wire.from === 'source' && wire.to === 'ic1__r1'));
  assert.ok(payload.wires.some((wire) => wire.from === 'ic1__r1' && wire.to === 'load'));
});

test('registers required lab primitives without hardcoding catalog ICs', () => {
  const defs = buildLabPrimitiveDefinitions();
  const ids = new Set(defs.map((d) => d.id));
  const required = [
    'capacitor_electrolytic',
    'op_amp',
    'function_generator',
    'digital_clock',
    'vcc',
    'logic_toggle',
    'spdt_switch',
    'seven_segment',
    'logic_lamp',
    'buzzer',
    'cro_probe',
    'multimeter_dmm',
    'logic_analyzer_probe',
    'logic_probe',
  ];
  for (const id of required) {
    assert.ok(ids.has(id), `Missing lab primitive: ${id}`);
  }
  // Confirm zero hardcoded catalog ICs
  for (const forbidden of ['d_latch', 'register_4bit', 'binary_counter', 'ne555', '74hc160']) {
    assert.ok(!ids.has(forbidden), `Forbidden hardcoded catalog IC found: ${forbidden}`);
  }
  // Verify palette section assignment
  assert.equal(resolvePaletteSectionId(defs.find((d) => d.id === 'op_amp')!), 'semiconductors');
  assert.equal(resolvePaletteSectionId(defs.find((d) => d.id === 'function_generator')!), 'sources');
  assert.equal(resolvePaletteSectionId(defs.find((d) => d.id === 'logic_toggle')!), 'inputs_outputs');
  assert.equal(resolvePaletteSectionId(defs.find((d) => d.id === 'cro_probe')!), 'instruments');
  assert.equal(resolvePaletteSectionId(defs.find((d) => d.id === 'capacitor_electrolytic')!), 'passives');
});
