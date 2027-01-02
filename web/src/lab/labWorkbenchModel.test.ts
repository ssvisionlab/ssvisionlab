import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CRO_SETTINGS,
  DEFAULT_SIGGEN_SETTINGS,
  buildLocalPreviewResponse,
  formatPartNumberBadge,
  generateCroWaveforms,
  getBottomDockMode,
  getDefaultInstrumentsForDut,
  isRateLimitError,
  solveLabWaveformsLocally,
} from './labWorkbenchModel';
import { FALLBACK_STANDARD_DUTS, WIRE_DUT } from './labCatalogFallback';
import { fetchCatalogExtrasShared, resetCatalogStateForTests } from '../storage/catalogClient';

test('getDefaultInstrumentsForDut selects matching instruments per DUT family', () => {
  const resistor = FALLBACK_STANDARD_DUTS.find((d) => d.id === 'resistor')!;
  const led = FALLBACK_STANDARD_DUTS.find((d) => d.id === 'led')!;
  const cap = FALLBACK_STANDARD_DUTS.find((d) => d.id === 'capacitor')!;
  const ne555 = FALLBACK_STANDARD_DUTS.find((d) => d.id === 'ne555')!;
  const andGate = FALLBACK_STANDARD_DUTS.find((d) => d.id === 'and')!;
  const ic7408 = FALLBACK_STANDARD_DUTS.find((d) => d.id === '74hc08')!;

  assert.deepEqual(getDefaultInstrumentsForDut(WIRE_DUT), ['psu', 'dmm']);
  assert.deepEqual(getDefaultInstrumentsForDut(resistor), ['psu', 'dmm']);
  assert.deepEqual(getDefaultInstrumentsForDut(led), ['psu', 'dmm']);
  assert.deepEqual(getDefaultInstrumentsForDut(cap), ['psu', 'siggen', 'cro']);
  assert.deepEqual(getDefaultInstrumentsForDut(ne555), ['psu', 'siggen', 'cro']);
  assert.deepEqual(getDefaultInstrumentsForDut(andGate), ['psu', 'ic_checker', 'logic']);
  assert.deepEqual(getDefaultInstrumentsForDut(ic7408), ['psu', 'ic_checker', 'logic']);
});

test('getBottomDockMode picks scope, logic, iv, or none cleanly', () => {
  const resistor = FALLBACK_STANDARD_DUTS.find((d) => d.id === 'resistor')!;
  assert.equal(getBottomDockMode(['psu', 'dmm'], resistor), 'iv');
  assert.equal(getBottomDockMode(['psu', 'siggen', 'cro'], resistor), 'scope');
  assert.equal(getBottomDockMode(['psu', 'ic_checker', 'logic'], resistor), 'logic');
  assert.equal(getBottomDockMode([], resistor), 'none');
});

test('buildLocalPreviewResponse flags local_preview honestly and models wire/LED/resistor physics', () => {
  const wireCont = buildLocalPreviewResponse(WIRE_DUT, {
    properties: { material: 'copper', awg: 22, lengthMeters: 1 },
    fault: 'none',
    mode: 'dmm',
    dmmMode: 'continuity',
    redPin: 'A',
    blackPin: 'B',
    supplyVoltage: 5,
    seriesResistance: 100,
    outputEnabled: true,
  });
  assert.equal(wireCont.source, 'local_preview');
  assert.equal(wireCont.dmm.continuityBeep, true);

  const wireOpen = buildLocalPreviewResponse(WIRE_DUT, {
    properties: { material: 'copper', awg: 22, lengthMeters: 1 },
    fault: 'open',
    mode: 'dmm',
    dmmMode: 'continuity',
    redPin: 'A',
    blackPin: 'B',
    supplyVoltage: 5,
    seriesResistance: 100,
    outputEnabled: true,
  });
  assert.equal(wireOpen.dmm.continuityBeep, false);
  assert.equal(wireOpen.dmm.display, 'OL');

  const led = FALLBACK_STANDARD_DUTS.find((d) => d.id === 'led')!;
  const ledPreview = buildLocalPreviewResponse(led, {
    properties: { forwardVoltage: 2.0 },
    fault: 'none',
    mode: 'psu',
    dmmMode: 'a',
    redPin: 'A',
    blackPin: 'K',
    supplyVoltage: 5,
    seriesResistance: 100,
    outputEnabled: true,
  });
  assert.equal((ledPreview.componentMetrics?.DUT as Record<string, unknown>)?.on, true);
  assert.ok((ledPreview.dmm.value ?? 0) > 20);
});

test('generateCroWaveforms produces valid Vpp/Vrms and honors disabled state', () => {
  const cap = FALLBACK_STANDARD_DUTS.find((d) => d.id === 'capacitor')!;
  const off = generateCroWaveforms(
    { ...DEFAULT_SIGGEN_SETTINGS, enabled: false },
    DEFAULT_CRO_SETTINGS,
    cap,
    { capacitance: 1e-6 },
    'none',
    80,
  );
  assert.equal(off.vpp, 0);
  assert.equal(off.vrms, 0);

  const on = generateCroWaveforms(
    DEFAULT_SIGGEN_SETTINGS,
    DEFAULT_CRO_SETTINGS,
    FALLBACK_STANDARD_DUTS.find((d) => d.id === 'resistor')!,
    { resistance: 1000 },
    'none',
    160,
  );
  assert.ok(on.vpp > 4.5 && on.vpp <= 5.05);
  assert.ok(on.vrms > 1.5 && on.vrms < 2.0);
  assert.equal(on.freqHz, 1000);
});

test('formatPartNumberBadge and isRateLimitError detect expected badges and HTTP 429', () => {
  const ic7805 = FALLBACK_STANDARD_DUTS.find((d) => d.id === 'lm7805')!;
  assert.equal(formatPartNumberBadge(ic7805), 'LM7805');
  assert.equal(formatPartNumberBadge(WIRE_DUT), null);
  assert.equal(isRateLimitError(new Error('HTTP 429 Too Many Requests')), true);
  assert.equal(isRateLimitError({ status: 429 }), true);
  assert.equal(isRateLimitError(new Error('Network offline')), false);
});

test('fetchCatalogExtrasShared deduplicates concurrent requests and respects 429 cooldown', async () => {
  await resetCatalogStateForTests();
  let calls = 0;
  const fetcher: typeof fetch = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 15));
    return new Response(
      JSON.stringify({
        primitives: [{ id: 'resistor', displayName: 'Resistor', category: 'passives', ports: [{ name: '1' }, { name: '2' }] }],
        officialICs: [],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  const [a, b] = await Promise.all([
    fetchCatalogExtrasShared({ fetcher, apiBaseUrl: 'https://api.example.test' }),
    fetchCatalogExtrasShared({ fetcher, apiBaseUrl: 'https://api.example.test' }),
  ]);
  assert.equal(calls, 1, 'concurrent calls must share a single in-flight fetch');
  assert.equal(a.items.length, 1);
  assert.equal(b.items.length, 1);

  // Subsequent call reuses fresh in-memory cache (0 extra requests)
  const c = await fetchCatalogExtrasShared({ fetcher, apiBaseUrl: 'https://api.example.test' });
  assert.equal(calls, 1);
  assert.equal(c.source, 'memory');

  // Test 429 cooldown gating
  await resetCatalogStateForTests();
  let rateCalls = 0;
  const rateFetcher: typeof fetch = async () => {
    rateCalls += 1;
    return new Response('Too Many Requests', { status: 429 });
  };
  const r1 = await fetchCatalogExtrasShared({ fetcher: rateFetcher, apiBaseUrl: 'https://api.example.test' });
  const r2 = await fetchCatalogExtrasShared({ fetcher: rateFetcher, apiBaseUrl: 'https://api.example.test' });
  assert.equal(r1.rateLimited, true);
  assert.equal(r2.rateLimited, true);
  assert.equal(rateCalls, 1, 'must not hammer /api/catalog during 429 cooldown');
  await resetCatalogStateForTests();
});

test('solveLabWaveformsLocally models wire continuity, open faults, direct loopback, and unwired probes', () => {
  const maxAbs = (arr: number[]) => Math.max(...arr.map((v) => Math.abs(v)));

  // Healthy wire: SIG -> A, CH1 -> B, CH2 -> A
  const healthy = solveLabWaveformsLocally({
    sigGen: DEFAULT_SIGGEN_SETTINGS,
    cro: DEFAULT_CRO_SETTINGS,
    dut: WIRE_DUT,
    properties: { material: 'copper', awg: 22, lengthMeters: 1 },
    fault: 'none',
    sigPin: 'A',
    ch1Pin: 'B',
    ch2Pin: 'A',
    probeCompEnabled: false,
    sampleCount: 160,
  });
  assert.ok(maxAbs(healthy.ch1) > 2.3, 'healthy wire must pass signal from A to B');
  assert.ok(maxAbs(healthy.ch2) > 2.3, 'input pin A must carry signal');

  // Open wire: CH1 on B drops to 0V while CH2 on A keeps signal
  const broken = solveLabWaveformsLocally({
    sigGen: DEFAULT_SIGGEN_SETTINGS,
    cro: DEFAULT_CRO_SETTINGS,
    dut: WIRE_DUT,
    properties: { material: 'copper', awg: 22, lengthMeters: 1 },
    fault: 'open',
    sigPin: 'A',
    ch1Pin: 'B',
    ch2Pin: 'A',
    probeCompEnabled: false,
    sampleCount: 160,
  });
  assert.equal(maxAbs(broken.ch1), 0, 'open wire must block signal from reaching B');
  assert.ok(maxAbs(broken.ch2) > 2.3, 'open wire must keep input signal at A');

  // Direct BNC patch: SIGGEN.OUT -> CH1, CH2 unwired
  const loopback = solveLabWaveformsLocally({
    sigGen: DEFAULT_SIGGEN_SETTINGS,
    cro: DEFAULT_CRO_SETTINGS,
    dut: WIRE_DUT,
    properties: {},
    fault: 'open',
    sigPin: '',
    ch1Pin: 'SIGGEN.OUT',
    ch2Pin: '',
    probeCompEnabled: false,
    sampleCount: 160,
  });
  assert.ok(maxAbs(loopback.ch1) > 2.4, 'direct loopback must capture SigGen waveform');
  assert.equal(maxAbs(loopback.ch2), 0, 'unwired CH2 must read flat 0V');
});

test('buildLocalPreviewResponse and solveLabWaveformsLocally model potentiometer wiper ratio', () => {
  const pot = {
    id: 'potentiometer',
    displayName: 'Potentiometer',
    category: 'passives',
    ports: [
      { id: '1', name: '1' },
      { id: 'W', name: 'W' },
      { id: '3', name: '3' },
    ],
    defaultParams: { resistance: 10000, position: 0.5 },
  };
  const ohm25 = buildLocalPreviewResponse(pot, {
    properties: { resistance: 10000, position: 0.25 },
    fault: 'none',
    mode: 'dmm',
    dmmMode: 'ohm',
    redPin: '1',
    blackPin: 'W',
    supplyVoltage: 0,
    seriesResistance: 0,
    outputEnabled: false,
  });
  assert.equal(ohm25.dmm.value, 2500);

  const vdc75 = buildLocalPreviewResponse(pot, {
    properties: { resistance: 10000, wiperPosition: 0.75 },
    fault: 'none',
    mode: 'psu',
    dmmMode: 'vdc',
    redPin: 'W',
    blackPin: '3',
    supplyVoltage: 10,
    seriesResistance: 0,
    outputEnabled: true,
  });
  assert.ok(Math.abs((vdc75.dmm.value ?? 0) - 7.5) < 0.05);

  const wave = solveLabWaveformsLocally({
    sigGen: { ...DEFAULT_SIGGEN_SETTINGS, enabled: true, amplitudeVpp: 4, offsetV: 0 },
    cro: DEFAULT_CRO_SETTINGS,
    dut: pot,
    properties: { resistance: 10000, wiper_position: 0.5 },
    fault: 'none',
    sigPin: '1',
    ch1Pin: 'W',
    ch2Pin: '1',
    probeCompEnabled: false,
    sampleCount: 120,
  });
  const peakIn = Math.max(...wave.ch2.map(Math.abs));
  const peakWiper = Math.max(...wave.ch1.map(Math.abs));
  assert.ok(Math.abs(peakWiper / peakIn - 0.5) < 0.02);
});
