import type { WireMaterial } from '../../types';

export type CircuitLoopState = 'IDLE' | 'CLOSED' | 'OPEN' | 'SHORT' | 'FAULT';

export type ComponentFaultCode =
  | 'OC'      // Overcurrent
  | 'OV'      // Overvoltage
  | 'OP'      // Overpower / Thermal overload
  | 'REV'     // Reverse polarity / breakdown
  | 'SHORT'   // Short circuit across supply
  | 'BLOWN'   // Blown fuse
  | 'HEAT'    // Overheating warning (before complete burnout)
  | 'UV';     // Undervoltage / excessive voltage drop

export interface ComponentSimTelemetry {
  componentId: string;
  definitionId: string;
  voltageAcrossV: number;
  nodeAVoltageV: number;
  nodeBVoltageV: number;
  currentMa: number;
  powerMw: number;
  conducting: boolean;
  on?: boolean;
  brightness?: number;
  overheated?: boolean;
  broken?: boolean;
  blown?: boolean;
  shortCircuit?: boolean;
  spark?: boolean;
  faultCode?: ComponentFaultCode;
  faultMessage?: string;
}

export interface WireFlowTelemetry {
  wireId: string;
  netId?: string;
  voltageV: number;
  currentMa: number;
  signedCurrentA?: number;
  freqHz?: number;
  digitalState?: 'HIGH' | 'LOW' | 'Z' | 'CONTENTION';
  state: 'idle' | 'open' | 'active' | 'fault' | 'short';
  // Real-world wire electrical/thermal telemetry
  awg?: number;
  material?: WireMaterial;
  lengthMeters?: number;
  resistanceOhm?: number;
  voltageDropV?: number;
  powerLossW?: number;
  ampacityA?: number;
  meltCurrentA?: number;
  loadRatio?: number;
  temperatureC?: number;
  overheated?: boolean;
  broken?: boolean;
  spark?: boolean;
  faultCode?: ComponentFaultCode;
  faultMessage?: string;
}

export interface WireMaterialSpec {
  id: WireMaterial;
  label: string;
  resistivityOhmM: number; // Ω·m at 20°C
  tempCoeffPerC: number;
  maxTempC: number;
  colorHint: string;
}

export const WIRE_MATERIALS: Record<WireMaterial, WireMaterialSpec> = {
  silver: {
    id: 'silver',
    label: 'Silver (Ag)',
    resistivityOhmM: 1.59e-8,
    tempCoeffPerC: 0.0038,
    maxTempC: 105,
    colorHint: '#e2e8f0',
  },
  copper: {
    id: 'copper',
    label: 'Copper (Cu)',
    resistivityOhmM: 1.68e-8,
    tempCoeffPerC: 0.00393,
    maxTempC: 80,
    colorHint: '#d97706',
  },
  tinned_copper: {
    id: 'tinned_copper',
    label: 'Tinned Copper',
    resistivityOhmM: 1.75e-8,
    tempCoeffPerC: 0.0039,
    maxTempC: 90,
    colorHint: '#94a3b8',
  },
  aluminum: {
    id: 'aluminum',
    label: 'Aluminum (Al)',
    resistivityOhmM: 2.82e-8,
    tempCoeffPerC: 0.0039,
    maxTempC: 75,
    colorHint: '#cbd5e1',
  },
  brass: {
    id: 'brass',
    label: 'Brass',
    resistivityOhmM: 6.4e-8,
    tempCoeffPerC: 0.0015,
    maxTempC: 120,
    colorHint: '#eab308',
  },
  steel: {
    id: 'steel',
    label: 'Steel',
    resistivityOhmM: 1.43e-7,
    tempCoeffPerC: 0.003,
    maxTempC: 150,
    colorHint: '#64748b',
  },
  nichrome: {
    id: 'nichrome',
    label: 'Nichrome',
    resistivityOhmM: 1.1e-6,
    tempCoeffPerC: 0.0004,
    maxTempC: 220,
    colorHint: '#f97316',
  },
};

export interface WireAwgEntry {
  awg: number;
  label: string;
  diameterMm: number;
  areaMm2: number;
  ampacityA: number; // Continuous safe chassis-wiring rating (approx)
  meltCurrentA: number; // Short-term fusing/burnout current threshold
  defaultThicknessPx: number;
}

export const WIRE_AWG_TABLE: WireAwgEntry[] = [
  { awg: 10, label: '10 AWG (Heavy Power)', diameterMm: 2.588, areaMm2: 5.261, ampacityA: 30.0, meltCurrentA: 65.0, defaultThicknessPx: 4.5 },
  { awg: 12, label: '12 AWG (Power)', diameterMm: 2.053, areaMm2: 3.309, ampacityA: 20.0, meltCurrentA: 45.0, defaultThicknessPx: 4.0 },
  { awg: 14, label: '14 AWG (Feeder)', diameterMm: 1.628, areaMm2: 2.081, ampacityA: 15.0, meltCurrentA: 32.0, defaultThicknessPx: 3.6 },
  { awg: 16, label: '16 AWG (Medium)', diameterMm: 1.291, areaMm2: 1.309, ampacityA: 10.0, meltCurrentA: 22.0, defaultThicknessPx: 3.2 },
  { awg: 18, label: '18 AWG (Power Lead)', diameterMm: 1.024, areaMm2: 0.823, ampacityA: 7.0, meltCurrentA: 15.0, defaultThicknessPx: 2.9 },
  { awg: 20, label: '20 AWG (Hookup)', diameterMm: 0.812, areaMm2: 0.518, ampacityA: 4.5, meltCurrentA: 10.0, defaultThicknessPx: 2.6 },
  { awg: 22, label: '22 AWG (Standard)', diameterMm: 0.644, areaMm2: 0.326, ampacityA: 2.5, meltCurrentA: 6.0, defaultThicknessPx: 2.4 },
  { awg: 24, label: '24 AWG (Signal)', diameterMm: 0.511, areaMm2: 0.205, ampacityA: 1.5, meltCurrentA: 3.8, defaultThicknessPx: 2.1 },
  { awg: 26, label: '26 AWG (Thin Signal)', diameterMm: 0.405, areaMm2: 0.129, ampacityA: 0.9, meltCurrentA: 2.2, defaultThicknessPx: 1.9 },
  { awg: 28, label: '28 AWG (Fine)', diameterMm: 0.321, areaMm2: 0.081, ampacityA: 0.5, meltCurrentA: 1.3, defaultThicknessPx: 1.7 },
  { awg: 30, label: '30 AWG (Wire-Wrap)', diameterMm: 0.255, areaMm2: 0.051, ampacityA: 0.25, meltCurrentA: 0.65, defaultThicknessPx: 1.5 },
  { awg: 32, label: '32 AWG (Very Thin)', diameterMm: 0.202, areaMm2: 0.032, ampacityA: 0.15, meltCurrentA: 0.4, defaultThicknessPx: 1.35 },
  { awg: 34, label: '34 AWG (Ultra Thin)', diameterMm: 0.16, areaMm2: 0.0201, ampacityA: 0.08, meltCurrentA: 0.22, defaultThicknessPx: 1.2 },
  { awg: 36, label: '36 AWG (Hairline)', diameterMm: 0.127, areaMm2: 0.0127, ampacityA: 0.045, meltCurrentA: 0.12, defaultThicknessPx: 1.1 },
  { awg: 38, label: '38 AWG (Micro)', diameterMm: 0.101, areaMm2: 0.0081, ampacityA: 0.025, meltCurrentA: 0.07, defaultThicknessPx: 1.0 },
  { awg: 40, label: '40 AWG (Sub-Micro)', diameterMm: 0.0799, areaMm2: 0.005, ampacityA: 0.015, meltCurrentA: 0.04, defaultThicknessPx: 0.9 },
];

export const DEFAULT_WIRE_AWG = 22;
export const DEFAULT_WIRE_MATERIAL: WireMaterial = 'copper';
export const DEFAULT_WIRE_INSULATION_V = 300;
export const AMBIENT_TEMP_C = 25;

export interface WireRealWorldSpec {
  awg: number;
  material: WireMaterial;
  materialLabel: string;
  diameterMm: number;
  areaMm2: number;
  lengthMeters: number;
  ohmPerMeter: number;
  resistanceOhm: number;
  ampacityA: number;
  meltCurrentA: number;
  insulationV: number;
  maxTempC: number;
}

export function getAwgEntry(awg?: number): WireAwgEntry {
  const target = typeof awg === 'number' && Number.isFinite(awg) ? awg : DEFAULT_WIRE_AWG;
  let best = WIRE_AWG_TABLE[6]; // 22 AWG
  let bestDiff = Infinity;
  for (const entry of WIRE_AWG_TABLE) {
    const diff = Math.abs(entry.awg - target);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = entry;
    }
  }
  return best;
}

/**
 * Computes real-world conductor resistance, ampacity, and melt thresholds for a wire.
 * If wire.lengthMeters is omitted, scales schematic length (100px ≈ 0.25m, min 0.05m).
 */
export function getWireRealWorldSpec(wire: any, pixelLength?: number): WireRealWorldSpec {
  const awgEntry = getAwgEntry(wire?.awg);
  const rawMat = String(wire?.material || DEFAULT_WIRE_MATERIAL).toLowerCase() as WireMaterial;
  const mat = WIRE_MATERIALS[rawMat] || WIRE_MATERIALS.copper;

  const hasExplicitLength =
    typeof wire?.lengthMeters === 'number' && Number.isFinite(wire.lengthMeters) && wire.lengthMeters > 0;
  const estimatedLength =
    typeof pixelLength === 'number' && Number.isFinite(pixelLength) && pixelLength > 0
      ? Math.max(0.05, Number((pixelLength * 0.0025).toFixed(3)))
      : 0.25;
  const lengthMeters = hasExplicitLength ? Number(wire.lengthMeters) : estimatedLength;

  // R = ρ * L / A (convert mm² -> m² via 1e-6)
  const areaM2 = awgEntry.areaMm2 * 1e-6;
  const ohmPerMeter = mat.resistivityOhmM / areaM2;
  const resistanceOhm = Math.max(0.001, ohmPerMeter * lengthMeters);

  // Scale ampacity gently for higher-temp materials (e.g. nichrome) or lower-conductivity metals (aluminum)
  const conductivityScale = Math.sqrt(WIRE_MATERIALS.copper.resistivityOhmM / mat.resistivityOhmM);
  const tempScale = Math.sqrt(Math.max(0.4, (mat.maxTempC - AMBIENT_TEMP_C) / (WIRE_MATERIALS.copper.maxTempC - AMBIENT_TEMP_C)));
  const ratingScale = Math.max(0.35, Math.min(1.6, conductivityScale * tempScale));

  const ampacityA = Math.max(0.005, awgEntry.ampacityA * ratingScale);
  const meltCurrentA = Math.max(0.015, awgEntry.meltCurrentA * ratingScale);

  const insulationV =
    typeof wire?.insulationV === 'number' && Number.isFinite(wire.insulationV) && wire.insulationV > 0
      ? wire.insulationV
      : DEFAULT_WIRE_INSULATION_V;
  const maxTempC =
    typeof wire?.maxTempC === 'number' && Number.isFinite(wire.maxTempC) && wire.maxTempC > 30
      ? wire.maxTempC
      : mat.maxTempC;

  return {
    awg: awgEntry.awg,
    material: mat.id,
    materialLabel: mat.label,
    diameterMm: awgEntry.diameterMm,
    areaMm2: awgEntry.areaMm2,
    lengthMeters,
    ohmPerMeter,
    resistanceOhm,
    ampacityA,
    meltCurrentA,
    insulationV,
    maxTempC,
  };
}

export function formatResistance(ohms: number): string {
  if (!Number.isFinite(ohms)) return '—';
  if (ohms >= 1e6) return `${(ohms / 1e6).toFixed(2)} MΩ`;
  if (ohms >= 1e3) return `${(ohms / 1e3).toFixed(2)} kΩ`;
  if (ohms >= 1) return `${ohms.toFixed(ohms >= 100 ? 1 : 2)} Ω`;
  return `${(ohms * 1000).toFixed(1)} mΩ`;
}

export function formatCurrent(amps: number): string {
  const abs = Math.abs(amps);
  if (!Number.isFinite(amps) || abs < 5e-7) return '0 µA';
  if (abs >= 1) return `${amps.toFixed(2)} A`;
  if (abs >= 1e-3) return `${(amps * 1000).toFixed(1)} mA`;
  return `${(amps * 1e6).toFixed(0)} µA`;
}

export function clearWireSimulationState(wire: any): void {
  if (!wire) return;
  wire.broken = false;
  wire.overheated = false;
  wire.spark = false;
  wire.faultCode = undefined;
  wire.faultMessage = undefined;
}

export interface CircuitFaultRecord {
  componentId: string;
  definitionId: string;
  code: ComponentFaultCode;
  severity: 'warning' | 'critical';
  message: string;
  targetType?: 'component' | 'wire';
}

export interface CircuitSimulationSummary {
  loopState: CircuitLoopState;
  sourceVoltageV: number;
  freqHz?: number;
  totalCurrentMa: number;
  totalPowerMw: number;
  activeLedsCount: number;
  faultCount: number;
  hasSpark: boolean;
  statusLabel: string;
  activeFaults: CircuitFaultRecord[];
  wireFlows: Record<string, WireFlowTelemetry>;
  componentMetrics: Record<string, ComponentSimTelemetry>;
}

export interface RealWorldComponentSpec {
  family:
    | 'source_dc'
    | 'source_ac'
    | 'source_current'
    | 'ground'
    | 'resistor'
    | 'potentiometer'
    | 'capacitor'
    | 'inductor'
    | 'led'
    | 'diode'
    | 'zener'
    | 'fuse'
    | 'switch'
    | 'transistor_bjt'
    | 'transistor_fet'
    | 'relay'
    | 'opamp'
    | 'digital'
    | 'passive_other';
  nominalVoltageV?: number;
  internalResistanceOhm?: number;
  maxSafeCurrentA?: number;
  resistanceOhm?: number;
  wiperPosition?: number;
  powerRatingW?: number;
  maxVoltageV?: number;
  capacitanceF?: number;
  voltageRatingV?: number;
  esrOhm?: number;
  inductanceH?: number;
  dcResistanceOhm?: number;
  maxCurrentA?: number;
  forwardVoltageV?: number;
  dynamicResistanceOhm?: number;
  maxReverseVoltageV?: number;
  zenerVoltageV?: number;
  powerDissipationW?: number;
  currentRatingA?: number;
  contactResistanceOhm?: number;
  beta?: number;
  vbeOnV?: number;
  vceMaxV?: number;
  thresholdV?: number;
  vdsMaxV?: number;
  vgsMaxV?: number;
  rdsOnOhm?: number;
  vccMaxV?: number;
  vccMinV?: number;
  frequencyHz?: number;
  amplitudeV?: number;
  dcOffsetV?: number;
  phaseDeg?: number;
  waveform?: string;
  dutyCyclePct?: number;
  currentA?: number;
  chemistry?: string;
}

/**
 * Parses engineering notations ("10k", "4k7", "330", "100nF", "2.0V", "30mA", "1M", "0.25W")
 * Preserves case sensitivity between milli ('m') and Mega ('M' / 'Meg').
 */
export function parseElectricalValue(raw: unknown, fallback = 0): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : fallback;
  }
  if (typeof raw !== 'string') {
    return fallback;
  }

  let s = raw.trim();
  if (!s) return fallback;

  // Strip common units without breaking metric prefix ('m' vs 'M')
  s = s
    .replace(/\s+/g, '')
    .replace(/ohms?|Ω/gi, '')
    .replace(/[VvAaWwFfHh]$/g, '')
    .replace(/Hz$/i, '')
    .replace(/%$/g, '');

  if (!s) return fallback;

  // Handle European/compact notation like 4k7 or 1M2 or 2R2
  const compactMatch = s.match(/^(-?\d+)([kKMmuμnpRr])(\d+)$/);
  if (compactMatch) {
    const whole = parseFloat(compactMatch[1]);
    const prefix = compactMatch[2];
    const frac = parseFloat(`0.${compactMatch[3]}`);
    const base = whole + (whole < 0 ? -frac : frac);
    if (prefix === 'R' || prefix === 'r') return base;
    return applyMetricPrefix(base, prefix);
  }

  const match = s.match(/^(-?\d*\.?\d+(?:[eE][+-]?\d+)?)(meg|Meg|MEG|[pnuμmkMG])?$/);
  if (match) {
    const num = parseFloat(match[1]);
    if (!Number.isFinite(num)) return fallback;
    const prefix = match[2] || '';
    return applyMetricPrefix(num, prefix);
  }

  const parsed = parseFloat(s);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function applyMetricPrefix(val: number, prefix: string): number {
  if (!prefix) return val;
  if (prefix === 'Meg' || prefix === 'meg' || prefix === 'MEG' || prefix === 'M') return val * 1e6;
  if (prefix === 'k' || prefix === 'K') return val * 1e3;
  if (prefix === 'm') return val * 1e-3;
  if (prefix === 'u' || prefix === 'μ') return val * 1e-6;
  if (prefix === 'n') return val * 1e-9;
  if (prefix === 'p') return val * 1e-12;
  if (prefix === 'G') return val * 1e9;
  return val;
}

export function getProp(props: Record<string, any> | undefined, ...keys: string[]): unknown {
  if (!props) return undefined;
  for (const key of keys) {
    if (props[key] !== undefined && props[key] !== null && props[key] !== '') {
      return props[key];
    }
  }
  return undefined;
}

export function normalizeDutyCyclePercent(value: unknown, fallback = 50): number {
  const parsed = parseElectricalValue(value, fallback);
  return parsed > 0 && parsed <= 1 ? parsed * 100 : parsed;
}

export function isSwitchDefinitionId(definitionId: string | undefined): boolean {
  const id = (definitionId || '').toLowerCase();
  return id === 'switch' || id === 'spst_switch' || id === 'switch_spst' || id === 'push_button';
}

export function isSwitchClosed(comp: any): boolean {
  const props = comp?.properties || {};
  if (props.closed !== undefined) {
    const closed = props.closed;
    if (closed === true || closed === 1 || closed === '1') return true;
    if (closed === false || closed === 0 || closed === '0') return false;
    if (typeof closed === 'string') {
      const normalized = closed.toLowerCase();
      if (normalized === 'true' || normalized === 'on' || normalized === 'closed') return true;
      if (normalized === 'false' || normalized === 'off' || normalized === 'open') return false;
    }
  }
  const st = props.state;
  return st === true || st === 'on' || st === 'closed' || st === 1 || st === '1';
}

export function setSwitchClosed(comp: any, closed: boolean): void {
  if (!comp) return;
  if (!comp.properties) comp.properties = {};
  comp.properties.closed = closed;
  comp.properties.state = closed ? 'closed' : 'open';
}

export function toggleSwitchComponent(comp: any): boolean {
  const next = !isSwitchClosed(comp);
  setSwitchClosed(comp, next);
  return next;
}

export function isInteractiveControlDefinitionId(definitionId: string | undefined): boolean {
  const id = (definitionId || '').toLowerCase();
  return isSwitchDefinitionId(id) || id === 'logic_toggle' || id === 'spdt_switch';
}

export function toggleInteractiveComponent(comp: any): boolean | number | 'A' | 'B' | null {
  if (!comp) return null;
  const id = String(comp.definitionId || '').toLowerCase();
  if (!comp.properties) comp.properties = {};

  if (id === 'logic_toggle') {
    const next: 0 | 1 = Number(comp.properties.logicState ?? 0) === 1 ? 0 : 1;
    comp.properties.logicState = next;
    return next;
  }

  if (id === 'spdt_switch') {
    const next: 'A' | 'B' = String(comp.properties.activeThrow || 'A').toUpperCase() === 'B' ? 'A' : 'B';
    comp.properties.activeThrow = next;
    return next;
  }

  if (isSwitchDefinitionId(id)) {
    return toggleSwitchComponent(comp);
  }

  return null;
}

function defaultBatteryInternalResistance(chemistry: string): number {
  switch ((chemistry || '').toLowerCase()) {
    case 'lithium-ion':
    case 'li-ion':
      return 0.25;
    case 'lead-acid':
      return 0.12;
    case 'nimh':
      return 0.6;
    case 'alkaline':
    default:
      return 1.2;
  }
}

export function getRealWorldSpec(comp: any): RealWorldComponentSpec {
  const defId = (comp?.definitionId || '').toLowerCase();
  const props = comp?.properties || {};

  if (defId.includes('555')) {
    return {
      family: 'digital',
      vccMaxV: 16,
      vccMinV: 4.5,
      maxCurrentA: 0.04,
    };
  }

  if (defId === 'battery') {
    const chemistry = String(getProp(props, 'chemistry') || 'Alkaline');
    const voltage = parseElectricalValue(getProp(props, 'voltage', 'voltage_value'), 9);
    const defaultRint = defaultBatteryInternalResistance(chemistry);
    const rInt = Math.max(0.05, parseElectricalValue(getProp(props, 'internalResistance', 'internal_resistance'), defaultRint));
    const maxSafeCurrent = Math.max(0.1, parseElectricalValue(getProp(props, 'maxSafeCurrent', 'maxCurrent', 'max_current'), 2.0));
    return {
      family: 'source_dc',
      nominalVoltageV: voltage,
      internalResistanceOhm: rInt,
      maxSafeCurrentA: maxSafeCurrent,
      chemistry,
    };
  }

  if (defId === 'dc_voltage' || defId === 'voltage_ref_analog' || defId === 'power_source') {
    const outputEnabled = props.outputEnabled !== false;
    const voltage = outputEnabled
      ? parseElectricalValue(getProp(props, 'voltage', 'v_ref', 'voltage_value'), defId === 'voltage_ref_analog' ? 2.5 : 5)
      : 0;
    const rInt = outputEnabled
      ? Math.max(0.01, parseElectricalValue(getProp(props, 'internalResistance', 'internal_resistance'), 0.1))
      : 1e9;
    const maxSafeCurrent = Math.max(0.1, parseElectricalValue(getProp(props, 'maxSafeCurrent', 'maxCurrent', 'max_current'), 3.0));
    return {
      family: 'source_dc',
      nominalVoltageV: voltage,
      internalResistanceOhm: rInt,
      maxSafeCurrentA: maxSafeCurrent,
    };
  }

  if (defId === 'function_generator') {
    const outputEnabled = props.outputEnabled !== false;
    const frequencyHz = getProp(props, 'freq_hz', 'frequencyHz');
    const frequencyMultipliers: Record<string, number> = { Hz: 1, kHz: 1e3, MHz: 1e6 };
    const frequencyUnit = String(getProp(props, 'frequencyUnit') || 'kHz');
    const frequency = frequencyHz !== undefined
      ? parseElectricalValue(frequencyHz, 1000)
      : parseElectricalValue(getProp(props, 'frequency'), 1) *
        (frequencyMultipliers[frequencyUnit] || 1e3);
    const amplitudeVpp = outputEnabled ? parseElectricalValue(getProp(props, 'amplitudeVpp', 'amplitude'), 5) : 0;
    return {
      family: 'source_ac',
      amplitudeV: amplitudeVpp / 2,
      nominalVoltageV: outputEnabled ? parseElectricalValue(getProp(props, 'dcOffsetV', 'dc_offset'), 0) : 0,
      frequencyHz: frequency,
      internalResistanceOhm: outputEnabled
        ? Math.max(0.01, parseElectricalValue(getProp(props, 'internalResistance', 'internal_resistance'), 0.5))
        : 1e9,
      maxSafeCurrentA: parseElectricalValue(getProp(props, 'maxSafeCurrent', 'maxCurrent'), 2.0),
      dcOffsetV: outputEnabled ? parseElectricalValue(getProp(props, 'dcOffsetV', 'dc_offset'), 0) : 0,
      phaseDeg: parseElectricalValue(getProp(props, 'phaseDeg', 'phase_deg', 'phase'), 0),
      waveform: String(getProp(props, 'waveform', 'shape') || 'sine').toLowerCase(),
      dutyCyclePct: normalizeDutyCyclePercent(getProp(props, 'dutyCyclePct', 'duty_cycle')),
    };
  }

  if (defId === 'ac_voltage' || defId === 'sine_generator' || defId === 'square_generator' || defId === 'triangle_generator' || defId === 'pulse_generator' || defId === 'function_generator_analog') {
    const amplitude = parseElectricalValue(getProp(props, 'amplitude', 'v2', 'voltage'), 5);
    const frequency = parseElectricalValue(getProp(props, 'frequency'), 60);
    return {
      family: 'source_ac',
      amplitudeV: amplitude,
      nominalVoltageV: amplitude,
      frequencyHz: frequency,
      internalResistanceOhm: 0.5,
      maxSafeCurrentA: parseElectricalValue(getProp(props, 'maxSafeCurrent', 'maxCurrent'), 2.0),
    };
  }

  if (defId === 'current_source' || defId === 'ac_current_source' || defId === 'dc_current' || defId === 'ac_current') {
    const isAc = defId === 'ac_current_source' || defId === 'ac_current';
    return {
      family: 'source_current',
      currentA: parseElectricalValue(getProp(props, isAc ? 'amplitude' : 'current', 'current', 'amplitude'), 0.01),
      maxVoltageV: 35,
    };
  }

  if (defId === 'ground') {
    return { family: 'ground' };
  }

  if (defId === 'resistor' || defId === 'resistor_analog') {
    const resistance = Math.max(1e-3, parseElectricalValue(getProp(props, 'resistance', 'total_resistance', 'value'), 10000));
    const powerRating = Math.max(0.05, parseElectricalValue(getProp(props, 'powerRating', 'power_rating'), 0.25));
    const maxVoltage = Math.max(5, parseElectricalValue(getProp(props, 'maxVoltage', 'voltageRating'), 250));
    return {
      family: 'resistor',
      resistanceOhm: resistance,
      powerRatingW: powerRating,
      maxVoltageV: maxVoltage,
    };
  }

  if (defId === 'potentiometer' || defId === 'potentiometer_analog') {
    const resistance = Math.max(1, parseElectricalValue(getProp(props, 'resistance', 'total_resistance'), 10000));
    const rawWiper = Number(getProp(props, 'wiperPosition', 'wiper_position', 'wiper'));
    const wiper = Number.isFinite(rawWiper) ? Math.min(0.999, Math.max(0.001, rawWiper)) : 0.5;
    const powerRating = Math.max(0.05, parseElectricalValue(getProp(props, 'powerRating', 'power_rating'), 0.25));
    return {
      family: 'potentiometer',
      resistanceOhm: resistance,
      wiperPosition: wiper,
      powerRatingW: powerRating,
    };
  }

  if (defId === 'capacitor' || defId === 'capacitor_analog') {
    const capacitance = Math.max(1e-15, parseElectricalValue(getProp(props, 'capacitance'), 100e-9));
    const voltageRating = Math.max(1, parseElectricalValue(getProp(props, 'voltageRating', 'voltage_rating'), 50));
    const esr = Math.max(0.01, parseElectricalValue(getProp(props, 'esr'), 0.2));
    return {
      family: 'capacitor',
      capacitanceF: capacitance,
      voltageRatingV: voltageRating,
      esrOhm: esr,
    };
  }

  if (defId === 'inductor' || defId === 'inductor_analog') {
    const inductance = Math.max(1e-12, parseElectricalValue(getProp(props, 'inductance'), 1e-3));
    const dcResistance = Math.max(0.01, parseElectricalValue(getProp(props, 'dcResistance', 'resistance'), 0.5));
    const maxCurrent = Math.max(0.05, parseElectricalValue(getProp(props, 'maxCurrent', 'currentRating'), 1.0));
    return {
      family: 'inductor',
      inductanceH: inductance,
      dcResistanceOhm: dcResistance,
      maxCurrentA: maxCurrent,
    };
  }

  if (defId === 'led' || defId === 'led_analog') {
    const forwardVoltage = Math.max(1.2, parseElectricalValue(getProp(props, 'forwardVoltage', 'forward_voltage', 'v_forward'), 2.0));
    const maxCurrent = Math.max(0.005, parseElectricalValue(getProp(props, 'maxCurrent', 'max_current', 'currentRating'), 0.03));
    const maxReverseVoltage = Math.max(2, parseElectricalValue(getProp(props, 'maxReverseVoltage', 'reverse_voltage', 'vr_max'), 5.0));
    const dynamicResistance = Math.max(2, parseElectricalValue(getProp(props, 'dynamicResistance'), 15));
    return {
      family: 'led',
      forwardVoltageV: forwardVoltage,
      maxCurrentA: maxCurrent,
      maxReverseVoltageV: maxReverseVoltage,
      dynamicResistanceOhm: dynamicResistance,
    };
  }

  if (defId === 'diode' || defId === 'diode_analog' || defId === 'schottky_diode_analog' || defId === 'tunnel_diode_analog') {
    const vfDefault = defId.includes('schottky') ? 0.35 : 0.7;
    const forwardVoltage = Math.max(0.1, parseElectricalValue(getProp(props, 'forwardVoltageDrop', 'forward_voltage', 'v_forward'), vfDefault));
    const maxCurrent = Math.max(0.05, parseElectricalValue(getProp(props, 'maxCurrent', 'currentRating'), 1.0));
    const maxReverseVoltage = Math.max(5, parseElectricalValue(getProp(props, 'maxReverseVoltage', 'piv'), 50));
    return {
      family: 'diode',
      forwardVoltageV: forwardVoltage,
      maxCurrentA: maxCurrent,
      maxReverseVoltageV: maxReverseVoltage,
      dynamicResistanceOhm: 0.6,
    };
  }

  if (defId === 'zener_diode' || defId === 'zener' || defId === 'zener_diode_analog') {
    const zenerVoltage = Math.max(1.2, parseElectricalValue(getProp(props, 'zenerVoltage', 'zener_voltage', 'v_zener'), 5.1));
    const powerDissipation = Math.max(0.1, parseElectricalValue(getProp(props, 'powerDissipation', 'power_dissipation', 'powerRating'), 0.5));
    const forwardVoltage = Math.max(0.4, parseElectricalValue(getProp(props, 'forwardVoltage', 'v_forward'), 0.7));
    const derivedMaxCurrent = powerDissipation / zenerVoltage;
    const maxCurrent = Math.max(0.01, parseElectricalValue(getProp(props, 'maxCurrent'), derivedMaxCurrent));
    return {
      family: 'zener',
      forwardVoltageV: forwardVoltage,
      zenerVoltageV: zenerVoltage,
      powerDissipationW: powerDissipation,
      maxCurrentA: maxCurrent,
      dynamicResistanceOhm: 5,
    };
  }

  if (defId === 'fuse') {
    const currentRating = Math.max(0.02, parseElectricalValue(getProp(props, 'currentRating', 'current_rating'), 1.0));
    return {
      family: 'fuse',
      currentRatingA: currentRating,
      resistanceOhm: 0.05,
    };
  }

  if (isSwitchDefinitionId(defId)) {
    const maxCurrent = Math.max(0.2, parseElectricalValue(getProp(props, 'maxCurrent', 'currentRating'), 5.0));
    return {
      family: 'switch',
      contactResistanceOhm: 0.02,
      maxCurrentA: maxCurrent,
    };
  }

  if (defId.includes('relay')) {
    return {
      family: 'relay',
      nominalVoltageV: parseElectricalValue(getProp(props, 'coilVoltage', 'voltage'), 5),
      resistanceOhm: parseElectricalValue(getProp(props, 'coilResistance'), 70),
      maxCurrentA: parseElectricalValue(getProp(props, 'maxCurrent', 'currentRating'), 5),
    };
  }

  if (defId.includes('npn') || defId.includes('pnp') || defId.startsWith('bjt_')) {
    return {
      family: 'transistor_bjt',
      beta: parseElectricalValue(getProp(props, 'beta', 'hfe'), 100),
      vbeOnV: 0.7,
      vceMaxV: parseElectricalValue(getProp(props, 'vceMax'), 40),
      maxCurrentA: parseElectricalValue(getProp(props, 'icMax', 'maxCurrent'), 0.5),
    };
  }

  if (defId.includes('mosfet') || defId.includes('jfet') || defId === 'igbt') {
    return {
      family: 'transistor_fet',
      thresholdV: parseElectricalValue(getProp(props, 'threshold', 'vth'), 2.0),
      vdsMaxV: parseElectricalValue(getProp(props, 'vdsMax'), 50),
      vgsMaxV: parseElectricalValue(getProp(props, 'vgsMax'), 20),
      rdsOnOhm: Math.max(0.01, parseElectricalValue(getProp(props, 'rdsOn', 'rds_on'), 0.25)),
      maxCurrentA: parseElectricalValue(getProp(props, 'idMax', 'maxCurrent'), 2.0),
    };
  }

  if (defId.includes('opamp') || defId.includes('op_amp') || defId.includes('comparator') || defId.includes('instrumentation_amp')) {
    return {
      family: 'opamp',
      maxVoltageV: parseElectricalValue(getProp(props, 'v_max', 'maxSupplyVoltage'), 15),
    };
  }

  if (defId === 'wire_junction' || defId === 'voltmeter_analog' || defId === 'ammeter_analog') {
    return {
      family: 'passive_other',
      resistanceOhm: defId === 'ammeter_analog' ? 0.05 : 1e8,
    };
  }

  return {
    family: 'digital',
    vccMaxV: 5.5,
    vccMinV: 2.0,
    maxCurrentA: 0.04,
  };
}

/**
 * Clears all runtime simulation fault flags on a component (used on Simulation Reset).
 */
export function clearComponentSimulationState(comp: any): void {
  if (!comp?.properties) return;
  comp.properties.on = false;
  comp.properties.brightness = 0;
  comp.properties.broken = false;
  comp.properties.blown = false;
  comp.properties.overheated = false;
  comp.properties.shortCircuit = false;
  comp.properties.spark = false;
  comp.properties.faultCode = undefined;
  comp.properties.faultMessage = undefined;
  comp.properties._sim = undefined;
}
