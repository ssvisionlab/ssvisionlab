import { resolveApiBaseUrl } from './apiConfig';
import { getFirebaseIdToken } from '../services/firebase';
import { getClientIdentityHeaders } from '../../storage/deviceSync';
import { solveRealWorldCircuit } from '../../electronics/simulation/RealWorldCircuitSolver';

export type WaveformType = 'sine' | 'square' | 'triangle' | 'sawtooth' | 'pulse';
export type FrequencyUnit = 'Hz' | 'kHz' | 'MHz';
export type CroChannelId = 'CH1' | 'CH2' | 'CH3' | 'CH4';
export type CroCoupling = 'DC' | 'AC' | 'GND';
export type TriggerEdge = 'rising' | 'falling';
export type CroRunMode = 'run' | 'single' | 'stop';
export type DmmMode = 'vdc' | 'vac' | 'a' | 'ohm' | 'diode' | 'continuity';
export type LogicState = 'HIGH' | 'LOW' | 'PULSE' | 'HIGH-Z';
export type DiagnosticSeverity = 'warning' | 'error';

export type DiagnosticCode =
  | 'floating_node'
  | 'power_exceeded'
  | 'short_circuit'
  | 'overcurrent'
  | string;

export interface FunctionGeneratorConfig {
  waveform: WaveformType;
  frequency: number;
  frequencyUnit: FrequencyUnit;
  amplitudeVpp: number;
  dcOffsetV: number;
  phaseDeg: number;
  dutyCyclePct: number;
}

export interface CroChannelTrace {
  channel: CroChannelId;
  label: string;
  color: string;
  nodeId: string;
  samples: number[];
}

export interface LogicTrackSeries {
  id: string;
  label: string;
  color: string;
  states: Array<'0' | '1' | 'Z'>;
}

export interface SimulationDiagnostic {
  id: string;
  code: DiagnosticCode;
  severity: DiagnosticSeverity;
  message: string;
  componentId?: string;
  wireId?: string;
  nodeId?: string;
}

export interface DmmReadout {
  mode: DmmMode;
  value: number | null;
  unit: string;
  display: string;
  continuityBeep: boolean;
  redNodeLabel: string;
  blackNodeLabel: string;
}

export interface NodeProbeTelemetry {
  nodeKey: string;
  voltageV: number;
  currentA: number;
  digitalState: LogicState;
}

export interface SimulateRequestPayload {
  components: Array<{
    id: string;
    definitionId: string;
    label?: string;
    properties: Record<string, unknown>;
    pins: Array<{ id: string; name: string }>;
  }>;
  wires: Array<{
    id: string;
    from: string;
    fromPin: string;
    to: string;
    toPin: string;
  }>;
  timebase: {
    durationSec: number;
    sampleCount: number;
  };
  probes: {
    croChannels: Array<{ channel: CroChannelId; nodeKey: string }>;
    logicChannels: Array<{ id: string; label: string; nodeKey: string }>;
    dmm: { mode: DmmMode; redNode?: string | null; blackNode?: string | null };
  };
}

export interface SimulateResponsePayload {
  source: 'backend' | 'local_preview';
  durationSec: number;
  sampleCount: number;
  dtSec: number;
  croTraces: CroChannelTrace[];
  logicTracks: LogicTrackSeries[];
  dmm: DmmReadout;
  nodeTelemetry: Record<string, NodeProbeTelemetry>;
  wireTelemetry: Record<string, NodeProbeTelemetry>;
  componentMetrics?: Record<string, any>;
  internalComponentMetrics?: Record<string, any>;
  diagnostics: SimulationDiagnostic[];
  timestampMs: number;
}

export const CRO_CHANNEL_COLORS: Record<CroChannelId, string> = {
  CH1: '#FBBF24',
  CH2: '#38BDF8',
  CH3: '#34D399',
  CH4: '#F472B6',
};

export const LOGIC_TRACK_COLORS = ['#38BDF8', '#34D399', '#FBBF24', '#F472B6', '#A78BFA', '#FB923C'] as const;

export function frequencyToHz(frequency: number, unit: FrequencyUnit = 'Hz'): number {
  const f = Number.isFinite(frequency) ? Math.max(0, frequency) : 0;
  if (unit === 'MHz') return f * 1e6;
  if (unit === 'kHz') return f * 1e3;
  return f;
}

export function normalizeFunctionGeneratorConfig(props: Record<string, any> = {}): FunctionGeneratorConfig {
  const wf = String(props.waveform || 'sine').toLowerCase();
  const waveform: WaveformType =
    wf === 'square' || wf === 'triangle' || wf === 'sawtooth' || wf === 'pulse' ? wf : 'sine';
  const unitRaw = String(props.frequencyUnit || 'kHz');
  const frequencyUnit: FrequencyUnit = unitRaw === 'Hz' || unitRaw === 'MHz' ? unitRaw : 'kHz';
  const frequency = Number.isFinite(Number(props.frequency)) ? Math.max(0.01, Number(props.frequency)) : 1;
  const amplitudeVpp = Number.isFinite(Number(props.amplitudeVpp))
    ? Math.max(0, Number(props.amplitudeVpp))
    : 5;
  const dcOffsetV = Number.isFinite(Number(props.dcOffsetV)) ? Number(props.dcOffsetV) : 0;
  const phaseDeg = Number.isFinite(Number(props.phaseDeg)) ? Number(props.phaseDeg) : 0;
  const dutyCyclePct = Number.isFinite(Number(props.dutyCyclePct))
    ? Math.min(99, Math.max(1, Number(props.dutyCyclePct)))
    : waveform === 'pulse'
    ? 20
    : 50;

  return { waveform, frequency, frequencyUnit, amplitudeVpp, dcOffsetV, phaseDeg, dutyCyclePct };
}

/**
 * Pure deterministic sample synthesis for Sine, Square, Triangle, Sawtooth, and Pulse waveforms.
 */
export function synthesizeFunctionGeneratorSample(
  config: FunctionGeneratorConfig,
  tSec: number
): number {
  const freqHz = Math.max(1e-6, frequencyToHz(config.frequency, config.frequencyUnit));
  const phaseCycles = (config.phaseDeg || 0) / 360;
  let cycle = (freqHz * tSec + phaseCycles) % 1;
  if (cycle < 0) cycle += 1;

  const ampPeak = config.amplitudeVpp / 2;
  const duty = Math.min(0.99, Math.max(0.01, config.dutyCyclePct / 100));

  let norm = 0;
  switch (config.waveform) {
    case 'sine':
      norm = Math.sin(2 * Math.PI * cycle);
      break;
    case 'square':
      norm = cycle < duty ? 1 : -1;
      break;
    case 'pulse':
      norm = cycle < Math.min(duty, 0.95) ? 1 : -1;
      break;
    case 'triangle':
      norm = cycle < 0.5 ? -1 + 4 * cycle : 3 - 4 * cycle;
      break;
    case 'sawtooth':
      norm = 2 * cycle - 1;
      break;
    default:
      norm = Math.sin(2 * Math.PI * cycle);
  }

  return config.dcOffsetV + ampPeak * norm;
}

export interface WaveformMetrics {
  vpp: number;
  vrms: number;
  vAvg: number;
  vMin: number;
  vMax: number;
  freqHz: number | null;
  periodSec: number | null;
}

export function applyChannelCoupling(samples: number[], coupling: CroCoupling): number[] {
  if (coupling === 'GND') return samples.map(() => 0);
  if (coupling === 'AC' && samples.length > 0) {
    const mean = samples.reduce((acc, v) => acc + v, 0) / samples.length;
    return samples.map((v) => v - mean);
  }
  return samples;
}

export function computeWaveformMetrics(samples: number[], dtSec: number): WaveformMetrics {
  if (!samples || samples.length === 0) {
    return { vpp: 0, vrms: 0, vAvg: 0, vMin: 0, vMax: 0, freqHz: null, periodSec: null };
  }
  let vMin = Infinity;
  let vMax = -Infinity;
  let sum = 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    if (v < vMin) vMin = v;
    if (v > vMax) vMax = v;
    sum += v;
    sumSq += v * v;
  }
  const n = samples.length;
  const vAvg = sum / n;
  const vrms = Math.sqrt(sumSq / n);
  const vpp = Math.max(0, vMax - vMin);

  let freqHz: number | null = null;
  let periodSec: number | null = null;
  if (vpp > 1e-4 && dtSec > 0 && n > 4) {
    const mid = (vMax + vMin) / 2;
    const crossings: number[] = [];
    for (let i = 1; i < n; i++) {
      if (samples[i - 1] < mid && samples[i] >= mid) {
        const denom = samples[i] - samples[i - 1];
        const frac = denom > 1e-9 ? (mid - samples[i - 1]) / denom : 0;
        crossings.push((i - 1 + frac) * dtSec);
      }
    }
    if (crossings.length >= 2) {
      let totalPeriod = 0;
      for (let i = 1; i < crossings.length; i++) {
        totalPeriod += crossings[i] - crossings[i - 1];
      }
      periodSec = totalPeriod / (crossings.length - 1);
      if (periodSec > 1e-12) {
        freqHz = 1 / periodSec;
      }
    }
  }

  return { vpp, vrms, vAvg, vMin, vMax, freqHz, periodSec };
}

export function classifyDiagnosticSeverity(code: DiagnosticCode): DiagnosticSeverity {
  const c = String(code || '').toLowerCase();
  if (c === 'short_circuit' || c === 'overcurrent' || c.includes('short') || c.includes('fault')) {
    return 'error';
  }
  return 'warning';
}

export function formatEngineeringValue(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return `--- ${unit}`;
  const abs = Math.abs(value);
  if (unit === 'Hz') {
    if (abs >= 1e6) return `${(value / 1e6).toFixed(2)} MHz`;
    if (abs >= 1e3) return `${(value / 1e3).toFixed(2)} kHz`;
    return `${value.toFixed(1)} Hz`;
  }
  if (unit === 's') {
    if (abs === 0) return '0.00 s';
    if (abs < 1e-6) return `${(value * 1e9).toFixed(1)} ns`;
    if (abs < 1e-3) return `${(value * 1e6).toFixed(1)} µs`;
    if (abs < 1) return `${(value * 1e3).toFixed(2)} ms`;
    return `${value.toFixed(3)} s`;
  }
  if (unit === 'A') {
    if (abs >= 1) return `${value.toFixed(3)} A`;
    if (abs >= 1e-3) return `${(value * 1e3).toFixed(2)} mA`;
    return `${(value * 1e6).toFixed(1)} µA`;
  }
  if (unit === 'Ω') {
    if (abs >= 1e6) return `${(value / 1e6).toFixed(3)} MΩ`;
    if (abs >= 1e3) return `${(value / 1e3).toFixed(3)} kΩ`;
    return `${value.toFixed(1)} Ω`;
  }
  if (abs >= 1 || abs === 0) return `${value.toFixed(3)} ${unit}`;
  if (abs >= 1e-3) return `${(value * 1e3).toFixed(2)} m${unit}`;
  return `${(value * 1e6).toFixed(1)} µ${unit}`;
}

export function formatDmmDisplay(mode: DmmMode, rawValue: number | null): { value: number | null; unit: string; display: string; continuityBeep: boolean } {
  if (rawValue === null || !Number.isFinite(rawValue)) {
    const fallbackUnit =
      mode === 'vdc' ? 'V' : mode === 'vac' ? 'Vrms' : mode === 'a' ? 'A' : mode === 'diode' ? 'V' : 'Ω';
    return {
      value: null,
      unit: fallbackUnit,
      display: mode === 'ohm' || mode === 'continuity' || mode === 'diode' ? 'OL' : `0.000 ${fallbackUnit}`,
      continuityBeep: false,
    };
  }
  switch (mode) {
    case 'vdc':
      return { value: rawValue, unit: 'V', display: `${rawValue.toFixed(3)} V`, continuityBeep: false };
    case 'vac':
      return { value: Math.abs(rawValue), unit: 'Vrms', display: `${Math.abs(rawValue).toFixed(3)} V~`, continuityBeep: false };
    case 'a':
      return { value: rawValue, unit: 'A', display: formatEngineeringValue(rawValue, 'A'), continuityBeep: false };
    case 'ohm':
      return rawValue >= 1e7
        ? { value: rawValue, unit: 'Ω', display: 'OL', continuityBeep: false }
        : { value: rawValue, unit: 'Ω', display: formatEngineeringValue(rawValue, 'Ω'), continuityBeep: false };
    case 'diode':
      return rawValue > 3.5 || rawValue < 0
        ? { value: rawValue, unit: 'V', display: 'OL', continuityBeep: false }
        : { value: rawValue, unit: 'V', display: `${rawValue.toFixed(3)} V`, continuityBeep: false };
    case 'continuity': {
      const beep = Math.abs(rawValue) <= 50;
      return {
        value: rawValue,
        unit: 'Ω',
        display: rawValue >= 1e6 ? 'OPEN' : `${Math.max(0, rawValue).toFixed(1)} Ω`,
        continuityBeep: beep,
      };
    }
  }
}

export function serializeCircuitForSimulate(
  workspace: any,
  options: {
    durationSec: number;
    sampleCount?: number;
    dmmMode: DmmMode;
    redNode?: string | null;
    blackNode?: string | null;
  }
): SimulateRequestPayload {
  const comps: any[] = workspace?.componentManager?.getAllComponents?.() || [];
  const wires: any[] = workspace?.wireManager?.getWires?.() || [];

  const croChannels: Array<{ channel: CroChannelId; nodeKey: string }> = [];
  const logicChannels: Array<{ id: string; label: string; nodeKey: string }> = [];

  for (const c of comps) {
    const defId = String(c.definitionId || '').toLowerCase();
    const label = String(c.properties?.label || c.id);
    if (defId === 'cro_probe') {
      const chRaw = String(c.properties?.channel || 'CH1').toUpperCase();
      const channel: CroChannelId =
        chRaw === 'CH2' || chRaw === 'CH3' || chRaw === 'CH4' ? chRaw : 'CH1';
      const w = wires.find((wire) => (wire.from === c.id && wire.fromPin === 'IN') || (wire.to === c.id && wire.toPin === 'IN'));
      const nodeKey = w
        ? w.from === c.id
          ? `${w.to}.${w.toPin}`
          : `${w.from}.${w.fromPin}`
        : `${c.id}.IN`;
      croChannels.push({ channel, nodeKey });
    } else if (defId === 'logic_analyzer_probe') {
      const chLabel = String(c.properties?.channel || label || 'D0');
      const w = wires.find((wire) => wire.from === c.id || wire.to === c.id);
      const nodeKey = w
        ? w.from === c.id
          ? `${w.to}.${w.toPin}`
          : `${w.from}.${w.fromPin}`
        : `${c.id}.IN`;
      logicChannels.push({ id: c.id, label: chLabel, nodeKey });
    }
  }

  return {
    components: comps
      .filter((c) => String(c.definitionId || '').toLowerCase() !== 'wire_junction')
      .map((c) => ({
        id: c.id,
        definitionId: c.definitionId,
        label: c.properties?.label || c.id,
        properties: { ...c.properties },
        pins: (c.pins || []).map((p: any) => ({ id: p.id || p.name, name: p.name || p.id })),
      })),
    wires: wires.map((w) => ({
      id: w.id,
      from: w.from,
      fromPin: w.fromPin,
      to: w.to,
      toPin: w.toPin,
    })),
    timebase: {
      durationSec: Math.max(1e-6, options.durationSec),
      sampleCount: Math.max(64, Math.min(512, options.sampleCount ?? 240)),
    },
    probes: {
      croChannels,
      logicChannels,
      dmm: {
        mode: options.dmmMode,
        redNode: options.redNode || null,
        blackNode: options.blackNode || null,
      },
    },
  };
}

/**
 * Deterministic client-side preview used strictly as a fallback when backend `/api/simulate`
 * is offline or returns a non-OK response. Keeps CRO, Logic Analyzer, DMM, Probe Mode,
 * and Diagnostics badges alive and faithful to the schematic.
 */
export function buildLocalSimulationSnapshot(
  workspace: any,
  payload: SimulateRequestPayload
): SimulateResponsePayload {
  const sampleCount = payload.timebase.sampleCount;
  const durationSec = payload.timebase.durationSec;
  const dtSec = durationSec / Math.max(1, sampleCount - 1);

  const comps: any[] = workspace?.componentManager?.getAllComponents?.() || [];
  const wires: any[] = workspace?.wireManager?.getWires?.() || [];

  // Run local DC solver safely to enrich node voltages & faults
  let localNodeVoltages: Record<string, number> = {};
  let localPowerMap: Record<string, number> = {};
  let localCurrentMap: Record<string, number> = {};
  if (workspace && comps.length > 0) {
    try {
      const summary = solveRealWorldCircuit(comps, wires, { mutateComponents: false });
      if (summary?.wireFlows) {
        for (const [wireId, flow] of Object.entries(summary.wireFlows)) {
          const w = wires.find((item) => item.id === wireId);
          const v = (flow as any)?.voltageV;
          if (w && typeof v === 'number' && Number.isFinite(v)) {
            localNodeVoltages[`${w.from}.${w.fromPin}`] = v;
            localNodeVoltages[`${w.to}.${w.toPin}`] = v;
          }
        }
      }
      if (summary?.componentMetrics) {
        for (const [cid, metrics] of Object.entries(summary.componentMetrics)) {
          const m = metrics as any;
          if (typeof m?.powerMw === 'number') localPowerMap[cid] = m.powerMw / 1000;
          if (typeof m?.currentMa === 'number') localCurrentMap[cid] = m.currentMa / 1000;
        }
      }
    } catch {
      // Solver fallback stays clean
    }
  }

  // Synthesize Function Generator / Clock / AC waveforms from placed components
  const fgComps = comps.filter((c) => {
    const id = String(c.definitionId || '').toLowerCase();
    return id === 'function_generator' || id === 'digital_clock' || id === 'ac_voltage';
  });

  const croTraces: CroChannelTrace[] = [];
  const orderedChannels: CroChannelId[] = ['CH1', 'CH2', 'CH3', 'CH4'];

  // 1) Explicit CRO probes first
  for (const probe of payload.probes.croChannels) {
    const chIdx = orderedChannels.indexOf(probe.channel);
    const matchedComp = comps.find((c) => probe.nodeKey.startsWith(`${c.id}.`));
    const fgMatch =
      matchedComp &&
      (String(matchedComp.definitionId || '').toLowerCase() === 'function_generator' ||
        String(matchedComp.definitionId || '').toLowerCase() === 'digital_clock' ||
        String(matchedComp.definitionId || '').toLowerCase() === 'ac_voltage')
        ? matchedComp
        : fgComps[Math.max(0, chIdx) % Math.max(1, fgComps.length)];

    const samples = Array.from({ length: sampleCount }, () => 0);
    const baseV = localNodeVoltages[probe.nodeKey] ?? 0;
    for (let i = 0; i < sampleCount; i++) {
      const t = i * dtSec;
      if (fgMatch) {
        const defId = String(fgMatch.definitionId || '').toLowerCase();
        if (defId === 'digital_clock') {
          const cfg = normalizeFunctionGeneratorConfig({
            waveform: 'square',
            frequency: fgMatch.properties?.frequency ?? 1,
            frequencyUnit: fgMatch.properties?.frequencyUnit ?? 'kHz',
            amplitudeVpp: Number(fgMatch.properties?.logicHighV ?? 5),
            dcOffsetV: Number(fgMatch.properties?.logicHighV ?? 5) / 2,
            dutyCyclePct: fgMatch.properties?.dutyCyclePct ?? 50,
          });
          samples[i] = synthesizeFunctionGeneratorSample(cfg, t);
        } else {
          const cfg = normalizeFunctionGeneratorConfig(
            defId === 'ac_voltage'
              ? {
                  waveform: 'sine',
                  frequency: fgMatch.properties?.frequency ?? 1,
                  frequencyUnit: fgMatch.properties?.frequencyUnit ?? 'kHz',
                  amplitudeVpp: Number(fgMatch.properties?.amplitude ?? 5) * 2,
                  dcOffsetV: 0,
                  phaseDeg: Number(fgMatch.properties?.phase ?? 0),
                }
              : fgMatch.properties
          );
          samples[i] = synthesizeFunctionGeneratorSample(cfg, t);
        }
      } else {
        samples[i] = baseV;
      }
    }
    croTraces.push({
      channel: probe.channel,
      label: probe.nodeKey,
      color: CRO_CHANNEL_COLORS[probe.channel],
      nodeId: probe.nodeKey,
      samples,
    });
  }

  // 2) Auto-populate CH1..CH4 from placed Function Generators / Clocks if no probes assigned
  if (croTraces.length === 0) {
    if (fgComps.length > 0) {
      fgComps.slice(0, 4).forEach((src, idx) => {
        const ch = orderedChannels[idx];
        const defId = String(src.definitionId || '').toLowerCase();
        const cfg =
          defId === 'digital_clock'
            ? normalizeFunctionGeneratorConfig({
                waveform: 'square',
                frequency: src.properties?.frequency ?? 1,
                frequencyUnit: src.properties?.frequencyUnit ?? 'kHz',
                amplitudeVpp: Number(src.properties?.logicHighV ?? 5),
                dcOffsetV: Number(src.properties?.logicHighV ?? 5) / 2,
                dutyCyclePct: src.properties?.dutyCyclePct ?? 50,
              })
            : defId === 'ac_voltage'
            ? normalizeFunctionGeneratorConfig({
                waveform: 'sine',
                frequency: src.properties?.frequency ?? 1,
                frequencyUnit: src.properties?.frequencyUnit ?? 'kHz',
                amplitudeVpp: Number(src.properties?.amplitude ?? 5) * 2,
                dcOffsetV: 0,
                phaseDeg: Number(src.properties?.phase ?? 0),
              })
            : normalizeFunctionGeneratorConfig(src.properties);
        const samples = Array.from({ length: sampleCount }, (_, i) =>
          synthesizeFunctionGeneratorSample(cfg, i * dtSec)
        );
        croTraces.push({
          channel: ch,
          label: String(src.properties?.label || src.id),
          color: CRO_CHANNEL_COLORS[ch],
          nodeId: `${src.id}.OUT`,
          samples,
        });
      });
    } else {
      // Flat reference baseline on CH1 using highest live node voltage (or 0V)
      const knownNodes = Object.entries(localNodeVoltages);
      const topEntry = knownNodes.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
      const vRef = topEntry ? topEntry[1] : 0;
      croTraces.push({
        channel: 'CH1',
        label: topEntry ? topEntry[0] : 'CH1 (No Source)',
        color: CRO_CHANNEL_COLORS.CH1,
        nodeId: topEntry ? topEntry[0] : 'GND',
        samples: Array.from({ length: sampleCount }, () => vRef),
      });
    }
  }

  // Logic Analyzer tracks aligned to the same timebase
  const logicTracks: LogicTrackSeries[] = [];
  if (payload.probes.logicChannels.length > 0) {
    payload.probes.logicChannels.forEach((lc, idx) => {
      const refTrace = croTraces[idx % Math.max(1, croTraces.length)];
      const states: Array<'0' | '1' | 'Z'> = Array.from({ length: sampleCount }, (_, i) => {
        const v = refTrace ? refTrace.samples[i] : localNodeVoltages[lc.nodeKey];
        return v === undefined || Number.isNaN(v) ? 'Z' : v >= 2.0 ? '1' : '0';
      });
      logicTracks.push({
        id: lc.id,
        label: lc.label,
        color: LOGIC_TRACK_COLORS[idx % LOGIC_TRACK_COLORS.length],
        states,
      });
    });
  } else {
    // Derive digital tracks from CRO channels + logic toggles/clocks so the tab is immediately useful
    croTraces.slice(0, 4).forEach((tr) => {
      const states: Array<'0' | '1' | 'Z'> = tr.samples.map((v) =>
        !Number.isFinite(v) ? 'Z' : v >= 2.0 ? '1' : '0'
      );
      logicTracks.push({
        id: tr.channel,
        label: `${tr.channel} (${tr.label})`,
        color: tr.color,
        states,
      });
    });
    const toggles = comps.filter((c) => String(c.definitionId || '').toLowerCase() === 'logic_toggle');
    toggles.slice(0, 4).forEach((tg, idx) => {
      const high = Number(tg.properties?.logicState ?? 0) === 1;
      logicTracks.push({
        id: tg.id,
        label: String(tg.properties?.label || tg.id),
        color: LOGIC_TRACK_COLORS[(idx + 2) % LOGIC_TRACK_COLORS.length],
        states: Array.from({ length: sampleCount }, (): '0' | '1' | 'Z' => (high ? '1' : '0')),
      });
    });
  }

  // Node & wire telemetry for Logic Probe hover HUD
  const nodeTelemetry: Record<string, NodeProbeTelemetry> = {};
  const wireTelemetry: Record<string, NodeProbeTelemetry> = {};

  for (const c of comps) {
    if (String(c.definitionId || '').toLowerCase() === 'wire_junction') continue;
    const defId = String(c.definitionId || '').toLowerCase();
    for (const p of c.pins || []) {
      const pinName = p.name || p.id;
      const key = `${c.id}.${pinName}`;
      let v = localNodeVoltages[key];
      let digitalState: LogicState = 'HIGH-Z';
      if (defId === 'logic_toggle') {
        const hi = Number(c.properties?.logicState ?? 0) === 1;
        v = hi ? Number(c.properties?.logicHighV ?? 5) : 0;
        digitalState = hi ? 'HIGH' : 'LOW';
      } else if (defId === 'digital_clock' || defId === 'function_generator') {
        v = Number(c.properties?.dcOffsetV ?? 2.5);
        digitalState = 'PULSE';
      } else if (defId === 'vcc') {
        v = Number(c.properties?.voltage ?? 5);
        digitalState = 'HIGH';
      } else if (defId === 'ground') {
        v = 0;
        digitalState = 'LOW';
      } else if (typeof v === 'number' && Number.isFinite(v)) {
        digitalState = v >= 2.0 ? 'HIGH' : v <= 0.8 ? 'LOW' : 'HIGH-Z';
      } else {
        v = 0;
        digitalState = 'HIGH-Z';
      }
      const cur = localCurrentMap[c.id] ?? 0;
      nodeTelemetry[key] = {
        nodeKey: key,
        voltageV: v,
        currentA: cur,
        digitalState,
      };
    }
  }

  for (const w of wires) {
    const aKey = `${w.from}.${w.fromPin}`;
    const bKey = `${w.to}.${w.toPin}`;
    const tA = nodeTelemetry[aKey];
    const tB = nodeTelemetry[bKey];
    const picked = tA && tA.digitalState !== 'HIGH-Z' ? tA : tB || tA;
    wireTelemetry[w.id] = picked
      ? { ...picked, nodeKey: w.id }
      : { nodeKey: w.id, voltageV: 0, currentA: 0, digitalState: 'HIGH-Z' };
  }

  // DMM live readout
  const redKey = payload.probes.dmm.redNode || '';
  const blackKey = payload.probes.dmm.blackNode || '';
  const redTel = redKey ? nodeTelemetry[redKey] : undefined;
  const blackTel = blackKey ? nodeTelemetry[blackKey] : undefined;
  let dmmRaw: number | null = null;
  if (redKey && blackKey) {
    const diffV = (redTel?.voltageV ?? 0) - (blackTel?.voltageV ?? 0);
    const sameWire = wires.some(
      (w) =>
        (`${w.from}.${w.fromPin}` === redKey && `${w.to}.${w.toPin}` === blackKey) ||
        (`${w.from}.${w.fromPin}` === blackKey && `${w.to}.${w.toPin}` === redKey)
    );
    switch (payload.probes.dmm.mode) {
      case 'vdc':
        dmmRaw = diffV;
        break;
      case 'vac':
        dmmRaw = Math.abs(diffV) / Math.SQRT2;
        break;
      case 'a':
        dmmRaw = redTel?.currentA ?? 0;
        break;
      case 'ohm':
        dmmRaw = sameWire || redKey === blackKey ? 0.2 : 1e8;
        break;
      case 'continuity':
        dmmRaw = sameWire || redKey === blackKey ? 0.2 : 1e7;
        break;
      case 'diode':
        dmmRaw = diffV > 0.2 ? Math.min(diffV, 0.72) : -1;
        break;
    }
  }
  const formattedDmm = formatDmmDisplay(payload.probes.dmm.mode, dmmRaw);

  // Diagnostics: floating nodes, power exceeded, potential short/overcurrent
  const diagnostics: SimulationDiagnostic[] = [];
  const connectedPins = new Set<string>();
  for (const w of wires) {
    connectedPins.add(`${w.from}.${w.fromPin}`);
    connectedPins.add(`${w.to}.${w.toPin}`);
  }
  for (const c of comps) {
    const defId = String(c.definitionId || '').toLowerCase();
    if (defId === 'wire_junction' || defId === 'cro_probe' || defId === 'logic_probe' || defId === 'logic_analyzer_probe' || defId === 'multimeter_dmm') {
      continue;
    }
    const label = String(c.properties?.label || c.id);
    const powerW = localPowerMap[c.id] ?? 0;
    const currentA = Math.abs(localCurrentMap[c.id] ?? 0);
    if (powerW > 0.25 && (defId.includes('resistor') || defId === 'potentiometer')) {
      diagnostics.push({
        id: `pwr-${c.id}`,
        code: 'power_exceeded',
        severity: 'warning',
        message: `${label} dissipation ${(powerW * 1000).toFixed(0)} mW exceeds 250 mW rating`,
        componentId: c.id,
      });
    }
    if (currentA > 1.0 && !defId.includes('fuse')) {
      diagnostics.push({
        id: `oc-${c.id}`,
        code: 'overcurrent',
        severity: 'error',
        message: `${label} overcurrent detected (${currentA.toFixed(2)} A)`,
        componentId: c.id,
      });
    }
    const pins = c.pins || [];
    const anyConnected = pins.some((p: any) => connectedPins.has(`${c.id}.${p.name || p.id}`));
    if (!anyConnected && comps.length > 1) {
      diagnostics.push({
        id: `flt-${c.id}`,
        code: 'floating_node',
        severity: 'warning',
        message: `${label} has no connected wires (floating node)`,
        componentId: c.id,
      });
    }
  }

  return {
    source: 'local_preview',
    durationSec,
    sampleCount,
    dtSec,
    croTraces,
    logicTracks,
    dmm: {
      mode: payload.probes.dmm.mode,
      ...formattedDmm,
      redNodeLabel: redKey || 'Unassigned',
      blackNodeLabel: blackKey || 'Unassigned',
    },
    nodeTelemetry,
    wireTelemetry,
    diagnostics,
    timestampMs: Date.now(),
  };
}

function normalizeBackendResponse(
  raw: any,
  payload: SimulateRequestPayload,
  fallback: SimulateResponsePayload
): SimulateResponsePayload {
  if (!raw || typeof raw !== 'object') return fallback;

  const durationSec = Number.isFinite(Number(raw.durationSec))
    ? Number(raw.durationSec)
    : payload.timebase.durationSec;
  const sampleCount = Number.isFinite(Number(raw.sampleCount))
    ? Number(raw.sampleCount)
    : fallback.sampleCount;
  const dtSec =
    Number.isFinite(Number(raw.dtSec)) && Number(raw.dtSec) > 0
      ? Number(raw.dtSec)
      : durationSec / Math.max(1, sampleCount - 1);

  const orderedChannels: CroChannelId[] = ['CH1', 'CH2', 'CH3', 'CH4'];
  const croTraces: CroChannelTrace[] = Array.isArray(raw.croTraces)
    ? raw.croTraces.slice(0, 4).map((tr: any, idx: number) => {
        const ch = (['CH1', 'CH2', 'CH3', 'CH4'].includes(String(tr.channel).toUpperCase())
          ? String(tr.channel).toUpperCase()
          : orderedChannels[idx]) as CroChannelId;
        return {
          channel: ch,
          label: String(tr.label || tr.nodeId || ch),
          color: String(tr.color || CRO_CHANNEL_COLORS[ch]),
          nodeId: String(tr.nodeId || ch),
          samples: Array.isArray(tr.samples)
            ? tr.samples.map((n: any) => (Number.isFinite(Number(n)) ? Number(n) : 0))
            : [],
        };
      })
    : fallback.croTraces;

  const logicTracks: LogicTrackSeries[] = Array.isArray(raw.logicTracks)
    ? raw.logicTracks.map((tr: any, idx: number) => ({
        id: String(tr.id || `D${idx}`),
        label: String(tr.label || tr.id || `D${idx}`),
        color: String(tr.color || LOGIC_TRACK_COLORS[idx % LOGIC_TRACK_COLORS.length]),
        states: Array.isArray(tr.states)
          ? tr.states.map((s: any) => (s === '1' || s === '0' ? s : 'Z'))
          : [],
      }))
    : fallback.logicTracks;

  const diagnostics: SimulationDiagnostic[] = Array.isArray(raw.diagnostics)
    ? raw.diagnostics.map((d: any, idx: number) => {
        const code = String(d.code || 'warning');
        return {
          id: String(d.id || `diag-${idx}`),
          code,
          severity: d.severity === 'error' || d.severity === 'warning' ? d.severity : classifyDiagnosticSeverity(code),
          message: String(d.message || code),
          componentId: d.componentId ? String(d.componentId) : undefined,
          wireId: d.wireId ? String(d.wireId) : undefined,
          nodeId: d.nodeId ? String(d.nodeId) : undefined,
        };
      })
    : fallback.diagnostics;

  const dmmRaw = raw.dmm;
  const dmm: DmmReadout = dmmRaw
    ? {
        mode: payload.probes.dmm.mode,
        value: Number.isFinite(Number(dmmRaw.value)) ? Number(dmmRaw.value) : null,
        unit: String(dmmRaw.unit || fallback.dmm.unit),
        display: String(dmmRaw.display || fallback.dmm.display),
        continuityBeep: Boolean(dmmRaw.continuityBeep),
        redNodeLabel: payload.probes.dmm.redNode || 'Unassigned',
        blackNodeLabel: payload.probes.dmm.blackNode || 'Unassigned',
      }
    : fallback.dmm;

  return {
    source: 'backend',
    durationSec,
    sampleCount,
    dtSec,
    croTraces,
    logicTracks,
    dmm,
    nodeTelemetry: raw.nodeTelemetry && typeof raw.nodeTelemetry === 'object' ? raw.nodeTelemetry : fallback.nodeTelemetry,
    wireTelemetry: raw.wireTelemetry && typeof raw.wireTelemetry === 'object' ? raw.wireTelemetry : fallback.wireTelemetry,
    componentMetrics: raw.componentMetrics && typeof raw.componentMetrics === 'object' ? raw.componentMetrics : undefined,
    internalComponentMetrics: raw.internalComponentMetrics && typeof raw.internalComponentMetrics === 'object' ? raw.internalComponentMetrics : undefined,
    diagnostics,
    timestampMs: Date.now(),
  };
}

/**
 * Frontend client for `POST /api/simulate`.
 * Gracefully falls back to deterministic local preview telemetry when the backend solver
 * endpoint is unreachable or returns a non-OK status.
 */
export async function fetchSimulate(
  workspace: any,
  payload: SimulateRequestPayload,
  signal?: AbortSignal
): Promise<SimulateResponsePayload> {
  const fallback = buildLocalSimulationSnapshot(workspace, payload);
  try {
    const base = resolveApiBaseUrl();
    const url = `${base}/api/simulate`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...getClientIdentityHeaders(),
    };
    const token = await getFirebaseIdToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const resp = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal,
    });
    if (!resp.ok) return fallback;
    const json = await resp.json();
    return normalizeBackendResponse(json, payload, fallback);
  } catch {
    return fallback;
  }
}
