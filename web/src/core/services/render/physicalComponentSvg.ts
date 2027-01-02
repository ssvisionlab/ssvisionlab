import {
  buildOscillatorXo4PhysicalPins,
  buildPhysicalDipLayout,
  buildSevenSegmentPhysicalPins,
  classifyPhysicalKind,
  encodeResistorBands,
  formatOscillatorFrequencyLabel,
  isOscillatorModuleComponent,
  isSevenSegmentDefinitionId,
  matchLedSpec,
  resolveCapacitorPhysicalState,
  resolveInductorPhysicalState,
  resolveTo220RegulatorPinLocalPosition,
  SEVEN_SEGMENT_PHYSICAL_BOUNDS,
  usesPhysicalDipLayout,
} from '../../../electronics/electrical/realWorldModel';
import {
  getComponentCatalogMeta,
  isSevenSegmentPackageOrShape,
  normalizeCanonicalPinRole,
} from '../../../electronics/catalog/catalogMetadata';
import {
  isMultiPinIcDefinition,
  normalizeSymbolSvgMarkup,
  SCHEMATIC_THEME,
} from '../../../editor/workspace/schematicTheme';
import type { Component } from '../../../electronics/component/Component';
import { getComponentSvgDimensions } from '../../../electronics/component/ComponentTransform';

export interface PhysicalRenderOptions {
  readonly isSelected?: boolean;
  readonly isHovered?: boolean;
  readonly simMetrics?: {
    currentMa?: number;
    brightness?: number;
    on?: boolean;
    broken?: boolean;
    overheated?: boolean;
  };
  readonly simSummary?: any;
}

export type SevenSegmentKey = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'dp';

export const SEVEN_SEGMENT_KEYS: readonly SevenSegmentKey[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'];

export interface SevenSegmentLedState {
  readonly currentMa: number;
  readonly brightness: number; // 0 when below forward threshold, 0.15..1 above
  readonly on: boolean;
  readonly fault: boolean;
  readonly broken: boolean;
}

export interface SevenSegmentResolvedState {
  readonly segments: Record<SevenSegmentKey, SevenSegmentLedState>;
  readonly hasOvercurrentFault: boolean;
  readonly colorHex: string;
  readonly glowHex: string;
  readonly renderKey: string;
}

const SEVEN_SEG_FWD_THRESHOLD_MA = 0.5;
const SEVEN_SEG_NOMINAL_MA = 20;

function extractLedMetricCurrentMa(metric: any): number | null {
  if (typeof metric === 'number' && Number.isFinite(metric)) return Math.abs(metric);
  if (!metric || typeof metric !== 'object') return null;
  if (typeof metric.currentMa === 'number' && Number.isFinite(metric.currentMa)) {
    return Math.abs(metric.currentMa);
  }
  if (typeof metric.currentA === 'number' && Number.isFinite(metric.currentA)) {
    return Math.abs(metric.currentA) * 1000;
  }
  if (typeof metric.current_ma === 'number' && Number.isFinite(metric.current_ma)) {
    return Math.abs(metric.current_ma);
  }
  if (typeof metric.current_a === 'number' && Number.isFinite(metric.current_a)) {
    return Math.abs(metric.current_a) * 1000;
  }
  if (typeof metric.i_ma === 'number' && Number.isFinite(metric.i_ma)) {
    return Math.abs(metric.i_ma);
  }
  return null;
}

/**
 * Maps simulated currents of internal `LED_A`..`LED_G` and `LED_DP` instances from
 * `/api/simulate` (or workspace `simulationSummary`) directly onto the 8 visual segments.
 * Below 0.5mA segments remain off; above 0.5mA they glow smoothly up to 20mA;
 * above `maxMa * 1.15` (default 23mA) or `overheated`/`broken`, `fault` is flagged.
 */
export function resolveSevenSegmentStates(
  comp: any,
  simSummary?: any
): SevenSegmentResolvedState {
  const props = comp?.properties || {};
  const spec = matchLedSpec(props.segmentColor || props.ledColor || props.color || 'Red');
  const rawMax = parseFloat(String(props.maxCurrent ?? spec.maxCurrentMa));
  const maxMa =
    Number.isFinite(rawMax) && rawMax > 0
      ? rawMax * (String(props.maxCurrent ?? '').toLowerCase().includes('a') && !String(props.maxCurrent ?? '').toLowerCase().includes('ma') ? 1000 : 1)
      : spec.maxCurrentMa;

  const compId = String(comp?.id || '');
  const selfSim = props._sim || simSummary?.componentMetrics?.[compId] || null;
  const internalMap = simSummary?.internalComponentMetrics || {};
  const compMap = simSummary?.componentMetrics || {};

  const lookupSegmentMetric = (key: SevenSegmentKey): any => {
    const upper = key.toUpperCase();
    const candidates = [
      `${compId}__LED_${upper}`,
      `${compId}__led_${key}`,
      `${compId}.LED_${upper}`,
      `${compId}.led_${key}`,
      `${compId}_LED_${upper}`,
      `${compId}_led_${key}`,
      `LED_${upper}`,
    ];
    for (const c of candidates) {
      if (internalMap && Object.prototype.hasOwnProperty.call(internalMap, c)) return internalMap[c];
      if (compMap && Object.prototype.hasOwnProperty.call(compMap, c)) return compMap[c];
    }
    const nested = selfSim?.segments || selfSim?.leds || selfSim?.segmentCurrentsMa;
    if (nested && typeof nested === 'object') {
      if (Object.prototype.hasOwnProperty.call(nested, key)) return nested[key];
      if (Object.prototype.hasOwnProperty.call(nested, upper)) return nested[upper];
      if (Object.prototype.hasOwnProperty.call(nested, `LED_${upper}`)) return nested[`LED_${upper}`];
      if (Object.prototype.hasOwnProperty.call(nested, `led_${key}`)) return nested[`led_${key}`];
    }
    return null;
  };

  const segments = {} as Record<SevenSegmentKey, SevenSegmentLedState>;
  let hasOvercurrentFault = false;
  const keyParts: string[] = [];

  for (const seg of SEVEN_SEGMENT_KEYS) {
    const metric = lookupSegmentMetric(seg);
    const currentMa = extractLedMetricCurrentMa(metric) ?? 0;
    const isBroken = Boolean(metric && typeof metric === 'object' && metric.broken);
    const isOvercurrent =
      currentMa > maxMa * 1.15 ||
      Boolean(metric && typeof metric === 'object' && (metric.overheated || metric.faultCode === 'OC'));
    const on = !isBroken && currentMa >= SEVEN_SEG_FWD_THRESHOLD_MA;
    const normalized = Math.max(
      0,
      Math.min(1, (currentMa - SEVEN_SEG_FWD_THRESHOLD_MA) / (SEVEN_SEG_NOMINAL_MA - SEVEN_SEG_FWD_THRESHOLD_MA))
    );
    const brightness = on ? 0.22 + normalized * 0.78 : 0;
    const fault = isOvercurrent || isBroken;
    if (fault) hasOvercurrentFault = true;

    segments[seg] = {
      currentMa,
      brightness,
      on,
      fault,
      broken: isBroken,
    };
    keyParts.push(`${seg}:${Math.round(currentMa * 10)}:${fault ? 1 : 0}:${isBroken ? 1 : 0}`);
  }

  return {
    segments,
    hasOvercurrentFault,
    colorHex: spec.hex,
    glowHex: spec.glowHex,
    renderKey: keyParts.join(','),
  };
}

export function getSevenSegmentRenderKey(comp: any, simSummary?: any): string {
  return resolveSevenSegmentStates(comp, simSummary).renderKey;
}

function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getLocalPinCoords(comp: Component): Array<{ name: string; x: number; y: number; side?: string }> {
  const defId = comp.definitionId || '';
  const catId = String((comp.definition as any)?.categoryId || '');
  const defPins: any[] = (comp.definition as any)?.pins || [];
  const assetPins: any[] = (comp.assetReference as any)?.pins || [];
  const pinCount = comp.pins?.length || defPins.length || assetPins.length || 0;
  const renderType = String((comp.metadata as any)?.renderType || (comp.definition as any)?.metadata?.renderType || '');
  const isIc = isMultiPinIcDefinition(defId, catId, pinCount, renderType);
  const src = isIc && defPins.length > 0 ? defPins : assetPins.length > 0 ? assetPins : defPins;
  return src.map((p: any) => {
    const name = String(p.name || p.id || '');
    const regulatorPosition = resolveTo220RegulatorPinLocalPosition(comp, name);
    return {
      name,
      x: regulatorPosition?.x ?? Number(p.position?.x ?? p.x ?? 0),
      y: regulatorPosition?.y ?? Number(p.position?.y ?? p.y ?? 0),
      side: p.side,
    };
  });
}

function renderResistorBody(comp: Component, pins: Array<{ x: number; y: number }>): string {
  const props = comp.properties || {};
  const enc = encodeResistorBands(
    props.resistance ?? '10k',
    props.tolerance ?? '5%',
    props.powerRating ?? '0.25W'
  );
  const p1 = pins[0] || { x: -40, y: 0 };
  const p2 = pins[1] || { x: 40, y: 0 };
  const cx = (p1.x + p2.x) / 2;
  const cy = (p1.y + p2.y) / 2;
  const bw = enc.powerSize.svgWidthPx;
  const bh = enc.powerSize.svgHeightPx;
  const rx = enc.powerSize.svgRadiusPx;
  const bx = cx - bw / 2;
  const by = cy - bh / 2;

  const bandPositions =
    enc.bandCount === 5
      ? [0.16, 0.30, 0.44, 0.59, 0.80]
      : [0.18, 0.36, 0.54, 0.80];
  const bandW = enc.bandCount === 5 ? 3.2 : 3.8;

  const bandsMarkup = enc.bands
    .map((band, idx) => {
      const fx = bx + bw * bandPositions[idx] - bandW / 2;
      return `<rect x="${fx.toFixed(1)}" y="${(by + 0.5).toFixed(1)}" width="${bandW}" height="${(bh - 1).toFixed(1)}" fill="${band.hex}" opacity="0.96"/>`;
    })
    .join('');

  return `
    <line x1="${p1.x}" y1="${p1.y}" x2="${bx}" y2="${cy}" stroke="#CBD5E1" stroke-width="2.4" stroke-linecap="round"/>
    <line x1="${bx + bw}" y1="${cy}" x2="${p2.x}" y2="${p2.y}" stroke="#CBD5E1" stroke-width="2.4" stroke-linecap="round"/>
    <rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="${rx}" fill="${enc.bodyHex}" stroke="#0F172A" stroke-width="1.2"/>
    <rect x="${bx + 2}" y="${by + 1.4}" width="${bw - 4}" height="${Math.max(2, bh * 0.22)}" rx="1.5" fill="#FFFFFF" opacity="0.22"/>
    ${bandsMarkup}
    <rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="${rx}" fill="none" stroke="rgba(15,23,42,0.55)" stroke-width="1"/>
  `;
}

function renderInductorBody(comp: Component, pins: Array<{ x: number; y: number }>): string {
  const state = resolveInductorPhysicalState(comp.properties || {});
  const p1 = pins[0] || { x: -40, y: 0 };
  const p2 = pins[1] || { x: 40, y: 0 };
  const cx = (p1.x + p2.x) / 2;
  const cy = (p1.y + p2.y) / 2;
  const coils = state.loopCount; // 3..6
  const totalW = 40;
  const startX = cx - totalW / 2;
  const stepX = totalW / coils;
  const r = Math.min(7.5, stepX * 0.68);

  let windings = '';
  for (let i = 0; i < coils; i++) {
    const x0 = startX + i * stepX;
    const x1 = x0 + stepX;
    windings += `
      <path d="M ${x0.toFixed(1)} ${cy} C ${(x0 + stepX * 0.1).toFixed(1)} ${(cy - r * 1.45).toFixed(1)} ${(x1 - stepX * 0.1).toFixed(1)} ${(cy - r * 1.45).toFixed(1)} ${x1.toFixed(1)} ${cy}"
        fill="none" stroke="#B45309" stroke-width="3.6" stroke-linecap="round"/>
      <path d="M ${x0.toFixed(1)} ${cy} C ${(x0 + stepX * 0.1).toFixed(1)} ${(cy - r * 1.45).toFixed(1)} ${(x1 - stepX * 0.1).toFixed(1)} ${(cy - r * 1.45).toFixed(1)} ${x1.toFixed(1)} ${cy}"
        fill="none" stroke="#F59E0B" stroke-width="1.6" stroke-linecap="round" opacity="0.88"/>
    `;
  }

  let coreMarkup = '';
  if (state.coreType === 'ferrite') {
    coreMarkup = `
      <rect x="${startX - 2}" y="${cy - 3.5}" width="${totalW + 4}" height="7" rx="1.5" fill="#334155" stroke="#64748B" stroke-width="0.9"/>
      <line x1="${startX - 2}" y1="${cy - 12}" x2="${startX + totalW + 2}" y2="${cy - 12}" stroke="#94A3B8" stroke-width="1.2" stroke-dasharray="3 2.5"/>
    `;
  } else if (state.coreType === 'iron') {
    coreMarkup = `
      <rect x="${startX - 3}" y="${cy - 4}" width="${totalW + 6}" height="8" rx="1.5" fill="#64748B" stroke="#CBD5E1" stroke-width="0.9"/>
      <line x1="${startX - 2}" y1="${cy - 13.5}" x2="${startX + totalW + 2}" y2="${cy - 13.5}" stroke="#CBD5E1" stroke-width="1.1"/>
      <line x1="${startX - 2}" y1="${cy - 10.5}" x2="${startX + totalW + 2}" y2="${cy - 10.5}" stroke="#CBD5E1" stroke-width="1.1"/>
    `;
  }

  return `
    <line x1="${p1.x}" y1="${p1.y}" x2="${startX}" y2="${cy}" stroke="#CBD5E1" stroke-width="2.2" stroke-linecap="round"/>
    <line x1="${startX + totalW}" y1="${cy}" x2="${p2.x}" y2="${p2.y}" stroke="#CBD5E1" stroke-width="2.2" stroke-linecap="round"/>
    ${coreMarkup}
    ${windings}
    <text x="${cx}" y="${cy + 13}" text-anchor="middle" font-size="6.5" font-family="ui-monospace, monospace" fill="#FDE68A" font-weight="600">${state.turns}T</text>
  `;
}

function renderCapacitorBody(comp: Component, pins: Array<{ x: number; y: number }>): string {
  const state = resolveCapacitorPhysicalState(comp.definitionId, comp.properties || {});
  const p1 = pins[0] || { x: -40, y: 0 };
  const p2 = pins[1] || { x: 40, y: 0 };
  const cx = (p1.x + p2.x) / 2;
  const cy = (p1.y + p2.y) / 2;

  if (state.capType === 'electrolytic') {
    const bw = 28;
    const bh = 22;
    const bx = cx - bw / 2;
    const by = cy - bh / 2;
    return `
      <line x1="${p1.x}" y1="${p1.y}" x2="${bx}" y2="${cy}" stroke="#CBD5E1" stroke-width="2.2" stroke-linecap="round"/>
      <line x1="${bx + bw}" y1="${cy}" x2="${p2.x}" y2="${p2.y}" stroke="#CBD5E1" stroke-width="2.2" stroke-linecap="round"/>
      <rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="3.5" fill="#1E3A5F" stroke="#60A5FA" stroke-width="1"/>
      <rect x="${bx + bw - 7}" y="${by + 0.5}" width="6.5" height="${bh - 1}" rx="1.5" fill="#CBD5E1" opacity="0.88"/>
      <text x="${bx + bw - 3.7}" y="${cy + 2.5}" text-anchor="middle" font-size="8" font-weight="700" font-family="ui-monospace, monospace" fill="#0F172A">−</text>
      <text x="${bx - 5}" y="${cy - 5}" text-anchor="middle" font-size="8" font-weight="700" font-family="ui-monospace, monospace" fill="#38BDF8">+</text>
      <text x="${bx + 10}" y="${cy - 1}" text-anchor="middle" font-size="5.8" font-weight="700" font-family="ui-monospace, monospace" fill="#E2E8F0">${escapeXml(state.formattedC)}</text>
      <text x="${bx + 10}" y="${cy + 6.5}" text-anchor="middle" font-size="5.4" font-family="ui-monospace, monospace" fill="#93C5FD">${escapeXml(state.maxVoltageLabel)}</text>
    `;
  }

  if (state.capType === 'film') {
    const bw = 28;
    const bh = 18;
    const bx = cx - bw / 2;
    const by = cy - bh / 2;
    return `
      <line x1="${p1.x}" y1="${p1.y}" x2="${bx}" y2="${cy}" stroke="#CBD5E1" stroke-width="2.2" stroke-linecap="round"/>
      <line x1="${bx + bw}" y1="${cy}" x2="${p2.x}" y2="${p2.y}" stroke="#CBD5E1" stroke-width="2.2" stroke-linecap="round"/>
      <rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="2" fill="#2563EB" stroke="#93C5FD" stroke-width="1"/>
      <text x="${cx}" y="${cy + 0.5}" text-anchor="middle" font-size="7.5" font-weight="700" font-family="ui-monospace, monospace" fill="#FFFFFF">${escapeXml(state.eiaCode)}</text>
      <text x="${cx}" y="${cy + 6.8}" text-anchor="middle" font-size="4.8" font-family="ui-monospace, monospace" fill="#DBEAFE">${escapeXml(state.maxVoltageLabel)}</text>
    `;
  }

  // Ceramic disc stamped with live 3-digit EIA code
  return `
    <line x1="${p1.x}" y1="${p1.y}" x2="${cx - 11}" y2="${cy}" stroke="#CBD5E1" stroke-width="2.2" stroke-linecap="round"/>
    <line x1="${cx + 11}" y1="${cy}" x2="${p2.x}" y2="${p2.y}" stroke="#CBD5E1" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="${cx}" cy="${cy}" r="11.5" fill="#D97706" stroke="#78350F" stroke-width="1.2"/>
    <circle cx="${cx - 2.5}" cy="${cy - 3}" r="6" fill="#FDE68A" opacity="0.16"/>
    <text x="${cx}" y="${cy + 2.6}" text-anchor="middle" font-size="7.5" font-weight="700" font-family="ui-monospace, monospace" fill="#0F172A">${escapeXml(state.eiaCode)}</text>
  `;
}

function renderLedBody(
  comp: Component,
  pins: Array<{ x: number; y: number }>,
  simMetrics?: PhysicalRenderOptions['simMetrics']
): string {
  const props = comp.properties || {};
  const spec = matchLedSpec(props.ledColor || props.color || 'Red');
  const pA = pins[0] || { x: -40, y: 0 };
  const pK = pins[1] || { x: 40, y: 0 };
  const cx = (pA.x + pK.x) / 2;
  const cy = (pA.y + pK.y) / 2;

  const currentMa = Math.abs(Number(simMetrics?.currentMa ?? props._sim?.currentMa ?? 0));
  const maxMa = parseFloat(String(props.maxCurrent ?? spec.maxCurrentMa)) * (String(props.maxCurrent ?? '').toLowerCase().includes('a') && !String(props.maxCurrent ?? '').toLowerCase().includes('ma') ? 1000 : 1) || spec.maxCurrentMa;
  const isBroken = Boolean(props.broken || simMetrics?.broken);
  const isBurnout = !isBroken && currentMa > maxMa * 1.15;
  const glowRatio = isBroken ? 0 : Math.max(0, Math.min(1, currentMa / 20));

  const glowMarkup =
    glowRatio > 0.02
      ? `
      <circle cx="${cx}" cy="${cy}" r="${(14 + glowRatio * 10).toFixed(1)}" fill="${isBurnout ? '#EF4444' : spec.glowHex}" opacity="${(0.16 + glowRatio * 0.34).toFixed(2)}"/>
      <line x1="${cx - 4}" y1="${cy - 15}" x2="${cx - 9}" y2="${cy - 21}" stroke="${isBurnout ? '#EF4444' : spec.glowHex}" stroke-width="1.4" stroke-linecap="round" opacity="${(0.35 + glowRatio * 0.65).toFixed(2)}"/>
      <line x1="${cx + 3}" y1="${cy - 15}" x2="${cx + 8}" y2="${cy - 21}" stroke="${isBurnout ? '#EF4444' : spec.glowHex}" stroke-width="1.4" stroke-linecap="round" opacity="${(0.35 + glowRatio * 0.65).toFixed(2)}"/>
    `
      : '';

  const burnoutBadge = isBurnout
    ? `<text x="${cx}" y="${cy - 15}" text-anchor="middle" font-size="7" font-weight="800" fill="#EF4444">⚠</text>`
    : '';

  return `
    ${glowMarkup}
    <line x1="${pA.x}" y1="${pA.y}" x2="${cx - 12}" y2="${cy}" stroke="#CBD5E1" stroke-width="2.4" stroke-linecap="round"/>
    <line x1="${cx + 12}" y1="${cy}" x2="${pK.x}" y2="${pK.y}" stroke="#CBD5E1" stroke-width="2.0" stroke-linecap="round"/>
    <!-- LED dome with flat cathode edge on right -->
    <path d="M ${cx + 11} ${cy - 10} L ${cx - 2} ${cy - 10} A 10 10 0 0 0 ${cx - 2} ${cy + 10} L ${cx + 11} ${cy + 10} Z"
      fill="${isBroken ? '#334155' : spec.hex}" fill-opacity="${isBroken ? 0.55 : (0.55 + glowRatio * 0.42).toFixed(2)}"
      stroke="${isBroken ? '#64748B' : spec.glowHex}" stroke-width="1.3"/>
    <line x1="${cx + 11}" y1="${cy - 11}" x2="${cx + 11}" y2="${cy + 11}" stroke="#E2E8F0" stroke-width="1.8"/>
    <circle cx="${cx - 4}" cy="${cy - 3.5}" r="3.2" fill="#FFFFFF" opacity="0.28"/>
    <text x="${cx - 19}" y="${cy - 5}" text-anchor="middle" font-size="6.5" font-weight="700" font-family="ui-monospace, monospace" fill="#38BDF8">+</text>
    <text x="${cx + 19}" y="${cy - 5}" text-anchor="middle" font-size="7" font-weight="700" font-family="ui-monospace, monospace" fill="#94A3B8">−</text>
    ${burnoutBadge}
  `;
}

function renderDiodeBody(comp: Component, pins: Array<{ x: number; y: number }>): string {
  const isZener = (comp.definitionId || '').toLowerCase().includes('zener');
  const pA = pins[0] || { x: -40, y: 0 };
  const pK = pins[1] || { x: 40, y: 0 };
  const cx = (pA.x + pK.x) / 2;
  const cy = (pA.y + pK.y) / 2;
  const bw = 32;
  const bh = 14;
  const bx = cx - bw / 2;
  const by = cy - bh / 2;
  const bodyFill = isZener ? '#B45309' : '#1E293B';
  const bandFill = isZener ? '#0F172A' : '#E2E8F0';
  return `
    <line x1="${pA.x}" y1="${pA.y}" x2="${bx}" y2="${cy}" stroke="#CBD5E1" stroke-width="2.2" stroke-linecap="round"/>
    <line x1="${bx + bw}" y1="${cy}" x2="${pK.x}" y2="${pK.y}" stroke="#CBD5E1" stroke-width="2.2" stroke-linecap="round"/>
    <rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="3" fill="${bodyFill}" stroke="#64748B" stroke-width="1"/>
    <rect x="${bx + bw - 8}" y="${by + 0.5}" width="4.5" height="${bh - 1}" fill="${bandFill}"/>
  `;
}

function renderTransistorBody(
  _comp: Component,
  pins: Array<{ name: string; x: number; y: number }>,
  isFet: boolean
): string {
  const lines = pins
    .map((p) => {
      const tx = p.x < 0 ? -8 : p.x > 0 ? 4 : 0;
      const ty = p.y < 0 ? -10 : p.y > 0 ? 10 : 0;
      return `<line x1="${p.x}" y1="${p.y}" x2="${tx}" y2="${ty}" stroke="#CBD5E1" stroke-width="2" stroke-linecap="round"/>`;
    })
    .join('');

  const formatPinLabelPos = (p: { x: number; y: number }): { x: number; y: number; anchor: 'start' | 'end' | 'middle'; baseline: 'central' | 'auto' } => {
    // pinCircleRadiusPx = 3.5px; 15px center offset guarantees >= 11.5px clearance from circle stroke
    const clearOffset = 15;
    if (p.x < -5) {
      if (Math.abs(p.y) < 10) {
        return { x: p.x, y: p.y - clearOffset, anchor: 'middle', baseline: 'auto' };
      }
      return { x: p.x - clearOffset, y: p.y, anchor: 'end', baseline: 'central' };
    }
    const yShift = p.y < -5 ? 6 : p.y > 5 ? -6 : -clearOffset;
    return { x: p.x + clearOffset, y: p.y + yShift, anchor: 'start', baseline: 'central' };
  };

  const { physical } = getComponentCatalogMeta(_comp);
  const identity = [
    _comp.definitionId,
    _comp.name,
    _comp.properties?.icPartNumber,
    _comp.properties?.partNumber,
    physical?.partNumber,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  const regulatorPinLabels = /(?:lm)?(?:7805|317)\b/.test(identity) ? ['IN', 'GND', 'OUT'] : null;
  const isTo220Regulator = Boolean(regulatorPinLabels);
  const pinLabelsMarkup = pins
    .map((p, idx) => {
      const pos = isTo220Regulator
        ? { x: p.x < 0 ? -20 : p.x > 0 ? 20 : 0, y: 34, anchor: 'middle' as const, baseline: 'central' as const }
        : formatPinLabelPos(p);
      const mapped = physical?.pinMap?.find(
        (entry) =>
          (entry.portId && entry.portId.toLowerCase() === p.name.toLowerCase()) ||
          entry.label.toLowerCase() === p.name.toLowerCase() ||
          entry.pin === idx + 1
      );
      const label = regulatorPinLabels?.[idx] || mapped?.label || p.name;
      const role = normalizeCanonicalPinRole(mapped?.role, label);
      const fill =
        role === 'power'
          ? '#F87171'
          : role === 'ground'
            ? '#94A3B8'
            : role === 'nc'
              ? '#475569'
              : '#38BDF8';
      return `<text x="${pos.x}" y="${pos.y}" text-anchor="${pos.anchor}" dominant-baseline="${pos.baseline}" font-size="${isTo220Regulator ? 5.2 : 7.5}" font-weight="600" font-family="ui-monospace, monospace"${isTo220Regulator ? ' letter-spacing="0.15"' : ''} fill="${fill}">${escapeXml(label)}</text>`;
    })
    .join('');

  if (isFet) {
    // TO-220 flat-vector package
    return `
      ${lines}
      <rect x="-12" y="-17" width="24" height="9" rx="1.5" fill="#94A3B8" stroke="#475569" stroke-width="1"/>
      <circle cx="0" cy="-12.5" r="2.2" fill="#0F172A"/>
      <rect x="-12" y="-10" width="24" height="22" rx="2" fill="#1E293B" stroke="#64748B" stroke-width="1.2"/>
      <text x="0" y="3" text-anchor="middle" font-size="5.2" font-family="ui-monospace, monospace" font-weight="700" fill="#CBD5E1">TO-220</text>
      ${pinLabelsMarkup}
    `;
  }

  // TO-92 D-shaped body
  return `
    ${lines}
    <path d="M -11 -10 L 11 -10 L 11 4 A 11 8 0 0 1 -11 4 Z" fill="#1E293B" stroke="#64748B" stroke-width="1.2"/>
    <text x="0" y="-1" text-anchor="middle" font-size="5.2" font-family="ui-monospace, monospace" font-weight="700" fill="#CBD5E1">TO-92</text>
    ${pinLabelsMarkup}
  `;
}

const LOGIC_GATE_CANONICAL_MAP: Readonly<Record<string, string>> = {
  and: 'and',
  and_gate: 'and',
  nand: 'nand',
  nand_gate: 'nand',
  or: 'or',
  or_gate: 'or',
  nor: 'nor',
  nor_gate: 'nor',
  xor: 'xor',
  xor_gate: 'xor',
  xnor: 'xnor',
  xnor_gate: 'xnor',
  not: 'not',
  not_gate: 'not',
  inverter: 'not',
  buffer: 'buffer',
  buffer_gate: 'buffer',
  tri_state_buffer: 'tri_state_buffer',
};

function resolveLogicGateKey(definitionId: string): string | null {
  const clean = String(definitionId || '').trim().toLowerCase();
  return LOGIC_GATE_CANONICAL_MAP[clean] ?? null;
}

function renderFallbackGateSymbolMarkup(gateKey: string): string {
  const stroke = '#CBD5E1';
  const fill = '#0F172A';
  switch (gateKey) {
    case 'and':
      return `
        <line x1="-40" y1="-10" x2="-16" y2="-10" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <line x1="-40" y1="10" x2="-16" y2="10" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <line x1="16" y1="0" x2="40" y2="0" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <path d="M -16 -14 L 2 -14 A 14 14 0 0 1 16 0 A 14 14 0 0 1 2 14 L -16 14 Z" fill="none" stroke="${stroke}" stroke-width="2.0" stroke-linejoin="round"/>
      `;
    case 'nand':
      return `
        <line x1="-40" y1="-10" x2="-16" y2="-10" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <line x1="-40" y1="10" x2="-16" y2="10" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <line x1="17.4" y1="0" x2="40" y2="0" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <path d="M -16 -14 L -3 -14 A 14 14 0 0 1 11 0 A 14 14 0 0 1 -3 14 L -16 14 Z" fill="none" stroke="${stroke}" stroke-width="2.0" stroke-linejoin="round"/>
        <circle cx="14.2" cy="0" r="3.2" fill="${fill}" stroke="${stroke}" stroke-width="2.0"/>
      `;
    case 'or':
      return `
        <line x1="-40" y1="-10" x2="-13" y2="-10" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <line x1="-40" y1="10" x2="-13" y2="10" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <line x1="16" y1="0" x2="40" y2="0" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <path d="M -16 -14 Q -8 0 -16 14 Q 2 14 16 0 Q 2 -14 -16 -14 Z" fill="none" stroke="${stroke}" stroke-width="2.0" stroke-linejoin="round"/>
      `;
    case 'nor':
      return `
        <line x1="-40" y1="-10" x2="-13" y2="-10" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <line x1="-40" y1="10" x2="-13" y2="10" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <line x1="17.4" y1="0" x2="40" y2="0" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <path d="M -16 -14 Q -8 0 -16 14 Q -2 14 11 0 Q -2 -14 -16 -14 Z" fill="none" stroke="${stroke}" stroke-width="2.0" stroke-linejoin="round"/>
        <circle cx="14.2" cy="0" r="3.2" fill="${fill}" stroke="${stroke}" stroke-width="2.0"/>
      `;
    case 'xor':
      return `
        <line x1="-40" y1="-10" x2="-18" y2="-10" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <line x1="-40" y1="10" x2="-18" y2="10" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <line x1="16" y1="0" x2="40" y2="0" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <path d="M -20 -14 Q -12 0 -20 14" fill="none" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <path d="M -14 -14 Q -6 0 -14 14 Q 3 14 16 0 Q 3 -14 -14 -14 Z" fill="none" stroke="${stroke}" stroke-width="2.0" stroke-linejoin="round"/>
      `;
    case 'xnor':
      return `
        <line x1="-40" y1="-10" x2="-18" y2="-10" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <line x1="-40" y1="10" x2="-18" y2="10" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <line x1="17.4" y1="0" x2="40" y2="0" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <path d="M -20 -14 Q -12 0 -20 14" fill="none" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <path d="M -14 -14 Q -6 0 -14 14 Q -1 14 11 0 Q -1 -14 -14 -14 Z" fill="none" stroke="${stroke}" stroke-width="2.0" stroke-linejoin="round"/>
        <circle cx="14.2" cy="0" r="3.2" fill="${fill}" stroke="${stroke}" stroke-width="2.0"/>
      `;
    case 'not':
      return `
        <line x1="-40" y1="0" x2="-16" y2="0" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <line x1="17.4" y1="0" x2="40" y2="0" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <polygon points="-16,-14 11,0 -16,14" fill="none" stroke="${stroke}" stroke-width="2.0" stroke-linejoin="round"/>
        <circle cx="14.2" cy="0" r="3.2" fill="${fill}" stroke="${stroke}" stroke-width="2.0"/>
      `;
    case 'tri_state_buffer':
      return `
        <line x1="-40" y1="0" x2="-16" y2="0" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <line x1="14" y1="0" x2="40" y2="0" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <line x1="0" y1="20" x2="0" y2="6.5" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <polygon points="-16,-14 14,0 -16,14" fill="none" stroke="${stroke}" stroke-width="2.0" stroke-linejoin="round"/>
      `;
    case 'buffer':
    default:
      return `
        <line x1="-40" y1="0" x2="-16" y2="0" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <line x1="14" y1="0" x2="40" y2="0" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>
        <polygon points="-16,-14 14,0 -16,14" fill="none" stroke="${stroke}" stroke-width="2.0" stroke-linejoin="round"/>
      `;
  }
}

function extractInnerSvgBody(rawSvg: string, pins: Array<{ x: number; y: number }>): string {
  if (!rawSvg || !rawSvg.includes('<svg')) return '';
  const normalized = normalizeSymbolSvgMarkup(rawSvg, {
    stripTerminalCircles: true,
    pinCoords: pins,
  });
  const match = normalized.match(/<svg[^>]*>([\s\S]*?)<\/svg>/i);
  if (!match) return '';
  const inner = match[1].replace(/currentColor/gi, '#CBD5E1').trim();
  const hasPrimitives = /<(path|line|polygon|polyline|rect|circle|ellipse)\b/i.test(inner);
  return hasPrimitives ? inner : '';
}

function renderLogicGatePhysicalSymbol(
  comp: Component,
  pins: Array<{ name: string; x: number; y: number; side?: string }>,
  gateKey: string
): string {
  const rawSchematicSvg =
    comp.assetReference?.schematicSvgContent ||
    (comp.definition as any)?.componentSvg ||
    '';
  const symbolBody =
    extractInnerSvgBody(rawSchematicSvg, pins) || renderFallbackGateSymbolMarkup(gateKey);

  return symbolBody;
}

function classifyDipPowerRole(signalLabel: string): 'nc' | 'vcc' | 'gnd' | 'signal' {
  const upper = String(signalLabel || '').trim().toUpperCase();
  if (
    upper === 'NC' ||
    upper === 'N/C' ||
    upper === 'OS1' ||
    upper === 'OS2' ||
    upper === 'OFF1' ||
    upper === 'OFF2' ||
    upper === 'NULL1' ||
    upper === 'NULL2'
  ) {
    return 'nc';
  }
  if (upper === 'VCC' || upper === 'VDD' || upper === 'V+' || upper === '+V' || upper === 'AVCC' || upper === 'DVCC') {
    return 'vcc';
  }
  if (upper === 'GND' || upper === 'VSS' || upper === 'V-' || upper === 'VEE' || upper === '0V' || upper === 'AGND' || upper === 'DGND') {
    return 'gnd';
  }
  return 'signal';
}

function renderDipIcBody(comp: Component): string {
  const layout = buildPhysicalDipLayout(comp);
  const centerX = layout.leftEdge + layout.width / 2;
  const centerY = layout.topEdge + layout.height / 2;
  const topY = layout.topEdge;

  const pinsMarkup = layout.slots
    .map((slot) => {
      const isLeft = slot.side === 'left';
      const role =
        slot.role === 'power'
          ? 'vcc'
          : slot.role === 'ground'
            ? 'gnd'
            : slot.role === 'nc'
              ? 'nc'
              : classifyDipPowerRole(slot.signalLabel);
      const isNc = role === 'nc';
      const isVcc = role === 'vcc';
      const isGnd = role === 'gnd';
      const mx = isLeft ? slot.leadEnd.x - 5 : slot.leadEnd.x + 5;
      const my = slot.leadEnd.y;
      const shoulderColor = isVcc
        ? '#F87171'
        : isGnd
          ? '#94A3B8'
          : slot.interactive
            ? '#94A3B8'
            : isNc
              ? '#475569'
              : '#64748B';
      const legColor = isVcc
        ? '#F87171'
        : isGnd
          ? '#94A3B8'
          : slot.interactive
            ? '#CBD5E1'
            : isNc
              ? '#64748B'
              : '#94A3B8';
      const pinNumColor = isVcc
        ? '#F87171'
        : isGnd
          ? '#94A3B8'
          : isNc
            ? '#475569'
            : slot.interactive
              ? '#94A3B8'
              : '#64748B';
      const railOpacity = !slot.interactive && (isVcc || isGnd) ? '0.82' : '1';
      const numX = isLeft ? layout.leftEdge - 10 : layout.rightEdge + 10;
      const numY = slot.leadEnd.y - 6;
      const hiddenPowerDot =
        !slot.interactive && (isVcc || isGnd)
          ? `<circle cx="${slot.leadStart.x}" cy="${slot.leadStart.y}" r="2.2" fill="${isVcc ? '#F87171' : '#94A3B8'}" opacity="0.92" data-power-rail="${role}"/>`
          : '';

      return `
        <line x1="${slot.leadStart.x}" y1="${slot.leadStart.y}" x2="${mx}" y2="${my}" stroke="${legColor}" stroke-width="1.8" stroke-linecap="round" opacity="${railOpacity}"/>
        <line x1="${mx}" y1="${my}" x2="${slot.leadEnd.x}" y2="${slot.leadEnd.y}" stroke="${shoulderColor}" stroke-width="3.2" stroke-linecap="square" opacity="${railOpacity}"/>
        ${hiddenPowerDot}
        <text x="${numX}" y="${numY}" text-anchor="middle" dominant-baseline="auto" font-size="8.5" font-family="ui-monospace, monospace" font-weight="600" fill="${pinNumColor}" opacity="${railOpacity}">${slot.pinNumber}</text>
      `;
    })
    .join('');

  const pinLabelsMarkup = layout.slots
    .map((slot) => {
      const isLeft = slot.side === 'left';
      const role =
        slot.role === 'power'
          ? 'vcc'
          : slot.role === 'ground'
            ? 'gnd'
            : slot.role === 'nc'
              ? 'nc'
              : classifyDipPowerRole(slot.signalLabel);
      const isNc = role === 'nc';
      const isVcc = role === 'vcc';
      const isGnd = role === 'gnd';
      const clkWedge =
        slot.isClock && isLeft
          ? `<path d="M ${layout.leftEdge} ${slot.leadEnd.y - 4} L ${layout.leftEdge + 5.5} ${slot.leadEnd.y} L ${layout.leftEdge} ${slot.leadEnd.y + 4}" fill="none" stroke="#64748B" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/>`
          : '';
      const hasPowerDot = !slot.interactive && (isVcc || isGnd);
      const lx = isLeft
        ? layout.leftEdge + (slot.isClock ? 8.5 : hasPowerDot ? 8 : 6)
        : layout.rightEdge - (hasPowerDot ? 8 : 6);
      const anchor = isLeft ? 'start' : 'end';
      const textFill = isVcc
        ? '#F87171'
        : isGnd
          ? '#94A3B8'
          : isNc
            ? '#475569'
            : slot.interactive
              ? '#94A3B8'
              : '#64748B';
      const railOpacity = !slot.interactive && (isVcc || isGnd) ? '0.85' : '1';
      const powerDotInside = hasPowerDot
        ? `<circle cx="${isLeft ? layout.leftEdge + 3.5 : layout.rightEdge - 3.5}" cy="${slot.leadEnd.y}" r="1.4" fill="${isVcc ? '#F87171' : '#94A3B8'}" opacity="0.9"/>`
        : '';

      return `${clkWedge}${powerDotInside}<text x="${lx}" y="${slot.leadEnd.y}" text-anchor="${anchor}" dominant-baseline="central" font-size="9" font-family="ui-monospace, monospace" font-weight="600" fill="${textFill}" opacity="${railOpacity}">${escapeXml(slot.signalLabel)}</text>`;
    })
    .join('');

  const bodyFrame = `
    <rect x="${layout.leftEdge}" y="${layout.topEdge}" width="${layout.width}" height="${layout.height}" rx="4" fill="#111827" stroke="#475569" stroke-width="1.6"/>
    <path d="M ${centerX - 9} ${topY} A 9 9 0 0 0 ${centerX + 9} ${topY}" fill="#0B1120" stroke="#475569" stroke-width="1.2"/>
    <circle cx="${layout.leftEdge + 9}" cy="${layout.topEdge + 9}" r="2.5" fill="#94A3B8" opacity="0.85"/>
  `;

  const silkscreenMarkup = `
    <text x="${centerX}" y="${centerY}" text-anchor="middle" dominant-baseline="central" font-size="10" font-family="ui-monospace, monospace" font-weight="700" fill="#64748B" letter-spacing="0.4">${escapeXml(layout.silkscreenCode)}</text>
  `;

  return `
    ${pinsMarkup}
    ${bodyFrame}
    ${pinLabelsMarkup}
    ${silkscreenMarkup}
  `;
}

function renderOscillatorXo4PhysicalBody(comp: Component): string {
  const { physical } = getComponentCatalogMeta(comp);
  const pins = buildOscillatorXo4PhysicalPins(physical);
  const freqLabel = formatOscillatorFrequencyLabel(comp.properties?.frequency ?? comp.properties?.value);

  const pinLeadsMarkup = pins
    .map((pin) => {
      const isVcc = pin.role === 'power';
      const isGnd = pin.role === 'ground';
      const leadStroke = isVcc ? '#F87171' : isGnd ? '#94A3B8' : '#CBD5E1';
      const padFill = isVcc ? '#DC2626' : isGnd ? '#64748B' : '#CBD5E1';
      const numFill = isVcc ? '#F87171' : isGnd ? '#94A3B8' : '#CBD5E1';
      const padX = pin.leadEndX - 3;
      const padY = pin.y - 4.5;

      return `
        <line x1="${pin.leadStartX}" y1="${pin.y}" x2="${pin.leadEndX}" y2="${pin.y}" stroke="${leadStroke}" stroke-width="2.2" stroke-linecap="round"/>
        <rect x="${padX}" y="${padY}" width="6" height="9" rx="1.2" fill="${padFill}" stroke="#334155" stroke-width="0.9"/>
        <text x="${pin.numX}" y="${pin.numY}" text-anchor="middle" dominant-baseline="auto" font-size="8" font-family="ui-monospace, monospace" font-weight="700" fill="${numFill}">${pin.pinNumber}</text>
      `;
    })
    .join('');

  const pinLabelsMarkup = pins
    .map((pin) => {
      const isVcc = pin.role === 'power';
      const isGnd = pin.role === 'ground';
      const labelFill = isVcc ? '#FCA5A5' : isGnd ? '#CBD5E1' : pin.signal.toUpperCase() === 'OUT' ? '#7DD3FC' : '#F8FAFC';
      const labelX = pin.pinNumber === 1 ? -32 : pin.labelX;
      return `<text x="${labelX}" y="${pin.labelY}" text-anchor="${pin.textAnchor}" dominant-baseline="central" font-size="7.8" font-family="ui-monospace, monospace" font-weight="700" fill="${labelFill}">${escapeXml(pin.signal)}</text>`;
    })
    .join('');

  // Metallic XO-4 can with chamfered Bottom-Left corner (Pin 1) and raised steel lid
  const outerCanPath =
    'M -35 30 L 42 30 Q 46 30 46 26 L 46 -26 Q 46 -30 42 -30 L -42 -30 Q -46 -30 -46 -26 L -46 19 Z';
  const innerLidPath =
    'M -33 25 L 38 25 Q 41 25 41 22 L 41 -22 Q 41 -25 38 -25 L -38 -25 Q -41 -25 -41 -22 L -41 17 Z';

  return `
    <g data-package="XO-4">
      ${pinLeadsMarkup}
      <!-- Outer metallic flange / bezel -->
      <path d="${outerCanPath}" fill="#64748B" stroke="#CBD5E1" stroke-width="1.5" stroke-linejoin="round"/>
      <!-- Raised brushed-steel metal lid -->
      <path d="${innerLidPath}" fill="#334155" stroke="#94A3B8" stroke-width="1"/>
      <!-- Subtle top metallic sheen highlight -->
      <rect x="-38" y="-23" width="76" height="10" rx="2" fill="#94A3B8" opacity="0.16"/>
      <line x1="-38" y1="-8" x2="38" y2="-8" stroke="#CBD5E1" stroke-width="0.6" opacity="0.18"/>
      <line x1="-38" y1="8" x2="38" y2="8" stroke="#CBD5E1" stroke-width="0.6" opacity="0.12"/>
      <!-- Pin 1 chamfer bevel highlight & corner dot -->
      <line x1="-45" y1="19" x2="-35" y2="29" stroke="#F8FAFC" stroke-width="1.4" opacity="0.8"/>
      <circle cx="-39" cy="21" r="2.2" fill="#F8FAFC" stroke="#0F172A" stroke-width="0.7" data-pin1-dot="true"/>
      <!-- Corner pin labels & center silkscreen -->
      ${pinLabelsMarkup}
      <text x="0" y="${freqLabel ? -3.5 : 0}" text-anchor="middle" dominant-baseline="central" font-size="8.5" font-family="ui-monospace, monospace" font-weight="800" fill="#E2E8F0" letter-spacing="0.5">XO-4</text>
      ${freqLabel ? `<text x="0" y="6.5" text-anchor="middle" dominant-baseline="central" font-size="6.8" font-family="ui-monospace, monospace" font-weight="600" fill="#CBD5E1">${escapeXml(freqLabel)}</text>` : ''}
    </g>
  `;
}

function renderSourceBody(_comp: Component, pins: Array<{ name: string; x: number; y: number }>): string {
  const p1 = pins[0] || { name: 'V+', x: 0, y: -40 };
  const p2 = pins[1] || { name: 'V-', x: 0, y: 40 };
  const isVertical = Math.abs(p2.y - p1.y) > Math.abs(p2.x - p1.x);
  const cx = (p1.x + p2.x) / 2;
  const cy = (p1.y + p2.y) / 2;

  if (isVertical) {
    return `
      <line x1="${p1.x}" y1="${p1.y}" x2="${cx}" y2="${cy - 18}" stroke="#F87171" stroke-width="2.2"/>
      <line x1="${cx}" y1="${cy + 18}" x2="${p2.x}" y2="${p2.y}" stroke="#64748B" stroke-width="2.2"/>
      <rect x="${cx - 12}" y="${cy - 16}" width="24" height="32" rx="3" fill="#1E293B" stroke="#475569" stroke-width="1.2"/>
      <rect x="${cx - 5}" y="${cy - 20}" width="10" height="4" rx="1" fill="#EF4444"/>
      <rect x="${cx - 12}" y="${cy - 16}" width="24" height="10" rx="2" fill="#991B1B"/>
      <text x="${cx}" y="${cy - 8}" text-anchor="middle" font-size="8" font-weight="700" fill="#FEE2E2">+</text>
      <text x="${cx}" y="${cy + 10}" text-anchor="middle" font-size="8" font-weight="700" fill="#94A3B8">−</text>
    `;
  }

  return `
    <line x1="${p1.x}" y1="${p1.y}" x2="${cx - 18}" y2="${cy}" stroke="#F87171" stroke-width="2.2"/>
    <line x1="${cx + 18}" y1="${cy}" x2="${p2.x}" y2="${p2.y}" stroke="#64748B" stroke-width="2.2"/>
    <rect x="${cx - 16}" y="${cy - 11}" width="32" height="22" rx="3" fill="#1E293B" stroke="#475569" stroke-width="1.2"/>
    <rect x="${cx - 20}" y="${cy - 4.5}" width="4" height="9" rx="1" fill="#EF4444"/>
    <rect x="${cx - 16}" y="${cy - 11}" width="10" height="22" rx="2" fill="#991B1B"/>
    <text x="${cx - 11}" y="${cy + 3}" text-anchor="middle" font-size="8" font-weight="700" fill="#FEE2E2">+</text>
    <text x="${cx + 8}" y="${cy + 3}" text-anchor="middle" font-size="8" font-weight="700" fill="#94A3B8">−</text>
  `;
}

function renderSevenSegmentPhysicalBody(comp: Component, simSummary?: any): string {
  const resolved = resolveSevenSegmentStates(comp, simSummary);
  const segStroke = (key: SevenSegmentKey): { stroke: string; opacity: string } => {
    const s = resolved.segments[key];
    if (s.broken) return { stroke: '#475569', opacity: '0.45' };
    if (s.fault) return { stroke: '#EF4444', opacity: '1' };
    if (!s.on) return { stroke: '#1F2937', opacity: '0.85' };
    return { stroke: resolved.glowHex, opacity: (0.3 + s.brightness * 0.7).toFixed(2) };
  };

  const segDefs: Array<{ key: SevenSegmentKey; x1: number; y1: number; x2: number; y2: number }> = [
    { key: 'a', x1: -8, y1: -17, x2: 8, y2: -17 },
    { key: 'b', x1: 10, y1: -14, x2: 10, y2: -2 },
    { key: 'c', x1: 10, y1: 2, x2: 10, y2: 14 },
    { key: 'd', x1: -8, y1: 17, x2: 8, y2: 17 },
    { key: 'e', x1: -10, y1: 2, x2: -10, y2: 14 },
    { key: 'f', x1: -10, y1: -14, x2: -10, y2: -2 },
    { key: 'g', x1: -8, y1: 0, x2: 8, y2: 0 },
  ];

  const segmentsMarkup = segDefs
    .map((d) => {
      const style = segStroke(d.key);
      const glow = resolved.segments[d.key].on
        ? `<line x1="${d.x1}" y1="${d.y1}" x2="${d.x2}" y2="${d.y2}" stroke="${resolved.segments[d.key].fault ? '#EF4444' : resolved.colorHex}" stroke-width="5.6" stroke-linecap="round" opacity="${(0.16 + resolved.segments[d.key].brightness * 0.32).toFixed(2)}"/>`
        : '';
      return `${glow}<line data-seg="${d.key}" x1="${d.x1}" y1="${d.y1}" x2="${d.x2}" y2="${d.y2}" stroke="${style.stroke}" stroke-width="3.2" stroke-linecap="round" opacity="${style.opacity}"/>`;
    })
    .join('');

  const dpStyle = segStroke('dp');
  const dpGlow = resolved.segments.dp.on
    ? `<circle cx="17" cy="18" r="4.8" fill="${resolved.segments.dp.fault ? '#EF4444' : resolved.colorHex}" opacity="${(0.18 + resolved.segments.dp.brightness * 0.34).toFixed(2)}"/>`
    : '';
  const dpMarkup = `${dpGlow}<circle data-seg="dp" cx="17" cy="18" r="2.3" fill="${dpStyle.stroke}" opacity="${dpStyle.opacity}"/>`;

  const commonModeLabel = String(comp.properties?.commonMode || 'cathode').toLowerCase() === 'anode' ? 'CA' : 'CC';

  const { physical } = getComponentCatalogMeta(comp);
  const segPins = buildSevenSegmentPhysicalPins(physical);
  const pinsMarkup = segPins.map((pin) => {
    const isPower = pin.role === 'power' || (!pin.role && pin.signal === 'COM');
    const isGround = pin.role === 'ground';
    const isNc = pin.role === 'nc';
    const legColor = isPower ? '#F87171' : isGround ? '#94A3B8' : isNc ? '#475569' : '#CBD5E1';
    const signalColor = isPower ? '#F87171' : isGround ? '#94A3B8' : isNc ? '#475569' : '#38BDF8';
    return `
      <line x1="${pin.x}" y1="${pin.leadStartY}" x2="${pin.x}" y2="${pin.leadEndY}" stroke="${legColor}" stroke-width="2" stroke-linecap="round"/>
      <text x="${pin.x}" y="${pin.numY}" text-anchor="middle" dominant-baseline="central" font-size="6.8" font-family="ui-monospace, monospace" font-weight="700" fill="${isNc ? '#475569' : '#94A3B8'}">${pin.pinNumber}</text>
      <text x="${pin.x}" y="${pin.labelY}" text-anchor="middle" dominant-baseline="central" font-size="6.5" font-family="ui-monospace, monospace" font-weight="700" fill="${signalColor}">${escapeXml(pin.signal)}</text>
    `;
  }).join('');

  const faultBadge = resolved.hasOvercurrentFault
    ? `<g data-seg-fault="true" transform="translate(52, -13)">
        <circle r="7" fill="#450A0A" stroke="#EF4444" stroke-width="1.2"/>
        <text x="0" y="0.5" text-anchor="middle" dominant-baseline="central" font-size="8.5" font-weight="800" font-family="ui-monospace, monospace" fill="#FCA5A5">!</text>
      </g>`
    : '';

  return `
    ${pinsMarkup}
    <rect x="${SEVEN_SEGMENT_PHYSICAL_BOUNDS.bodyX}" y="${SEVEN_SEGMENT_PHYSICAL_BOUNDS.bodyY}" width="${SEVEN_SEGMENT_PHYSICAL_BOUNDS.bodyWidth}" height="${SEVEN_SEGMENT_PHYSICAL_BOUNDS.bodyHeight}" rx="4" fill="#0B1120" stroke="#475569" stroke-width="1.6"/>
    <rect x="-26" y="-23" width="52" height="46" rx="3" fill="#030712" stroke="#1E293B" stroke-width="1"/>
    <text x="-48" y="0" text-anchor="middle" dominant-baseline="central" font-size="7" font-family="ui-monospace, monospace" font-weight="700" fill="#64748B">${commonModeLabel}</text>
    ${segmentsMarkup}
    ${dpMarkup}
    ${faultBadge}
  `;
}

function renderLabPrimitivePhysicalBody(comp: Component, simSummary?: any): string | null {
  const defId = (comp.definitionId || '').toLowerCase();
  const p = comp.properties || {};

  switch (defId) {
    case 'potentiometer': {
      const wiper = Math.min(
        1,
        Math.max(0, Number(p.wiperPosition ?? p.position ?? p.wiper_position ?? p.wiper ?? 0.5)),
      );
      const angle = -135 + wiper * 270;
      return `
        <line x1="-40" y1="0" x2="-16" y2="0" stroke="#94A3B8" stroke-width="2.2"/>
        <line x1="16" y1="0" x2="40" y2="0" stroke="#94A3B8" stroke-width="2.2"/>
        <rect x="-18" y="-14" width="36" height="28" rx="4" fill="#1D4ED8" stroke="#60A5FA" stroke-width="1.4"/>
        <circle cx="0" cy="0" r="10" fill="#0F172A" stroke="#CBD5E1" stroke-width="1.2"/>
        <g transform="rotate(${angle})">
          <line x1="0" y1="0" x2="0" y2="-8" stroke="#FBBF24" stroke-width="2.2" stroke-linecap="round"/>
        </g>
        <text x="0" y="21" text-anchor="middle" font-size="8" font-family="ui-monospace, monospace" fill="#94A3B8">${Math.round(wiper * 100)}%</text>
      `;
    }
    case 'fuse': {
      return `
        <line x1="-40" y1="0" x2="-22" y2="0" stroke="#94A3B8" stroke-width="2.2"/>
        <line x1="22" y1="0" x2="40" y2="0" stroke="#94A3B8" stroke-width="2.2"/>
        <rect x="-22" y="-8" width="44" height="16" rx="2" fill="#0F172A" fill-opacity="0.7" stroke="#94A3B8" stroke-width="1.2"/>
        <rect x="-22" y="-8.5" width="9" height="17" rx="1.5" fill="#CBD5E1"/>
        <rect x="13" y="-8.5" width="9" height="17" rx="1.5" fill="#CBD5E1"/>
        <path d="M -13 0 Q 0 -3 13 0" fill="none" stroke="${p.broken ? '#EF4444' : '#E2E8F0'}" stroke-width="1.2" ${p.broken ? 'stroke-dasharray="3 3"' : ''}/>
      `;
    }
    case 'function_generator': {
      const wf = String(p.waveform || 'sine').toUpperCase().slice(0, 3);
      return `
        <line x1="-40" y1="0" x2="-26" y2="0" stroke="#64748B" stroke-width="2.2"/>
        <line x1="26" y1="0" x2="40" y2="0" stroke="#F87171" stroke-width="2.2"/>
        <rect x="-26" y="-20" width="52" height="40" rx="4" fill="#0F172A" stroke="#38BDF8" stroke-width="1.5"/>
        <rect x="-20" y="-14" width="40" height="16" rx="2" fill="#0B1120" stroke="#1E3A5F" stroke-width="1"/>
        <text x="0" y="-3" text-anchor="middle" font-size="8" font-family="ui-monospace, monospace" font-weight="700" fill="#FBBF24">${escapeXml(wf)}</text>
        <circle cx="-11" cy="11" r="4" fill="#1E293B" stroke="#64748B" stroke-width="1"/>
        <circle cx="11" cy="11" r="4" fill="#1E293B" stroke="#64748B" stroke-width="1"/>
      `;
    }
    case 'digital_clock': {
      return `
        <line x1="18" y1="0" x2="40" y2="0" stroke="#38BDF8" stroke-width="2.2"/>
        <rect x="-24" y="-16" width="42" height="32" rx="4" fill="#111827" stroke="#38BDF8" stroke-width="1.5"/>
        <path d="M -17 6 L -11 6 L -11 -6 L -4 -6 L -4 6 L 3 6 L 3 -6 L 10 -6 L 10 6" fill="none" stroke="#38BDF8" stroke-width="1.6"/>
      `;
    }
    case 'vcc': {
      return `
        <line x1="0" y1="-2" x2="0" y2="20" stroke="#EF4444" stroke-width="2.2"/>
        <rect x="-12" y="-14" width="24" height="13" rx="2" fill="#7F1D1D" stroke="#F87171" stroke-width="1.2"/>
        <text x="0" y="-5" text-anchor="middle" font-size="7.5" font-family="ui-monospace, monospace" font-weight="700" fill="#FEE2E2">+${Number(p.voltage ?? 5)}V</text>
      `;
    }
    case 'logic_toggle': {
      const hi = Number(p.logicState ?? 0) === 1;
      return `
        <line x1="16" y1="0" x2="40" y2="0" stroke="${hi ? '#34D399' : '#64748B'}" stroke-width="2.2"/>
        <rect x="-24" y="-15" width="40" height="30" rx="4" fill="#1E293B" stroke="${hi ? '#34D399' : '#475569'}" stroke-width="1.5"/>
        <rect x="${hi ? '-4' : '-20'}" y="-11" width="16" height="22" rx="3" fill="${hi ? '#059669' : '#334155'}"/>
        <text x="${hi ? '4' : '-12'}" y="3" text-anchor="middle" font-size="10" font-family="ui-monospace, monospace" font-weight="700" fill="#F8FAFC">${hi ? '1' : '0'}</text>
      `;
    }
    case 'logic_output': {
      const hi = Number(p.logicState ?? 0) === 1;
      return `
        <line x1="-40" y1="0" x2="-18" y2="0" stroke="${hi ? '#34D399' : '#64748B'}" stroke-width="2.2"/>
        <circle cx="0" cy="0" r="18" fill="${hi ? '#064E3B' : '#0B1120'}" stroke="${hi ? '#34D399' : '#475569'}" stroke-width="1.8"/>
        <circle cx="0" cy="0" r="11" fill="${hi ? '#10B981' : '#334155'}" fill-opacity="${hi ? '0.9' : '1'}"/>
        <text x="0" y="1" text-anchor="middle" dominant-baseline="central" font-size="12" font-family="ui-monospace, monospace" font-weight="700" fill="#F8FAFC">${hi ? '1' : '0'}</text>
      `;
    }
    case 'spdt_switch': {
      const throwB = String(p.activeThrow || 'A').toUpperCase() === 'B';
      return `
        <line x1="-40" y1="0" x2="-16" y2="0" stroke="#94A3B8" stroke-width="2"/>
        <line x1="16" y1="-20" x2="40" y2="-20" stroke="#94A3B8" stroke-width="2"/>
        <line x1="16" y1="20" x2="40" y2="20" stroke="#94A3B8" stroke-width="2"/>
        <rect x="-18" y="-24" width="36" height="48" rx="4" fill="#1E293B" stroke="#475569" stroke-width="1.4"/>
        <line x1="-10" y1="0" x2="10" y2="${throwB ? 14 : -14}" stroke="#38BDF8" stroke-width="2.5" stroke-linecap="round"/>
        <circle cx="-10" cy="0" r="3" fill="#CBD5E1"/>
        <circle cx="10" cy="-14" r="3" fill="#64748B"/>
        <circle cx="10" cy="14" r="3" fill="#64748B"/>
      `;
    }
    case 'seven_segment':
    case 'seven_segment_cc':
    case 'seven_segment_ca':
    case '7seg':
    case 'sevensegment': {
      return renderSevenSegmentPhysicalBody(comp, simSummary);
    }
    case 'logic_lamp': {
      return `
        <line x1="-40" y1="0" x2="-15" y2="0" stroke="#94A3B8" stroke-width="2"/>
        <line x1="15" y1="0" x2="40" y2="0" stroke="#94A3B8" stroke-width="2"/>
        <circle cx="0" cy="0" r="15" fill="#1E293B" stroke="#64748B" stroke-width="1.6"/>
        <circle cx="0" cy="0" r="10" fill="#FBBF24" fill-opacity="0.3" stroke="#FBBF24" stroke-width="1.2"/>
      `;
    }
    case 'buzzer': {
      return `
        <line x1="-40" y1="0" x2="-18" y2="0" stroke="#F87171" stroke-width="2"/>
        <line x1="18" y1="0" x2="40" y2="0" stroke="#64748B" stroke-width="2"/>
        <circle cx="0" cy="0" r="18" fill="#111827" stroke="#475569" stroke-width="1.6"/>
        <circle cx="0" cy="0" r="5" fill="#CBD5E1"/>
        <text x="-10" y="-6" font-size="8" font-family="ui-monospace, monospace" font-weight="700" fill="#F87171">+</text>
      `;
    }
    case 'cro_probe': {
      const ch = String(p.channel || 'CH1').toUpperCase();
      const chColor = ch === 'CH2' ? '#38BDF8' : ch === 'CH3' ? '#34D399' : ch === 'CH4' ? '#F472B6' : '#FBBF24';
      return `
        <line x1="0" y1="2" x2="0" y2="20" stroke="${chColor}" stroke-width="2.2"/>
        <rect x="-12" y="-22" width="24" height="24" rx="3" fill="#0F172A" stroke="${chColor}" stroke-width="1.6"/>
        <text x="0" y="-7" text-anchor="middle" font-size="7.5" font-family="ui-monospace, monospace" font-weight="700" fill="${chColor}">${escapeXml(ch)}</text>
      `;
    }
    case 'multimeter_dmm': {
      return `
        <line x1="-20" y1="12" x2="-20" y2="20" stroke="#EF4444" stroke-width="2.2"/>
        <line x1="20" y1="12" x2="20" y2="20" stroke="#64748B" stroke-width="2.2"/>
        <rect x="-20" y="-24" width="40" height="40" rx="6" fill="#0d7758" stroke="#084f3a" stroke-width="1.3"/>
        <rect x="-16.5" y="-20.5" width="33" height="33" rx="4" fill="#171b21" stroke="#090b0f" stroke-width="0.9"/>
        <rect x="-12.5" y="-17.5" width="25" height="9" rx="1.6" fill="#8fa190" stroke="#a6b0ba" stroke-width="1"/>
        <text x="0" y="-11" text-anchor="middle" font-size="5" font-family="ui-monospace, monospace" font-weight="800" fill="#111c16">830L</text>
        <circle cx="-10" cy="-5.8" r="1.4" fill="#d8dde2"/>
        <circle cx="10" cy="-5.8" r="1.4" fill="#eab308"/>
        <circle cx="0" cy="2" r="7.2" fill="#252b34" stroke="#475569" stroke-width="0.9"/>
        <line x1="0" y1="-4.5" x2="0" y2="8.5" stroke="#cbd5e1" stroke-width="1.8" stroke-linecap="round" transform="rotate(-35 0 2)"/>
        <circle cx="-8.5" cy="10.2" r="1.5" fill="#0b0e12" stroke="#64748b" stroke-width="0.7"/>
        <circle cx="0" cy="10.2" r="1.5" fill="#0b0e12" stroke="#94a3b8" stroke-width="0.7"/>
        <circle cx="8.5" cy="10.2" r="1.5" fill="#0b0e12" stroke="#ef4444" stroke-width="0.7"/>
      `;
    }
    case 'logic_analyzer_probe': {
      return `
        <line x1="0" y1="0" x2="0" y2="20" stroke="#34D399" stroke-width="2.2"/>
        <rect x="-13" y="-22" width="26" height="22" rx="3" fill="#0F172A" stroke="#34D399" stroke-width="1.5"/>
        <path d="M -8 -7 L -4 -7 L -4 -15 L 2 -15 L 2 -7 L 8 -7" fill="none" stroke="#34D399" stroke-width="1.6"/>
      `;
    }
    case 'logic_probe': {
      return `
        <line x1="-40" y1="0" x2="-22" y2="0" stroke="#94A3B8" stroke-width="2"/>
        <rect x="-22" y="-8" width="54" height="16" rx="4" fill="#1E293B" stroke="#475569" stroke-width="1.5"/>
        <circle cx="-4" cy="0" r="2.6" fill="#EF4444"/>
        <circle cx="8" cy="0" r="2.6" fill="#FBBF24"/>
        <circle cx="20" cy="0" r="2.6" fill="#34D399"/>
      `;
    }
    default:
      return null;
  }
}

export function canRenderPhysicalOverride(comp: Component): boolean {
  const defId = (comp.definitionId || '').toLowerCase();
  if (isSevenSegmentDefinitionId(defId) || isSevenSegmentPackageOrShape(comp)) {
    return true;
  }
  if (isOscillatorModuleComponent(comp)) {
    return true;
  }
  if (
    [
      'potentiometer',
      'fuse',
      'function_generator',
      'digital_clock',
      'vcc',
      'logic_toggle',
      'logic_output',
      'spdt_switch',
      'logic_lamp',
      'buzzer',
      'cro_probe',
      'multimeter_dmm',
      'logic_analyzer_probe',
      'logic_probe',
    ].includes(defId)
  ) {
    return true;
  }
  const catId = String((comp.definition as any)?.categoryId || '');
  const pinCount = comp.pins?.length || (comp.definition as any)?.pins?.length || 0;
  const { physical } = getComponentCatalogMeta(comp);
  const kind = classifyPhysicalKind(comp.definitionId || '', catId, pinCount, physical);
  return kind !== 'other' && kind !== 'ground';
}

/**
 * Generates a flat-vector physical SVG matching the exact `viewBox` and pin coordinates
 * of the component's schematic definition (guaranteed zero wire shift on mode toggle).
 */
export function buildPhysicalComponentSvg(
  comp: Component,
  options: PhysicalRenderOptions = {}
): string | null {
  const defId = comp.definitionId || '';
  const dims = getComponentSvgDimensions(comp, 'physical');
  if (isSevenSegmentPackageOrShape(comp)) {
    const segBody = renderSevenSegmentPhysicalBody(comp, options.simSummary);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${dims.minX} ${dims.minY} ${dims.width} ${dims.height}" width="${dims.width}" height="${dims.height}" overflow="visible" data-render-mode="physical">${segBody}</svg>`;
  }

  if (isOscillatorModuleComponent(comp)) {
    const oscBody = renderOscillatorXo4PhysicalBody(comp);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${dims.minX} ${dims.minY} ${dims.width} ${dims.height}" width="${dims.width}" height="${dims.height}" overflow="visible" data-render-mode="physical">${oscBody}</svg>`;
  }

  const labBody = renderLabPrimitivePhysicalBody(comp, options.simSummary);
  if (labBody !== null) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${dims.minX} ${dims.minY} ${dims.width} ${dims.height}" width="${dims.width}" height="${dims.height}" overflow="visible" data-render-mode="physical">${labBody}</svg>`;
  }

  const catId = String((comp.definition as any)?.categoryId || '');
  const pins = getLocalPinCoords(comp);
  const { physical, schematic } = getComponentCatalogMeta(comp);
  const kind = classifyPhysicalKind(defId, catId, pins.length, physical);
  if (kind === 'other' || kind === 'ground') return null;

  let body = '';
  switch (kind) {
    case 'resistor':
      body = renderResistorBody(comp, pins);
      break;
    case 'inductor':
      body = renderInductorBody(comp, pins);
      break;
    case 'capacitor':
      body = renderCapacitorBody(comp, pins);
      break;
    case 'led':
      body = renderLedBody(comp, pins, options.simMetrics);
      break;
    case 'diode':
      body = renderDiodeBody(comp, pins);
      break;
    case 'transistor_bjt':
      body = renderTransistorBody(comp, pins, false);
      break;
    case 'transistor_fet':
      body = renderTransistorBody(comp, pins, true);
      break;
    case 'oscillator':
      body = renderOscillatorXo4PhysicalBody(comp);
      break;
    case 'ic': {
      if (usesPhysicalDipLayout(comp) && Array.isArray(physical?.pinMap) && physical!.pinMap.length > 0) {
        body = renderDipIcBody(comp);
        break;
      }
      const gateKey =
        resolveLogicGateKey(defId) ||
        (String(schematic?.shape || '').toLowerCase() === 'gate'
          ? resolveLogicGateKey(schematic?.gateType || '') || 'and'
          : null);
      if (gateKey && !usesPhysicalDipLayout(comp)) {
        body = renderLogicGatePhysicalSymbol(comp, pins, gateKey);
        break;
      }
      if (!usesPhysicalDipLayout(comp)) return null;
      body = renderDipIcBody(comp);
      break;
    }
    case 'source':
      body = renderSourceBody(comp, pins);
      break;
    default:
      return null;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${dims.minX} ${dims.minY} ${dims.width} ${dims.height}" width="${dims.width}" height="${dims.height}" overflow="visible" data-render-mode="physical">${body}</svg>`;
}

/**
 * Cache key capturing every property that affects a component's physical SVG artwork.
 */
export function getPhysicalRenderKey(comp: Component): string {
  const p = comp.properties || {};
  const sim = p._sim || {};
  return [
    comp.definitionId,
    p.resistance ?? '',
    p.tolerance ?? '',
    p.powerRating ?? '',
    p.inductance ?? '',
    p.coreType ?? '',
    p.turns ?? '',
    p.coilLengthMm ?? '',
    p.coilRadiusMm ?? '',
    p.capacitance ?? '',
    p.capType ?? '',
    p.maxVoltage ?? p.voltageRating ?? '',
    p.ledColor ?? p.color ?? '',
    p.segmentColor ?? '',
    p.commonMode ?? '',
    p.maxCurrent ?? '',
    p.icPartNumber ?? '',
    p.icGateUnit ?? '',
    p.wiperPosition ?? '',
    p.logicState ?? '',
    p.activeThrow ?? '',
    p.closed ?? '',
    p.state ?? '',
    p.waveform ?? '',
    p.frequency ?? '',
    p.channel ?? '',
    p.voltage ?? '',
    p.broken ? '1' : '0',
    Math.round(Number(sim.currentMa ?? 0) * 10),
    SCHEMATIC_THEME.stroke.symbolWidthPx,
    (comp.pins || []).map((pin: any) => pin.name).join(','),
  ].join('|');
}
