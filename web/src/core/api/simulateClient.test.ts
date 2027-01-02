import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyChannelCoupling,
  averageSimulateResponses,
  buildBackendSimulationRequest,
  classifyDiagnosticSeverity,
  computeWaveformMetrics,
  findCroTriggerStartIndex,
  formatDmmDisplay,
  formatLogicChannelLabel,
  formatNodeDisplayLabel,
  normalizeBackendResponse,
  normalizeFunctionGeneratorConfig,
  serializeCircuitForSimulate,
  synthesizeFunctionGeneratorSample,
  type SimulateRequestPayload,
  type SimulateResponsePayload,
} from './simulateClient';
import {
  buildLabPrimitiveDefinitions,
  registerLogicIoPrimitives,
} from '../../electronics/primitives/labPrimitives';
import { ComponentRegistry } from '../../electronics/component/ComponentRegistry';
import { resolvePaletteSectionId } from '../../ui/components/library/useComponentLibrary';
import { DEFAULT_REAL_WORLD_CONFIG } from './realWorldPhysicsSettings';
import { countPlacedCircuitParts } from '../utils/projectFileTransfer';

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

  const disabledCfg = normalizeFunctionGeneratorConfig({
    waveform: 'sine',
    frequency: 1,
    frequencyUnit: 'kHz',
    amplitudeVpp: 5,
    dcOffsetV: 2,
    outputEnabled: false,
  });
  assert.equal(synthesizeFunctionGeneratorSample(disabledCfg, 0), 0);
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

test('logic analyzer channel labels never wrap a channel label twice', () => {
  assert.equal(formatLogicChannelLabel('CH1', 'AND'), 'CH1 (AND)');
  assert.equal(formatLogicChannelLabel('CH1', 'CH1 (AND)'), 'CH1 (AND)');
});

test('CRO labels resolve a raw source component ID to its reference designator', () => {
  assert.equal(
    formatNodeDisplayLabel('digital_clock_123', [{
      id: 'digital_clock_123',
      name: 'U5',
      definitionId: 'digital_clock',
      pins: [],
    }]),
    'U1'
  );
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
      croChannels: [{
        channel: 'CH1' as const,
        nodeKey: 'fg.OUT',
        probeAttenuation: '10x' as const,
        voltsPerDiv: 0.2,
      }],
      logicChannels: [{ id: 'logic1', label: 'D0', nodeKey: 'r1.1' }],
      dmm: { mode: 'vac' as const, redNode: 'r1.1', blackNode: 'fg.GND' },
    },
  };
  const request = buildBackendSimulationRequest(payload);

  assert.equal(request.analysis.mode, 'transient');
  assert.equal(request.analysis.probes[0].id, 'cro_CH1');
  assert.equal(request.analysis.probes[0].nodeId, 'fg.OUT');
  assert.equal(request.analysis.probes[0].probe_attenuation, '10x');
  assert.equal(request.analysis.probes[0].volts_per_div, 0.2);
  assert.equal(request.include_real_world, false);
  assert.equal(request.real_world_config, undefined);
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
      dmm: { mode: 'a', wireId: 'w1', currentRange: '10A' },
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
      branches: { X1: { i: 0 }, PSU: { current_n1_to_n2: -0.125 } },
      actualValues: { r1: { nominal: 1000, actual: 1020 } },
      noiseMetrics: {
        rmsNoiseV: { cro_CH1: 0.001 },
        snrDb: { cro_CH1: 60 },
        thermalTempC: { r1: 42 },
      },
      transient: {
        channels: { cro_CH1: { voltages: [0, 1, 2, 1] } },
        branchCurrents: { X1: [0, 0.01, 0.02, 0.01] },
      },
    }, payload, fallback);

    assert.equal(response.nodeTelemetry['fg.OUT'].voltageV, 2);
    assert.equal(response.nodeTelemetry['fg.OUT'].currentA, 0.02);
    assert.equal(response.branchCurrents?.PSU, -0.125);
    assert.equal(response.actualValues?.r1.actual, 1020);
    assert.equal(response.noiseMetrics?.thermalTempC?.r1, 42);
  });

  test('ignores backend DMM values when both probe leads are detached', () => {
    const payload: SimulateRequestPayload = {
      components: [],
      wires: [],
      timebase: { durationSec: 0.01, sampleCount: 101 },
      probes: {
        croChannels: [],
        logicChannels: [],
        dmm: { mode: 'vdc' },
      },
    };
    const fallback: SimulateResponsePayload = {
      source: 'local_preview',
      durationSec: 0.01,
      sampleCount: 101,
      dtSec: 0.0001,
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
    };

    const response = normalizeBackendResponse({
      valid: true,
      dmm: { value: 5, unit: 'V', display: '5.00 V' },
    }, payload, fallback);

    assert.equal(response.dmm.value, null);
    assert.equal(response.dmm.display, '--- V');
    assert.equal(response.dmm.redNodeLabel, 'Unassigned');
  });

  test('exposes PSU source-wire current through wire telemetry', () => {
    const payload: SimulateRequestPayload = {
      components: [],
      wires: [{
        id: 'LAB_W_PSU_DUT',
        from: 'PSU',
        fromPin: 'POS',
        to: 'DUT',
        toPin: '1',
      }],
      timebase: { durationSec: 0.01, sampleCount: 101 },
      probes: {
        croChannels: [],
        logicChannels: [],
        dmm: { mode: 'vdc' },
      },
    };
    const fallback: SimulateResponsePayload = {
      source: 'local_preview',
      durationSec: 0.01,
      sampleCount: 101,
      dtSec: 0.0001,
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
    };

    const response = normalizeBackendResponse({
      valid: true,
      nodeAliases: { 'PSU.POS': 'X1.POS', 'DUT.1': 'X2.1' },
      nodeVoltages: { 'X1.POS': 5, 'X2.1': 5 },
      branches: { W_LAB_W_PSU_DUT: { i: 0.005 } },
    }, payload, fallback);

    assert.equal(response.wireTelemetry.LAB_W_PSU_DUT.currentA, 0.005);
  });
  assert.equal(ammeterRequest.dmm?.mode, 'i_dc');
  assert.equal(ammeterRequest.dmm?.wireId, 'w1');
  assert.equal(ammeterRequest.dmm?.current_range, '10A');

  const realWorldRequest = buildBackendSimulationRequest(payload, {
    includeRealWorld: true,
    config: { ...DEFAULT_REAL_WORLD_CONFIG, enable_noise: false, seed: 47 },
  });
  assert.equal(realWorldRequest.include_real_world, true);
  assert.equal(realWorldRequest.real_world_config?.enable_noise, false);
  assert.equal(realWorldRequest.real_world_config?.seed, 47);
});

test('disabled bench sources are disconnected from backend transient solves', () => {
  const payload: SimulateRequestPayload = {
    components: [
      {
        id: 'psu',
        definitionId: 'dc_voltage',
        properties: { voltage: 5, outputEnabled: false },
        pins: [{ id: '+', name: '+' }, { id: '-', name: '-' }],
      },
      {
        id: 'siggen',
        definitionId: 'function_generator',
        properties: { amplitudeVpp: 5, outputEnabled: false },
        pins: [{ id: 'OUT', name: 'OUT' }, { id: 'COM', name: 'COM' }],
      },
      {
        id: 'r1',
        definitionId: 'resistor',
        properties: { resistance: 1000 },
        pins: [{ id: '1', name: '1' }, { id: '2', name: '2' }],
      },
    ],
    wires: [{ id: 'w1', from: 'psu', fromPin: '+', to: 'r1', toPin: '1' }],
    timebase: { durationSec: 0.001, sampleCount: 2 },
    probes: {
      croChannels: [],
      logicChannels: [],
      dmm: { mode: 'vdc' },
    },
  };

  const request = buildBackendSimulationRequest(payload);
  assert.deepEqual(request.project.components.map((component) => component.id), ['r1']);
  assert.equal(request.project.wires.length, 1);
});

test('scope averaging reduces independent capture noise while preserving the mean trace', () => {
  const base: SimulateResponsePayload = {
    source: 'backend',
    durationSec: 0.001,
    sampleCount: 2,
    dtSec: 0.001,
    croTraces: [{ channel: 'CH1', label: 'CH1', color: '#fff', nodeId: 'OUT', samples: [0, 0] }],
    logicTracks: [],
    dmm: {
      mode: 'vdc',
      value: 1,
      unit: 'V',
      display: '1.000 V',
      continuityBeep: false,
      redNodeLabel: 'OUT',
      blackNodeLabel: 'GND',
    },
    nodeTelemetry: {},
    wireTelemetry: {},
    noiseMetrics: { rmsNoiseV: { CH1: 2 }, snrDb: { CH1: 0 }, thermalTempC: {} },
    diagnostics: [],
    timestampMs: 0,
  };
  const averaged = averageSimulateResponses([
    { ...base, croTraces: [{ ...base.croTraces[0], samples: [0, 4] }] },
    { ...base, croTraces: [{ ...base.croTraces[0], samples: [2, 0] }] },
  ]);

  assert.deepEqual(averaged.croTraces[0].samples, [1, 2]);
  assert.ok(Math.abs((averaged.noiseMetrics?.rmsNoiseV?.CH1 || 0) - Math.SQRT2) < 1e-12);
  assert.ok(Math.abs((averaged.noiseMetrics?.snrDb?.CH1 || 0) - 10 * Math.log10(2)) < 1e-12);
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
  assert.equal(resolvePaletteSectionId(defs.find((d) => d.id === 'logic_toggle')!), 'logic_inputs');
  assert.equal(resolvePaletteSectionId(defs.find((d) => d.id === 'logic_output')!), 'logic_outputs');
  assert.equal(resolvePaletteSectionId(defs.find((d) => d.id === 'cro_probe')!), 'instruments');
  assert.equal(resolvePaletteSectionId(defs.find((d) => d.id === 'capacitor_electrolytic')!), 'passives');
});

test('registers native logic input and output primitives in their own palette sections', () => {
  const registry = new ComponentRegistry();
  registerLogicIoPrimitives(registry);

  const logicInput = registry.getComponent('logic_toggle');
  const logicOutput = registry.getComponent('logic_output');
  assert.ok(logicInput);
  assert.ok(logicOutput);
  assert.equal(resolvePaletteSectionId(logicInput), 'logic_inputs');
  assert.equal(resolvePaletteSectionId(logicOutput), 'logic_outputs');
});

test('excludes internal wire junctions from placed project part counts', () => {
  assert.equal(
    countPlacedCircuitParts([
      { definitionId: 'logic_toggle' },
      { definitionId: 'and_gate' },
      { definitionId: 'wire_junction' },
    ]),
    2
  );
});

test('explicit CRO channel assignments override the wired channel probe', () => {
  const payload = serializeCircuitForSimulate(
    {
      componentManager: {
        getAllComponents: () => [
          { id: 'cro1', definitionId: 'cro_probe', properties: { channel: 'CH1' }, pins: [{ id: 'IN', name: 'IN' }] },
          { id: 'u1', definitionId: 'function_generator', properties: {}, pins: [{ id: 'POS', name: 'POS' }] },
        ],
      },
      wireManager: {
        getWires: () => [
          { id: 'w1', from: 'u1', fromPin: 'POS', to: 'cro1', toPin: 'IN' },
        ],
      },
    },
    {
      durationSec: 0.01,
      dmmMode: 'vdc',
      croChannels: [{ channel: 'CH1', nodeKey: 'u1.NEG' }],
    },
  );

  assert.deepEqual(payload.probes.croChannels, [{ channel: 'CH1', nodeKey: 'u1.NEG' }]);
});
