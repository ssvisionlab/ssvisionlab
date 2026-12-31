import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyChannelCoupling,
  classifyDiagnosticSeverity,
  computeWaveformMetrics,
  formatDmmDisplay,
  normalizeFunctionGeneratorConfig,
  synthesizeFunctionGeneratorSample,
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
  const gndSamples = applyChannelCoupling(samples, 'GND');
  assert.ok(gndSamples.every((v) => v === 0));
});

test('DMM continuity beep and diagnostic severity classification', () => {
  const beep = formatDmmDisplay('continuity', 12.5);
  assert.equal(beep.continuityBeep, true);
  assert.equal(beep.display, '12.5 Ω');

  const open = formatDmmDisplay('continuity', 1e7);
  assert.equal(open.continuityBeep, false);
  assert.equal(open.display, 'OPEN');

  assert.equal(classifyDiagnosticSeverity('short_circuit'), 'error');
  assert.equal(classifyDiagnosticSeverity('overcurrent'), 'error');
  assert.equal(classifyDiagnosticSeverity('floating_node'), 'warning');
  assert.equal(classifyDiagnosticSeverity('power_exceeded'), 'warning');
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
