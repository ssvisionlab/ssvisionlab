import type { DmmMode, SimulateResponsePayload } from '../core/api/simulateClient';
import { getLabDutGroup, isLabDigitalDut, type LabDut, type LabFault } from './labTestBenchBuilder';

export type BenchInstrumentId = 'dmm' | 'psu' | 'cro' | 'siggen' | 'logic' | 'ic_checker';

export type SignalWaveform = 'sine' | 'square' | 'triangle' | 'pulse';

export interface SignalGenSettings {
  enabled: boolean;
  waveform: SignalWaveform;
  frequencyHz: number;
  amplitudeVpp: number;
  offsetV: number;
  dutyCyclePct: number;
}

export interface CroSettings {
  voltsPerDiv: number;
  timePerDivMs: number;
  triggerLevelV: number;
  averageCount: 1 | 4 | 16;
  probeAttenuation: Record<'CH1' | 'CH2', '1x' | '10x'>;
}

export const DEFAULT_SIGGEN_SETTINGS: SignalGenSettings = {
  enabled: true,
  waveform: 'sine',
  frequencyHz: 1000,
  amplitudeVpp: 5,
  offsetV: 0,
  dutyCyclePct: 50,
};

export const DEFAULT_CRO_SETTINGS: CroSettings = {
  voltsPerDiv: 2,
  timePerDivMs: 0.5,
  triggerLevelV: 0,
  averageCount: 1,
  probeAttenuation: { CH1: '10x', CH2: '10x' },
};

export const BENCH_INSTRUMENT_META: ReadonlyArray<{
  id: BenchInstrumentId;
  label: string;
  shortLabel: string;
}> = [
  { id: 'dmm', label: 'Multimeter', shortLabel: 'DMM' },
  { id: 'psu', label: 'Bench PSU', shortLabel: 'PSU' },
  { id: 'cro', label: 'Oscilloscope', shortLabel: 'CRO' },
  { id: 'siggen', label: 'Signal Gen', shortLabel: 'SigGen' },
  { id: 'logic', label: 'Logic Analyzer', shortLabel: 'Logic' },
  { id: 'ic_checker', label: 'IC Checker', shortLabel: 'IC Check' },
];

/**
 * Auto-selects the appropriate bench instruments when the user picks a DUT:
 * - Wires / Resistors / Diodes / LEDs / BJTs / MOSFETs -> Bench PSU + Multimeter (I-V dock)
 * - Capacitors / Inductors / Op-Amps / Comparators / NE555 -> Bench PSU + Signal Gen + CRO
 * - Logic Gates / 74HCxx / Custom ICs -> Bench PSU + IC Checker + Logic Analyzer
 */
export function getDefaultInstrumentsForDut(dut: LabDut): BenchInstrumentId[] {
  const identity = `${dut.id} ${dut.category} ${dut.displayName}`.toLowerCase();
  const group = getLabDutGroup(dut);

  if (
    /capacitor|inductor|op.?amp|lm358|lm741|tl072|comparator|lm393|lm311|lm339|555|timer/.test(identity)
  ) {
    return ['psu', 'siggen', 'cro'];
  }

  if (
    isLabDigitalDut(dut) ||
    group === 'Logic Gates' ||
    group === 'My / Custom ICs' ||
    /74hc|74hct|cd4|sn74/.test(identity)
  ) {
    return ['psu', 'ic_checker', 'logic'];
  }

  return ['psu', 'dmm'];
}

export function getBottomDockMode(
  instruments: readonly BenchInstrumentId[],
  dut: LabDut,
): 'scope' | 'logic' | 'iv' | 'none' {
  const hasScope = instruments.includes('cro') || instruments.includes('siggen');
  const hasLogic = instruments.includes('ic_checker') || instruments.includes('logic');
  if (hasScope && !hasLogic) return 'scope';
  if (hasLogic && !hasScope) return 'logic';
  if (hasScope && hasLogic) {
    return isLabDigitalDut(dut) ? 'logic' : 'scope';
  }
  if (instruments.includes('dmm') || instruments.includes('psu')) return 'iv';
  return 'none';
}

export function formatPartNumberBadge(dut: LabDut): string | null {
  const physical = dut.physical as Record<string, unknown> | undefined;
  const part = String(
    physical?.partNumber ??
    dut.defaultParams?.icPartNumber ??
    dut.defaultParams?.partNumber ??
    '',
  ).trim();
  if (part) return part.toUpperCase();
  if (/^(74|sn74|cd4|lm|tl|ne555|uln)/i.test(dut.id)) return dut.id.toUpperCase();
  return null;
}

export function isRateLimitError(error: unknown): boolean {
  if (!error) return false;
  if (typeof error === 'object') {
    const rec = error as { status?: number; isRateLimited?: boolean; message?: string };
    if (rec.status === 429 || rec.isRateLimited === true) return true;
  }
  const msg = error instanceof Error ? error.message : String(error);
  return /\b429\b|too many requests|rate.?limit|cooling down/i.test(msg);
}

// Resistivity in ohm·m at 20°C
const WIRE_RESISTIVITY: Record<string, number> = {
  silver: 1.59e-8,
  copper: 1.68e-8,
  tinned_copper: 1.85e-8,
  aluminum: 2.65e-8,
  brass: 6.4e-8,
  steel: 1.43e-7,
  nichrome: 1.1e-6,
};

export function estimateWireResistanceOhm(properties: Record<string, unknown>, fault: LabFault): number {
  if (fault === 'open') return 1e9;
  if (fault === 'short') return 0.001;
  const mat = String(properties.material ?? 'copper').toLowerCase();
  const rho = WIRE_RESISTIVITY[mat] ?? WIRE_RESISTIVITY.copper;
  const rawAwg = Number(properties.awg ?? 22);
  const awg = Number.isFinite(rawAwg) ? Math.min(36, Math.max(10, rawAwg)) : 22;
  const rawLen = Number(properties.lengthMeters ?? 1);
  const len = Number.isFinite(rawLen) && rawLen > 0 ? rawLen : 1;
  const diameterMm = 0.127 * Math.pow(92, (36 - awg) / 39);
  const areaM2 = Math.PI * Math.pow((diameterMm / 1000) / 2, 2);
  const baseR = (rho * len) / areaM2;
  return fault === 'corroded' ? baseR * 18 + 4.5 : baseR;
}

export function formatResistanceHuman(ohms: number): string {
  if (!Number.isFinite(ohms) || ohms >= 1e7) return 'OL';
  if (ohms >= 1e6) return `${(ohms / 1e6).toFixed(3)} MΩ`;
  if (ohms >= 1e3) return `${(ohms / 1e3).toFixed(2)} kΩ`;
  if (ohms >= 1) return `${ohms.toFixed(2)} Ω`;
  return `${(ohms * 1000).toFixed(1)} mΩ`;
}

/**
 * Generates an honest analytical local preview response when the backend solver
 * is rate-limited (HTTP 429) or paused. Always flagged `source: 'local_preview'`.
 */
export function buildLocalPreviewResponse(
  dut: LabDut,
  settings: {
    properties: Record<string, unknown>;
    fault: LabFault;
    mode: 'dmm' | 'psu';
    dmmMode: Exclude<DmmMode, 'vac'>;
    redPin: string;
    blackPin: string;
    supplyVoltage: number;
    seriesResistance: number;
    outputEnabled: boolean;
  },
): SimulateResponsePayload {
  const family = `${dut.id} ${dut.category} ${dut.displayName}`.toLowerCase();
  const vs = settings.mode === 'psu' && settings.outputEnabled ? Math.max(0, settings.supplyVoltage) : 0;
  const rLimit = settings.mode === 'psu' ? Math.max(0.1, settings.seriesResistance) : 0;

  let rDut = 1000;
  let vf: number | null = null;
  let vDrop = 0;
  let currentA = 0;

  if (/wire/.test(family)) {
    rDut = estimateWireResistanceOhm(settings.properties, settings.fault);
  } else if (/potentiometer|trimpot|rheostat|variable.?resistor/.test(family)) {
    const rawR = Number(settings.properties.resistance ?? 10000);
    const totalR = Number.isFinite(rawR) && rawR > 0 ? rawR : 10000;
    const wiper = Math.min(
      1,
      Math.max(
        0,
        Number(
          settings.properties.wiperPosition ??
            settings.properties.position ??
            settings.properties.wiper_position ??
            settings.properties.wiper ??
            0.5,
        ),
      ),
    );
    const red = settings.redPin.toUpperCase();
    const blk = settings.blackPin.toUpperCase();
    const touchesWiper = /WIPER|^W$|^[2B]$/.test(red) || /WIPER|^W$|^[2B]$/.test(blk);
    const touchesEnd1 = /^(1|A|CCW|IN)$/.test(red) || /^(1|A|CCW|IN)$/.test(blk);
    const touchesEnd3 = /^(3|C|CW|OUT|GND)$/.test(red) || /^(3|C|CW|OUT|GND)$/.test(blk);
    if (settings.fault === 'open') {
      rDut = 1e9;
    } else if (settings.fault === 'short') {
      rDut = 0.01;
    } else if (touchesWiper && touchesEnd1 && !touchesEnd3) {
      rDut = Math.max(0.1, totalR * wiper);
    } else if (touchesWiper && touchesEnd3 && !touchesEnd1) {
      rDut = Math.max(0.1, totalR * (1 - wiper));
    } else if (touchesWiper) {
      rDut = Math.max(0.1, totalR * wiper);
    } else {
      rDut = totalR;
    }
    if (settings.fault === 'drifted' && rDut < 1e7) rDut *= 1.25;
  } else if (/resistor|fuse/.test(family)) {
    const rawR = Number(settings.properties.resistance ?? 1000);
    rDut = Number.isFinite(rawR) && rawR > 0 ? rawR : 1000;
    if (settings.fault === 'open') rDut = 1e9;
    if (settings.fault === 'short') rDut = 0.01;
    if (settings.fault === 'drifted') rDut *= 1.25;
  } else if (/led/.test(family)) {
    vf = Number(settings.properties.forwardVoltage ?? 2.0);
    if (settings.fault === 'open') rDut = 1e9;
    else if (settings.fault === 'short') {
      rDut = 0.05;
      vf = 0;
    } else if (settings.fault === 'leaky') rDut = 1200;
    else rDut = 18;
  } else if (/diode|zener/.test(family)) {
    vf = Number(settings.properties.forwardVoltage ?? 0.7);
    if (settings.fault === 'open') rDut = 1e9;
    else if (settings.fault === 'short') {
      rDut = 0.05;
      vf = 0;
    } else rDut = 12;
  } else if (/capacitor/.test(family)) {
    rDut = settings.fault === 'short' ? 0.05 : settings.fault === 'leaky' ? 450 : 1e8;
  } else if (/inductor/.test(family)) {
    rDut = settings.fault === 'open' ? 1e9 : settings.fault === 'short' ? 0.01 : 1.2;
  } else if (/7805/.test(family)) {
    vDrop = settings.fault === 'open' || settings.fault === 'missing_power' || settings.fault === 'stuck_low'
      ? 0
      : Math.min(5.0, Math.max(0, vs - 1.5));
    if (vs >= 7 && settings.fault === 'none') vDrop = 5.0;
    rDut = 500;
  }

  if (/led|diode|zener/.test(family) && vf !== null && settings.fault !== 'open') {
    if (settings.fault === 'short') {
      currentA = vs / Math.max(0.1, rLimit + rDut);
      vDrop = currentA * rDut;
    } else if (vs > vf) {
      currentA = (vs - vf) / Math.max(0.1, rLimit + rDut);
      vDrop = vf + currentA * rDut;
    } else {
      currentA = settings.fault === 'leaky' ? vs / 1200 : 0;
      vDrop = vs;
    }
  } else if (/potentiometer|trimpot|rheostat|variable.?resistor/.test(family) && settings.dmmMode === 'vdc') {
    const wiper = Math.min(
      1,
      Math.max(
        0,
        Number(
          settings.properties.wiperPosition ??
            settings.properties.position ??
            settings.properties.wiper_position ??
            settings.properties.wiper ??
            0.5,
        ),
      ),
    );
    const totalR = Math.max(1, Number(settings.properties.resistance ?? 10000));
    currentA = settings.fault === 'open' ? 0 : vs / Math.max(0.1, rLimit + totalR);
    const redUpper = settings.redPin.toUpperCase();
    const blkUpper = settings.blackPin.toUpperCase();
    const isWiperRead = /WIPER|^W$|^[2B]$/.test(redUpper) || /WIPER|^W$|^[2B]$/.test(blkUpper);
    vDrop = settings.fault === 'open'
      ? 0
      : settings.fault === 'short'
        ? 0.005
        : isWiperRead
          ? currentA * totalR * wiper
          : currentA * rDut;
  } else if (!/7805/.test(family)) {
    const totalR = rLimit + rDut;
    currentA = totalR > 0 ? vs / totalR : 0;
    vDrop = currentA * rDut;
  } else {
    currentA = vDrop / Math.max(100, rLimit + 100);
  }

  let value: number | null = vDrop;
  let unit = 'V';
  let display = `${vDrop.toFixed(3)} V`;
  let continuityBeep = false;

  if (settings.dmmMode === 'a') {
    value = currentA * 1000;
    unit = 'mA';
    display = `${value.toFixed(2)} mA`;
  } else if (settings.dmmMode === 'ohm') {
    value = rDut >= 1e7 ? null : rDut;
    unit = 'Ω';
    display = formatResistanceHuman(rDut);
  } else if (settings.dmmMode === 'continuity') {
    value = rDut >= 1e7 ? null : rDut;
    unit = 'Ω';
    continuityBeep = rDut < 50;
    display = continuityBeep ? `${rDut.toFixed(1)} Ω` : rDut >= 1e7 ? 'OL' : `${rDut.toFixed(1)} Ω`;
  } else if (settings.dmmMode === 'diode') {
    if (vf !== null && settings.fault !== 'open') {
      value = settings.fault === 'short' ? 0.002 : vf;
      unit = 'V';
      display = `${value.toFixed(3)} V`;
    } else if (rDut < 50) {
      value = 0.004;
      unit = 'V';
      display = '0.004 V';
    } else {
      value = null;
      unit = 'V';
      display = 'OL';
    }
  }

  const currentMa = currentA * 1000;
  const ledOn = /led/.test(family) && settings.fault !== 'open' && settings.fault !== 'short' && currentMa >= 0.5;
  const powerMw = vDrop * currentMa;

  return {
    source: 'local_preview',
    durationSec: 0.01,
    sampleCount: 101,
    dtSec: 0.0001,
    croTraces: [],
    logicTracks: [],
    dmm: {
      mode: settings.dmmMode,
      value,
      unit,
      display,
      continuityBeep,
      redNodeLabel: settings.redPin,
      blackNodeLabel: settings.blackPin,
    },
    nodeTelemetry: {
      [`DUT.${settings.redPin}`]: {
        nodeKey: `DUT.${settings.redPin}`,
        voltageV: vDrop,
        currentA,
        digitalState: vDrop >= 2.5 ? 'HIGH' : 'LOW',
      },
      [`DUT.${settings.blackPin}`]: {
        nodeKey: `DUT.${settings.blackPin}`,
        voltageV: 0,
        currentA,
        digitalState: 'LOW',
      },
    },
    wireTelemetry: {
      LAB_W_PSU_DUT: {
        nodeKey: 'LAB_W_PSU_DUT',
        voltageV: vs,
        currentA,
        digitalState: vs >= 2.5 ? 'HIGH' : 'LOW',
      },
    },
    componentMetrics: {
      DUT: {
        currentMa,
        currentA,
        voltageV: vDrop,
        powerMw,
        on: ledOn,
        broken: settings.fault === 'open' || settings.fault === 'short',
        overheated: powerMw > 250,
      },
    },
    diagnostics: [
      {
        id: 'local-preview',
        severity: 'warning',
        code: 'LOCAL_PREVIEW',
        message: 'Live backend paused (HTTP 429 or manual pause). Showing local analytical preview.',
      },
    ],
    timestampMs: Date.now(),
  };
}

/**
 * Generates clean phosphor CRO waveform samples driven by Signal Generator settings
 * and the active DUT's electrical transfer characteristics.
 */
export function generateCroWaveforms(
  sigGen: SignalGenSettings,
  cro: CroSettings,
  dut: LabDut,
  properties: Record<string, unknown>,
  fault: LabFault,
  sampleCount = 160,
): {
  ch1: number[];
  ch2: number[];
  vpp: number;
  vrms: number;
  freqHz: number;
} {
  if (!sigGen.enabled) {
    const zeros = Array.from({ length: sampleCount }, () => 0);
    return { ch1: zeros, ch2: zeros, vpp: 0, vrms: 0, freqHz: 0 };
  }

  const totalTimeSec = (cro.timePerDivMs / 1000) * 10; // 10 horizontal divisions
  const freq = Math.max(1, sigGen.frequencyHz);
  const amp = Math.max(0, sigGen.amplitudeVpp) / 2;
  const offset = sigGen.offsetV;
  const duty = Math.min(95, Math.max(5, sigGen.dutyCyclePct)) / 100;
  const identity = `${dut.id} ${dut.category} ${dut.displayName}`.toLowerCase();

  let gain = 1.0;
  let phaseRad = 0;

  if (fault === 'open') {
    gain = 0;
  } else if (fault === 'short') {
    gain = 0.02;
  } else if (/capacitor/.test(identity)) {
    const c = Math.max(1e-12, Number(properties.capacitance ?? 1e-6));
    const fc = 1 / (2 * Math.PI * 1000 * c);
    const ratio = freq / fc;
    gain = 1 / Math.sqrt(1 + ratio * ratio);
    phaseRad = -Math.atan(ratio);
  } else if (/inductor/.test(identity)) {
    const l = Math.max(1e-7, Number(properties.inductance ?? 0.01));
    const fc = 1000 / (2 * Math.PI * l);
    const ratio = fc / freq;
    gain = 1 / Math.sqrt(1 + ratio * ratio);
    phaseRad = Math.atan(ratio);
  } else if (/op.?amp|lm358|lm741|tl072/.test(identity)) {
    gain = 2.2;
  } else if (/555/.test(identity)) {
    gain = 1.0;
  }

  const sampleWave = (phase01: number): number => {
    const p = ((phase01 % 1) + 1) % 1;
    switch (sigGen.waveform) {
      case 'square':
        return p < 0.5 ? 1 : -1;
      case 'pulse':
        return p < duty ? 1 : -1;
      case 'triangle':
        return p < 0.5 ? -1 + 4 * p : 3 - 4 * p;
      case 'sine':
      default:
        return Math.sin(p * Math.PI * 2);
    }
  };

  const ch1: number[] = [];
  const ch2: number[] = [];
  let minOut = Infinity;
  let maxOut = -Infinity;
  let sumSq = 0;

  for (let i = 0; i < sampleCount; i += 1) {
    const t = (i / (sampleCount - 1)) * totalTimeSec;
    const phaseIn = t * freq;
    const vIn = offset + amp * sampleWave(phaseIn);
    let vOut: number;
    if (/555/.test(identity) && fault === 'none') {
      vOut = ((phaseIn % 1) < duty ? 5 : 0);
    } else if (/comparator|lm393|lm311|lm339/.test(identity) && fault === 'none') {
      vOut = vIn >= cro.triggerLevelV ? 5 : 0;
    } else {
      const shifted = offset + amp * gain * sampleWave(phaseIn + phaseRad / (Math.PI * 2));
      vOut = /op.?amp|lm358|lm741|tl072/.test(identity) ? Math.max(-5, Math.min(5, shifted)) : shifted;
    }
    ch1.push(vIn);
    ch2.push(vOut);
    minOut = Math.min(minOut, vOut);
    maxOut = Math.max(maxOut, vOut);
    sumSq += vOut * vOut;
  }

  const vpp = Number.isFinite(maxOut - minOut) ? Math.max(0, maxOut - minOut) : 0;
  const vrms = Math.sqrt(sumSq / sampleCount);

  return { ch1, ch2, vpp, vrms, freqHz: freq };
}

/**
 * Wiring-aware local waveform solver: strictly obeys actual bench connections
 * (`sigPin`, `ch1Pin`, `ch2Pin`, `probeCompEnabled`, `SIGGEN.OUT` direct patch,
 * and `laPins`) so unwired probes stay flat at 0V and signals travel through
 * the DUT (Wire, Resistor, Capacitor, Inductor, Diode/LED, Digital IC) realistically.
 */
export function solveLabWaveformsLocally(params: {
  sigGen: SignalGenSettings;
  cro: CroSettings;
  dut: LabDut;
  properties: Record<string, unknown>;
  fault: LabFault;
  sigPin: string;
  ch1Pin: string;
  ch2Pin: string;
  probeCompEnabled: boolean;
  digitalInputs?: Record<string, 0 | 1>;
  latestOutputs?: Record<string, 0 | 1 | 'Z'>;
  sampleCount?: number;
  seriesResistanceOhm?: number;
}): {
  ch1: number[];
  ch2: number[];
  samplesByNode: Record<string, number[]>;
  dtSec: number;
} {
  const {
    sigGen,
    cro,
    dut,
    properties,
    fault,
    sigPin,
    ch1Pin,
    ch2Pin,
    probeCompEnabled,
    digitalInputs = {},
    latestOutputs = {},
    sampleCount = 240,
    seriesResistanceOhm = 50,
  } = params;

  const totalTimeSec = Math.max(1e-4, (cro.timePerDivMs / 1000) * 10);
  const dtSec = totalTimeSec / Math.max(1, sampleCount - 1);
  const freq = Math.max(1, sigGen.frequencyHz);
  const amp = Math.max(0, sigGen.amplitudeVpp) / 2;
  const offset = sigGen.offsetV;
  const duty = Math.min(95, Math.max(5, sigGen.dutyCyclePct)) / 100;
  const identity = `${dut.id} ${dut.category} ${dut.displayName}`.toLowerCase();
  const ports = dut.ports || [];

  const sampleWave = (phase01: number): number => {
    const p = ((phase01 % 1) + 1) % 1;
    switch (sigGen.waveform) {
      case 'square':
        return p < 0.5 ? 1 : -1;
      case 'pulse':
        return p < duty ? 1 : -1;
      case 'triangle':
        return p < 0.5 ? -1 + 4 * p : 3 - 4 * p;
      case 'sine':
      default:
        return Math.sin(p * Math.PI * 2);
    }
  };

  // Source waveform samples
  const sigSamples: number[] = Array.from({ length: sampleCount }, (_, i) => {
    if (!sigGen.enabled) return 0;
    const t = i * dtSec;
    return offset + amp * sampleWave(t * freq);
  });

  // 1 kHz 5 Vpp square calibration signal
  const calSamples: number[] = Array.from({ length: sampleCount }, (_, i) => {
    const t = i * dtSec;
    return ((t * 1000) % 1) < 0.5 ? 5 : 0;
  });

  const zeros = () => Array.from({ length: sampleCount }, () => 0);
  const samplesByNode: Record<string, number[]> = {
    'SIGGEN.OUT': sigGen.enabled ? sigSamples : zeros(),
    'PROBE_COMP_CLK.OUT': calSamples,
  };
  for (const port of ports) {
    samplesByNode[port.name] = zeros();
  }

  // If SigGen is enabled and wired to a real DUT pin, propagate physics across the DUT
  const validSigDutPin = Boolean(
    sigGen.enabled && sigPin && sigPin !== 'SIGGEN.OUT' && ports.some((p) => p.name === sigPin),
  );
  const isTwoPin = ports.length === 2;
  const isWire = /wire/.test(identity);
  const isResistor = /resistor|fuse/.test(identity);
  const isCap = /capacitor/.test(identity);
  const isInd = /inductor/.test(identity);
  const isDiode = /diode|led|zener/.test(identity);
  const isOpAmp = /op.?amp|lm358|lm741|tl072/.test(identity);
  const isComp = /comparator|lm393|lm311|lm339/.test(identity);
  const is555 = /555/.test(identity);
  const isDigital = isLabDigitalDut(dut);

  if (validSigDutPin) {
    if (isTwoPin) {
      const otherPin = ports.find((p) => p.name !== sigPin)?.name || '';
      const rSrc = Math.max(0, seriesResistanceOhm);
      const rLoad = isCap || isInd ? 1000 : 10000;
      const inArr: number[] = [];
      const outArr: number[] = [];

      if (isWire || isResistor) {
        const rDut = isWire
          ? estimateWireResistanceOhm(properties, fault)
          : fault === 'open'
            ? 1e9
            : fault === 'short'
              ? 0.01
              : Math.max(0.01, Number(properties.resistance ?? 1000) * (fault === 'drifted' ? 1.25 : 1));
        const totalR = rSrc + rDut + rLoad;
        const vInFactor = (rDut + rLoad) / totalR;
        const vOutFactor = rLoad / totalR;
        for (let i = 0; i < sampleCount; i++) {
          const vs = sigSamples[i];
          inArr.push(vs * vInFactor);
          outArr.push(fault === 'open' ? 0 : vs * vOutFactor);
        }
      } else if (isDiode) {
        const vf = Number(properties.forwardVoltage ?? (/led/.test(identity) ? 2.0 : 0.7));
        for (let i = 0; i < sampleCount; i++) {
          const vs = sigSamples[i];
          inArr.push(vs);
          if (fault === 'open') {
            outArr.push(0);
          } else if (fault === 'short') {
            outArr.push(vs * (rLoad / (rSrc + rLoad)));
          } else if (vs > vf) {
            outArr.push((vs - vf) * (rLoad / (rSrc + rLoad)));
          } else if (fault === 'leaky' && vs < 0) {
            outArr.push(vs * 0.2);
          } else {
            outArr.push(0);
          }
        }
      } else if (isCap) {
        const c = Math.max(1e-12, Number(properties.capacitance ?? 1e-6));
        const fc = 1 / (2 * Math.PI * rLoad * c);
        const ratio = freq / fc;
        const gain = fault === 'open' ? 0 : fault === 'short' ? 1 : 1 / Math.sqrt(1 + ratio * ratio);
        const phaseShiftCycles = fault === 'open' || fault === 'short' ? 0 : -Math.atan(ratio) / (Math.PI * 2);
        for (let i = 0; i < sampleCount; i++) {
          const t = i * dtSec;
          inArr.push(sigSamples[i]);
          outArr.push(offset + amp * gain * sampleWave(t * freq + phaseShiftCycles));
        }
      } else if (isInd) {
        const l = Math.max(1e-7, Number(properties.inductance ?? 0.01));
        const fc = rLoad / (2 * Math.PI * l);
        const ratio = fc / freq;
        const gain = fault === 'open' ? 0 : fault === 'short' ? 1 : 1 / Math.sqrt(1 + ratio * ratio);
        const phaseShiftCycles = fault === 'open' || fault === 'short' ? 0 : Math.atan(ratio) / (Math.PI * 2);
        for (let i = 0; i < sampleCount; i++) {
          const t = i * dtSec;
          inArr.push(sigSamples[i]);
          outArr.push(offset + amp * gain * sampleWave(t * freq + phaseShiftCycles));
        }
      } else {
        for (let i = 0; i < sampleCount; i++) {
          inArr.push(sigSamples[i]);
          outArr.push(fault === 'open' ? 0 : sigSamples[i]);
        }
      }

      samplesByNode[sigPin] = inArr;
      if (otherPin) samplesByNode[otherPin] = outArr;
    } else if (/potentiometer|trimpot|rheostat|variable.?resistor/.test(identity)) {
      const wiper = Math.min(
        1,
        Math.max(
          0,
          Number(
            properties.wiperPosition ??
              properties.position ??
              properties.wiper_position ??
              properties.wiper ??
              0.5,
          ),
        ),
      );
      samplesByNode[sigPin] = sigSamples;
      for (const port of ports) {
        if (port.name === sigPin) continue;
        if (/wiper|^w$|^[2b]$/i.test(port.name)) {
          samplesByNode[port.name] = sigSamples.map((v) =>
            fault === 'open' ? 0 : fault === 'short' ? v : v * wiper,
          );
        } else {
          samplesByNode[port.name] = zeros();
        }
      }
    } else {
      // Multi-pin component (IC, regulator, BJT, MOSFET, op-amp, logic gate)
      samplesByNode[sigPin] = sigSamples;
      for (const port of ports) {
        if (port.name === sigPin) continue;
        if (/^(vcc|vdd|v\+|vs\+)$/i.test(port.name)) {
          samplesByNode[port.name] = Array.from({ length: sampleCount }, () => (fault === 'missing_power' ? 0 : 5));
        } else if (/^(gnd|vss|0v|ground|v-)$/i.test(port.name)) {
          samplesByNode[port.name] = zeros();
        } else if (isDigital && /^(out|output|bidir)/i.test(port.direction || '')) {
          // Real gate toggle check when driving an input with SigGen
          samplesByNode[port.name] = sigSamples.map((v) => {
            if (fault === 'open' || fault === 'missing_power') return 0;
            if (fault === 'stuck_high') return 5;
            if (fault === 'stuck_low') return 0;
            const high = v >= 2.0;
            const id = identity;
            if (/\bnand\b|74hc00/.test(id)) return high ? 0 : 5;
            if (/\bnot\b|inv|74hc04/.test(id)) return high ? 0 : 5;
            if (/\bnor\b|74hc02/.test(id)) return high ? 0 : 5;
            if (/\band\b|74hc08/.test(id)) {
              const otherHigh = Object.entries(digitalInputs).every(([k, val]) => k === sigPin || val === 1);
              return high && otherHigh ? 5 : 0;
            }
            if (/\bxor\b|74hc86/.test(id)) {
              const parity = Object.entries(digitalInputs).reduce(
                (acc, [k, val]) => acc ^ (k === sigPin ? (high ? 1 : 0) : val),
                0,
              );
              return parity ? 5 : 0;
            }
            return high ? 5 : 0;
          });
        } else if (isOpAmp && /^(out|y)/i.test(port.name)) {
          samplesByNode[port.name] = sigSamples.map((v) =>
            fault === 'open' ? 0 : Math.max(-5, Math.min(5, v * 2.2)),
          );
        } else if (isComp && /^(out|y)/i.test(port.name)) {
          samplesByNode[port.name] = sigSamples.map((v) => (fault === 'open' ? 0 : v >= cro.triggerLevelV ? 5 : 0));
        } else if (is555 && /^(out|q)/i.test(port.name)) {
          samplesByNode[port.name] = Array.from({ length: sampleCount }, (_, i) =>
            fault === 'open' ? 0 : ((i * dtSec * freq) % 1) < duty ? 5 : 0,
          );
        } else if (Object.prototype.hasOwnProperty.call(latestOutputs, port.name)) {
          const val = latestOutputs[port.name] === 1 ? 5 : 0;
          samplesByNode[port.name] = Array.from({ length: sampleCount }, () => val);
        } else if (Object.prototype.hasOwnProperty.call(digitalInputs, port.name)) {
          const val = digitalInputs[port.name] ? 5 : 0;
          samplesByNode[port.name] = Array.from({ length: sampleCount }, () => val);
        }
      }
    }
  } else {
    // No SigGen wired to DUT: still reflect digital logic pin states & power rails cleanly
    for (const port of ports) {
      if (/^(vcc|vdd|v\+|vs\+)$/i.test(port.name)) {
        samplesByNode[port.name] = Array.from({ length: sampleCount }, () => (fault === 'missing_power' ? 0 : 5));
      } else if (Object.prototype.hasOwnProperty.call(latestOutputs, port.name)) {
        const val = latestOutputs[port.name] === 1 ? 5 : 0;
        samplesByNode[port.name] = Array.from({ length: sampleCount }, () => val);
      } else if (Object.prototype.hasOwnProperty.call(digitalInputs, port.name)) {
        const val = digitalInputs[port.name] ? 5 : 0;
        samplesByNode[port.name] = Array.from({ length: sampleCount }, () => val);
      }
    }
  }

  const pickNode = (pin: string): number[] => {
    if (!pin) return zeros();
    return samplesByNode[pin] || zeros();
  };

  const ch1 = probeCompEnabled ? calSamples : pickNode(ch1Pin);
  const ch2 = pickNode(ch2Pin);

  return { ch1, ch2, samplesByNode, dtSec };
}

/**
 * Generates local I-V curve points for fallback preview when backend is rate-limited.
 */
export function buildLocalIvCurve(
  dut: LabDut,
  properties: Record<string, unknown>,
  fault: LabFault,
  seriesResistance: number,
): Array<{ volts: number; amps: number }> {
  const pts: Array<{ volts: number; amps: number }> = [];
  for (let v = 0; v <= 24; v += 2) {
    const preview = buildLocalPreviewResponse(dut, {
      properties,
      fault,
      mode: 'psu',
      dmmMode: 'a',
      redPin: dut.ports[0]?.name || '1',
      blackPin: dut.ports[1]?.name || '2',
      supplyVoltage: v,
      seriesResistance: Math.max(0.1, seriesResistance),
      outputEnabled: true,
    });
    const ma = preview.dmm.value ?? 0;
    pts.push({ volts: v, amps: Math.max(0, ma / 1000) });
  }
  return pts;
}
