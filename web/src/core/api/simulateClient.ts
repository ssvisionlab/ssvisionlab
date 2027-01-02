import { resolveApiBaseUrl } from './apiConfig';
import { getFirebaseIdToken } from '../services/firebase';
import { getClientIdentityHeaders } from '../../storage/deviceSync';
import { solveRealWorldCircuit } from '../../electronics/simulation/RealWorldCircuitSolver';
import { isCustomIcComponent } from '../../electronics/customIc/customIcSchema';
import { flattenSubcircuits } from '../../electronics/customIc/subcircuitFlattener';
import { buildComponentLabelMap } from '../../editor/workspace/schematicAnnotations';
import {
  getRealWorldPhysicsSettings,
  type RealWorldConfig,
  type RealWorldPhysicsSettings,
} from './realWorldPhysicsSettings';
import { normalizeDutyCyclePercent } from '../../electronics/electrical/realWorldSpecs';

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

export function formatNodeDisplayLabel(nodeKey: string, components: readonly any[]): string {
  const dotIndex = nodeKey.lastIndexOf('.');
  const labelMap = buildComponentLabelMap(components);
  if (dotIndex < 1) {
    return labelMap.get(nodeKey)?.reference || nodeKey;
  }
  const componentId = nodeKey.slice(0, dotIndex);
  const pinName = nodeKey.slice(dotIndex + 1);
  const reference = labelMap.get(componentId)?.reference || componentId;
  return `${reference}.${pinName}`;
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
    type?: string;
    properties: Record<string, unknown>;
    pins: Array<{ id: string; name: string }>;
    internal?: { components?: unknown[]; wires?: unknown[] };
    portBindings?: Record<string, string>;
  }>;
  wires: Array<{
    id: string;
    from: string;
    fromPin: string;
    to: string;
    toPin: string;
    awg?: number;
    material?: string;
    lengthMeters?: number;
    broken?: boolean;
  }>;
  timebase: {
    durationSec: number;
    sampleCount: number;
  };
  probes: {
    croChannels: Array<{
      channel: CroChannelId;
      nodeKey: string;
      probeAttenuation?: '1x' | '10x';
      voltsPerDiv?: number;
    }>;
    logicChannels: Array<{ id: string; label: string; nodeKey: string }>;
    dmm: {
      mode: DmmMode;
      redNode?: string | null;
      blackNode?: string | null;
      wireId?: string | null;
      currentRange?: 'mA' | '10A';
    };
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
  branchCurrents?: Record<string, number>;
  internalComponentMetrics?: Record<string, any>;
  actualValues?: Record<string, Record<string, number>>;
  noiseMetrics?: {
    rmsNoiseV?: Record<string, number>;
    snrDb?: Record<string, number>;
    thermalTempC?: Record<string, number>;
  };
  diagnostics: SimulationDiagnostic[];
  timestampMs: number;
}

export interface SolverSimulationRequest {
  analysis: {
    mode: 'transient';
    durationSec: number;
    sampleCount: number;
    probes: Array<{
      id: string;
      nodeId: string;
      probe_attenuation?: '1x' | '10x';
      volts_per_div?: number;
    }>;
  };
  include_real_world: boolean;
  real_world_config?: RealWorldConfig;
  project: {
    components: SimulateRequestPayload['components'];
    wires: SimulateRequestPayload['wires'];
  };
  dmm?: {
    mode: string;
    posNodeId?: string | null;
    negNodeId?: string | null;
    wireId?: string | null;
    current_range?: 'mA' | '10A';
  };
}

export const CRO_CHANNEL_COLORS: Record<CroChannelId, string> = {
  CH1: '#FBBF24',
  CH2: '#38BDF8',
  CH3: '#34D399',
  CH4: '#F472B6',
};

export const LOGIC_TRACK_COLORS = ['#38BDF8', '#34D399', '#FBBF24', '#F472B6', '#A78BFA', '#FB923C'] as const;

export function formatLogicChannelLabel(channel: string, label: string): string {
  const channelPrefix = new RegExp(`^${channel}\\s*\\(\\s*(.*?)\\s*\\)$`, 'i');
  const normalized = String(label || '').trim().replace(channelPrefix, '$1');
  return `${channel} (${normalized || channel})`;
}

const AC_GENERATOR_WAVEFORMS: Record<string, WaveformType> = {
  ac_voltage: 'sine',
  sine_generator: 'sine',
  square_generator: 'square',
  triangle_generator: 'triangle',
  pulse_generator: 'pulse',
  function_generator_analog: 'sine',
};

function isFunctionGeneratorDefinition(definitionId: string): boolean {
  return definitionId === 'function_generator' || definitionId === 'digital_clock' || Object.prototype.hasOwnProperty.call(AC_GENERATOR_WAVEFORMS, definitionId);
}

export function frequencyToHz(frequency: number, unit: FrequencyUnit = 'Hz'): number {
  const f = Number.isFinite(frequency) ? Math.max(0, frequency) : 0;
  if (unit === 'MHz') return f * 1e6;
  if (unit === 'kHz') return f * 1e3;
  return f;
}

export function normalizeFunctionGeneratorConfig(props: Record<string, any> = {}): FunctionGeneratorConfig {
  const outputEnabled = props.outputEnabled !== false;
  const wf = String(props.waveform || 'sine').toLowerCase();
  const waveform: WaveformType =
    wf === 'square' || wf === 'triangle' || wf === 'sawtooth' || wf === 'pulse' ? wf : 'sine';
  const unitRaw = String(props.frequencyUnit || 'kHz');
  const frequencyUnit: FrequencyUnit = unitRaw === 'Hz' || unitRaw === 'MHz' ? unitRaw : 'kHz';
  const frequency = Number.isFinite(Number(props.frequency)) ? Math.max(0.01, Number(props.frequency)) : 1;
  const amplitudeVpp = outputEnabled && Number.isFinite(Number(props.amplitudeVpp))
    ? Math.max(0, Number(props.amplitudeVpp))
    : outputEnabled ? 5 : 0;
  const dcOffsetV = outputEnabled && Number.isFinite(Number(props.dcOffsetV)) ? Number(props.dcOffsetV) : 0;
  const phaseDeg = Number.isFinite(Number(props.phaseDeg)) ? Number(props.phaseDeg) : 0;
  const dutyCyclePct = Number.isFinite(Number(props.dutyCyclePct))
    ? Math.min(99, Math.max(1, normalizeDutyCyclePercent(props.dutyCyclePct)))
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

export const CRO_PRETRIGGER_FRACTION = 0.25;
export const CRO_VISIBLE_DIVISIONS = 10;

export function applyChannelCoupling(
  samples: number[],
  coupling: CroCoupling,
  dtSec?: number
): number[] {
  if (coupling === 'GND') return samples.map(() => 0);
  if (coupling === 'AC' && samples.length > 0) {
    if (!Number.isFinite(dtSec) || !dtSec || dtSec <= 0) {
      const mean = samples.reduce((acc, v) => acc + v, 0) / samples.length;
      return samples.map((v) => v - mean);
    }
    const alpha = 1 / (1 + 2 * Math.PI * 10 * dtSec);
    const filtered = Array.from({ length: samples.length }, () => 0);
    for (let i = 1; i < samples.length; i++) {
      filtered[i] = alpha * (filtered[i - 1] + samples[i] - samples[i - 1]);
    }
    return filtered;
  }
  return samples;
}

export function findCroTriggerStartIndex(
  samples: number[],
  levelV: number,
  edge: TriggerEdge,
  visibleSampleCount: number,
  pretriggerFraction = CRO_PRETRIGGER_FRACTION
): number {
  const visibleCount = Math.max(2, Math.min(samples.length, Math.trunc(visibleSampleCount)));
  if (samples.length <= visibleCount || !Number.isFinite(levelV)) return 0;
  const pretriggerSamples = Math.round((visibleCount - 1) * Math.max(0, Math.min(0.5, pretriggerFraction)));
  const posttriggerSamples = visibleCount - pretriggerSamples - 1;
  const firstSearchIndex = Math.max(1, pretriggerSamples);
  const lastSearchIndex = Math.min(samples.length - 1, samples.length - posttriggerSamples - 1);

  for (let i = firstSearchIndex; i <= lastSearchIndex; i++) {
    const previous = samples[i - 1];
    const current = samples[i];
    const crossed = edge === 'rising'
      ? previous < levelV && current >= levelV
      : previous > levelV && current <= levelV;
    if (!crossed) continue;

    const delta = current - previous;
    const crossingFraction = delta === 0 ? 0 : Math.max(0, Math.min(1, (levelV - previous) / delta));
    const crossingIndex = i - 1 + crossingFraction;
    if (crossingIndex < pretriggerSamples || crossingIndex + posttriggerSamples > samples.length - 1) continue;
    return Math.max(0, Math.min(samples.length - visibleCount, Math.round(crossingIndex - pretriggerSamples)));
  }
  return Math.max(0, samples.length - visibleCount);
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
      display: mode === 'ohm' || mode === 'continuity' || mode === 'diode' ? 'OL' : `--- ${fallbackUnit}`,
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

export function averageSimulateResponses(captures: SimulateResponsePayload[]): SimulateResponsePayload {
  if (captures.length === 0) {
    throw new Error('Cannot average an empty set of simulation captures.');
  }
  const first = captures[0];
  const count = captures.length;
  const croTraces = first.croTraces.map((trace) => {
    const sameChannel = captures
      .map((capture) => capture.croTraces.find((candidate) => candidate.channel === trace.channel))
      .filter((candidate): candidate is CroChannelTrace => Boolean(candidate));
    return {
      ...trace,
      samples: trace.samples.map((_, sampleIndex) => {
        const values = sameChannel
          .map((candidate) => candidate.samples[sampleIndex])
          .filter((value) => Number.isFinite(value));
        return values.length
          ? values.reduce((sum, value) => sum + value, 0) / values.length
          : 0;
      }),
    };
  });
  const dmmValues = captures
    .map((capture) => capture.dmm.value)
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  const dmmValue = dmmValues.length
    ? dmmValues.reduce((sum, value) => sum + value, 0) / dmmValues.length
    : first.dmm.value;
  const noiseMetrics = first.noiseMetrics
    ? {
        ...first.noiseMetrics,
        rmsNoiseV: first.noiseMetrics.rmsNoiseV
          ? Object.fromEntries(Object.entries(first.noiseMetrics.rmsNoiseV).map(([key, value]) => [
              key,
              value / Math.sqrt(count),
            ]))
          : undefined,
        snrDb: first.noiseMetrics.snrDb
          ? Object.fromEntries(Object.entries(first.noiseMetrics.snrDb).map(([key, value]) => [
              key,
              value + 10 * Math.log10(count),
            ]))
          : undefined,
      }
    : undefined;
  return {
    ...first,
    croTraces,
    dmm: { ...first.dmm, ...formatDmmDisplay(first.dmm.mode, dmmValue) },
    noiseMetrics,
  };
}

export function serializeCircuitForSimulate(
  workspace: any,
  options: {
    durationSec: number;
    sampleCount?: number;
    dmmMode: DmmMode;
    redNode?: string | null;
    blackNode?: string | null;
    wireId?: string | null;
    croChannels?: Array<{
      channel: CroChannelId;
      nodeKey: string;
      probeAttenuation?: '1x' | '10x';
      voltsPerDiv?: number;
    }>;
    croProbeAttenuation?: Partial<Record<'CH1' | 'CH2', '1x' | '10x'>>;
    croProbeVoltsPerDiv?: Partial<Record<'CH1' | 'CH2', number>>;
    currentRange?: 'mA' | '10A';
  }
): SimulateRequestPayload {
  const comps: any[] = workspace?.componentManager?.getAllComponents?.() || [];
  const wires: any[] = workspace?.wireManager?.getWires?.() || [];
  let simulationComps = comps;
  let simulationWires = wires;

  if (comps.some(isCustomIcComponent)) {
    const flattened = flattenSubcircuits(comps, wires);
    if (flattened.errors.length === 0) {
      simulationComps = flattened.components;
      simulationWires = flattened.wires;
    }
  }

  const croChannels: Array<{
    channel: CroChannelId;
    nodeKey: string;
    probeAttenuation?: '1x' | '10x';
    voltsPerDiv?: number;
  }> = [];
  const logicChannels: Array<{ id: string; label: string; nodeKey: string }> = [];

  for (const c of simulationComps) {
    const defId = String(c.definitionId || '').toLowerCase();
    const label = String(c.properties?.label || c.id);
    if (defId === 'cro_probe') {
      const chRaw = String(c.properties?.channel || 'CH1').toUpperCase();
      const channel: CroChannelId =
        chRaw === 'CH2' || chRaw === 'CH3' || chRaw === 'CH4' ? chRaw : 'CH1';
      const w = simulationWires.find((wire) => (wire.from === c.id && wire.fromPin === 'IN') || (wire.to === c.id && wire.toPin === 'IN'));
      const nodeKey = w
        ? w.from === c.id
          ? `${w.to}.${w.toPin}`
          : `${w.from}.${w.fromPin}`
        : `${c.id}.IN`;
      croChannels.push({ channel, nodeKey });
    } else if (defId === 'logic_analyzer_probe') {
      const chLabel = String(c.properties?.channel || label || 'D0');
      const w = simulationWires.find((wire) => wire.from === c.id || wire.to === c.id);
      const nodeKey = w
        ? w.from === c.id
          ? `${w.to}.${w.toPin}`
          : `${w.from}.${w.fromPin}`
        : `${c.id}.IN`;
      logicChannels.push({ id: c.id, label: chLabel, nodeKey });
    }
  }

  for (const probe of options.croChannels || []) {
    const existingIndex = croChannels.findIndex((item) => item.channel === probe.channel);
    if (existingIndex >= 0) croChannels[existingIndex] = probe;
    else croChannels.push(probe);
  }
  for (const [channel, attenuation] of Object.entries(options.croProbeAttenuation || {})) {
    const probe = croChannels.find((item) => item.channel === channel);
    if (probe && attenuation) probe.probeAttenuation = attenuation;
  }
  for (const [channel, voltsPerDiv] of Object.entries(options.croProbeVoltsPerDiv || {})) {
    const probe = croChannels.find((item) => item.channel === channel);
    if (probe && Number.isFinite(voltsPerDiv) && voltsPerDiv > 0) {
      probe.voltsPerDiv = voltsPerDiv;
    }
  }

  return {
    components: simulationComps.map((c) => ({
      id: c.id,
      definitionId: c.definitionId,
      label: c.properties?.label || c.id,
      properties: { ...c.properties },
      pins: (c.pins || []).map((p: any) => ({ id: p.id || p.name, name: p.name || p.id })),
    })),
    wires: simulationWires.map((w) => ({
      id: w.id,
      from: w.from,
      fromPin: w.fromPin,
      to: w.to,
      toPin: w.toPin,
      awg: Number.isFinite(Number(w.awg)) ? Number(w.awg) : undefined,
      material: w.material,
      lengthMeters: Number.isFinite(Number(w.lengthMeters)) ? Number(w.lengthMeters) : undefined,
      broken: w.broken,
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
        wireId: options.wireId || null,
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
  let localWireCurrentMap: Record<string, number> = {};
  let localSolveError: string | null = null;
  if (workspace && comps.length > 0) {
    try {
      const summary = solveRealWorldCircuit(comps, wires, { mutateComponents: false });
      if (summary?.wireFlows) {
        for (const [wireId, flow] of Object.entries(summary.wireFlows)) {
          const w = wires.find((item) => item.id === wireId);
          const v = (flow as any)?.voltageV;
          const currentA = (flow as any)?.signedCurrentA;
          if (typeof currentA === 'number' && Number.isFinite(currentA)) {
            localWireCurrentMap[wireId] = currentA;
          }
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
    } catch (error) {
      localSolveError = error instanceof Error ? error.message : String(error);
    }
  }

  // Synthesize Function Generator / Clock / AC waveforms from placed components
  const fgComps = comps.filter((c) => {
    const id = String(c.definitionId || '').toLowerCase();
    return isFunctionGeneratorDefinition(id);
  });

  const croTraces: CroChannelTrace[] = [];
  const orderedChannels: CroChannelId[] = ['CH1', 'CH2', 'CH3', 'CH4'];

  // 1) Explicit CRO probes first
  for (const probe of payload.probes.croChannels) {
    const matchedComp = comps.find((c) => probe.nodeKey.startsWith(`${c.id}.`));
    const fgMatch =
      matchedComp &&
      isFunctionGeneratorDefinition(String(matchedComp.definitionId || '').toLowerCase())
        ? matchedComp
        : undefined;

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
        } else if (Object.prototype.hasOwnProperty.call(AC_GENERATOR_WAVEFORMS, defId)) {
          const props = fgMatch.properties || {};
          const cfg = normalizeFunctionGeneratorConfig(
            {
              waveform: props.waveform || props.shape || AC_GENERATOR_WAVEFORMS[defId],
              frequency: props.frequency ?? 60,
              frequencyUnit: props.frequencyUnit ?? 'Hz',
              amplitudeVpp: Number(props.amplitude ?? 5) * 2,
              dcOffsetV: Number(props.dcOffsetV ?? 0),
              phaseDeg: Number(props.phaseDeg ?? props.phase ?? 0),
              dutyCyclePct: props.dutyCyclePct ?? 50,
            }
          );
          samples[i] = synthesizeFunctionGeneratorSample(cfg, t);
        } else {
          const cfg = normalizeFunctionGeneratorConfig(fgMatch.properties);
          samples[i] = synthesizeFunctionGeneratorSample(cfg, t);
        }
      } else {
        samples[i] = baseV;
      }
    }
    croTraces.push({
      channel: probe.channel,
      label: formatNodeDisplayLabel(probe.nodeKey, comps),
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
            : Object.prototype.hasOwnProperty.call(AC_GENERATOR_WAVEFORMS, defId)
            ? normalizeFunctionGeneratorConfig({
                waveform: src.properties?.waveform || src.properties?.shape || AC_GENERATOR_WAVEFORMS[defId],
                frequency: src.properties?.frequency ?? 60,
                frequencyUnit: src.properties?.frequencyUnit ?? 'Hz',
                amplitudeVpp: Number(src.properties?.amplitude ?? 5) * 2,
                dcOffsetV: Number(src.properties?.dcOffsetV ?? 0),
                phaseDeg: Number(src.properties?.phaseDeg ?? src.properties?.phase ?? 0),
                dutyCyclePct: src.properties?.dutyCyclePct ?? 50,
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
        label: topEntry ? formatNodeDisplayLabel(topEntry[0], comps) : 'CH1 (No Source)',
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
      const sourceTrace = croTraces.find((trace) => trace.nodeId === lc.nodeKey);
      const states: Array<'0' | '1' | 'Z'> = Array.from({ length: sampleCount }, (_, i) => {
        const v = sourceTrace ? sourceTrace.samples[i] : localNodeVoltages[lc.nodeKey];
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
        label: formatLogicChannelLabel(tr.channel, tr.label),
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
  let dmmRaw: number | null = null;
  if (payload.probes.dmm.mode === 'a') {
    const wireId = payload.probes.dmm.wireId;
    if (wireId) dmmRaw = localWireCurrentMap[wireId] ?? null;
  } else if (redKey && blackKey) {
    const redV = localNodeVoltages[redKey];
    const blackV = localNodeVoltages[blackKey];
    switch (payload.probes.dmm.mode) {
      case 'vdc':
        if (redV !== undefined && blackV !== undefined) dmmRaw = redV - blackV;
        break;
      case 'vac':
      case 'ohm':
      case 'diode':
      case 'continuity':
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
  if (localSolveError) {
    diagnostics.push({
      id: 'local-solver-failed',
      code: 'local_solver_failed',
      severity: 'warning',
      message: `Local circuit preview could not solve this circuit: ${localSolveError}`,
    });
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
      blackNodeLabel: payload.probes.dmm.wireId
        ? `Wire ${payload.probes.dmm.wireId}`
        : blackKey || 'Unassigned',
    },
    nodeTelemetry,
    wireTelemetry,
    diagnostics,
    timestampMs: Date.now(),
  };
}

export function normalizeBackendResponse(
  raw: any,
  payload: SimulateRequestPayload,
  fallback: SimulateResponsePayload
): SimulateResponsePayload {
  const withSolverError = (message: string): SimulateResponsePayload => ({
    ...fallback,
    diagnostics: [
      ...fallback.diagnostics,
      {
        id: 'backend-solver-rejected',
        code: 'backend_solver_rejected',
        severity: 'error',
        message,
      },
    ],
  });
  if (!raw || typeof raw !== 'object') return withSolverError('Backend returned an invalid simulation response.');
  if (raw.valid !== true) {
    return withSolverError(String(raw.error || 'Backend solver could not solve this circuit.'));
  }
  if (
    (payload.probes.croChannels.length > 0 || payload.probes.logicChannels.length > 0) &&
    (!raw.transient?.channels || typeof raw.transient.channels !== 'object')
  ) {
    return withSolverError('Backend response did not include the requested transient probe samples.');
  }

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
  const rawChannels = raw.transient?.channels && typeof raw.transient.channels === 'object'
    ? raw.transient.channels
    : {};
  const backendCroTraces = payload.probes.croChannels
    .map((probe) => {
      const channelData = rawChannels[`cro_${probe.channel}`];
      if (!Array.isArray(channelData?.voltages)) return null;
      return {
        channel: probe.channel,
        label: formatNodeDisplayLabel(probe.nodeKey, payload.components),
        color: CRO_CHANNEL_COLORS[probe.channel],
        nodeId: probe.nodeKey,
        samples: channelData.voltages.map((value: unknown) =>
          Number.isFinite(Number(value)) ? Number(value) : 0
        ),
      } satisfies CroChannelTrace;
    })
    .filter((trace): trace is CroChannelTrace => trace !== null);
  const backendAutoCroTraces = Object.entries(rawChannels)
    .filter(([id, channelData]) => id.startsWith('CH_') && Array.isArray((channelData as any)?.voltages))
    .slice(0, 4)
    .map(([id, channelData], idx) => {
      const channel = orderedChannels[idx];
      const nodeKey = id.slice(3);
      return {
        channel,
        label: formatNodeDisplayLabel(nodeKey, payload.components),
        color: CRO_CHANNEL_COLORS[channel],
        nodeId: nodeKey,
        samples: (channelData as any).voltages.map((value: unknown) =>
          Number.isFinite(Number(value)) ? Number(value) : 0
        ),
      } satisfies CroChannelTrace;
    });
  const croTraces: CroChannelTrace[] = backendCroTraces.length > 0
    ? backendCroTraces
    : backendAutoCroTraces.length > 0
    ? backendAutoCroTraces
    : Array.isArray(raw.croTraces)
    ? raw.croTraces.slice(0, 4).map((tr: any, idx: number) => {
        const ch = (['CH1', 'CH2', 'CH3', 'CH4'].includes(String(tr.channel).toUpperCase())
          ? String(tr.channel).toUpperCase()
          : orderedChannels[idx]) as CroChannelId;
        return {
          channel: ch,
          label: formatNodeDisplayLabel(String(tr.nodeId || tr.label || ch), payload.components),
          color: String(tr.color || CRO_CHANNEL_COLORS[ch]),
          nodeId: String(tr.nodeId || ch),
          samples: Array.isArray(tr.samples)
            ? tr.samples.map((n: any) => (Number.isFinite(Number(n)) ? Number(n) : 0))
            : [],
        };
      })
    : fallback.croTraces;

  const backendLogicTracks = payload.probes.logicChannels
    .map((probe, idx) => {
      const channelData = rawChannels[probe.id];
      if (!Array.isArray(channelData?.logicStates)) return null;
      return {
        id: probe.id,
        label: probe.label,
        color: String(LOGIC_TRACK_COLORS[idx % LOGIC_TRACK_COLORS.length]),
        states: channelData.logicStates.map((value: unknown) => value === '1' ? '1' : value === '0' ? '0' : 'Z'),
      } satisfies LogicTrackSeries;
    })
    .filter((track): track is LogicTrackSeries => track !== null);
  const backendAutoLogicTracks: LogicTrackSeries[] = backendAutoCroTraces.map((trace) => {
    const channelData = rawChannels[`CH_${trace.nodeId}`] as any;
    return {
      id: trace.channel,
      label: formatLogicChannelLabel(trace.channel, trace.label),
      color: trace.color,
      states: Array.isArray(channelData?.logicStates)
        ? channelData.logicStates.map((value: unknown) => value === '1' ? '1' : value === '0' ? '0' : 'Z')
        : [],
    };
  });
  const logicTracks: LogicTrackSeries[] = backendLogicTracks.length > 0
    ? backendLogicTracks
    : backendAutoLogicTracks.length > 0
    ? backendAutoLogicTracks
    : Array.isArray(raw.logicTracks)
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
  const hasDmmProbe = Boolean(
    payload.probes.dmm.redNode || payload.probes.dmm.blackNode || payload.probes.dmm.wireId,
  );
  const dmmRawCheck = hasDmmProbe ? raw.dmm || raw.dmmResult : null;
  const hasSolvedDmmReading = dmmRawCheck && dmmRawCheck.value !== null && Number.isFinite(Number(dmmRawCheck.value));
  if (Array.isArray(raw.warnings)) {
    raw.warnings.forEach((warning: unknown, idx: number) => {
      const message = String(warning);
      const isRegulatorLinearSkip =
        hasSolvedDmmReading &&
        /^skipped\s+'(?:lm)?(?:7805|317)'/i.test(message) &&
        /linear mna/i.test(message);
      if (isRegulatorLinearSkip) return;
      diagnostics.push({
        id: `solver-warning-${idx}`,
        code: message.toLowerCase().startsWith('skipped') ? 'unsupported_component' : 'solver_warning',
        severity: 'warning',
        message,
      });
    });
  }

  const dmmRaw = hasDmmProbe ? raw.dmm || raw.dmmResult : null;
  if (hasDmmProbe && !dmmRaw) {
    return withSolverError('Backend response did not include the requested multimeter measurement.');
  }
  const dmm: DmmReadout = dmmRaw
    ? {
        mode: payload.probes.dmm.mode,
        value: dmmRaw.value !== null && Number.isFinite(Number(dmmRaw.value)) ? Number(dmmRaw.value) : null,
        unit: String(dmmRaw.unit || fallback.dmm.unit),
        display: String(dmmRaw.display || fallback.dmm.display),
        continuityBeep: Boolean(dmmRaw.continuityBeep),
        redNodeLabel: payload.probes.dmm.redNode || 'Unassigned',
        blackNodeLabel: payload.probes.dmm.wireId
          ? `Wire ${payload.probes.dmm.wireId}`
          : payload.probes.dmm.blackNode || 'Unassigned',
      }
    : fallback.dmm;

  const nodeTelemetry: Record<string, NodeProbeTelemetry> = {};
  const rawNodeVoltages = raw.nodeVoltages && typeof raw.nodeVoltages === 'object' ? raw.nodeVoltages : {};
  const nodeAliases = raw.nodeAliases && typeof raw.nodeAliases === 'object' ? raw.nodeAliases : {};
  const rawBranches = raw.branches && typeof raw.branches === 'object' ? raw.branches : {};
  const transientBranchCurrents = raw.transient?.branchCurrents && typeof raw.transient.branchCurrents === 'object'
    ? raw.transient.branchCurrents
    : {};
  const branchCurrents: Record<string, number> = {};
  for (const [branchId, branch] of Object.entries(rawBranches)) {
    const current = (branch as any)?.current_n1_to_n2 ?? (branch as any)?.i;
    const numeric = current && typeof current === 'object' && 'mag' in current
      ? Number((current as { mag: unknown }).mag)
      : Number(current);
    if (Number.isFinite(numeric)) branchCurrents[branchId] = numeric;
  }
  for (const [branchId, samples] of Object.entries(transientBranchCurrents)) {
    if (branchCurrents[branchId] !== undefined || !Array.isArray(samples) || samples.length === 0) continue;
    const lastSample = Number(samples[samples.length - 1]);
    if (Number.isFinite(lastSample)) branchCurrents[branchId] = lastSample;
  }
  const transientSampleIndices: Record<string, number> = {};
  for (const [nodeKey, nodeId] of Object.entries(nodeAliases)) {
    const rawVoltage = rawNodeVoltages[String(nodeId)];
    const rawValue = rawVoltage && typeof rawVoltage === 'object' && 'mag' in rawVoltage
      ? (rawVoltage as { mag: unknown }).mag
      : rawVoltage;
    const trace = croTraces.find((item) => item.nodeId === nodeKey && item.samples.length > 0);
    const sampleIndex = trace
      ? trace.samples.reduce((bestIndex, value, index, samples) =>
          Math.abs(value) > Math.abs(samples[bestIndex]) ? index : bestIndex, 0)
      : -1;
    if (trace && sampleIndex >= 0) transientSampleIndices[nodeKey] = sampleIndex;
    const voltageV = trace && sampleIndex >= 0
      ? trace.samples[sampleIndex]
      : Number.isFinite(Number(rawValue)) ? Number(rawValue) : 0;
    const branchId = String(nodeId).split('.')[0];
    const branchSamples = transientBranchCurrents[branchId];
    const branchSample = Array.isArray(branchSamples) && sampleIndex >= 0
      ? branchSamples[sampleIndex]
      : undefined;
    const rawBranchCurrent = rawBranches[branchId]?.current_n1_to_n2 ?? rawBranches[branchId]?.i;
    const currentValue = branchSample !== undefined
      ? branchSample
      : rawBranchCurrent && typeof rawBranchCurrent === 'object' && 'mag' in rawBranchCurrent
        ? (rawBranchCurrent as { mag: unknown }).mag
        : rawBranchCurrent;
    nodeTelemetry[nodeKey] = {
      nodeKey,
      voltageV,
      currentA: Number.isFinite(Number(currentValue)) ? Number(currentValue) : 0,
      digitalState: voltageV >= 2 ? 'HIGH' : voltageV <= 0.8 ? 'LOW' : 'HIGH-Z',
    };
  }
  const wireTelemetry: Record<string, NodeProbeTelemetry> = {};
  for (const wire of payload.wires) {
    const a = nodeTelemetry[`${wire.from}.${wire.fromPin}`];
    const b = nodeTelemetry[`${wire.to}.${wire.toPin}`];
    const selected = a || b;
    if (selected) {
      const branchId = `W_${wire.id}`;
      const branch = rawBranches[branchId];
      const rawCurrent = branch?.current_n1_to_n2 ?? branch?.i;
      const currentValue = rawCurrent && typeof rawCurrent === 'object' && 'mag' in rawCurrent
        ? (rawCurrent as { mag: unknown }).mag
        : rawCurrent;
      const sampleIndex = transientSampleIndices[selected.nodeKey];
      const branchSamples = transientBranchCurrents[branchId];
      const sampledCurrent = Array.isArray(branchSamples) && sampleIndex !== undefined
        ? branchSamples[sampleIndex]
        : undefined;
      wireTelemetry[wire.id] = {
        ...selected,
        nodeKey: wire.id,
        currentA: Number.isFinite(Number(sampledCurrent ?? currentValue)) ? Number(sampledCurrent ?? currentValue) : 0,
      };
    }
  }

  return {
    source: 'backend',
    durationSec,
    sampleCount,
    dtSec,
    croTraces,
    logicTracks,
    dmm,
    nodeTelemetry: Object.keys(nodeTelemetry).length > 0 ? nodeTelemetry : fallback.nodeTelemetry,
    wireTelemetry: Object.keys(wireTelemetry).length > 0 ? wireTelemetry : fallback.wireTelemetry,
    componentMetrics: raw.componentMetrics && typeof raw.componentMetrics === 'object' ? raw.componentMetrics : undefined,
    branchCurrents,
    internalComponentMetrics: raw.internalComponentMetrics && typeof raw.internalComponentMetrics === 'object' ? raw.internalComponentMetrics : undefined,
    actualValues: raw.actualValues && typeof raw.actualValues === 'object'
      ? raw.actualValues
      : raw.actual_values && typeof raw.actual_values === 'object'
        ? raw.actual_values
        : undefined,
    noiseMetrics: raw.noiseMetrics && typeof raw.noiseMetrics === 'object'
      ? raw.noiseMetrics
      : raw.noise_metrics && typeof raw.noise_metrics === 'object'
        ? raw.noise_metrics
        : undefined,
    diagnostics,
    timestampMs: Date.now(),
  };
}

export function buildBackendSimulationRequest(
  payload: SimulateRequestPayload,
  physicsSettings: RealWorldPhysicsSettings = getRealWorldPhysicsSettings(),
  seedOverride?: number,
): SolverSimulationRequest {
  const solverComponents = payload.components
    .filter((component) => {
      const definitionId = component.definitionId.toLowerCase();
      const isBenchSource = [
        'dc_voltage',
        'power_source',
        'voltage_ref_analog',
        'function_generator',
      ].includes(definitionId);
      return !isBenchSource || component.properties.outputEnabled !== false;
    })
    .map((component) => {
      const properties = { ...component.properties };
      const definitionId = component.definitionId.toLowerCase();
      const frequency = Number(properties.frequency ?? 1);
      const frequencyUnit =
        properties.frequencyUnit === 'Hz' || properties.frequencyUnit === 'kHz' || properties.frequencyUnit === 'MHz'
          ? properties.frequencyUnit
          : definitionId === 'function_generator' || definitionId === 'digital_clock'
            ? 'kHz'
            : 'Hz';

      const parseNum = (raw: unknown, fallback: number): number => {
        if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
        const parsed = Number.parseFloat(String(raw ?? ''));
        return Number.isFinite(parsed) ? parsed : fallback;
      };
      const isAcGenerator =
        definitionId === 'function_generator' ||
        Object.prototype.hasOwnProperty.call(AC_GENERATOR_WAVEFORMS, definitionId);
      if (isAcGenerator) {
        properties.freq_hz = frequencyToHz(parseNum(frequency, 1), frequencyUnit);
        properties.amplitude = definitionId === 'function_generator'
          ? parseNum(properties.amplitudeVpp, 5) / 2
          : parseNum(properties.amplitude, 5);
        properties.dc_offset = definitionId === 'function_generator'
          ? parseNum(properties.dcOffsetV, 0)
          : 0;
        properties.phase_deg = parseNum(properties.phaseDeg ?? properties.phase, 0);
        properties.duty_cycle = parseNum(properties.dutyCyclePct, 50) / 100;
      } else if (definitionId === 'digital_clock') {
        properties.freq_hz = frequencyToHz(parseNum(frequency, 1), frequencyUnit);
        properties.v_high = parseNum(properties.logicHighV, 5);
        properties.v_low = parseNum(properties.logicLowV, 0);
        properties.duty_cycle = parseNum(properties.dutyCyclePct, 50) / 100;
        properties.phase_deg = parseNum(properties.phaseDeg, 0);
      } else if (definitionId === 'logic_toggle') {
        properties.state = parseNum(properties.logicState, 0);
        properties.v_high = parseNum(properties.logicHighV, 5);
        properties.v_low = parseNum(properties.logicLowV, 0);
      }

      return { ...component, properties };
    });
  const probes = [
    ...payload.probes.croChannels.map((probe) => ({
      id: `cro_${probe.channel}`,
      nodeId: probe.nodeKey,
      ...(probe.probeAttenuation ? { probe_attenuation: probe.probeAttenuation } : {}),
      ...(probe.voltsPerDiv ? { volts_per_div: probe.voltsPerDiv } : {}),
    })),
    ...payload.probes.logicChannels.map((probe) => ({
      id: probe.id,
      nodeId: probe.nodeKey,
    })),
  ];
  const modeMap: Record<DmmMode, string> = {
    vdc: 'v_dc',
    vac: 'v_ac',
    a: 'i_dc',
    ohm: 'resistance',
    diode: 'diode',
    continuity: 'continuity',
  };
  const dmmNodesSelected = Boolean(payload.probes.dmm.redNode && payload.probes.dmm.blackNode);
  const currentWireSelected = payload.probes.dmm.mode === 'a';

  const includeRealWorld = physicsSettings.includeRealWorld;
  const config = {
    ...physicsSettings.config,
    ...(Number.isInteger(seedOverride) ? { seed: seedOverride } : {}),
  };
  return {
    analysis: {
      mode: 'transient',
      durationSec: payload.timebase.durationSec,
      sampleCount: payload.timebase.sampleCount,
      probes,
    },
    include_real_world: includeRealWorld,
    ...(includeRealWorld ? { real_world_config: config } : {}),
    project: {
      components: solverComponents,
      wires: payload.wires,
    },
    dmm: dmmNodesSelected || currentWireSelected
      ? {
          mode: modeMap[payload.probes.dmm.mode],
          posNodeId: payload.probes.dmm.redNode || undefined,
          negNodeId: payload.probes.dmm.blackNode || undefined,
          wireId: payload.probes.dmm.wireId || undefined,
          current_range: payload.probes.dmm.currentRange,
        }
      : undefined,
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
  signal?: AbortSignal,
  options?: { seed?: number },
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
      body: JSON.stringify(buildBackendSimulationRequest(payload, undefined, options?.seed)),
      signal,
    });
    if (!resp.ok) {
      return {
        ...fallback,
        diagnostics: [
          ...fallback.diagnostics,
          {
            id: 'backend-request-failed',
            code: 'backend_request_failed',
            severity: 'warning',
            message: `Backend simulation request failed (HTTP ${resp.status}); showing local preview.`,
          },
        ],
      };
    }
    const json = await resp.json();
    return normalizeBackendResponse(json, payload, fallback);
  } catch (error) {
    if (signal?.aborted) return fallback;
    return {
      ...fallback,
      diagnostics: [
        ...fallback.diagnostics,
        {
          id: 'backend-unavailable',
          code: 'backend_unavailable',
          severity: 'warning',
          message: `Backend simulation is unavailable; showing local preview. ${error instanceof Error ? error.message : String(error)}`,
        },
      ],
    };
  }
}
