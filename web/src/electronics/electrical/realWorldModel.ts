import {
  getComponentCatalogMeta,
  normalizeCanonicalPinRole,
  parseDipPackagePinCount,
  type CanonicalPinVisualRole,
  type CatalogPhysicalMeta,
} from '../catalog/catalogMetadata';

export type WorkspaceViewMode = 'schematic' | 'physical';

export type ResistorBandColorName =
  | 'black'
  | 'brown'
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'blue'
  | 'violet'
  | 'gray'
  | 'white'
  | 'gold'
  | 'silver';

export interface ResistorBandSpec {
  readonly name: ResistorBandColorName;
  readonly label: string;
  readonly hex: string;
  readonly textHex: string;
  readonly digit?: number;
  readonly multiplier?: number;
  readonly tolerancePct?: number;
}

export const IEC_RESISTOR_COLORS: Record<ResistorBandColorName, ResistorBandSpec> = {
  black:  { name: 'black',  label: 'Black',  hex: '#1F2937', textHex: '#F8FAFC', digit: 0, multiplier: 1 },
  brown:  { name: 'brown',  label: 'Brown',  hex: '#7C3F1D', textHex: '#F8FAFC', digit: 1, multiplier: 10, tolerancePct: 1 },
  red:    { name: 'red',    label: 'Red',    hex: '#DC2626', textHex: '#F8FAFC', digit: 2, multiplier: 100, tolerancePct: 2 },
  orange: { name: 'orange', label: 'Orange', hex: '#EA580C', textHex: '#F8FAFC', digit: 3, multiplier: 1e3 },
  yellow: { name: 'yellow', label: 'Yellow', hex: '#EAB308', textHex: '#0F172A', digit: 4, multiplier: 1e4 },
  green:  { name: 'green',  label: 'Green',  hex: '#16A34A', textHex: '#F8FAFC', digit: 5, multiplier: 1e5, tolerancePct: 0.5 },
  blue:   { name: 'blue',   label: 'Blue',   hex: '#2563EB', textHex: '#F8FAFC', digit: 6, multiplier: 1e6, tolerancePct: 0.25 },
  violet: { name: 'violet', label: 'Violet', hex: '#7C3AED', textHex: '#F8FAFC', digit: 7, multiplier: 1e7, tolerancePct: 0.1 },
  gray:   { name: 'gray',   label: 'Gray',   hex: '#64748B', textHex: '#F8FAFC', digit: 8, multiplier: 1e8, tolerancePct: 0.05 },
  white:  { name: 'white',  label: 'White',  hex: '#F1F5F9', textHex: '#0F172A', digit: 9, multiplier: 1e9 },
  gold:   { name: 'gold',   label: 'Gold',   hex: '#D4AF37', textHex: '#0F172A', multiplier: 0.1, tolerancePct: 5 },
  silver: { name: 'silver', label: 'Silver', hex: '#CBD5E1', textHex: '#0F172A', multiplier: 0.01, tolerancePct: 10 },
};

export const DIGIT_BAND_OPTIONS: readonly ResistorBandColorName[] = [
  'black', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'violet', 'gray', 'white',
];

export const FIRST_DIGIT_BAND_OPTIONS: readonly ResistorBandColorName[] = [
  'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'violet', 'gray', 'white',
];

export const MULTIPLIER_BAND_OPTIONS: readonly ResistorBandColorName[] = [
  'silver', 'gold', 'black', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'violet',
];

export const TOLERANCE_BAND_OPTIONS: readonly ResistorBandColorName[] = [
  'brown', 'red', 'green', 'gold', 'silver',
];

export interface ResistorPowerSizeMeta {
  readonly rating: string;
  readonly bodyLengthMm: number;
  readonly bodyDiameterMm: number;
  readonly svgWidthPx: number;
  readonly svgHeightPx: number;
  readonly svgRadiusPx: number;
}

export const RESISTOR_POWER_SIZES: Record<string, ResistorPowerSizeMeta> = {
  '0.125W': { rating: '0.125W', bodyLengthMm: 3.4,  bodyDiameterMm: 1.9, svgWidthPx: 30, svgHeightPx: 11, svgRadiusPx: 3.5 },
  '0.25W':  { rating: '0.25W',  bodyLengthMm: 6.3,  bodyDiameterMm: 2.3, svgWidthPx: 36, svgHeightPx: 14, svgRadiusPx: 4.5 },
  '0.5W':   { rating: '0.5W',   bodyLengthMm: 9.0,  bodyDiameterMm: 3.2, svgWidthPx: 40, svgHeightPx: 16, svgRadiusPx: 5 },
  '1W':     { rating: '1W',     bodyLengthMm: 11.5, bodyDiameterMm: 4.5, svgWidthPx: 44, svgHeightPx: 19, svgRadiusPx: 5.5 },
  '2W':     { rating: '2W',     bodyLengthMm: 15.5, bodyDiameterMm: 5.0, svgWidthPx: 48, svgHeightPx: 22, svgRadiusPx: 6 },
  '5W':     { rating: '5W',     bodyLengthMm: 22.0, bodyDiameterMm: 9.0, svgWidthPx: 52, svgHeightPx: 24, svgRadiusPx: 4 },
};

export function getResistorPowerSize(powerRating?: string | number): ResistorPowerSizeMeta {
  const key = normalizePowerRating(powerRating);
  return RESISTOR_POWER_SIZES[key] || RESISTOR_POWER_SIZES['0.25W'];
}

export function normalizePowerRating(raw?: string | number): string {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw <= 0.125) return '0.125W';
    if (raw <= 0.25) return '0.25W';
    if (raw <= 0.5) return '0.5W';
    if (raw <= 1) return '1W';
    if (raw <= 2) return '2W';
    return '5W';
  }
  const s = String(raw ?? '0.25W').trim().toUpperCase().replace(/\s+/g, '');
  if (s === '1/8W' || s === '0.125' || s === '0.125W') return '0.125W';
  if (s === '1/4W' || s === '0.25' || s === '0.25W') return '0.25W';
  if (s === '1/2W' || s === '0.5' || s === '0.5W') return '0.5W';
  if (s === '1' || s === '1W') return '1W';
  if (s === '2' || s === '2W') return '2W';
  if (s === '5' || s === '5W') return '5W';
  return '0.25W';
}

export function parseTolerancePct(raw?: string | number): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
  const match = String(raw ?? '5%').match(/([0-9]+(?:\.[0-9]+)?)/);
  const val = match ? parseFloat(match[1]) : 5;
  return Number.isFinite(val) && val > 0 ? val : 5;
}

export function parseResistanceOhms(raw?: string | number): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) return raw;
  const str = String(raw ?? '10k').trim().replace(/Ω|ohms?|ohm/gi, '').replace(/,/g, '').trim();
  if (!str) return 10000;
  // Support R-notation like 4R7 or 2K2 or 1M5
  const rNotation = str.match(/^(\d+)\s*([rRkKmMgG])\s*(\d+)$/);
  if (rNotation) {
    const unit = rNotation[2].toUpperCase();
    const mult = unit === 'R' ? 1 : unit === 'K' ? 1e3 : unit === 'M' ? 1e6 : 1e9;
    return parseFloat(`${rNotation[1]}.${rNotation[3]}`) * mult;
  }
  const match = str.match(/^([+-]?\d+(?:\.\d+)?)\s*([munµkKmMgG]?)$/);
  if (!match) {
    const fallback = parseFloat(str);
    return Number.isFinite(fallback) && fallback >= 0 ? fallback : 10000;
  }
  const num = parseFloat(match[1]);
  const prefix = match[2];
  if (prefix === 'm') return num * 1e-3;
  if (prefix === 'u' || prefix === 'µ') return num * 1e-6;
  if (prefix === 'n') return num * 1e-9;
  if (prefix === 'k' || prefix === 'K') return num * 1e3;
  if (prefix === 'M') return num * 1e6;
  if (prefix === 'G' || prefix === 'g') return num * 1e9;
  return num;
}

export function formatResistanceValue(ohms: number): string {
  if (!Number.isFinite(ohms) || ohms < 0) return '10k';
  const clean = (v: number) => parseFloat(v.toPrecision(3)).toString();
  if (ohms >= 1e9) return `${clean(ohms / 1e9)}G`;
  if (ohms >= 1e6) return `${clean(ohms / 1e6)}M`;
  if (ohms >= 1e3) return `${clean(ohms / 1e3)}k`;
  if (ohms === 0) return '0';
  return clean(ohms);
}

export interface EncodedResistorBands {
  readonly ohms: number;
  readonly tolerancePct: number;
  readonly bandCount: 4 | 5;
  readonly bands: readonly ResistorBandSpec[];
  readonly bandNames: readonly ResistorBandColorName[];
  readonly legend: string;
  readonly bodyHex: string;
  readonly bodyTypeLabel: string;
  readonly powerSize: ResistorPowerSizeMeta;
}

function tolerancePctToBandName(tolerancePct: number): ResistorBandColorName {
  if (tolerancePct <= 0.15) return 'violet';
  if (tolerancePct <= 0.35) return 'blue';
  if (tolerancePct <= 0.75) return 'green';
  if (tolerancePct <= 1.5) return 'brown';
  if (tolerancePct <= 3.5) return 'red';
  if (tolerancePct <= 7.5) return 'gold';
  return 'silver';
}

function multiplierToBandName(exp: number): ResistorBandColorName {
  const map: Record<number, ResistorBandColorName> = {
    [-2]: 'silver',
    [-1]: 'gold',
    0: 'black',
    1: 'brown',
    2: 'red',
    3: 'orange',
    4: 'yellow',
    5: 'green',
    6: 'blue',
    7: 'violet',
    8: 'gray',
    9: 'white',
  };
  const clamped = Math.max(-2, Math.min(9, Math.round(exp)));
  return map[clamped] || 'black';
}

function digitToBandName(digit: number): ResistorBandColorName {
  const clamped = Math.max(0, Math.min(9, Math.round(digit)));
  return DIGIT_BAND_OPTIONS[clamped];
}

/**
 * Deterministically encodes resistance + tolerance into exact IEC 60062 color bands.
 * - Tolerance <= 2% (e.g. 1% metal film) => 5-band (3 digits + multiplier + tolerance)
 * - Tolerance >= 5% (e.g. 5%/10% carbon film) => 4-band (2 digits + multiplier + tolerance)
 */
export function encodeResistorBands(
  rawOhms: number | string,
  rawTolerance: number | string = 5,
  rawPowerRating: number | string = '0.25W'
): EncodedResistorBands {
  const ohms = Math.max(0, parseResistanceOhms(rawOhms));
  const tolerancePct = parseTolerancePct(rawTolerance);
  const powerSize = getResistorPowerSize(rawPowerRating);
  const bandCount: 4 | 5 = tolerancePct <= 2 ? 5 : 4;
  const tolBand = tolerancePctToBandName(tolerancePct);
  const bodyHex = bandCount === 5 ? '#3B82A6' : '#D9C39E';
  const bodyTypeLabel = bandCount === 5 ? 'Metal Film (5-Band)' : 'Carbon Film (4-Band)';

  let bandNames: ResistorBandColorName[];
  if (ohms <= 0.0001) {
    bandNames = bandCount === 5
      ? ['black', 'black', 'black', 'black', tolBand]
      : ['black', 'black', 'black', tolBand];
  } else {
    const sigCount = bandCount === 5 ? 3 : 2;
    const order = Math.floor(Math.log10(ohms));
    let exp = order - (sigCount - 1);
    let mantissa = Math.round(ohms / Math.pow(10, exp));

    const maxMantissa = Math.pow(10, sigCount);
    const minMantissa = Math.pow(10, sigCount - 1);
    if (mantissa >= maxMantissa) {
      mantissa = Math.round(mantissa / 10);
      exp += 1;
    } else if (mantissa < minMantissa) {
      mantissa *= 10;
      exp -= 1;
    }
    if (exp < -2) {
      exp = -2;
      mantissa = Math.max(1, Math.min(maxMantissa - 1, Math.round(ohms * 100)));
    } else if (exp > 9) {
      exp = 9;
      mantissa = maxMantissa - 1;
    }

    const digits = String(mantissa).padStart(sigCount, '0').slice(0, sigCount).split('').map(Number);
    bandNames = [
      ...digits.map(digitToBandName),
      multiplierToBandName(exp),
      tolBand,
    ];
  }

  const bands = bandNames.map((n) => IEC_RESISTOR_COLORS[n]);
  return {
    ohms,
    tolerancePct,
    bandCount,
    bands,
    bandNames,
    legend: bands.map((b) => b.label).join(' · '),
    bodyHex,
    bodyTypeLabel,
    powerSize,
  };
}

/**
 * Reverse-decodes an array of 4 or 5 IEC color band names into ohms + tolerance.
 */
export function decodeResistorBands(bandNames: readonly ResistorBandColorName[]): {
  ohms: number;
  tolerancePct: number;
  bandCount: 4 | 5;
  formatted: string;
} {
  const isFiveBand = bandNames.length >= 5;
  const digitCount = isFiveBand ? 3 : 2;
  let value = 0;
  for (let i = 0; i < digitCount; i++) {
    const spec = IEC_RESISTOR_COLORS[bandNames[i]];
    const d = spec?.digit ?? 0;
    value = value * 10 + d;
  }
  const multSpec = IEC_RESISTOR_COLORS[bandNames[digitCount]];
  const mult = multSpec?.multiplier ?? 1;
  const tolSpec = IEC_RESISTOR_COLORS[bandNames[digitCount + 1]];
  const tolerancePct = tolSpec?.tolerancePct ?? (isFiveBand ? 1 : 5);
  const ohms = parseFloat((value * mult).toPrecision(4));
  return {
    ohms,
    tolerancePct,
    bandCount: isFiveBand ? 5 : 4,
    formatted: formatResistanceValue(ohms),
  };
}

// ============================================================================
// INDUCTOR WINDING & CORE ENGINE: L = (μ0 * μr * N^2 * A) / l
// ============================================================================

export type InductorCoreType = 'air' | 'ferrite' | 'iron';

export const MU_0 = 4 * Math.PI * 1e-7; // H/m

export interface InductorCoreSpec {
  readonly id: InductorCoreType;
  readonly label: string;
  readonly muR: number;
  readonly barColor: string;
}

export const INDUCTOR_CORES: Record<InductorCoreType, InductorCoreSpec> = {
  air:     { id: 'air',     label: 'Air',     muR: 1,    barColor: 'none' },
  ferrite: { id: 'ferrite', label: 'Ferrite', muR: 1000, barColor: '#475569' },
  iron:    { id: 'iron',    label: 'Iron',    muR: 2000, barColor: '#94A3B8' },
};

export interface InductorPhysicalParams {
  readonly coreType: InductorCoreType;
  readonly turns: number;
  readonly coilLengthMm: number;
  readonly coilRadiusMm: number;
}

export const DEFAULT_INDUCTOR_PHYSICAL: InductorPhysicalParams = {
  coreType: 'air',
  turns: 20,
  coilLengthMm: 15,
  coilRadiusMm: 4,
};

export function parseInductanceH(raw?: string | number): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
  const str = String(raw ?? '10uH').trim().replace(/henr(y|ies)|H/gi, '').trim();
  const match = str.match(/^([0-9]+(?:\.[0-9]+)?)\s*([pnuµmkMG]?)$/);
  if (!match) {
    const f = parseFloat(str);
    return Number.isFinite(f) && f > 0 ? f : 10e-6;
  }
  const num = parseFloat(match[1]);
  const p = match[2];
  if (p === 'p') return num * 1e-12;
  if (p === 'n') return num * 1e-9;
  if (p === 'u' || p === 'µ') return num * 1e-6;
  if (p === 'm') return num * 1e-3;
  if (p === 'k') return num * 1e3;
  if (p === 'M') return num * 1e6;
  if (p === 'G') return num * 1e9;
  return num;
}

export function formatInductanceValue(henries: number): string {
  if (!Number.isFinite(henries) || henries <= 0) return '10µH';
  const clean = (v: number) => parseFloat(v.toPrecision(3)).toString();
  if (henries >= 1) return `${clean(henries)}H`;
  if (henries >= 1e-3) return `${clean(henries * 1e3)}mH`;
  if (henries >= 1e-6) return `${clean(henries * 1e6)}µH`;
  if (henries >= 1e-9) return `${clean(henries * 1e9)}nH`;
  return `${clean(henries * 1e12)}pH`;
}

export function computeInductanceFromGeometry(params: InductorPhysicalParams): number {
  const core = INDUCTOR_CORES[params.coreType] || INDUCTOR_CORES.air;
  const n = Math.max(1, params.turns);
  const lengthM = Math.max(0.5, params.coilLengthMm) / 1000;
  const radiusM = Math.max(0.5, params.coilRadiusMm) / 1000;
  const areaM2 = Math.PI * radiusM * radiusM;
  return (MU_0 * core.muR * n * n * areaM2) / lengthM;
}

export function computeTurnsFromInductance(params: {
  inductanceH: number;
  coreType: InductorCoreType;
  coilLengthMm: number;
  coilRadiusMm: number;
}): number {
  const core = INDUCTOR_CORES[params.coreType] || INDUCTOR_CORES.air;
  const lengthM = Math.max(0.5, params.coilLengthMm) / 1000;
  const radiusM = Math.max(0.5, params.coilRadiusMm) / 1000;
  const areaM2 = Math.PI * radiusM * radiusM;
  const denom = MU_0 * core.muR * areaM2;
  if (denom <= 0 || params.inductanceH <= 0) return 1;
  return Math.max(1, Math.round(Math.sqrt((params.inductanceH * lengthM) / denom)));
}

export function getInductorLoopCount(inductanceH: number): number {
  if (!Number.isFinite(inductanceH) || inductanceH <= 0) return 4;
  // Scale cleanly across 100nH (3 loops) -> 10mH+ (6 loops)
  const logVal = Math.log10(inductanceH); // ~ -7 to -1
  const normalized = (logVal + 7) / 5;
  return Math.max(3, Math.min(6, Math.round(3 + normalized * 3)));
}

export function resolveInductorPhysicalState(
  props: Record<string, any>
): InductorPhysicalParams & { inductanceH: number; formattedL: string; loopCount: number; core: InductorCoreSpec } {
  const rawCore = String(props?.coreType || 'air').toLowerCase();
  const coreType: InductorCoreType = rawCore === 'ferrite' || rawCore === 'iron' ? rawCore : 'air';
  const coilLengthMm = Number.isFinite(Number(props?.coilLengthMm)) && Number(props.coilLengthMm) > 0
    ? Number(props.coilLengthMm)
    : DEFAULT_INDUCTOR_PHYSICAL.coilLengthMm;
  const coilRadiusMm = Number.isFinite(Number(props?.coilRadiusMm)) && Number(props.coilRadiusMm) > 0
    ? Number(props.coilRadiusMm)
    : DEFAULT_INDUCTOR_PHYSICAL.coilRadiusMm;
  const inductanceH = parseInductanceH(props?.inductance ?? '10uH');
  const turns = Number.isFinite(Number(props?.turns)) && Number(props.turns) >= 1
    ? Math.round(Number(props.turns))
    : computeTurnsFromInductance({ inductanceH, coreType, coilLengthMm, coilRadiusMm });
  return {
    coreType,
    coilLengthMm,
    coilRadiusMm,
    turns,
    inductanceH,
    formattedL: formatInductanceValue(inductanceH),
    loopCount: getInductorLoopCount(inductanceH),
    core: INDUCTOR_CORES[coreType],
  };
}

// ============================================================================
// CAPACITOR MARKING ENGINE (3-digit EIA code, ceramic / electrolytic / film)
// ============================================================================

export type CapacitorType = 'ceramic' | 'electrolytic' | 'film';

export function parseCapacitanceF(raw?: string | number): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
  const str = String(raw ?? '100nF').trim().replace(/farads?|F/gi, '').trim();
  const match = str.match(/^([0-9]+(?:\.[0-9]+)?)\s*([pnuµmk]?)$/);
  if (!match) {
    const f = parseFloat(str);
    return Number.isFinite(f) && f > 0 ? f : 100e-9;
  }
  const num = parseFloat(match[1]);
  const p = match[2];
  if (p === 'p') return num * 1e-12;
  if (p === 'n') return num * 1e-9;
  if (p === 'u' || p === 'µ') return num * 1e-6;
  if (p === 'm') return num * 1e-3;
  if (p === 'k') return num * 1e3;
  return num;
}

export function formatCapacitanceValue(farads: number): string {
  if (!Number.isFinite(farads) || farads <= 0) return '100nF';
  const clean = (v: number) => parseFloat(v.toPrecision(3)).toString();
  if (farads >= 1e-3) return `${clean(farads * 1e3)}mF`;
  if (farads >= 1e-6) return `${clean(farads * 1e6)}µF`;
  if (farads >= 1e-9) return `${clean(farads * 1e9)}nF`;
  return `${clean(farads * 1e12)}pF`;
}

/**
 * Computes the standard 3-digit EIA ceramic capacitor marking code from capacitance in Farads.
 * Examples:
 * - 100nF (100,000pF) -> "104"
 * - 4.7nF (4,700pF)   -> "472"
 * - 10pF  (10pF)      -> "100"
 * - 4.7pF             -> "4R7"
 */
export function encodeCeramicEiaCode(farads: number): string {
  if (!Number.isFinite(farads) || farads <= 0) return '104';
  const pF = farads * 1e12;
  if (pF < 10) {
    const rounded = Math.round(pF * 10) / 10;
    const str = rounded.toFixed(1).replace(/\.0$/, '');
    return str.includes('.') ? str.replace('.', 'R') : `${str}0`;
  }
  const order = Math.floor(Math.log10(pF));
  let exp = Math.max(0, order - 1);
  let mantissa = Math.round(pF / Math.pow(10, exp));
  if (mantissa >= 100) {
    mantissa = Math.round(mantissa / 10);
    exp += 1;
  }
  exp = Math.min(9, exp);
  const digits = String(mantissa).padStart(2, '0').slice(0, 2);
  return `${digits}${exp}`;
}

export function inferDefaultCapType(defId: string, farads: number): CapacitorType {
  const lower = (defId || '').toLowerCase();
  if (lower.includes('polar') || lower.includes('electrolytic')) return 'electrolytic';
  if (farads >= 1e-6) return 'electrolytic';
  return 'ceramic';
}

export function resolveCapacitorPhysicalState(defId: string, props: Record<string, any>) {
  const farads = parseCapacitanceF(props?.capacitance ?? '100nF');
  const rawType = String(props?.capType || '').toLowerCase();
  const capType: CapacitorType =
    rawType === 'ceramic' || rawType === 'electrolytic' || rawType === 'film'
      ? rawType
      : inferDefaultCapType(defId, farads);
  const rawV = String(props?.maxVoltage ?? props?.voltageRating ?? (capType === 'electrolytic' ? '25V' : '50V')).trim();
  const vNum = parseFloat(rawV) || (capType === 'electrolytic' ? 25 : 50);
  return {
    capType,
    farads,
    formattedC: formatCapacitanceValue(farads),
    eiaCode: encodeCeramicEiaCode(farads),
    maxVoltageV: vNum,
    maxVoltageLabel: `${vNum}V`,
    polarized: capType === 'electrolytic',
  };
}

// ============================================================================
// LED / DIODE & PACKAGE METADATA
// ============================================================================

export type LedColorName = 'Red' | 'Amber' | 'Green' | 'Blue' | 'White';

export interface LedColorSpec {
  readonly name: LedColorName;
  readonly hex: string;
  readonly glowHex: string;
  readonly forwardVoltageV: number;
  readonly wavelengthNm: number | null;
  readonly maxCurrentMa: number;
}

export const LED_COLOR_SPECS: readonly LedColorSpec[] = [
  { name: 'Red',   hex: '#EF4444', glowHex: '#F87171', forwardVoltageV: 1.9, wavelengthNm: 625, maxCurrentMa: 20 },
  { name: 'Amber', hex: '#F59E0B', glowHex: '#FBBF24', forwardVoltageV: 2.1, wavelengthNm: 590, maxCurrentMa: 20 },
  { name: 'Green', hex: '#22C55E', glowHex: '#4ADE80', forwardVoltageV: 3.0, wavelengthNm: 525, maxCurrentMa: 20 },
  { name: 'Blue',  hex: '#3B82F6', glowHex: '#60A5FA', forwardVoltageV: 3.2, wavelengthNm: 470, maxCurrentMa: 20 },
  { name: 'White', hex: '#F8FAFC', glowHex: '#E2E8F0', forwardVoltageV: 3.3, wavelengthNm: null, maxCurrentMa: 20 },
];

export function matchLedSpec(rawColor?: string): LedColorSpec {
  const s = String(rawColor ?? '#EF4444').trim().toLowerCase();
  const byName = LED_COLOR_SPECS.find((c) => c.name.toLowerCase() === s);
  if (byName) return byName;
  if (s === 'yellow' || s === 'orange') return LED_COLOR_SPECS[1];

  // Parse hex rgb distance
  const hex = s.startsWith('#') && s.length === 7 ? s : '';
  if (hex) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    let best = LED_COLOR_SPECS[0];
    let bestD = Infinity;
    for (const spec of LED_COLOR_SPECS) {
      const sr = parseInt(spec.hex.slice(1, 3), 16);
      const sg = parseInt(spec.hex.slice(3, 5), 16);
      const sb = parseInt(spec.hex.slice(5, 7), 16);
      const d = (r - sr) ** 2 + (g - sg) ** 2 + (b - sb) ** 2;
      if (d < bestD) {
        bestD = d;
        best = spec;
      }
    }
    return best;
  }
  return LED_COLOR_SPECS[0];
}

export type PhysicalPackageId = 'TO-92' | 'TO-220' | 'DIP-8' | 'DIP-10-7SEG' | 'DIP-N' | 'XO-4' | 'DO-41' | 'AXIAL' | 'DISC' | 'RADIAL' | 'T-1-3/4';

export interface PhysicalPackageInfo {
  readonly id: PhysicalPackageId;
  readonly label: string;
  readonly pinOrder: readonly string[];
  readonly note: string;
}

export const PHYSICAL_PACKAGES: Record<'TO-92' | 'TO-220' | 'DIP-8' | 'XO-4', PhysicalPackageInfo> = {
  'TO-92': {
    id: 'TO-92',
    label: 'TO-92',
    pinOrder: ['E', 'B', 'C'],
    note: 'Flat face toward you: 1:E · 2:B · 3:C',
  },
  'TO-220': {
    id: 'TO-220',
    label: 'TO-220',
    pinOrder: ['G', 'D', 'S'],
    note: 'Tab up, front face: 1:G · 2:D · 3:S',
  },
  'DIP-8': {
    id: 'DIP-8',
    label: 'DIP-8',
    pinOrder: ['1', '2', '3', '4', '5', '6', '7', '8'],
    note: 'Pin 1 left of notch, counter-clockwise',
  },
  'XO-4': {
    id: 'XO-4',
    label: 'XO-4',
    pinOrder: ['OE', 'GND', 'OUT', 'VCC'],
    note: 'Pin 1 chamfered corner: 1:OE · 2:GND · 3:OUT · 4:VCC',
  },
};

export function getPhysicalPackageForComponent(
  defId: string,
  categoryId: string = '',
  pinCount: number = 0,
  physicalMeta?: CatalogPhysicalMeta | null
): PhysicalPackageInfo | null {
  if (isOscillatorModuleDefinitionId(defId, pinCount, physicalMeta)) {
    const order =
      Array.isArray(physicalMeta?.pinMap) && physicalMeta!.pinMap.length >= 4
        ? [...physicalMeta!.pinMap]
            .sort((a, b) => a.pin - b.pin)
            .slice(0, 4)
            .map((entry) => entry.label || String(entry.pin))
        : PHYSICAL_PACKAGES['XO-4'].pinOrder;
    return {
      id: 'XO-4',
      label: 'XO-4',
      pinOrder: order,
      note: `Pin 1 chamfered corner: ${order.map((p, i) => `${i + 1}:${p}`).join(' · ')}`,
    };
  }
  const pkgUpper = String(physicalMeta?.package || '').trim().toUpperCase();
  if (pkgUpper) {
    const sortedPinOrder =
      Array.isArray(physicalMeta?.pinMap) && physicalMeta!.pinMap.length > 0
        ? [...physicalMeta!.pinMap]
            .sort((a, b) => a.pin - b.pin)
            .map((entry) => entry.label || String(entry.pin))
        : undefined;
    if (pkgUpper === 'TO-92') {
      const order = sortedPinOrder && sortedPinOrder.length > 0 ? sortedPinOrder : PHYSICAL_PACKAGES['TO-92'].pinOrder;
      return {
        id: 'TO-92',
        label: 'TO-92',
        pinOrder: order,
        note: `Flat face toward you: ${order.map((p, i) => `${i + 1}:${p}`).join(' · ')}`,
      };
    }
    if (pkgUpper === 'TO-220') {
      const order = sortedPinOrder && sortedPinOrder.length > 0 ? sortedPinOrder : PHYSICAL_PACKAGES['TO-220'].pinOrder;
      return {
        id: 'TO-220',
        label: 'TO-220',
        pinOrder: order,
        note: `Tab up, front face: ${order.map((p, i) => `${i + 1}:${p}`).join(' · ')}`,
      };
    }
    if (pkgUpper === 'DIP-10-7SEG') {
      const order = sortedPinOrder && sortedPinOrder.length > 0 ? sortedPinOrder : Array.from({ length: 10 }, (_, i) => String(i + 1));
      return {
        id: 'DIP-10-7SEG',
        label: 'DIP-10-7SEG',
        pinOrder: order,
        note: '10-pin 7-segment display (1–5 bottom, 10–6 top)',
      };
    }
    const dipN = parseDipPackagePinCount(pkgUpper);
    if (dipN !== null) {
      return {
        id: dipN === 8 ? 'DIP-8' : 'DIP-N',
        label: `DIP-${dipN}`,
        pinOrder: sortedPinOrder && sortedPinOrder.length > 0 ? sortedPinOrder : Array.from({ length: dipN }, (_, i) => String(i + 1)),
        note: `Pin 1 left of notch, counter-clockwise (${dipN}-pin DIP)`,
      };
    }
  }

  const lower = (defId || '').toLowerCase();
  const cat = categoryId.toLowerCase();
  if (
    DIP_NON_IC_BOARD_RE.test(defId || '') ||
    cat === 'fpga' ||
    cat === 'fpgas' ||
    cat === 'mcu' ||
    cat === 'mcus'
  ) {
    return null;
  }
  if (lower.includes('mosfet') || lower.includes('jfet')) {
    return PHYSICAL_PACKAGES['TO-220'];
  }
  if (lower.includes('npn') || lower.includes('pnp') || lower.includes('bjt') || lower.includes('darlington') || lower.includes('transistor')) {
    return PHYSICAL_PACKAGES['TO-92'];
  }
  if (
    cat === 'sequential' ||
    cat === 'digital' ||
    cat === 'logic' ||
    cat === 'analog' ||
    cat === 'analogics' ||
    cat === 'mixedsignal' ||
    cat === 'mixed_signal' ||
    cat === 'custom' ||
    lower.startsWith('custom_ic') ||
    pinCount >= 4
  ) {
    if (pinCount === 8) return PHYSICAL_PACKAGES['DIP-8'];
    if (cat === 'logic') {
      return {
        id: 'DIP-N',
        label: 'DIP-14',
        pinOrder: Array.from({ length: 14 }, (_, i) => String(i + 1)),
        note: 'Pin 1 marked by dot & notch (14-pin TTL/CMOS)',
      };
    }
    const autoDipCount = Math.max(8, pinCount % 2 === 0 ? pinCount : pinCount + 1);
    return {
      id: autoDipCount === 8 ? 'DIP-8' : 'DIP-N',
      label: `DIP-${autoDipCount}`,
      pinOrder: Array.from({ length: autoDipCount }, (_, i) => String(i + 1)),
      note: 'Pin 1 marked by dot & notch',
    };
  }
  return null;
}

export type PhysicalKind =
  | 'resistor'
  | 'inductor'
  | 'capacitor'
  | 'led'
  | 'diode'
  | 'transistor_bjt'
  | 'transistor_fet'
  | 'oscillator'
  | 'ic'
  | 'source'
  | 'ground'
  | 'other';

export function classifyPhysicalKind(
  defId: string,
  categoryId: string = '',
  pinCount: number = 0,
  physicalMeta?: CatalogPhysicalMeta | null
): PhysicalKind {
  if (isOscillatorModuleDefinitionId(defId, pinCount, physicalMeta)) return 'oscillator';
  const pkgUpper = String(physicalMeta?.package || '').trim().toUpperCase();
  if (pkgUpper === 'TO-92') return 'transistor_bjt';
  if (pkgUpper === 'TO-220') return 'transistor_fet';
  if (pkgUpper === 'DIP-10-7SEG' || parseDipPackagePinCount(pkgUpper) !== null) return 'ic';

  const lower = (defId || '').toLowerCase();
  if (lower === 'wire_junction' || lower === 'port') return 'other';
  if (lower.includes('resistor') && !lower.includes('potentiometer')) return 'resistor';
  if (lower.includes('inductor')) return 'inductor';
  if (lower.includes('capacitor')) return 'capacitor';
  if (lower === 'led' || lower.includes('led_indicator') || (lower.includes('led') && pinCount <= 2)) return 'led';
  if (lower.includes('diode')) return 'diode';
  if (lower.includes('mosfet') || lower.includes('jfet')) return 'transistor_fet';
  if (lower.includes('npn') || lower.includes('pnp') || lower.includes('bjt') || lower.includes('darlington') || lower.includes('transistor')) {
    return 'transistor_bjt';
  }
  if (lower === 'ground' || lower === 'gnd') return 'ground';
  if (lower.includes('battery') || lower.includes('voltage') || lower.includes('current')) return 'source';
  const cat = categoryId.toLowerCase();
  if (
    cat === 'sequential' ||
    cat === 'digital' ||
    cat === 'logic' ||
    cat === 'analog' ||
    cat === 'analogics' ||
    cat === 'mixedsignal' ||
    cat === 'mixed_signal' ||
    cat === 'custom' ||
    lower.startsWith('custom_ic') ||
    Boolean(IC_PART_CATALOG[normalizeIcLookupKey(lower)]) ||
    pinCount >= 4
  ) {
    return 'ic';
  }
  return 'other';
}

// ============================================================================
// 5. Standard Real-World IC Part Numbers (74xx TTL/CMOS & LMxx Analog)
// ============================================================================

export interface IcPartVariant {
  readonly partNumber: string;
  readonly summary: string;
}

export interface IcPartCatalogEntry {
  readonly defaultPartNumber: string;
  readonly familyLabel: string;
  readonly packageLabel: string;
  readonly variants: readonly IcPartVariant[];
}

export interface ResolvedIcPartSpec {
  readonly partNumber: string;
  readonly defaultPartNumber: string;
  readonly familyLabel: string;
  readonly packageLabel: string;
  readonly summary: string;
  readonly variants: readonly IcPartVariant[];
}

export const IC_PART_CATALOG: Readonly<Record<string, IcPartCatalogEntry>> = {
  nand: {
    defaultPartNumber: '7400',
    familyLabel: 'Quad 2-Input NAND Gate',
    packageLabel: 'DIP-14',
    variants: [
      { partNumber: '7400', summary: 'Quad 2-Input NAND (Totem-Pole)' },
      { partNumber: '7401', summary: 'Quad 2-Input NAND (Open-Collector)' },
      { partNumber: '74LS00', summary: 'Low-Power Schottky NAND' },
      { partNumber: '74HC00', summary: 'High-Speed CMOS NAND' },
    ],
  },
  nor: {
    defaultPartNumber: '7402',
    familyLabel: 'Quad 2-Input NOR Gate',
    packageLabel: 'DIP-14',
    variants: [
      { partNumber: '7402', summary: 'Quad 2-Input NOR Gate' },
      { partNumber: '74LS02', summary: 'Low-Power Schottky NOR' },
      { partNumber: '74HC02', summary: 'High-Speed CMOS NOR' },
    ],
  },
  not: {
    defaultPartNumber: '7404',
    familyLabel: 'Hex Inverter',
    packageLabel: 'DIP-14',
    variants: [
      { partNumber: '7404', summary: 'Hex Inverter (Totem-Pole)' },
      { partNumber: '74LS04', summary: 'Low-Power Schottky Inverter' },
      { partNumber: '74HC04', summary: 'High-Speed CMOS Inverter' },
    ],
  },
  buffer: {
    defaultPartNumber: '7407',
    familyLabel: 'Hex Buffer / Driver',
    packageLabel: 'DIP-14',
    variants: [
      { partNumber: '7407', summary: 'Hex Buffer (Open-Collector)' },
      { partNumber: '74LS07', summary: 'Low-Power Schottky Buffer' },
      { partNumber: '74125', summary: 'Quad Tri-State Buffer' },
    ],
  },
  and: {
    defaultPartNumber: '7408',
    familyLabel: 'Quad 2-Input AND Gate',
    packageLabel: 'DIP-14',
    variants: [
      { partNumber: '7408', summary: 'Quad 2-Input AND Gate' },
      { partNumber: '7409', summary: 'Quad 2-Input AND (Open-Collector)' },
      { partNumber: '74LS08', summary: 'Low-Power Schottky AND' },
    ],
  },
  or: {
    defaultPartNumber: '7432',
    familyLabel: 'Quad 2-Input OR Gate',
    packageLabel: 'DIP-14',
    variants: [
      { partNumber: '7432', summary: 'Quad 2-Input OR Gate' },
      { partNumber: '74LS32', summary: 'Low-Power Schottky OR' },
      { partNumber: '74HC32', summary: 'High-Speed CMOS OR' },
    ],
  },
  xor: {
    defaultPartNumber: '7486',
    familyLabel: 'Quad 2-Input XOR Gate',
    packageLabel: 'DIP-14',
    variants: [
      { partNumber: '7486', summary: 'Quad 2-Input Exclusive-OR' },
      { partNumber: '74LS86', summary: 'Low-Power Schottky XOR' },
      { partNumber: '74HC86', summary: 'High-Speed CMOS XOR' },
    ],
  },
  xnor: {
    defaultPartNumber: '74266',
    familyLabel: 'Quad 2-Input XNOR Gate',
    packageLabel: 'DIP-14',
    variants: [
      { partNumber: '74266', summary: 'Quad 2-Input XNOR (Open-Collector)' },
      { partNumber: '74LS266', summary: 'Low-Power Schottky XNOR' },
      { partNumber: 'CD4077', summary: 'CMOS Quad XNOR Gate' },
    ],
  },
  tri_state_buffer: {
    defaultPartNumber: '74125',
    familyLabel: 'Quad Tri-State Buffer',
    packageLabel: 'DIP-14',
    variants: [
      { partNumber: '74125', summary: 'Quad Bus Buffer (Active-Low OE)' },
      { partNumber: '74126', summary: 'Quad Bus Buffer (Active-High OE)' },
      { partNumber: '74HC125', summary: 'High-Speed CMOS Tri-State' },
    ],
  },
  timer_555: {
    defaultPartNumber: 'NE555',
    familyLabel: 'Precision Timer',
    packageLabel: 'DIP-8',
    variants: [
      { partNumber: 'NE555', summary: 'Standard Bipolar 555 Timer (DIP-8)' },
      { partNumber: 'LM555', summary: 'National Precision Timer (DIP-8)' },
      { partNumber: 'TLC555', summary: 'CMOS Low-Power 555 Timer (DIP-8)' },
    ],
  },
  bcd_counter: {
    defaultPartNumber: '74HC160',
    familyLabel: 'Synchronous 4-Bit BCD Counter',
    packageLabel: 'DIP-16',
    variants: [
      { partNumber: '74HC160', summary: 'Synchronous BCD Decade Counter (Async Reset)' },
      { partNumber: '74LS160', summary: 'Low-Power Schottky BCD Counter' },
      { partNumber: '74HC162', summary: 'Synchronous BCD Counter (Sync Reset)' },
    ],
  },
  binary_counter: {
    defaultPartNumber: '74HC161',
    familyLabel: 'Synchronous 4-Bit Binary Counter',
    packageLabel: 'DIP-16',
    variants: [
      { partNumber: '74HC161', summary: 'Synchronous 4-Bit Binary Counter' },
      { partNumber: '74LS161', summary: 'Low-Power Schottky Binary Counter' },
      { partNumber: '74HC163', summary: 'Synchronous Binary Counter (Sync Reset)' },
    ],
  },
  universal_shift_register: {
    defaultPartNumber: '74HC194',
    familyLabel: '4-Bit Bidirectional Universal Shift Register',
    packageLabel: 'DIP-16',
    variants: [
      { partNumber: '74HC194', summary: '4-Bit Universal Shift Register' },
      { partNumber: '74LS194', summary: 'Low-Power Schottky Shift Register' },
    ],
  },
  register_4bit: {
    defaultPartNumber: '74HC173',
    familyLabel: '4-Bit D-Type Register',
    packageLabel: 'DIP-16',
    variants: [
      { partNumber: '74HC173', summary: 'Quad D-Type Tri-State Register' },
      { partNumber: '74LS173', summary: 'Low-Power Schottky 4-Bit Register' },
    ],
  },
  register_8bit: {
    defaultPartNumber: '74HC273',
    familyLabel: 'Octal D-Type Flip-Flop / Register',
    packageLabel: 'DIP-20',
    variants: [
      { partNumber: '74HC273', summary: 'Octal D-Type Flip-Flop with Clear' },
      { partNumber: '74HC374', summary: 'Octal D-Type Tri-State Register' },
      { partNumber: '74LS273', summary: 'Low-Power Schottky Octal Register' },
    ],
  },
  shift_register: {
    defaultPartNumber: '74HC164',
    familyLabel: '8-Bit Serial-In Parallel-Out Shift Register',
    packageLabel: 'DIP-14',
    variants: [
      { partNumber: '74HC164', summary: '8-Bit SIPO Shift Register (DIP-14)' },
      { partNumber: '74HC595', summary: '8-Bit Shift Register w/ Output Latch (DIP-16)' },
    ],
  },
  opamp: {
    defaultPartNumber: 'LM741',
    familyLabel: 'General Purpose Op-Amp',
    packageLabel: 'DIP-8',
    variants: [
      { partNumber: 'LM741', summary: 'Single Op-Amp (DIP-8)' },
      { partNumber: 'LM358', summary: 'Dual Op-Amp (DIP-8)' },
    ],
  },
  d_flip_flop: {
    defaultPartNumber: '74HC74',
    familyLabel: 'Dual D-Type Positive-Edge Flip-Flop',
    packageLabel: 'DIP-14',
    variants: [
      { partNumber: '74HC74', summary: 'Dual D Flip-Flop w/ Set & Reset' },
      { partNumber: '74LS74', summary: 'Low-Power Schottky Dual D Flip-Flop' },
    ],
  },
};

function normalizeIcLookupKey(defId: string): string {
  const clean = (defId || '').toLowerCase().trim();
  if (IC_PART_CATALOG[clean]) return clean;
  if (clean === 'inverter') return 'not';
  if (clean === '555' || clean === 'ne555' || clean === 'lm555' || clean.includes('timer_555') || clean.includes('555_timer')) {
    return 'timer_555';
  }
  if (clean.includes('bcd_counter') || clean.includes('74160') || clean.includes('74hc160')) {
    return 'bcd_counter';
  }
  if (clean.includes('binary_counter') || clean.includes('74161') || clean.includes('74hc161')) {
    return 'binary_counter';
  }
  if (clean.includes('universal_shift') || clean.includes('74194') || clean.includes('74hc194')) {
    return 'universal_shift_register';
  }
  if (clean.includes('register_4bit') || clean.includes('4bit_register') || clean.includes('74173') || clean.includes('74hc173')) {
    return 'register_4bit';
  }
  if (clean.includes('register_8bit') || clean.includes('8bit_register') || clean.includes('74273') || clean.includes('74hc273') || clean.includes('74374') || clean.includes('74hc374')) {
    return 'register_8bit';
  }
  if (clean === 'shift_register' || clean.includes('shift_register_8') || clean.includes('74164') || clean.includes('74hc164') || clean.includes('74595') || clean.includes('74hc595')) {
    return 'shift_register';
  }
  if (clean === 'op_amp' || clean === 'opamp' || clean === 'lm741' || clean === 'ua741') {
    return 'opamp';
  }
  if (clean === 'ms_d_flip_flop' || clean === 'd_flip_flop' || clean === '7474' || clean === '74hc74') {
    return 'd_flip_flop';
  }
  const stripped = clean.replace(/_(gate|ic)$/i, '');
  if (IC_PART_CATALOG[stripped]) return stripped;
  return clean;
}

export function resolveIcPartSpec(
  defId: string,
  properties?: Record<string, any> | null
): ResolvedIcPartSpec | null {
  const key = normalizeIcLookupKey(defId);
  const entry = IC_PART_CATALOG[key];
  const rawOverride = String(properties?.icPartNumber ?? '').trim();
  if (!entry) {
    if (!rawOverride) return null;
    return {
      partNumber: rawOverride,
      defaultPartNumber: rawOverride,
      familyLabel: 'Integrated Circuit',
      packageLabel: 'DIP',
      summary: rawOverride,
      variants: [],
    };
  }
  const partNumber = rawOverride || entry.defaultPartNumber;
  const matchedVariant = entry.variants.find(
    (v) => v.partNumber.toLowerCase() === partNumber.toLowerCase()
  );
  const inferredPackageLabel =
    partNumber.toUpperCase().includes('595')
      ? 'DIP-16'
      : partNumber.toUpperCase().includes('164')
        ? 'DIP-14'
        : entry.packageLabel;
  return {
    partNumber,
    defaultPartNumber: entry.defaultPartNumber,
    familyLabel: entry.familyLabel,
    packageLabel: inferredPackageLabel,
    summary: matchedVariant?.summary || entry.variants[0]?.summary || entry.familyLabel,
    variants: entry.variants,
  };
}

export type SingleLogicGateKey =
  | 'and'
  | 'nand'
  | 'or'
  | 'nor'
  | 'xor'
  | 'xnor'
  | 'not'
  | 'buffer'
  | 'tri_state_buffer';

export interface LogicGateDipUnit {
  readonly letter: string;
  readonly unitNumber: number;
  readonly pins: Readonly<Record<string, number>>;
}

export interface ResolvedLogicGateUnitSpec {
  readonly gateKey: SingleLogicGateKey;
  readonly partNumber: string;
  readonly unitNumber: number;
  readonly unitCount: number;
  readonly unitLetter: string;
  readonly pinMap: Readonly<Record<string, number>>;
  readonly units: readonly LogicGateDipUnit[];
  readonly activeUnit: LogicGateDipUnit;
  readonly vccPin: number;
  readonly gndPin: number;
  readonly packagePinCount: number;
}

const QUAD_2IN_STANDARD_UNITS: readonly LogicGateDipUnit[] = [
  { letter: 'A', unitNumber: 1, pins: { A: 1, B: 2, Y: 3 } },
  { letter: 'B', unitNumber: 2, pins: { A: 4, B: 5, Y: 6 } },
  { letter: 'C', unitNumber: 3, pins: { A: 9, B: 10, Y: 8 } },
  { letter: 'D', unitNumber: 4, pins: { A: 12, B: 13, Y: 11 } },
];

const QUAD_2IN_NOR_UNITS: readonly LogicGateDipUnit[] = [
  { letter: 'A', unitNumber: 1, pins: { Y: 1, A: 2, B: 3 } },
  { letter: 'B', unitNumber: 2, pins: { Y: 4, A: 5, B: 6 } },
  { letter: 'C', unitNumber: 3, pins: { Y: 10, A: 8, B: 9 } },
  { letter: 'D', unitNumber: 4, pins: { Y: 13, A: 11, B: 12 } },
];

const QUAD_2IN_XNOR_UNITS: readonly LogicGateDipUnit[] = [
  { letter: 'A', unitNumber: 1, pins: { A: 1, B: 2, Y: 3 } },
  { letter: 'B', unitNumber: 2, pins: { A: 5, B: 6, Y: 4 } },
  { letter: 'C', unitNumber: 3, pins: { A: 8, B: 9, Y: 10 } },
  { letter: 'D', unitNumber: 4, pins: { A: 12, B: 13, Y: 11 } },
];

const HEX_1IN_UNITS: readonly LogicGateDipUnit[] = [
  { letter: 'A', unitNumber: 1, pins: { A: 1, Y: 2 } },
  { letter: 'B', unitNumber: 2, pins: { A: 3, Y: 4 } },
  { letter: 'C', unitNumber: 3, pins: { A: 5, Y: 6 } },
  { letter: 'D', unitNumber: 4, pins: { A: 9, Y: 8 } },
  { letter: 'E', unitNumber: 5, pins: { A: 11, Y: 10 } },
  { letter: 'F', unitNumber: 6, pins: { A: 13, Y: 12 } },
];

const QUAD_TRISTATE_UNITS: readonly LogicGateDipUnit[] = [
  { letter: 'A', unitNumber: 1, pins: { OE: 1, A: 2, Y: 3 } },
  { letter: 'B', unitNumber: 2, pins: { OE: 4, A: 5, Y: 6 } },
  { letter: 'C', unitNumber: 3, pins: { OE: 10, A: 9, Y: 8 } },
  { letter: 'D', unitNumber: 4, pins: { OE: 13, A: 12, Y: 11 } },
];

const SINGLE_GATE_KEY_SET: ReadonlySet<string> = new Set([
  'and',
  'nand',
  'or',
  'nor',
  'xor',
  'xnor',
  'not',
  'buffer',
  'tri_state_buffer',
]);

export function normalizeSingleLogicGateKey(defId: string): SingleLogicGateKey | null {
  const raw = String(defId || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  const normalized = raw.replace(/_gate$/, '');
  if (normalized === 'tri_state' || normalized === 'tristate' || normalized === 'tristate_buffer' || normalized === 'tri_state_buffer') {
    return 'tri_state_buffer' as SingleLogicGateKey;
  }
  if (normalized === 'buffer' || normalized === 'buffer_gate' || normalized === 'buf') {
    return 'buffer' as SingleLogicGateKey;
  }
  const key = normalizeIcLookupKey(defId);
  return SINGLE_GATE_KEY_SET.has(key) ? (key as SingleLogicGateKey) : null;
}

export function resolveLogicGateUnitSpec(
  defId: string,
  properties?: Record<string, any> | null
): ResolvedLogicGateUnitSpec | null {
  const gateKey = normalizeSingleLogicGateKey(defId);
  if (!gateKey) return null;
  const icSpec = resolveIcPartSpec(defId, properties);
  const partNumber = icSpec?.partNumber || '7408';
  const upperPart = partNumber.toUpperCase();

  let units: readonly LogicGateDipUnit[];
  if (gateKey === 'not') {
    units = HEX_1IN_UNITS;
  } else if (gateKey === 'buffer') {
    units =
      upperPart.includes('125') || upperPart.includes('126')
        ? QUAD_TRISTATE_UNITS
        : HEX_1IN_UNITS;
  } else if (gateKey === 'tri_state_buffer') {
    units = QUAD_TRISTATE_UNITS;
  } else if (gateKey === 'nor') {
    units = QUAD_2IN_NOR_UNITS;
  } else if (gateKey === 'xnor') {
    units = QUAD_2IN_XNOR_UNITS;
  } else {
    units = QUAD_2IN_STANDARD_UNITS;
  }

  const rawUnit = String(properties?.icGateUnit ?? 'A').trim().toUpperCase();
  const activeUnit = units.find((u) => u.letter === rawUnit) ?? units[0];

  return {
    gateKey,
    partNumber,
    unitNumber: activeUnit.unitNumber,
    unitCount: units.length,
    unitLetter: activeUnit.letter,
    pinMap: activeUnit.pins,
    units,
    activeUnit,
    vccPin: 14,
    gndPin: 7,
    packagePinCount: 14,
  };
}

export function resolveGateDipPinNumber(
  unitSpec: ResolvedLogicGateUnitSpec,
  pinName: string,
  pinIndex: number = 0
): number | null {
  const clean = String(pinName || '').trim().toUpperCase();
  if (clean && unitSpec.pinMap[clean] !== undefined) {
    return unitSpec.pinMap[clean];
  }
  if (clean === 'IN1' || clean === 'I0' || clean === 'IN') return unitSpec.pinMap.A ?? null;
  if (clean === 'IN2' || clean === 'I1') return unitSpec.pinMap.B ?? null;
  if (clean === 'EN' || clean === 'ENABLE') return unitSpec.pinMap.OE ?? null;
  if (clean === 'OUT' || clean === 'Q') return unitSpec.pinMap.Y ?? null;
  const values = Object.values(unitSpec.pinMap);
  return values[pinIndex] ?? null;
}

// ============================================================================
// 6. True Dual-Inline Package (DIP-8 / DIP-14 / DIP-16 / DIP-20+) Pinouts & Geometry
// ============================================================================

export const STANDARD_DIP_PIN_COUNTS: readonly number[] = [8, 14, 16, 20, 24, 28, 32, 40];

export interface DipPinTemplateSlot {
  /** Primary signal label (e.g. 'TRIG', 'VCC', 'GND', 'CLR_n') */
  readonly signal: string;
  /** Alternative schematic pin names that map to this physical DIP pin */
  readonly aliases?: readonly string[];
  /** Keep fixed label (e.g. VCC/GND/NE555 signals) even when omitted from schematic symbol; otherwise show NC */
  readonly preserveLabelIfUnmapped?: boolean;
}

export interface OfficialDipPinoutSpec {
  readonly partNumber: string;
  readonly dipPinCount: number;
  /** Ordered 1 .. N counter-clockwise (1..N/2 down left edge; N/2+1..N up right edge) */
  readonly pins: readonly DipPinTemplateSlot[];
}

export interface PhysicalDipSlot {
  readonly pinNumber: number;
  readonly side: 'left' | 'right';
  readonly signalLabel: string;
  /** Matched interactive schematic pin name (null when leg is NC / non-interactive) */
  readonly matchedPinName: string | null;
  readonly interactive: boolean;
  readonly isClock: boolean;
  readonly role?: CanonicalPinVisualRole;
  readonly leadStart: { x: number; y: number };
  readonly leadEnd: { x: number; y: number };
}

export interface PhysicalDipLayout {
  readonly dipPinCount: number;
  readonly packageCode: string;
  readonly silkscreenCode: string;
  readonly leftEdge: number;
  readonly rightEdge: number;
  readonly topEdge: number;
  readonly bottomEdge: number;
  readonly width: number;
  readonly height: number;
  readonly centerX: number;
  readonly centerY: number;
  readonly viewBoxMinX: number;
  readonly viewBoxMinY: number;
  readonly viewBoxWidth: number;
  readonly viewBoxHeight: number;
  readonly slots: readonly PhysicalDipSlot[];
  readonly pinPositionsByName: Readonly<Record<string, { x: number; y: number }>>;
}

const OFFICIAL_DIP_SPECS: Readonly<Record<string, OfficialDipPinoutSpec>> = {
  ne555: {
    partNumber: 'NE555',
    dipPinCount: 8,
    pins: [
      { signal: 'GND', aliases: ['VSS', '0V'], preserveLabelIfUnmapped: true },
      { signal: 'TRIG', aliases: ['TR', 'TRIG_N', 'TRIGGER'], preserveLabelIfUnmapped: true },
      { signal: 'OUT', aliases: ['Q', 'VOUT'], preserveLabelIfUnmapped: true },
      { signal: 'RST_n', aliases: ['RST', 'RESET', 'RESET_N', 'MR_N', '~RST'], preserveLabelIfUnmapped: true },
      { signal: 'CV', aliases: ['CONT', 'CTRL', 'CONTROL', 'VCTRL'], preserveLabelIfUnmapped: true },
      { signal: 'THRS', aliases: ['THR', 'TH', 'THRESH', 'THRESHOLD'], preserveLabelIfUnmapped: true },
      { signal: 'DISCH', aliases: ['DIS', 'DC', 'DISCHARGE'], preserveLabelIfUnmapped: true },
      { signal: 'VCC', aliases: ['VDD', 'V+', '+V', 'VS'], preserveLabelIfUnmapped: true },
    ],
  },
  '74hc160': {
    partNumber: '74HC160',
    dipPinCount: 16,
    pins: [
      { signal: 'CLR_n', aliases: ['CLR', 'MR_N', 'MR', 'RST_N', 'RST', '~CLR'] },
      { signal: 'CLK', aliases: ['CP', 'CLOCK', 'CK'] },
      { signal: 'D0', aliases: ['P0', 'A', 'IN0'] },
      { signal: 'D1', aliases: ['P1', 'B', 'IN1'] },
      { signal: 'D2', aliases: ['P2', 'C', 'IN2'] },
      { signal: 'D3', aliases: ['P3', 'D', 'IN3'] },
      { signal: 'EN', aliases: ['ENP', 'CE', 'ENABLE'] },
      { signal: 'GND', aliases: ['VSS'], preserveLabelIfUnmapped: true },
      { signal: 'LOAD_n', aliases: ['LOAD', 'PE_N', 'LD_N', 'PE'] },
      { signal: 'ENT', aliases: ['CEP', 'TE'] },
      { signal: 'Q3', aliases: ['QD', 'OUT3'] },
      { signal: 'Q2', aliases: ['QC', 'OUT2'] },
      { signal: 'Q1', aliases: ['QB', 'OUT1'] },
      { signal: 'Q0', aliases: ['QA', 'OUT0'] },
      { signal: 'RCO', aliases: ['TC', 'CO', 'CARRY', 'CY'] },
      { signal: 'VCC', aliases: ['VDD', 'V+'], preserveLabelIfUnmapped: true },
    ],
  },
  '74hc161': {
    partNumber: '74HC161',
    dipPinCount: 16,
    pins: [
      { signal: 'CLR_n', aliases: ['CLR', 'MR_N', 'MR', 'RST_N', 'RST', '~CLR'] },
      { signal: 'CLK', aliases: ['CP', 'CLOCK', 'CK'] },
      { signal: 'D0', aliases: ['P0', 'A', 'IN0'] },
      { signal: 'D1', aliases: ['P1', 'B', 'IN1'] },
      { signal: 'D2', aliases: ['P2', 'C', 'IN2'] },
      { signal: 'D3', aliases: ['P3', 'D', 'IN3'] },
      { signal: 'EN', aliases: ['ENP', 'CE', 'ENABLE'] },
      { signal: 'GND', aliases: ['VSS'], preserveLabelIfUnmapped: true },
      { signal: 'LOAD_n', aliases: ['LOAD', 'PE_N', 'LD_N', 'PE'] },
      { signal: 'ENT', aliases: ['CEP', 'TE'] },
      { signal: 'Q3', aliases: ['QD', 'OUT3'] },
      { signal: 'Q2', aliases: ['QC', 'OUT2'] },
      { signal: 'Q1', aliases: ['QB', 'OUT1'] },
      { signal: 'Q0', aliases: ['QA', 'OUT0'] },
      { signal: 'RCO', aliases: ['TC', 'CO', 'CARRY', 'CY'] },
      { signal: 'VCC', aliases: ['VDD', 'V+'], preserveLabelIfUnmapped: true },
    ],
  },
  '74hc194': {
    partNumber: '74HC194',
    dipPinCount: 16,
    pins: [
      { signal: 'CLR_n', aliases: ['CLR', 'MR_N', 'RST_N', 'RST', '~CLR'] },
      { signal: 'SR', aliases: ['SRI', 'DSR', 'SHIFT_R', 'SIN_R', 'SER_R'] },
      { signal: 'D0', aliases: ['A', 'P0', 'IN0'] },
      { signal: 'D1', aliases: ['B', 'P1', 'IN1'] },
      { signal: 'D2', aliases: ['C', 'P2', 'IN2'] },
      { signal: 'D3', aliases: ['D', 'P3', 'IN3'] },
      { signal: 'SL', aliases: ['SLI', 'DSL', 'SHIFT_L', 'SIN_L', 'SER_L'] },
      { signal: 'GND', aliases: ['VSS'], preserveLabelIfUnmapped: true },
      { signal: 'S0', aliases: ['M0', 'SEL0'] },
      { signal: 'S1', aliases: ['M1', 'SEL1'] },
      { signal: 'CLK', aliases: ['CP', 'CLOCK', 'CK'] },
      { signal: 'Q3', aliases: ['QD', 'OUT3'] },
      { signal: 'Q2', aliases: ['QC', 'OUT2'] },
      { signal: 'Q1', aliases: ['QB', 'OUT1'] },
      { signal: 'Q0', aliases: ['QA', 'OUT0'] },
      { signal: 'VCC', aliases: ['VDD', 'V+'], preserveLabelIfUnmapped: true },
    ],
  },
  '74hc173': {
    partNumber: '74HC173',
    dipPinCount: 16,
    pins: [
      { signal: 'OE1_n', aliases: ['OE1', 'OE_N', 'OE', 'M'] },
      { signal: 'OE2_n', aliases: ['OE2', 'N'] },
      { signal: 'Q0', aliases: ['Q1_OUT', 'OUT0'] },
      { signal: 'Q1', aliases: ['OUT1'] },
      { signal: 'Q2', aliases: ['OUT2'] },
      { signal: 'Q3', aliases: ['OUT3'] },
      { signal: 'CLK', aliases: ['CP', 'CLOCK', 'CK'] },
      { signal: 'GND', aliases: ['VSS'], preserveLabelIfUnmapped: true },
      { signal: 'EN1_n', aliases: ['DE1_N', 'EN_N', 'EN', 'LOAD', 'IE1_N', 'G1_N'] },
      { signal: 'EN2_n', aliases: ['DE2_N', 'IE2_N', 'G2_N'] },
      { signal: 'D3', aliases: ['IN3', 'I3'] },
      { signal: 'D2', aliases: ['IN2', 'I2'] },
      { signal: 'D1', aliases: ['IN1', 'I1'] },
      { signal: 'D0', aliases: ['IN0', 'I0'] },
      { signal: 'CLR', aliases: ['CLR_N', 'MR', 'RST', 'RST_N', 'RESET'] },
      { signal: 'VCC', aliases: ['VDD', 'V+'], preserveLabelIfUnmapped: true },
    ],
  },
  '74hc273': {
    partNumber: '74HC273',
    dipPinCount: 20,
    pins: [
      { signal: 'CLR_n', aliases: ['CLR', 'MR_N', 'RST_N', 'RST', '~CLR'] },
      { signal: 'Q0', aliases: ['OUT0'] },
      { signal: 'D0', aliases: ['IN0', 'I0'] },
      { signal: 'D1', aliases: ['IN1', 'I1'] },
      { signal: 'Q1', aliases: ['OUT1'] },
      { signal: 'Q2', aliases: ['OUT2'] },
      { signal: 'D2', aliases: ['IN2', 'I2'] },
      { signal: 'D3', aliases: ['IN3', 'I3'] },
      { signal: 'Q3', aliases: ['OUT3'] },
      { signal: 'GND', aliases: ['VSS'], preserveLabelIfUnmapped: true },
      { signal: 'CLK', aliases: ['CP', 'CLOCK', 'CK'] },
      { signal: 'Q4', aliases: ['OUT4'] },
      { signal: 'D4', aliases: ['IN4', 'I4'] },
      { signal: 'D5', aliases: ['IN5', 'I5'] },
      { signal: 'Q5', aliases: ['OUT5'] },
      { signal: 'Q6', aliases: ['OUT6'] },
      { signal: 'D6', aliases: ['IN6', 'I6'] },
      { signal: 'D7', aliases: ['IN7', 'I7'] },
      { signal: 'Q7', aliases: ['OUT7'] },
      { signal: 'VCC', aliases: ['VDD', 'V+'], preserveLabelIfUnmapped: true },
    ],
  },
  '74hc374': {
    partNumber: '74HC374',
    dipPinCount: 20,
    pins: [
      { signal: 'OE_n', aliases: ['OE', 'OC_N', 'EN', 'ENABLE', '~OE'] },
      { signal: 'Q0', aliases: ['OUT0'] },
      { signal: 'D0', aliases: ['IN0', 'I0'] },
      { signal: 'D1', aliases: ['IN1', 'I1'] },
      { signal: 'Q1', aliases: ['OUT1'] },
      { signal: 'Q2', aliases: ['OUT2'] },
      { signal: 'D2', aliases: ['IN2', 'I2'] },
      { signal: 'D3', aliases: ['IN3', 'I3'] },
      { signal: 'Q3', aliases: ['OUT3'] },
      { signal: 'GND', aliases: ['VSS'], preserveLabelIfUnmapped: true },
      { signal: 'CLK', aliases: ['CP', 'CLOCK', 'CK'] },
      { signal: 'Q4', aliases: ['OUT4'] },
      { signal: 'D4', aliases: ['IN4', 'I4'] },
      { signal: 'D5', aliases: ['IN5', 'I5'] },
      { signal: 'Q5', aliases: ['OUT5'] },
      { signal: 'Q6', aliases: ['OUT6'] },
      { signal: 'D6', aliases: ['IN6', 'I6'] },
      { signal: 'D7', aliases: ['IN7', 'I7'] },
      { signal: 'Q7', aliases: ['OUT7'] },
      { signal: 'VCC', aliases: ['VDD', 'V+'], preserveLabelIfUnmapped: true },
    ],
  },
  '74hc164': {
    partNumber: '74HC164',
    dipPinCount: 14,
    pins: [
      { signal: 'SI', aliases: ['DSA', 'A', 'DIN', 'SER', 'DATA', 'IN', 'D'] },
      { signal: 'DSB', aliases: ['B'] },
      { signal: 'Q0', aliases: ['QA', 'OUT0'] },
      { signal: 'Q1', aliases: ['QB', 'OUT1'] },
      { signal: 'Q2', aliases: ['QC', 'OUT2'] },
      { signal: 'Q3', aliases: ['QD', 'OUT3'] },
      { signal: 'GND', aliases: ['VSS'], preserveLabelIfUnmapped: true },
      { signal: 'CLK', aliases: ['CP', 'CLOCK', 'CK'] },
      { signal: 'CLR_n', aliases: ['CLR', 'MR_N', 'RST_N', 'RST', '~CLR'] },
      { signal: 'Q4', aliases: ['QE', 'OUT4'] },
      { signal: 'Q5', aliases: ['QF', 'OUT5'] },
      { signal: 'Q6', aliases: ['QG', 'OUT6'] },
      { signal: 'Q7', aliases: ['QH', 'OUT7', 'SOUT'] },
      { signal: 'VCC', aliases: ['VDD', 'V+'], preserveLabelIfUnmapped: true },
    ],
  },
  '74hc595': {
    partNumber: '74HC595',
    dipPinCount: 16,
    pins: [
      { signal: 'Q1', aliases: ['QB', 'OUT1'] },
      { signal: 'Q2', aliases: ['QC', 'OUT2'] },
      { signal: 'Q3', aliases: ['QD', 'OUT3'] },
      { signal: 'Q4', aliases: ['QE', 'OUT4'] },
      { signal: 'Q5', aliases: ['QF', 'OUT5'] },
      { signal: 'Q6', aliases: ['QG', 'OUT6'] },
      { signal: 'Q7', aliases: ['QH', 'OUT7'] },
      { signal: 'GND', aliases: ['VSS'], preserveLabelIfUnmapped: true },
      { signal: 'Q7S', aliases: ['Q7_PRIME', 'QH_PRIME', 'SOUT'] },
      { signal: 'CLR_n', aliases: ['SRCLR_N', 'MR_N', 'RST_N', 'CLR', '~CLR'] },
      { signal: 'CLK', aliases: ['SRCLK', 'SHCP', 'CP', 'CLOCK'] },
      { signal: 'LATCH', aliases: ['RCLK', 'STCP', 'LE'] },
      { signal: 'OE_n', aliases: ['OE', '~OE'] },
      { signal: 'SER', aliases: ['DS', 'SI', 'DIN', 'DATA', 'D'] },
      { signal: 'Q0', aliases: ['QA', 'OUT0'] },
      { signal: 'VCC', aliases: ['VDD', 'V+'], preserveLabelIfUnmapped: true },
    ],
  },
  lm741: {
    partNumber: 'LM741',
    dipPinCount: 8,
    pins: [
      { signal: 'OS1', aliases: ['OFF1', 'NULL1', 'OFFSET1'], preserveLabelIfUnmapped: true },
      { signal: 'IN-', aliases: ['-', 'INV', 'IN_N', 'INN', 'V-IN'] },
      { signal: 'IN+', aliases: ['+', 'NONINV', 'IN_P', 'INP', 'V+IN'] },
      { signal: 'V-', aliases: ['VEE', 'VSS', 'GND'], preserveLabelIfUnmapped: true },
      { signal: 'OS2', aliases: ['OFF2', 'NULL2', 'OFFSET2'], preserveLabelIfUnmapped: true },
      { signal: 'OUT', aliases: ['VOUT', 'VO'] },
      { signal: 'V+', aliases: ['VCC', 'VDD'], preserveLabelIfUnmapped: true },
      { signal: 'NC' },
    ],
  },
  lm358: {
    partNumber: 'LM358',
    dipPinCount: 8,
    pins: [
      { signal: 'OUT1', aliases: ['OUT', 'VOUT1'] },
      { signal: 'IN1-', aliases: ['IN-', '-', 'INN'] },
      { signal: 'IN1+', aliases: ['IN+', '+', 'INP'] },
      { signal: 'GND', aliases: ['V-', 'VEE', 'VSS'], preserveLabelIfUnmapped: true },
      { signal: 'IN2+', aliases: ['+2'] },
      { signal: 'IN2-', aliases: ['-2'] },
      { signal: 'OUT2', aliases: ['VOUT2'] },
      { signal: 'VCC', aliases: ['V+', 'VDD'], preserveLabelIfUnmapped: true },
    ],
  },
  '74hc74': {
    partNumber: '74HC74',
    dipPinCount: 14,
    pins: [
      { signal: 'CLR_n', aliases: ['CLR', 'CLR1_N', 'RST_N', 'RST', '~CLR'] },
      { signal: 'D', aliases: ['D1', 'DATA'] },
      { signal: 'CLK', aliases: ['CLK1', 'CP', 'C'] },
      { signal: 'PRE_n', aliases: ['PRE', 'SET_N', 'SET', 'PRE1_N', 'S_N'] },
      { signal: 'Q', aliases: ['Q1', 'OUT'] },
      { signal: 'Q_n', aliases: ['QN', 'Q1_N', 'Q_BAR', '~Q', '!Q'] },
      { signal: 'GND', aliases: ['VSS'], preserveLabelIfUnmapped: true },
      { signal: 'Q2_n' },
      { signal: 'Q2' },
      { signal: 'PRE2_n' },
      { signal: 'CLK2' },
      { signal: 'D2' },
      { signal: 'CLR2_n' },
      { signal: 'VCC', aliases: ['VDD', 'V+'], preserveLabelIfUnmapped: true },
    ],
  },
  '74hc08': {
    partNumber: 'SN74HC08',
    dipPinCount: 14,
    pins: [
      { signal: '1A', preserveLabelIfUnmapped: true },
      { signal: '1B', preserveLabelIfUnmapped: true },
      { signal: '1Y', preserveLabelIfUnmapped: true },
      { signal: '2A', preserveLabelIfUnmapped: true },
      { signal: '2B', preserveLabelIfUnmapped: true },
      { signal: '2Y', preserveLabelIfUnmapped: true },
      { signal: 'GND', aliases: ['VSS'], preserveLabelIfUnmapped: true },
      { signal: '3Y', preserveLabelIfUnmapped: true },
      { signal: '3A', preserveLabelIfUnmapped: true },
      { signal: '3B', preserveLabelIfUnmapped: true },
      { signal: '4Y', preserveLabelIfUnmapped: true },
      { signal: '4A', preserveLabelIfUnmapped: true },
      { signal: '4B', preserveLabelIfUnmapped: true },
      { signal: 'VCC', aliases: ['VDD', 'V+'], preserveLabelIfUnmapped: true },
    ],
  },
  '74hc00': {
    partNumber: 'SN74HC00',
    dipPinCount: 14,
    pins: [
      { signal: '1A', preserveLabelIfUnmapped: true },
      { signal: '1B', preserveLabelIfUnmapped: true },
      { signal: '1Y', preserveLabelIfUnmapped: true },
      { signal: '2A', preserveLabelIfUnmapped: true },
      { signal: '2B', preserveLabelIfUnmapped: true },
      { signal: '2Y', preserveLabelIfUnmapped: true },
      { signal: 'GND', aliases: ['VSS'], preserveLabelIfUnmapped: true },
      { signal: '3Y', preserveLabelIfUnmapped: true },
      { signal: '3A', preserveLabelIfUnmapped: true },
      { signal: '3B', preserveLabelIfUnmapped: true },
      { signal: '4Y', preserveLabelIfUnmapped: true },
      { signal: '4A', preserveLabelIfUnmapped: true },
      { signal: '4B', preserveLabelIfUnmapped: true },
      { signal: 'VCC', aliases: ['VDD', 'V+'], preserveLabelIfUnmapped: true },
    ],
  },
  '74hc32': {
    partNumber: 'SN74HC32',
    dipPinCount: 14,
    pins: [
      { signal: '1A', preserveLabelIfUnmapped: true },
      { signal: '1B', preserveLabelIfUnmapped: true },
      { signal: '1Y', preserveLabelIfUnmapped: true },
      { signal: '2A', preserveLabelIfUnmapped: true },
      { signal: '2B', preserveLabelIfUnmapped: true },
      { signal: '2Y', preserveLabelIfUnmapped: true },
      { signal: 'GND', aliases: ['VSS'], preserveLabelIfUnmapped: true },
      { signal: '3Y', preserveLabelIfUnmapped: true },
      { signal: '3A', preserveLabelIfUnmapped: true },
      { signal: '3B', preserveLabelIfUnmapped: true },
      { signal: '4Y', preserveLabelIfUnmapped: true },
      { signal: '4A', preserveLabelIfUnmapped: true },
      { signal: '4B', preserveLabelIfUnmapped: true },
      { signal: 'VCC', aliases: ['VDD', 'V+'], preserveLabelIfUnmapped: true },
    ],
  },
  '74hc86': {
    partNumber: 'SN74HC86',
    dipPinCount: 14,
    pins: [
      { signal: '1A', preserveLabelIfUnmapped: true },
      { signal: '1B', preserveLabelIfUnmapped: true },
      { signal: '1Y', preserveLabelIfUnmapped: true },
      { signal: '2A', preserveLabelIfUnmapped: true },
      { signal: '2B', preserveLabelIfUnmapped: true },
      { signal: '2Y', preserveLabelIfUnmapped: true },
      { signal: 'GND', aliases: ['VSS'], preserveLabelIfUnmapped: true },
      { signal: '3Y', preserveLabelIfUnmapped: true },
      { signal: '3A', preserveLabelIfUnmapped: true },
      { signal: '3B', preserveLabelIfUnmapped: true },
      { signal: '4Y', preserveLabelIfUnmapped: true },
      { signal: '4A', preserveLabelIfUnmapped: true },
      { signal: '4B', preserveLabelIfUnmapped: true },
      { signal: 'VCC', aliases: ['VDD', 'V+'], preserveLabelIfUnmapped: true },
    ],
  },
  '74hc02': {
    partNumber: 'SN74HC02',
    dipPinCount: 14,
    pins: [
      { signal: '1Y', preserveLabelIfUnmapped: true },
      { signal: '1A', preserveLabelIfUnmapped: true },
      { signal: '1B', preserveLabelIfUnmapped: true },
      { signal: '2Y', preserveLabelIfUnmapped: true },
      { signal: '2A', preserveLabelIfUnmapped: true },
      { signal: '2B', preserveLabelIfUnmapped: true },
      { signal: 'GND', aliases: ['VSS'], preserveLabelIfUnmapped: true },
      { signal: '3A', preserveLabelIfUnmapped: true },
      { signal: '3B', preserveLabelIfUnmapped: true },
      { signal: '3Y', preserveLabelIfUnmapped: true },
      { signal: '4A', preserveLabelIfUnmapped: true },
      { signal: '4B', preserveLabelIfUnmapped: true },
      { signal: '4Y', preserveLabelIfUnmapped: true },
      { signal: 'VCC', aliases: ['VDD', 'V+'], preserveLabelIfUnmapped: true },
    ],
  },
  '74hc04': {
    partNumber: 'SN74HC04',
    dipPinCount: 14,
    pins: [
      { signal: '1A', preserveLabelIfUnmapped: true },
      { signal: '1Y', preserveLabelIfUnmapped: true },
      { signal: '2A', preserveLabelIfUnmapped: true },
      { signal: '2Y', preserveLabelIfUnmapped: true },
      { signal: '3A', preserveLabelIfUnmapped: true },
      { signal: '3Y', preserveLabelIfUnmapped: true },
      { signal: 'GND', aliases: ['VSS'], preserveLabelIfUnmapped: true },
      { signal: '4Y', preserveLabelIfUnmapped: true },
      { signal: '4A', preserveLabelIfUnmapped: true },
      { signal: '5Y', preserveLabelIfUnmapped: true },
      { signal: '5A', preserveLabelIfUnmapped: true },
      { signal: '6Y', preserveLabelIfUnmapped: true },
      { signal: '6A', preserveLabelIfUnmapped: true },
      { signal: 'VCC', aliases: ['VDD', 'V+'], preserveLabelIfUnmapped: true },
    ],
  },
  cd4077: {
    partNumber: 'CD4077',
    dipPinCount: 14,
    pins: [
      { signal: '1A', preserveLabelIfUnmapped: true },
      { signal: '1B', preserveLabelIfUnmapped: true },
      { signal: '1Y', preserveLabelIfUnmapped: true },
      { signal: '2Y', preserveLabelIfUnmapped: true },
      { signal: '2A', preserveLabelIfUnmapped: true },
      { signal: '2B', preserveLabelIfUnmapped: true },
      { signal: 'GND', aliases: ['VSS'], preserveLabelIfUnmapped: true },
      { signal: '3A', preserveLabelIfUnmapped: true },
      { signal: '3B', preserveLabelIfUnmapped: true },
      { signal: '3Y', preserveLabelIfUnmapped: true },
      { signal: '4Y', preserveLabelIfUnmapped: true },
      { signal: '4A', preserveLabelIfUnmapped: true },
      { signal: '4B', preserveLabelIfUnmapped: true },
      { signal: 'VCC', aliases: ['VDD', 'V+'], preserveLabelIfUnmapped: true },
    ],
  },
};

function normalizePinToken(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/^~/, '')
    .replace(/^!/, '')
    .replace(/[^A-Z0-9_+-]/g, '_');
}

const DIP_NON_IC_BOARD_RE = /\b(arduino|esp32|stm32|raspberry|pico|fpga|basys|zybo|nexys)\b/i;

function getCompRawPins(comp: any): Array<{ id?: string; name: string; side?: string; direction?: string; position?: { x?: number; y?: number }; x?: number; y?: number }> {
  const defPins = Array.isArray(comp?.definition?.pins) ? comp.definition.pins : [];
  const metaPorts = Array.isArray(comp?.metadata?.ports) ? comp.metadata.ports : [];
  const instPins = Array.isArray(comp?.pins) ? comp.pins : [];

  const source =
    defPins.length > 0
      ? defPins
      : metaPorts.length > 0
        ? metaPorts
        : instPins;

  return source.map((p: any, idx: number) => ({
    id: String(p?.id || p?.name || p?.pinNumber || idx + 1),
    name: String(p?.name || p?.id || p?.pinNumber || idx + 1),
    side: typeof p?.side === 'string' ? p.side : undefined,
    direction: typeof p?.direction === 'string' ? p.direction : undefined,
    position: p?.position || p?.definition?.position || (typeof p?.x === 'number' && typeof p?.y === 'number' ? { x: p.x, y: p.y } : undefined),
    x: typeof p?.x === 'number' ? p.x : p?.position?.x,
    y: typeof p?.y === 'number' ? p.y : p?.position?.y,
  }));
}

/**
 * Returns true if the component should render and align as a real-world
 * Dual-Inline Package (DIP-8, DIP-14, DIP-16, DIP-20, etc.) in Physical mode.
 * Single logic gates remain clean gate symbols; MCU/FPGA boards & passives are excluded.
 */
export function usesPhysicalDipLayout(comp: any): boolean {
  if (!comp) return false;
  if (isOscillatorModuleComponent(comp)) return false;
  const { physical, schematic } = getComponentCatalogMeta(comp);
  const defId = String(comp.definitionId || comp.definition?.id || '');
  if (
    String(schematic?.shape || '').trim().toLowerCase() === 'gate' ||
    normalizeSingleLogicGateKey(defId) !== null
  ) {
    return false;
  }
  const pkgUpper = String(physical?.package || '').trim().toUpperCase();
  if (pkgUpper) {
    if (pkgUpper === 'DIP-10-7SEG' || pkgUpper === 'TO-92' || pkgUpper === 'TO-220') {
      return false;
    }
    if (parseDipPackagePinCount(pkgUpper) !== null) {
      return true;
    }
  }

  const lowerDef = defId.toLowerCase();
  if (!lowerDef || lowerDef === 'port' || lowerDef === 'wire_junction') return false;
  if (resolveLogicGateUnitSpec(defId, comp.properties)) return false;

  const displayName = String(comp.definition?.displayName || comp.name || '');
  if (DIP_NON_IC_BOARD_RE.test(defId) || DIP_NON_IC_BOARD_RE.test(displayName)) return false;

  const catId = String(comp.definition?.categoryId || comp.category || '');
  const lowerCat = catId.toLowerCase();
  if (lowerCat === 'mcu' || lowerCat === 'mcus' || lowerCat === 'fpga' || lowerCat === 'fpgas') {
    return false;
  }

  const rawPins = getCompRawPins(comp);
  const pinCount = comp.pins?.length || rawPins.length;
  const renderType = String(comp.metadata?.renderType || comp.definition?.metadata?.renderType || '');

  if (lowerCat === 'custom' || lowerCat === 'custom_ics' || lowerDef.startsWith('custom_ic')) {
    return pinCount >= 2;
  }
  if (
    comp.metadata?.isCustomIc ||
    comp.definition?.metadata?.isCustomIc ||
    comp.metadata?.customIcId ||
    comp.metadata?.customIcRef ||
    comp.metadata?.customIcSnapshot
  ) {
    return pinCount >= 2;
  }

  if (resolveOfficialDipSpec(comp)) return true;

  if (renderType.toLowerCase() === 'ic_box' && pinCount >= 2) return true;
  if (pinCount < 3) return false;

  return (
    lowerCat === 'sequential' ||
    lowerCat === 'arithmetic' ||
    lowerCat === 'memory' ||
    lowerCat === 'digital' ||
    lowerCat === 'analog' ||
    lowerCat === 'analogics' ||
    lowerCat === 'analog_ics' ||
    lowerCat === 'mixed_signal' ||
    lowerCat === 'mixedsignal' ||
    lowerCat === 'comm' ||
    lowerCat === 'power'
  );
}

export function resolveOfficialDipSpec(comp: any): OfficialDipPinoutSpec | null {
  if (!comp) return null;
  const defId = String(comp.definitionId || comp.definition?.id || '').toLowerCase();
  const displayName = String(comp.definition?.displayName || comp.name || '').toLowerCase();
  const partProp = String(comp.properties?.icPartNumber || '').trim().toUpperCase();
  const rawPins = getCompRawPins(comp);
  const pinNamesUpper = new Set(rawPins.map((p) => normalizePinToken(p.name || p.id || '')));

  if (partProp.includes('555') || defId.includes('555') || displayName.includes('555')) {
    return OFFICIAL_DIP_SPECS.ne555;
  }
  if (partProp.includes('194') || defId.includes('universal_shift') || displayName.includes('universal shift')) {
    return OFFICIAL_DIP_SPECS['74hc194'];
  }
  if (partProp.includes('160') || partProp.includes('162') || defId.includes('bcd_counter') || displayName.includes('bcd counter')) {
    return OFFICIAL_DIP_SPECS['74hc160'];
  }
  if (partProp.includes('161') || partProp.includes('163') || defId.includes('binary_counter') || displayName.includes('binary counter')) {
    return OFFICIAL_DIP_SPECS['74hc161'];
  }
  if (partProp.includes('173') || defId.includes('register_4bit') || defId.includes('4bit_register') || displayName.includes('4-bit register') || displayName.includes('4 bit register')) {
    return OFFICIAL_DIP_SPECS['74hc173'];
  }
  if (partProp.includes('374')) {
    return OFFICIAL_DIP_SPECS['74hc374'];
  }
  if (
    partProp.includes('273') ||
    defId.includes('register_8bit') ||
    defId.includes('8bit_register') ||
    displayName.includes('8-bit register') ||
    displayName.includes('8 bit register')
  ) {
    if (!partProp && !pinNamesUpper.has('CLR') && !pinNamesUpper.has('CLR_N') && (pinNamesUpper.has('OE') || pinNamesUpper.has('OE_N'))) {
      return OFFICIAL_DIP_SPECS['74hc374'];
    }
    return OFFICIAL_DIP_SPECS['74hc273'];
  }
  if (partProp.includes('595')) {
    return OFFICIAL_DIP_SPECS['74hc595'];
  }
  if (partProp.includes('164') || defId === 'shift_register' || defId.includes('shift_register_8') || displayName === 'shift register') {
    if (pinNamesUpper.has('LATCH') || pinNamesUpper.has('RCLK') || pinNamesUpper.has('STCP')) {
      return OFFICIAL_DIP_SPECS['74hc595'];
    }
    return OFFICIAL_DIP_SPECS['74hc164'];
  }
  if (partProp.includes('358') || defId.includes('lm358')) {
    return OFFICIAL_DIP_SPECS.lm358;
  }
  if (partProp.includes('741') || defId === 'opamp' || defId === 'op_amp' || defId.includes('741')) {
    return OFFICIAL_DIP_SPECS.lm741;
  }
  if (/\b(?:sn)?74(?:hc|ls)?08\b/i.test(defId) || /\b(?:sn)?74(?:hc|ls)?08\b/i.test(partProp)) {
    return OFFICIAL_DIP_SPECS['74hc08'];
  }
  if (/\b(?:sn)?74(?:hc|ls)?00\b/i.test(defId) || /\b(?:sn)?74(?:hc|ls)?00\b/i.test(partProp)) {
    return OFFICIAL_DIP_SPECS['74hc00'];
  }
  if (/\b(?:sn)?74(?:hc|ls)?02\b/i.test(defId) || /\b(?:sn)?74(?:hc|ls)?02\b/i.test(partProp)) {
    return OFFICIAL_DIP_SPECS['74hc02'];
  }
  if (/\b(?:sn)?74(?:hc|ls)?04\b/i.test(defId) || /\b(?:sn)?74(?:hc|ls)?04\b/i.test(partProp)) {
    return OFFICIAL_DIP_SPECS['74hc04'];
  }
  if (/\b(?:sn)?74(?:hc|ls)?32\b/i.test(defId) || /\b(?:sn)?74(?:hc|ls)?32\b/i.test(partProp)) {
    return OFFICIAL_DIP_SPECS['74hc32'];
  }
  if (/\b(?:sn)?74(?:hc|ls)?86\b/i.test(defId) || /\b(?:sn)?74(?:hc|ls)?86\b/i.test(partProp)) {
    return OFFICIAL_DIP_SPECS['74hc86'];
  }
  if (/\bcd4077\b/i.test(defId) || /\bcd4077\b/i.test(partProp)) {
    return OFFICIAL_DIP_SPECS.cd4077;
  }
  if (partProp.includes('74') || defId === 'd_flip_flop' || defId === 'ms_d_flip_flop') {
    return OFFICIAL_DIP_SPECS['74hc74'];
  }
  return null;
}

function pickStandardDipPinCount(minPerSide: number): number {
  const needed = Math.max(4, minPerSide * 2);
  const found = STANDARD_DIP_PIN_COUNTS.find((n) => n >= needed);
  if (found) return found;
  return Math.ceil(needed / 2) * 2;
}

const DIP_CLOCK_NAMES = new Set(['clk', 'cp', 'clock', 'ck', 'srclk', 'shcp', 'clk1', 'clk2']);

function isDipClockName(name: string): boolean {
  const clean = String(name || '').trim().toLowerCase().replace(/^~/, '');
  return DIP_CLOCK_NAMES.has(clean);
}

/**
 * Computes the true Dual-Inline Package (DIP-8 / DIP-14 / DIP-16 / DIP-20 / ...) geometry
 * and counter-clockwise pin assignment for any multi-pin IC in Physical mode.
 * Zero top or bottom pins are generated; all leads exit strictly left or right on the 20px grid.
 */
export function buildPhysicalDipLayout(comp: any): PhysicalDipLayout {
  const rawPins = getCompRawPins(comp);
  const { physical, schematic } = getComponentCatalogMeta(comp);
  const metaDipCount = parseDipPackagePinCount(physical?.package);
  const metaPinMap = Array.isArray(physical?.pinMap) && physical!.pinMap.length > 0 ? physical!.pinMap : null;
  // Only fall back to legacy hardcoded chip pinouts when catalog physical.pinMap is absent.
  const officialSpec = metaPinMap ? null : resolveOfficialDipSpec(comp);
  const overridePart = String(comp?.properties?.icPartNumber || '').trim();
  const icSpec = metaPinMap ? null : resolveIcPartSpec(String(comp?.definitionId || ''), comp?.properties);

  const normalizeSide = (p: (typeof rawPins)[number]): 'left' | 'right' => {
    const dir = (p.direction || '').toLowerCase();
    const s = (p.side || '').toLowerCase();
    if (s === 'left') return 'left';
    if (s === 'right') return 'right';
    if (dir === 'out' || dir === 'output') return 'right';
    if (dir === 'in' || dir === 'input' || dir === 'bidir' || dir === 'power') return 'left';
    const x = p.position?.x ?? p.x ?? 0;
    return x > 0 ? 'right' : 'left';
  };

  let dipPinCount = 8;
  let silkscreenCode = 'DIP-8';
  let slotTemplate: Array<{
    pinNumber: number;
    side: 'left' | 'right';
    row: number;
    signalLabel: string;
    matchedPinName: string | null;
    role?: CanonicalPinVisualRole;
  }> = [];

  if (metaPinMap) {
    const maxPinInMap = metaPinMap.reduce((m, entry) => Math.max(m, entry.pin), 0);
    dipPinCount =
      metaDipCount !== null
        ? Math.max(metaDipCount, Math.ceil(maxPinInMap / 2) * 2)
        : pickStandardDipPinCount(Math.max(Math.ceil(maxPinInMap / 2), 1));
    const perSide = dipPinCount / 2;
    silkscreenCode =
      overridePart ||
      physical?.partNumber ||
      `DIP-${dipPinCount}`;

    const entryByPin = new Map<number, (typeof metaPinMap)[number]>();
    for (const entry of metaPinMap) {
      if (entry.pin >= 1 && entry.pin <= dipPinCount) {
        entryByPin.set(entry.pin, entry);
      }
    }

    const usedRawIndexes = new Set<number>();
    const matchRawPin = (entry: (typeof metaPinMap)[number]): number => {
      const candidates = [entry.portId, entry.label, String(entry.pin)]
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map(normalizePinToken);
      for (const token of candidates) {
        const idx = rawPins.findIndex(
          (p, i) =>
            !usedRawIndexes.has(i) &&
            (normalizePinToken(p.id || '') === token || normalizePinToken(p.name) === token)
        );
        if (idx >= 0) return idx;
      }
      return -1;
    };

    for (let pinNumber = 1; pinNumber <= dipPinCount; pinNumber++) {
      const isLeft = pinNumber <= perSide;
      const side: 'left' | 'right' = isLeft ? 'left' : 'right';
      const row = isLeft ? pinNumber - 1 : dipPinCount - pinNumber;
      const entry = entryByPin.get(pinNumber);
      if (!entry) {
        slotTemplate.push({
          pinNumber,
          side,
          row,
          signalLabel: 'NC',
          matchedPinName: null,
          role: 'nc',
        });
        continue;
      }
      const role = normalizeCanonicalPinRole(entry.role, entry.label) || 'signal';
      if (role === 'nc') {
        slotTemplate.push({
          pinNumber,
          side,
          row,
          signalLabel: entry.label || 'NC',
          matchedPinName: null,
          role: 'nc',
        });
        continue;
      }
      const matchedIdx = matchRawPin(entry);
      if (matchedIdx >= 0) {
        usedRawIndexes.add(matchedIdx);
        const matched = rawPins[matchedIdx];
        slotTemplate.push({
          pinNumber,
          side,
          row,
          signalLabel: entry.label || String(matched.name || matched.id),
          matchedPinName: String(matched.name || matched.id),
          role,
        });
      } else {
        slotTemplate.push({
          pinNumber,
          side,
          row,
          signalLabel: entry.label || String(pinNumber),
          matchedPinName: null,
          role,
        });
      }
    }
  } else if (officialSpec) {
    dipPinCount = officialSpec.dipPinCount;
    const perSide = dipPinCount / 2;
    silkscreenCode = overridePart || officialSpec.partNumber || icSpec?.partNumber || `DIP-${dipPinCount}`;

    const usedRawIndexes = new Set<number>();
    const findMatchingRawIndex = (slot: DipPinTemplateSlot): number => {
      const candidates = [slot.signal, ...(slot.aliases || [])].map(normalizePinToken);
      for (const token of candidates) {
        const idx = rawPins.findIndex(
          (p, i) => !usedRawIndexes.has(i) && (normalizePinToken(p.name) === token || normalizePinToken(p.id || '') === token)
        );
        if (idx >= 0) return idx;
      }
      return -1;
    };

    slotTemplate = officialSpec.pins.map((slot, idx) => {
      const pinNumber = idx + 1;
      const isLeft = pinNumber <= perSide;
      const side: 'left' | 'right' = isLeft ? 'left' : 'right';
      const row = isLeft ? pinNumber - 1 : dipPinCount - pinNumber; // Top-right = N (row 0), bottom-right = N/2+1 (row perSide-1)
      const matchedIdx = findMatchingRawIndex(slot);
      if (matchedIdx >= 0) {
        usedRawIndexes.add(matchedIdx);
        const matched = rawPins[matchedIdx];
        const signalText = String(matched.name || matched.id || slot.signal);
        return {
          pinNumber,
          side,
          row,
          signalLabel: signalText,
          matchedPinName: String(matched.name || matched.id),
        };
      }
      return {
        pinNumber,
        side,
        row,
        signalLabel: slot.preserveLabelIfUnmapped ? slot.signal : 'NC',
        matchedPinName: null,
      };
    });

    // If component has any extra pins that did not match template aliases, place them into free NC slots
    const unmatchedRaw = rawPins.filter((_, i) => !usedRawIndexes.has(i));
    for (const extra of unmatchedRaw) {
      const prefSide = normalizeSide(extra);
      let target = slotTemplate.find((s) => s.matchedPinName === null && s.signalLabel === 'NC' && s.side === prefSide);
      if (!target) {
        target = slotTemplate.find((s) => s.matchedPinName === null && s.signalLabel === 'NC');
      }
      if (target) {
        target.signalLabel = String(extra.name || extra.id);
        target.matchedPinName = String(extra.name || extra.id);
      }
    }
  } else {
    // Generic / Custom / Community ICs: pack into smallest standard even DIP (8, 14, 16, 20...)
    const sortByYThenX = (a: (typeof rawPins)[number], b: (typeof rawPins)[number]) => {
      const dy = (a.position?.y ?? a.y ?? 0) - (b.position?.y ?? b.y ?? 0);
      if (Math.abs(dy) > 0.5) return dy;
      return (a.position?.x ?? a.x ?? 0) - (b.position?.x ?? b.x ?? 0);
    };
    const leftBank = rawPins.filter((p) => normalizeSide(p) === 'left').sort(sortByYThenX);
    const rightBank = rawPins.filter((p) => normalizeSide(p) === 'right').sort(sortByYThenX);

    dipPinCount = pickStandardDipPinCount(Math.max(leftBank.length, rightBank.length, 1));
    const perSide = dipPinCount / 2;
    silkscreenCode = overridePart || icSpec?.partNumber || `DIP-${dipPinCount}`;

    // Left side: Pins 1 .. N/2 going top-to-bottom (row 0 .. perSide-1)
    for (let row = 0; row < perSide; row++) {
      const pinNumber = row + 1;
      const p = leftBank[row];
      slotTemplate.push({
        pinNumber,
        side: 'left',
        row,
        signalLabel: p ? String(p.name || p.id) : 'NC',
        matchedPinName: p ? String(p.name || p.id) : null,
      });
    }
    // Right side: Pins N down to N/2+1 going top-to-bottom (i.e. N/2+1 .. N counter-clockwise going UP)
    for (let row = 0; row < perSide; row++) {
      const pinNumber = dipPinCount - row;
      const p = rightBank[row];
      slotTemplate.push({
        pinNumber,
        side: 'right',
        row,
        signalLabel: p ? String(p.name || p.id) : 'NC',
        matchedPinName: p ? String(p.name || p.id) : null,
      });
    }
    // Sort canonical pin order 1 .. N
    slotTemplate.sort((a, b) => a.pinNumber - b.pinNumber);
  }

  const perSide = dipPinCount / 2;
  const pitch = 20;
  const topPinY = -Math.floor((perSide - 1) / 2) * pitch;
  const lastPinY = topPinY + (perSide - 1) * pitch;
  const topEdge = topPinY - 20;
  const bottomEdge = lastPinY + 20;
  const height = bottomEdge - topEdge;

  const charW = 5.6;
  const maxLeftTextW = slotTemplate
    .filter((s) => s.side === 'left')
    .reduce((m, s) => {
      const clkExtra = s.matchedPinName && isDipClockName(s.signalLabel) ? 6 : 0;
      return Math.max(m, s.signalLabel.length * charW + 8 + clkExtra);
    }, 18);
  const maxRightTextW = slotTemplate
    .filter((s) => s.side === 'right')
    .reduce((m, s) => Math.max(m, s.signalLabel.length * charW + 8), 18);

  const silkscreenW = silkscreenCode.length * 6.5 + 18;
  const rawWidth = Math.max(120, maxLeftTextW + maxRightTextW + silkscreenW + 12);
  // Multiple of 40px ensures ±width/2 and ±(width/2 + 20) stay exact on the 20px grid
  const width = Math.ceil(rawWidth / 40) * 40;
  const leftEdge = -width / 2;
  const rightEdge = width / 2;
  const leadLength = 20;

  const slots: PhysicalDipSlot[] = slotTemplate.map((s) => {
    const y = topPinY + s.row * pitch;
    const isLeft = s.side === 'left';
    const leadStart = { x: isLeft ? leftEdge - leadLength : rightEdge + leadLength, y };
    const leadEnd = { x: isLeft ? leftEdge : rightEdge, y };
    const portMatch = schematic?.ports?.find(
      (p) =>
        (s.matchedPinName &&
          (normalizePinToken(p.id) === normalizePinToken(s.matchedPinName) ||
            normalizePinToken(p.name) === normalizePinToken(s.matchedPinName))) ||
        normalizePinToken(p.name) === normalizePinToken(s.signalLabel)
    );
    const resolvedRole: CanonicalPinVisualRole =
      s.role ??
      normalizeCanonicalPinRole(portMatch?.role, s.signalLabel) ??
      'signal';
    const isClock = Boolean(
      s.matchedPinName &&
        (resolvedRole === 'clock' || portMatch?.clock || isDipClockName(s.signalLabel))
    );
    return {
      pinNumber: s.pinNumber,
      side: s.side,
      signalLabel: s.signalLabel,
      matchedPinName: resolvedRole === 'nc' ? null : s.matchedPinName,
      interactive: resolvedRole !== 'nc' && s.matchedPinName !== null,
      isClock,
      role: resolvedRole,
      leadStart,
      leadEnd,
    };
  });

  const pinPositionsByName: Record<string, { x: number; y: number }> = {};
  for (const s of slots) {
    if (s.matchedPinName) {
      pinPositionsByName[s.matchedPinName] = { ...s.leadStart };
    }
  }
  // Map raw pin ids as well as names
  for (const raw of rawPins) {
    const nameKey = String(raw.name || '');
    const idKey = String(raw.id || '');
    if (nameKey && pinPositionsByName[nameKey] && idKey && !pinPositionsByName[idKey]) {
      pinPositionsByName[idKey] = pinPositionsByName[nameKey];
    }
  }

  const padX = leadLength + 10;
  const padY = 16;
  const viewBoxMinX = leftEdge - padX;
  const viewBoxMinY = topEdge - padY;
  const viewBoxWidth = width + padX * 2;
  const viewBoxHeight = height + padY * 2;

  return {
    dipPinCount,
    packageCode: `DIP-${dipPinCount}`,
    silkscreenCode,
    leftEdge,
    rightEdge,
    topEdge,
    bottomEdge,
    width,
    height,
    centerX: viewBoxMinX + viewBoxWidth / 2,
    centerY: viewBoxMinY + viewBoxHeight / 2,
    viewBoxMinX,
    viewBoxMinY,
    viewBoxWidth,
    viewBoxHeight,
    slots,
    pinPositionsByName,
  };
}

export function resolvePhysicalDipPinLocalPosition(
  comp: any,
  pinNameOrId: string
): { x: number; y: number } | null {
  if (!usesPhysicalDipLayout(comp)) return null;
  const layout = buildPhysicalDipLayout(comp);
  if (layout.pinPositionsByName[pinNameOrId]) {
    return layout.pinPositionsByName[pinNameOrId];
  }
  const norm = normalizePinToken(pinNameOrId);
  for (const [k, pt] of Object.entries(layout.pinPositionsByName)) {
    if (normalizePinToken(k) === norm) return pt;
  }
  return null;
}

export function resolveTo220RegulatorPinLocalPosition(
  comp: any,
  pinNameOrId: string
): { x: number; y: number } | null {
  const identity = [
    comp?.definitionId,
    comp?.definition?.id,
    comp?.name,
    comp?.properties?.icPartNumber,
    comp?.properties?.partNumber,
  ].filter(Boolean).join(' ').toLowerCase();
  if (!/\b(?:lm)?(?:7805|317)\b/.test(identity)) return null;

  const rawPins = getCompRawPins(comp);
  const target = normalizePinToken(pinNameOrId);
  let index = rawPins.findIndex((pin) =>
    normalizePinToken(pin.name) === target || normalizePinToken(pin.id || '') === target
  );
  if (index < 0) {
    const pinMap = getComponentCatalogMeta(comp).physical?.pinMap || [];
    const mapped = pinMap.find((entry) =>
      (entry.portId && normalizePinToken(entry.portId) === target) ||
      normalizePinToken(entry.label) === target
    );
    if (mapped) {
      index = [...pinMap].sort((a, b) => a.pin - b.pin).findIndex((entry) => entry.pin === mapped.pin);
    }
  }
  const pinCount = Math.max(3, rawPins.length);
  if (index < 0 || index >= pinCount) return null;
  return { x: (index - (pinCount - 1) / 2) * 16, y: 24 };
}

export interface SevenSegmentPhysicalPin {
  readonly pinNumber: number;
  readonly signal: string;
  readonly side: 'top' | 'bottom';
  readonly x: number;
  readonly leadStartY: number;
  readonly leadEndY: number;
  readonly numY: number;
  readonly labelY: number;
  readonly role?: CanonicalPinVisualRole;
}

/**
 * Canonical 10-pin 5161AS/5161BS 7-segment DIP display pinout (fallback when
 * backend `physical.pinMap` is absent):
 *   Bottom (left -> right): 1:e, 2:d, 3:COM, 4:c, 5:dp
 *   Top (right -> left):    6:b, 7:a, 8:COM, 9:f, 10:g
 */
export const SEVEN_SEGMENT_PHYSICAL_PINS: readonly SevenSegmentPhysicalPin[] = [
  { pinNumber: 1, signal: 'e', side: 'bottom', x: -50, leadStartY: 50, leadEndY: 40, numY: 59, labelY: 31 },
  { pinNumber: 2, signal: 'd', side: 'bottom', x: -25, leadStartY: 50, leadEndY: 40, numY: 59, labelY: 31 },
  { pinNumber: 3, signal: 'COM', side: 'bottom', x: 0, leadStartY: 50, leadEndY: 40, numY: 59, labelY: 31 },
  { pinNumber: 4, signal: 'c', side: 'bottom', x: 25, leadStartY: 50, leadEndY: 40, numY: 59, labelY: 31 },
  { pinNumber: 5, signal: 'dp', side: 'bottom', x: 50, leadStartY: 50, leadEndY: 40, numY: 59, labelY: 31 },
  { pinNumber: 6, signal: 'b', side: 'top', x: 50, leadStartY: -50, leadEndY: -40, numY: -60, labelY: -31 },
  { pinNumber: 7, signal: 'a', side: 'top', x: 25, leadStartY: -50, leadEndY: -40, numY: -60, labelY: -31 },
  { pinNumber: 8, signal: 'COM', side: 'top', x: 0, leadStartY: -50, leadEndY: -40, numY: -60, labelY: -31 },
  { pinNumber: 9, signal: 'f', side: 'top', x: -25, leadStartY: -50, leadEndY: -40, numY: -60, labelY: -31 },
  { pinNumber: 10, signal: 'g', side: 'top', x: -50, leadStartY: -50, leadEndY: -40, numY: -60, labelY: -31 },
];

export function buildSevenSegmentPhysicalPins(
  physicalMeta?: CatalogPhysicalMeta | null
): readonly SevenSegmentPhysicalPin[] {
  const pinMap = physicalMeta?.pinMap;
  if (!Array.isArray(pinMap) || pinMap.length === 0) {
    return SEVEN_SEGMENT_PHYSICAL_PINS;
  }
  const byPin = new Map(pinMap.map((entry) => [entry.pin, entry]));
  return SEVEN_SEGMENT_PHYSICAL_PINS.map((slot) => {
    const entry = byPin.get(slot.pinNumber);
    if (!entry) return slot;
    const role = normalizeCanonicalPinRole(entry.role, entry.label) || undefined;
    return {
      ...slot,
      signal: entry.label || slot.signal,
      ...(role ? { role } : {}),
    };
  });
}

export const SEVEN_SEGMENT_PHYSICAL_BOUNDS = {
  minX: -76,
  minY: -68,
  width: 152,
  height: 136,
  bodyX: -66,
  bodyY: -40,
  bodyWidth: 132,
  bodyHeight: 80,
} as const;

export function isSevenSegmentDefinitionId(defId?: string): boolean {
  const lower = String(defId || '').trim().toLowerCase();
  return (
    lower === 'seven_segment' ||
    lower === 'seven_segment_cc' ||
    lower === 'seven_segment_ca' ||
    lower === '7seg' ||
    lower === 'sevensegment'
  );
}

export function resolveSevenSegmentPhysicalPinLocalPosition(
  pinNameOrId: string,
  physicalMeta?: CatalogPhysicalMeta | null
): { x: number; y: number } | null {
  const pins = buildSevenSegmentPhysicalPins(physicalMeta);
  const norm = String(pinNameOrId || '').trim().toUpperCase();
  const portMatch = physicalMeta?.pinMap?.find(
    (entry) => entry.portId && entry.portId.trim().toUpperCase() === norm
  );
  const match =
    (portMatch && pins.find((p) => p.pinNumber === portMatch.pin)) ||
    pins.find((p) => p.signal.toUpperCase() === norm) ||
    pins.find((p) => String(p.pinNumber) === norm);
  return match ? { x: match.x, y: match.leadStartY } : null;
}
export interface OscillatorXo4PhysicalPin {
  readonly pinNumber: 1 | 2 | 3 | 4;
  readonly signal: string;
  readonly side: 'left' | 'right';
  readonly corner: 'bottom-left' | 'bottom-right' | 'top-right' | 'top-left';
  readonly leadStartX: number;
  readonly leadEndX: number;
  readonly y: number;
  readonly numX: number;
  readonly numY: number;
  readonly labelX: number;
  readonly labelY: number;
  readonly textAnchor: 'start' | 'end';
  readonly role: CanonicalPinVisualRole;
  readonly aliases: readonly string[];
}

export const OSCILLATOR_XO4_PHYSICAL_BOUNDS = {
  minX: -72,
  minY: -42,
  width: 144,
  height: 84,
  bodyX: -46,
  bodyY: -30,
  bodyWidth: 92,
  bodyHeight: 60,
} as const;

/**
 * Canonical 4-pin active crystal oscillator metal can (XO-4 / SMD-4) pinout:
 *   Pin 1 (Bottom-Left, chamfered): OE
 *   Pin 2 (Bottom-Right):           GND
 *   Pin 3 (Top-Right):              OUT
 *   Pin 4 (Top-Left):               VCC
 */
export const OSCILLATOR_XO4_PHYSICAL_PINS: readonly OscillatorXo4PhysicalPin[] = [
  {
    pinNumber: 1,
    signal: 'OE',
    side: 'left',
    corner: 'bottom-left',
    leadStartX: -60,
    leadEndX: -46,
    y: 20,
    numX: -54,
    numY: 11,
    labelX: -37,
    labelY: 19,
    textAnchor: 'start',
    role: 'signal',
    aliases: ['OE', 'EN', 'ENABLE', 'ST', 'TRISTATE', 'INH', 'NC'],
  },
  {
    pinNumber: 2,
    signal: 'GND',
    side: 'right',
    corner: 'bottom-right',
    leadStartX: 60,
    leadEndX: 46,
    y: 20,
    numX: 54,
    numY: 11,
    labelX: 37,
    labelY: 19,
    textAnchor: 'end',
    role: 'ground',
    aliases: ['GND', 'VSS', '0V', 'GROUND'],
  },
  {
    pinNumber: 3,
    signal: 'OUT',
    side: 'right',
    corner: 'top-right',
    leadStartX: 60,
    leadEndX: 46,
    y: -20,
    numX: 54,
    numY: -29,
    labelX: 37,
    labelY: -19,
    textAnchor: 'end',
    role: 'signal',
    aliases: ['OUT', 'CLK', 'OUTPUT', 'Q', 'Y', 'FOUT'],
  },
  {
    pinNumber: 4,
    signal: 'VCC',
    side: 'left',
    corner: 'top-left',
    leadStartX: -60,
    leadEndX: -46,
    y: -20,
    numX: -54,
    numY: -29,
    labelX: -37,
    labelY: -19,
    textAnchor: 'start',
    role: 'power',
    aliases: ['VCC', 'VDD', 'V+', '+V', 'PWR', 'SUPPLY'],
  },
];

const OSCILLATOR_PACKAGE_RE = /^(XO[-_]?4|SMD[-_]?4|OSC[-_]?4)$/i;

export function isOscillatorPackage(pkg?: string): boolean {
  return OSCILLATOR_PACKAGE_RE.test(String(pkg || '').trim());
}

export function isOscillatorModuleDefinitionId(
  defId?: string,
  pinCount: number = 0,
  physicalMeta?: CatalogPhysicalMeta | null
): boolean {
  if (isOscillatorPackage(physicalMeta?.package)) return true;
  const lower = String(defId || '').trim().toLowerCase();
  if (!lower) return false;
  if (lower.includes('ring_oscillator') || lower === 'function_generator') return false;
  if (
    lower === 'oscillator' ||
    lower === 'oscillator_module' ||
    lower === 'crystal_oscillator' ||
    lower === 'xo4' ||
    lower === 'xo_4' ||
    lower === 'xo-4' ||
    lower.includes('oscillator')
  ) {
    return pinCount === 0 || pinCount === 4;
  }
  return false;
}

export function isOscillatorModuleComponent(comp: any): boolean {
  if (!comp) return false;
  const defId = String(comp.definitionId || comp.definition?.id || '');
  const pinCount =
    (Array.isArray(comp.pins) && comp.pins.length > 0 ? comp.pins.length : 0) ||
    (Array.isArray(comp.definition?.pins) && comp.definition.pins.length > 0 ? comp.definition.pins.length : 0) ||
    0;
  const { physical } = getComponentCatalogMeta(comp);
  return isOscillatorModuleDefinitionId(defId, pinCount, physical);
}

export function buildOscillatorXo4PhysicalPins(
  physicalMeta?: CatalogPhysicalMeta | null
): readonly OscillatorXo4PhysicalPin[] {
  const pinMap = physicalMeta?.pinMap;
  if (!Array.isArray(pinMap) || pinMap.length === 0) {
    return OSCILLATOR_XO4_PHYSICAL_PINS;
  }
  const byPin = new Map(pinMap.map((entry) => [entry.pin, entry]));
  return OSCILLATOR_XO4_PHYSICAL_PINS.map((slot) => {
    const entry = byPin.get(slot.pinNumber);
    if (!entry) return slot;
    const role = normalizeCanonicalPinRole(entry.role, entry.label || slot.signal) || slot.role;
    return {
      ...slot,
      signal: entry.label || slot.signal,
      role,
    };
  });
}

export function resolveOscillatorXo4PinLocalPosition(
  comp: any,
  pinNameOrId: string
): { x: number; y: number } | null {
  if (!isOscillatorModuleComponent(comp)) return null;
  const { physical } = getComponentCatalogMeta(comp);
  const pins = buildOscillatorXo4PhysicalPins(physical);
  const norm = normalizePinToken(pinNameOrId);
  if (!norm) return null;

  const portMatch = physical?.pinMap?.find(
    (entry) =>
      (entry.portId && normalizePinToken(entry.portId) === norm) ||
      normalizePinToken(entry.label) === norm ||
      String(entry.pin) === norm
  );
  const slot =
    (portMatch && pins.find((p) => p.pinNumber === portMatch.pin)) ||
    pins.find((p) => normalizePinToken(p.signal) === norm) ||
    pins.find((p) => String(p.pinNumber) === norm) ||
    pins.find((p) => p.aliases.some((alias) => normalizePinToken(alias) === norm));

  return slot ? { x: slot.leadStartX, y: slot.y } : null;
}

export function formatOscillatorFrequencyLabel(rawFreq?: unknown): string {
  if (rawFreq === undefined || rawFreq === null || rawFreq === '') return '';
  if (typeof rawFreq === 'string') {
    const trimmed = rawFreq.trim();
    if (!trimmed) return '';
    if (/[a-zA-Z]/.test(trimmed)) return trimmed;
    const parsed = parseFloat(trimmed);
    if (!Number.isFinite(parsed) || parsed <= 0) return trimmed;
    rawFreq = parsed;
  }
  const hz = Number(rawFreq);
  if (!Number.isFinite(hz) || hz <= 0) return '';
  const clean = (v: number) => parseFloat(v.toPrecision(3)).toString();
  if (hz >= 1e9) return `${clean(hz / 1e9)}GHz`;
  if (hz >= 1e6) return `${clean(hz / 1e6)}MHz`;
  if (hz >= 1e3) return `${clean(hz / 1e3)}kHz`;
  return `${clean(hz)}Hz`;
}
