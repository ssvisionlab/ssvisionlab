import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  ChevronRight,
  Layers,
  ShieldCheck,
  ArrowLeft,
  Cpu,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Lock,
  Loader2,
  AlertCircle,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import {
  ExpandedIcEntry,
  expandXRayCircuitInPlace,
} from '../../electronics/customIc/xrayExpand';
import {
  CustomIcDefinition,
  MAX_XRAY_DRILL_DEPTH,
  canPeekCustomIc,
  customPortsToRawIcPins,
  isCustomIcComponent,
  isPortComponent,
  normalizeCustomIcVisibility,
} from '../../electronics/customIc/customIcSchema';
import {
  XRAY_MAX_ZOOM,
  XRAY_MIN_ZOOM,
  XRAY_VIEWPORT_PADDING_PX,
  computeXRayCameraViewBox,
  fetchUnifiedIcInternals,
  formatXRayBreadcrumbLabel,
  getCurrentAuthorId,
  getCurrentAuthorName,
  isInspectableXRayComponent,
  isRawUuid,
  isValidInternalsEndpointId,
  normalizeInternalCircuit,
} from '../../electronics/customIc/customIcService';
import {
  findCatalogIcInfo,
  getCatalogIcExtras,
  isCatalogIcComponent,
} from '../../storage/catalogClient';
import { resolveCustomIcSnapshot } from '../../electronics/customIc/subcircuitFlattener';
import {
  SCHEMATIC_LABEL_HALO_STYLE,
  SCHEMATIC_THEME,
  buildStandardIcBlockLayout,
  getShortIcTitle,
  resolveGateKind,
} from '../../editor/workspace/schematicTheme';
import {
  PinKeepoutInfo,
  Point2D,
  Rect2D,
  assignConnectedWireNetKeys,
  buildSvgPathWithJumps,
  computeNonOverlappingWirePolylines,
  computeWireJunctionDots,
  simplifyOverlappingBusSegments,
} from '../../editor/workspace/schematicAnnotations';
import { ComponentRegistry } from '../../electronics/component/ComponentRegistry';

export {
  XRAY_MIN_ZOOM,
  XRAY_MAX_ZOOM,
  XRAY_VIEWPORT_PADDING_PX,
  computeXRayCameraViewBox,
  formatXRayBreadcrumbLabel,
};

function formatVoltage(volts: number): string {
  if (!Number.isFinite(volts)) return '0V';
  const abs = Math.abs(volts);
  if (abs < 1) return `${(volts * 1000).toFixed(0)}mV`;
  return `${volts.toFixed(abs >= 10 ? 1 : 2)}V`;
}

function rotateLocalPoint(pt: { x: number; y: number }, deg: number): { x: number; y: number } {
  const norm = ((Math.round(deg) % 360) + 360) % 360;
  if (norm === 0) return pt;
  const rad = (norm * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: Math.round((pt.x * cos - pt.y * sin) * 100) / 100,
    y: Math.round((pt.x * sin + pt.y * cos) * 100) / 100,
  };
}

function isOutputSidePortComp(comp: any): boolean {
  if (!isPortComponent(comp)) return false;
  const dir = String(comp?.properties?.direction || comp?.metadata?.direction || '').toUpperCase();
  const side = String(comp?.properties?.side || comp?.metadata?.side || '').toLowerCase();
  return dir === 'OUT' || dir === 'OUTPUT' || side === 'right';
}

type XRayGateKind =
  | 'and'
  | 'nand'
  | 'or'
  | 'nor'
  | 'xor'
  | 'xnor'
  | 'not'
  | 'buffer'
  | 'tri_state_buffer';

const XRAY_DIRECT_GATE_MAP: Readonly<Record<string, XRayGateKind>> = {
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
  cmos_not: 'not',
  cmos_nand: 'nand',
  cmos_nor: 'nor',
  inverter: 'not',
  inv: 'not',
  buffer: 'buffer',
  buffer_gate: 'buffer',
  buf: 'buffer',
  tri_state_buffer: 'tri_state_buffer',
};

const XRAY_GATE_DISPLAY_LABELS: Readonly<Record<XRayGateKind, string>> = {
  and: 'AND',
  nand: 'NAND',
  or: 'OR',
  nor: 'NOR',
  xor: 'XOR',
  xnor: 'XNOR',
  not: 'NOT',
  buffer: 'BUF',
  tri_state_buffer: 'BUF',
};

function inferXRayGateKindFromText(text: string): XRayGateKind | null {
  const s = text.toLowerCase();
  if (s.includes('xnor')) return 'xnor';
  if (s.includes('xor')) return 'xor';
  if (s.includes('nand')) return 'nand';
  if (s.includes('nor')) return 'nor';
  if (s.includes('tri_state') || s.includes('tristate') || s.includes('3state')) return 'tri_state_buffer';
  if (s.includes('buffer') || s === 'buf') return 'buffer';
  if (s.includes('not') || s.includes('inverter') || s === 'inv') return 'not';
  if (s.includes('and')) return 'and';
  if (s.includes('or')) return 'or';
  return null;
}

function resolveXRaySingleGateKind(comp: any, registry?: ComponentRegistry): XRayGateKind | null {
  if (!comp) return null;
  const defLower = String(comp?.definitionId || '').trim().toLowerCase();
  const refLower = String(comp?.icId || comp?.refSlug || comp?.metadata?.icId || comp?.metadata?.refSlug || '')
    .trim()
    .toLowerCase();
  // Never collapse full multi-gate DIP IC packages into a single gate symbol
  if (/(?:sn)?74(?:hc|ls)?(?:00|02|04|08|32|86|266)|cd40\d+/i.test(defLower) || /(?:sn)?74(?:hc|ls)?(?:00|02|04|08|32|86|266)|cd40\d+/i.test(refLower)) {
    return null;
  }
  const direct = XRAY_DIRECT_GATE_MAP[defLower] || XRAY_DIRECT_GATE_MAP[refLower];
  if (direct) return direct;

  const sharedKind = resolveGateKind(comp);
  if (sharedKind) return sharedKind;

  const regDef = resolveRegistryDefForNestedComp(comp, registry);
  const schematic =
    comp?.schematic ||
    comp?.metadata?.schematic ||
    regDef?.metadata?.schematic;
  const shape = String(schematic?.shape || comp?.metadata?.renderType || regDef?.metadata?.renderType || '')
    .trim()
    .toLowerCase();
  if (shape === 'ic_box') return null;
  if (shape === 'gate') {
    const candidate = `${schematic?.gateType || ''} ${defLower} ${comp?.name || ''} ${regDef?.displayName || ''}`;
    return inferXRayGateKindFromText(candidate) || 'and';
  }
  return null;
}

const WIRE_DERIVED_OUTPUT_TOKENS = new Set([
  'Y',
  'OUT',
  'Q',
  'Q_BAR',
  'QBAR',
  'QB',
  'QN',
  'CO',
  'COUT',
  'RCO',
  'SUM',
  'DIFF',
  'BORR',
  'SO',
  'SOUT',
  'Z',
  'VO',
  'VOUT',
]);

const WIRE_DERIVED_INPUT_TOKENS = new Set([
  'A',
  'B',
  'C',
  'D',
  'IN',
  'IN+',
  'IN-',
  'S',
  'R',
  'SET',
  'RST',
  'RST_N',
  'CLR',
  'CLR_N',
  'CLK',
  'CP',
  'EN',
  'EN_N',
  'OE',
  'OE_N',
  'SI',
  'SR',
  'SL',
  'TRIG',
  'THRS',
  'CV',
  'SEL',
]);

function isDerivedOutputPinName(rawName: string, drivenOnly: boolean): boolean {
  const upper = rawName.trim().toUpperCase();
  if (
    WIRE_DERIVED_OUTPUT_TOKENS.has(upper) ||
    /^OUT\d*$/.test(upper) ||
    /^Y\d+$/.test(upper) ||
    /^Q\d+(_N|_BAR)?$/.test(upper)
  ) {
    return true;
  }
  if (
    WIRE_DERIVED_INPUT_TOKENS.has(upper) ||
    /^IN\d*$/.test(upper) ||
    /^[ABCDI]\d+$/.test(upper) ||
    /^SEL\d*$/.test(upper) ||
    /^S\d+$/.test(upper)
  ) {
    return false;
  }
  return drivenOnly;
}

function resolveRegistryDefForNestedComp(comp: any, registry?: ComponentRegistry): any {
  if (!comp || !registry) return null;
  const candidateIds = [
    comp.definitionId,
    comp.icId,
    comp.componentId,
    comp.metadata?.icId,
    comp.metadata?.componentId,
    comp.metadata?.customIcRef?.icId,
    comp.metadata?.customIcSnapshot?.id,
    comp.metadata?.dbId,
    comp.metadata?.customIcId,
  ]
    .map((v) => String(v || '').trim())
    .filter(Boolean);

  for (const cid of candidateIds) {
    const direct = registry.getComponent(cid);
    if (direct) return direct;
  }

  const candidateNames = [
    comp.metadata?.customIcRef?.displayName,
    comp.metadata?.customIcSnapshot?.displayName,
    comp.metadata?.displayName,
    comp.displayName,
    comp.properties?.displayName,
    comp.name,
  ]
    .map((v) => String(v || '').trim().toLowerCase())
    .filter((v) => v.length > 0 && !isRawUuid(v));

  const all = registry.getAllComponents?.() || [];
  for (const def of all as any[]) {
    const dMeta = def?.metadata || {};
    if (
      candidateIds.some(
        (cid) =>
          def.id === cid ||
          dMeta.dbId === cid ||
          dMeta.customIcId === cid ||
          dMeta.icId === cid
      )
    ) {
      return def;
    }
  }
  if (candidateNames.length > 0) {
    for (const def of all as any[]) {
      const defName = String(def?.displayName || '').trim().toLowerCase();
      if (defName && candidateNames.includes(defName)) {
        return def;
      }
    }
  }
  return null;
}

function derivePortsFromWires(compId: string, wires?: readonly any[]): any[] {
  if (!compId || !Array.isArray(wires) || wires.length === 0) return [];
  const seen = new Map<string, { name: string; asFrom: boolean; asTo: boolean }>();
  for (const w of wires) {
    if (w?.from === compId) {
      const pin = String(w.fromPin || '').trim();
      if (pin) {
        const key = pin.toUpperCase();
        const prev = seen.get(key);
        seen.set(key, { name: prev?.name || pin, asFrom: true, asTo: Boolean(prev?.asTo) });
      }
    }
    if (w?.to === compId) {
      const pin = String(w.toPin || '').trim();
      if (pin) {
        const key = pin.toUpperCase();
        const prev = seen.get(key);
        seen.set(key, { name: prev?.name || pin, asFrom: Boolean(prev?.asFrom), asTo: true });
      }
    }
  }
  if (seen.size === 0) return [];

  const left: string[] = [];
  const right: string[] = [];
  for (const entry of seen.values()) {
    if (isDerivedOutputPinName(entry.name, entry.asFrom && !entry.asTo)) {
      right.push(entry.name);
    } else {
      left.push(entry.name);
    }
  }

  const sortPins = (a: string, b: string) => {
    const au = a.toUpperCase();
    const bu = b.toUpperCase();
    if (au === 'CLK' || au === 'CP') return 1;
    if (bu === 'CLK' || bu === 'CP') return -1;
    return au.localeCompare(bu, undefined, { numeric: true });
  };
  left.sort(sortPins);
  right.sort(sortPins);

  const ports: any[] = [];
  left.forEach((name, idx) => {
    ports.push({ id: name, name, direction: 'IN', side: 'left', order: idx });
  });
  right.forEach((name, idx) => {
    ports.push({ id: name, name, direction: 'OUT', side: 'right', order: idx });
  });
  return ports;
}

export function resolveNestedIcPorts(
  comp: any,
  registry?: ComponentRegistry,
  wires?: readonly any[]
): any[] {
  const metaPorts =
    comp?.metadata?.customIcRef?.ports ||
    comp?.metadata?.customIcSnapshot?.ports ||
    comp?.metadata?.ports ||
    comp?.ports ||
    comp?.pins;
  if (Array.isArray(metaPorts) && metaPorts.length > 0) {
    return metaPorts.map((p: any, idx: number) => ({
      id: String(p?.id || p?.name || `P${idx + 1}`),
      name: String(p?.name || p?.id || `P${idx + 1}`),
      direction: p?.direction || 'BIDIR',
      side: p?.side || (idx % 2 === 0 ? 'left' : 'right'),
      order: typeof p?.order === 'number' ? p.order : idx,
      ...(p?.clock ? { clock: true } : {}),
    }));
  }

  const regDef = resolveRegistryDefForNestedComp(comp, registry);
  const regMeta = regDef?.metadata;
  const regPorts = regMeta?.ports || regMeta?.customIcRef?.ports;
  if (Array.isArray(regPorts) && regPorts.length > 0) {
    return regPorts;
  }

  // Fallback to loaded /api/catalog metadata cache by id, dbId, or displayName
  const lookupKeys = [
    comp?.definitionId,
    comp?.icId,
    comp?.componentId,
    comp?.metadata?.icId,
    comp?.metadata?.componentId,
    comp?.metadata?.customIcRef?.icId,
    comp?.metadata?.dbId,
    comp?.metadata?.customIcId,
    comp?.metadata?.customIcRef?.displayName,
    comp?.metadata?.displayName,
    comp?.displayName,
    comp?.name,
  ]
    .map((v) => String(v || '').trim())
    .filter(Boolean);
  for (const key of lookupKeys) {
    const info = findCatalogIcInfo(key);
    if (info?.ports && info.ports.length > 0) {
      return info.ports;
    }
  }

  // Final fallback: derive left inputs / right outputs from connected wire pin names
  return derivePortsFromWires(String(comp?.id || ''), wires);
}

function getNestedCompRawPorts(
  comp: any,
  registry?: ComponentRegistry,
  wires?: readonly any[]
): any[] {
  return resolveNestedIcPorts(comp, registry, wires);
}

function isNestedIcWithLock(comp: any, registry?: ComponentRegistry): boolean {
  if (!comp) return false;
  const meta = comp.metadata || {};
  const regDef = resolveRegistryDefForNestedComp(comp, registry);
  const regMeta = regDef?.metadata || {};
  const extras = getCatalogIcExtras(regDef?.id || comp.definitionId);
  const inspectableFlag = meta.inspectable ?? regMeta.inspectable ?? extras?.inspectable;
  if (inspectableFlag === false) return true;
  const visibility = normalizeCustomIcVisibility(
    meta.customIcRef?.visibility ??
      meta.customIcSnapshot?.visibility ??
      meta.customIcVisibility ??
      meta.visibility ??
      regMeta.customIcVisibility ??
      regMeta.visibility ??
      extras?.visibility ??
      'public_open'
  );
  return !canPeekCustomIc(
    {
      visibility,
      authorId: meta.customIcRef?.authorId ?? meta.customIcSnapshot?.authorId ?? meta.customIcAuthorId ?? regMeta.customIcAuthorId,
      author: meta.customIcRef?.author ?? meta.customIcSnapshot?.author ?? meta.customIcAuthor ?? regMeta.customIcAuthor,
    },
    getCurrentAuthorId(),
    getCurrentAuthorName()
  );
}

function resolveXRayPinWorldPos(
  comp: any,
  pinName?: string,
  registry?: ComponentRegistry,
  wires?: readonly any[]
): { x: number; y: number } {
  const cx = comp?.transform?.position?.x ?? 0;
  const cy = comp?.transform?.position?.y ?? 0;
  const rot = Number(comp?.transform?.rotation ?? 0);
  const defLower = String(comp?.definitionId || '').toLowerCase();
  const pin = String(pinName || '').trim().toUpperCase();

  let local = { x: 0, y: 0 };

  const gateKind = resolveXRaySingleGateKind(comp, registry);
  if (defLower === 'port') {
    if (rot === 0 && isOutputSidePortComp(comp)) {
      return { x: cx - 40, y: cy };
    }
    local = { x: 40, y: 0 };
  } else if (
    gateKind === 'xor' ||
    gateKind === 'xnor' ||
    gateKind === 'and' ||
    gateKind === 'nand' ||
    gateKind === 'or' ||
    gateKind === 'nor'
  ) {
    if (pin === 'Y' || pin === 'OUT' || pin === 'Q' || pin === '3') {
      local = { x: 30, y: 0 };
    } else if (pin === 'B' || pin === 'IN2' || pin === '2') {
      local = { x: -30, y: 10 };
    } else {
      local = { x: -30, y: -10 };
    }
  } else if (gateKind === 'not' || gateKind === 'buffer' || gateKind === 'tri_state_buffer') {
    if (pin === 'Y' || pin === 'OUT' || pin === 'Q' || pin === '2') {
      local = { x: 30, y: 0 };
    } else if (gateKind === 'tri_state_buffer' && (pin === 'OE' || pin === 'EN' || pin === 'ENABLE')) {
      local = { x: 0, y: 20 };
    } else {
      local = { x: -30, y: 0 };
    }
  } else if (defLower === 'npn_transistor' || defLower === 'pnp_transistor') {
    if (pin === 'C' || pin === 'COLLECTOR' || pin === '1') {
      local = { x: 20, y: -20 };
    } else if (pin === 'E' || pin === 'EMITTER' || pin === '3') {
      local = { x: 20, y: 20 };
    } else {
      local = { x: -20, y: 0 };
    }
  } else if (
    defLower === 'n_mosfet_enh' ||
    defLower === 'p_mosfet_enh' ||
    defLower === 'n_mosfet_dep' ||
    defLower === 'p_mosfet_dep'
  ) {
    if (pin === 'D' || pin === 'DRAIN' || pin === '1') {
      local = { x: 20, y: -20 };
    } else if (pin === 'S' || pin === 'SOURCE' || pin === '3') {
      local = { x: 20, y: 20 };
    } else {
      local = { x: -20, y: 0 };
    }
  } else if (defLower === 'op_amp' || defLower === 'comparator') {
    if (pin === 'OUT' || pin === 'Y' || pin === 'VO' || pin === '6') {
      local = { x: 40, y: 0 };
    } else if (pin === 'IN-' || pin === '-' || pin === 'INV' || pin === '2') {
      local = { x: -40, y: 20 };
    } else if (pin === 'V+' || pin === 'VCC' || pin === 'VDD' || pin === '7') {
      local = { x: 0, y: -40 };
    } else if (pin === 'V-' || pin === 'VEE' || pin === 'VSS' || pin === '4') {
      local = { x: 0, y: 40 };
    } else {
      local = { x: -40, y: -20 };
    }
  } else if (defLower === 'potentiometer') {
    if (pin === '2' || pin === 'W' || pin === 'WIPER' || pin === 'MID') {
      local = { x: 0, y: -20 };
    } else if (pin === '3' || pin === 'B' || pin === 'RIGHT') {
      local = { x: 40, y: 0 };
    } else {
      local = { x: -40, y: 0 };
    }
  } else if (
    defLower === 'resistor' ||
    defLower === 'capacitor' ||
    defLower === 'inductor' ||
    defLower === 'diode' ||
    defLower === 'led' ||
    defLower === 'zener_diode' ||
    defLower === 'fuse'
  ) {
    if (pin === '2' || pin === 'B' || pin === 'OUT' || pin === 'CATHODE' || pin === 'K' || pin === '-') {
      local = { x: 40, y: 0 };
    } else {
      local = { x: -40, y: 0 };
    }
  } else if (defLower === 'dc_voltage' || defLower === 'dc_current' || defLower === 'ac_source') {
    if (pin === '2' || pin === '-' || pin === 'NEG' || pin === 'GND') {
      local = { x: 0, y: 40 };
    } else {
      local = { x: 0, y: -40 };
    }
  } else if (defLower === 'vcc' || defLower === 'vdd') {
    local = { x: 0, y: 16 };
  } else if (defLower === 'vee' || defLower === 'vss') {
    local = { x: 0, y: -16 };
  } else if (defLower === 'ground') {
    local = { x: 0, y: -16 };
  } else {
    const ports = getNestedCompRawPorts(comp, registry, wires);
    if (ports.length > 0) {
      const layout = buildStandardIcBlockLayout(customPortsToRawIcPins(ports));
      const matched = layout.pins.find(
        (lp) =>
          String(lp.pin.id || '').toUpperCase() === pin ||
          String(lp.pin.name || '').toUpperCase() === pin
      );
      if (matched) {
        local = { x: matched.leadStart.x, y: matched.leadStart.y };
      }
    }
  }

  const rotated = rotateLocalPoint(local, rot);
  return { x: cx + rotated.x, y: cy + rotated.y };
}

function collectXRayRoutingGeometry(
  components: readonly any[],
  registry?: ComponentRegistry,
  wires?: readonly any[]
): {
  obstacles: Rect2D[];
  avoidPins: Point2D[];
  pinKeepouts: PinKeepoutInfo[];
} {
  const obstacles: Rect2D[] = [];
  const avoidPins: Point2D[] = [];
  const pinKeepouts: PinKeepoutInfo[] = [];

  const toWorldRect = (
    cx: number,
    cy: number,
    rot: number,
    lx: number,
    ly: number,
    lw: number,
    lh: number
  ): Rect2D => {
    const corners = [
      rotateLocalPoint({ x: lx, y: ly }, rot),
      rotateLocalPoint({ x: lx + lw, y: ly }, rot),
      rotateLocalPoint({ x: lx + lw, y: ly + lh }, rot),
      rotateLocalPoint({ x: lx, y: ly + lh }, rot),
    ];
    const xs = corners.map((p) => cx + p.x);
    const ys = corners.map((p) => cy + p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    return { x: minX, y: minY, width: Math.max(8, maxX - minX), height: Math.max(8, maxY - minY) };
  };

  const addPin = (
    cx: number,
    cy: number,
    rot: number,
    localTip: Point2D,
    localAnchor: Point2D,
    localOutward: Point2D
  ) => {
    const wt = rotateLocalPoint(localTip, rot);
    const wa = rotateLocalPoint(localAnchor, rot);
    const wo = rotateLocalPoint(localOutward, rot);
    const tip = { x: cx + wt.x, y: cy + wt.y };
    avoidPins.push(tip);
    pinKeepouts.push({
      tip,
      anchor: { x: cx + wa.x, y: cy + wa.y },
      outward: wo,
    });
  };

  for (const comp of components) {
    const cx = comp?.transform?.position?.x ?? 0;
    const cy = comp?.transform?.position?.y ?? 0;
    const rot = Number(comp?.transform?.rotation ?? 0);
    const defLower = String(comp?.definitionId || '').toLowerCase();

    if (defLower === 'wire_junction') {
      continue;
    }

    if (defLower === 'port') {
      if (rot === 0 && isOutputSidePortComp(comp)) {
        obstacles.push(toWorldRect(cx, cy, 0, -8, -9, 30, 18));
        addPin(cx, cy, 0, { x: -40, y: 0 }, { x: -8, y: 0 }, { x: -1, y: 0 });
      } else {
        obstacles.push(toWorldRect(cx, cy, rot, -22, -9, 30, 18));
        addPin(cx, cy, rot, { x: 40, y: 0 }, { x: 8, y: 0 }, { x: 1, y: 0 });
      }
      continue;
    }

    if (defLower === 'ground') {
      obstacles.push(toWorldRect(cx, cy, rot, -12, -4, 24, 10));
      addPin(cx, cy, rot, { x: 0, y: -16 }, { x: 0, y: -4 }, { x: 0, y: -1 });
      continue;
    }

    if (defLower === 'vcc' || defLower === 'vdd') {
      obstacles.push(toWorldRect(cx, cy, rot, -12, -12, 24, 16));
      addPin(cx, cy, rot, { x: 0, y: 16 }, { x: 0, y: 4 }, { x: 0, y: 1 });
      continue;
    }

    if (defLower === 'vee' || defLower === 'vss') {
      obstacles.push(toWorldRect(cx, cy, rot, -12, -4, 24, 16));
      addPin(cx, cy, rot, { x: 0, y: -16 }, { x: 0, y: -4 }, { x: 0, y: -1 });
      continue;
    }

    const gateKind = resolveXRaySingleGateKind(comp, registry);
    if (
      gateKind === 'xor' ||
      gateKind === 'xnor' ||
      gateKind === 'and' ||
      gateKind === 'nand' ||
      gateKind === 'or' ||
      gateKind === 'nor'
    ) {
      obstacles.push(toWorldRect(cx, cy, rot, -14, -12, 26, 24));
      addPin(cx, cy, rot, { x: -30, y: -10 }, { x: -10, y: -10 }, { x: -1, y: 0 });
      addPin(cx, cy, rot, { x: -30, y: 10 }, { x: -10, y: 10 }, { x: -1, y: 0 });
      addPin(cx, cy, rot, { x: 30, y: 0 }, { x: 12, y: 0 }, { x: 1, y: 0 });
      continue;
    }

    if (gateKind === 'not' || gateKind === 'buffer' || gateKind === 'tri_state_buffer') {
      obstacles.push(toWorldRect(cx, cy, rot, -10, -12, 22, 24));
      addPin(cx, cy, rot, { x: -30, y: 0 }, { x: -10, y: 0 }, { x: -1, y: 0 });
      addPin(cx, cy, rot, { x: 30, y: 0 }, { x: 12, y: 0 }, { x: 1, y: 0 });
      if (gateKind === 'tri_state_buffer') {
        addPin(cx, cy, rot, { x: 0, y: 20 }, { x: 0, y: 6 }, { x: 0, y: 1 });
      }
      continue;
    }

    if (
      defLower === 'npn_transistor' ||
      defLower === 'pnp_transistor' ||
      defLower === 'n_mosfet_enh' ||
      defLower === 'p_mosfet_enh' ||
      defLower === 'n_mosfet_dep' ||
      defLower === 'p_mosfet_dep'
    ) {
      obstacles.push(toWorldRect(cx, cy, rot, -14, -16, 30, 32));
      addPin(cx, cy, rot, { x: -20, y: 0 }, { x: -6, y: 0 }, { x: -1, y: 0 });
      addPin(cx, cy, rot, { x: 20, y: -20 }, { x: 14, y: -14 }, { x: 0, y: -1 });
      addPin(cx, cy, rot, { x: 20, y: 20 }, { x: 14, y: 14 }, { x: 0, y: 1 });
      continue;
    }

    if (defLower === 'op_amp' || defLower === 'comparator') {
      obstacles.push(toWorldRect(cx, cy, rot, -22, -26, 46, 52));
      addPin(cx, cy, rot, { x: -40, y: -20 }, { x: -22, y: -20 }, { x: -1, y: 0 });
      addPin(cx, cy, rot, { x: -40, y: 20 }, { x: -22, y: 20 }, { x: -1, y: 0 });
      addPin(cx, cy, rot, { x: 40, y: 0 }, { x: 24, y: 0 }, { x: 1, y: 0 });
      addPin(cx, cy, rot, { x: 0, y: -40 }, { x: 0, y: -14 }, { x: 0, y: -1 });
      addPin(cx, cy, rot, { x: 0, y: 40 }, { x: 0, y: 14 }, { x: 0, y: 1 });
      continue;
    }

    if (defLower === 'potentiometer') {
      obstacles.push(toWorldRect(cx, cy, rot, -20, -12, 40, 24));
      addPin(cx, cy, rot, { x: -40, y: 0 }, { x: -20, y: 0 }, { x: -1, y: 0 });
      addPin(cx, cy, rot, { x: 40, y: 0 }, { x: 20, y: 0 }, { x: 1, y: 0 });
      addPin(cx, cy, rot, { x: 0, y: -20 }, { x: 0, y: -8 }, { x: 0, y: -1 });
      continue;
    }

    if (
      defLower === 'resistor' ||
      defLower === 'capacitor' ||
      defLower === 'inductor' ||
      defLower === 'diode' ||
      defLower === 'led' ||
      defLower === 'zener_diode' ||
      defLower === 'fuse'
    ) {
      obstacles.push(toWorldRect(cx, cy, rot, -20, -12, 40, 24));
      addPin(cx, cy, rot, { x: -40, y: 0 }, { x: -20, y: 0 }, { x: -1, y: 0 });
      addPin(cx, cy, rot, { x: 40, y: 0 }, { x: 20, y: 0 }, { x: 1, y: 0 });
      continue;
    }

    if (defLower === 'dc_voltage' || defLower === 'dc_current' || defLower === 'ac_source') {
      obstacles.push(toWorldRect(cx, cy, rot, -16, -16, 32, 32));
      addPin(cx, cy, rot, { x: 0, y: -40 }, { x: 0, y: -16 }, { x: 0, y: -1 });
      addPin(cx, cy, rot, { x: 0, y: 40 }, { x: 0, y: 16 }, { x: 0, y: 1 });
      continue;
    }

    const ports = getNestedCompRawPorts(comp, registry, wires);
    if (ports.length > 0) {
      const layout = buildStandardIcBlockLayout(customPortsToRawIcPins(ports));
      obstacles.push(
        toWorldRect(cx, cy, rot, layout.leftEdge, layout.topEdge, layout.width, layout.height)
      );
      for (const lp of layout.pins) {
        const outward =
          lp.side === 'left'
            ? { x: -1, y: 0 }
            : lp.side === 'right'
              ? { x: 1, y: 0 }
              : lp.side === 'top'
                ? { x: 0, y: -1 }
                : { x: 0, y: 1 };
        addPin(cx, cy, rot, lp.leadStart, lp.leadEnd, outward);
      }
      continue;
    }

    obstacles.push(toWorldRect(cx, cy, rot, -30, -15, 60, 30));
  }

  return { obstacles, avoidPins, pinKeepouts };
}

function renderXRaySymbolArtwork(
  comp: any,
  portLabel: string,
  gateDisplayName: string,
  registry?: ComponentRegistry,
  isLocked?: boolean,
  wires?: readonly any[]
): React.ReactNode {
  const defLower = String(comp?.definitionId || '').toLowerCase();
  const sw = SCHEMATIC_THEME.stroke.symbolWidthPx;
  const stroke = SCHEMATIC_THEME.colors.idleSymbol;
  const fill = SCHEMATIC_THEME.colors.componentFill;

  if (defLower === 'port') {
    const rot = Number(comp?.transform?.rotation ?? 0);
    const outRight = rot === 0 && isOutputSidePortComp(comp);
    const fontSize = portLabel.length >= 6 ? 7 : 8.5;
    if (outRight) {
      return (
        <g>
          <line x1={-40} y1={0} x2={-8} y2={0} stroke={stroke} strokeWidth={sw} strokeLinecap="round" />
          <polygon
            points="-8,-9 14,-9 22,0 14,9 -8,9"
            fill="#0C2938"
            stroke={SCHEMATIC_THEME.colors.accent}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <text
            x={5}
            y={0}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={fontSize}
            fontWeight="700"
            fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
            fill={SCHEMATIC_THEME.colors.accent}
          >
            {portLabel.slice(0, 7)}
          </text>
        </g>
      );
    }
    const textTransform = ((Math.round(rot) % 360) + 360) % 360 === 180 ? 'rotate(180, -10, 0)' : undefined;
    return (
      <g>
        <line x1={8} y1={0} x2={40} y2={0} stroke={stroke} strokeWidth={sw} strokeLinecap="round" />
        <polygon
          points="-22,-9 0,-9 8,0 0,9 -22,9"
          fill="#0C2938"
          stroke={SCHEMATIC_THEME.colors.accent}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
        <text
          x={-10}
          y={0}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={fontSize}
          fontWeight="700"
          fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
          fill={SCHEMATIC_THEME.colors.accent}
          transform={textTransform}
        >
          {portLabel.slice(0, 7)}
        </text>
      </g>
    );
  }

  if (defLower === 'wire_junction') {
    return <circle cx={0} cy={0} r={4} fill={SCHEMATIC_THEME.colors.idleWire} />;
  }

  if (defLower === 'ground') {
    return (
      <g stroke={stroke} strokeWidth={sw} strokeLinecap="round">
        <line x1={0} y1={-16} x2={0} y2={-4} />
        <line x1={-12} y1={-4} x2={12} y2={-4} />
        <line x1={-8} y1={1} x2={8} y2={1} />
        <line x1={-4} y1={6} x2={4} y2={6} />
      </g>
    );
  }

  const gateKind = resolveXRaySingleGateKind(comp, registry);
  if (gateKind === 'and' || gateKind === 'nand') {
    const isNand = gateKind === 'nand';
    return (
      <g stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
        <line x1={-30} y1={-10} x2={-10} y2={-10} />
        <line x1={-30} y1={10} x2={-10} y2={10} />
        <line x1={isNand ? 13 : 12} y1={0} x2={30} y2={0} />
        <path
          d={
            isNand
              ? 'M -10 -12 L -4.5 -12 A 12 12 0 0 1 7.5 0 A 12 12 0 0 1 -4.5 12 L -10 12 Z'
              : 'M -10 -12 L 0 -12 A 12 12 0 0 1 12 0 A 12 12 0 0 1 0 12 L -10 12 Z'
          }
          fill={fill}
        />
        {isNand && <circle cx={10} cy={0} r={2.5} fill={fill} />}
        <text x={-23} y={-14} fontSize="6" fill="#94A3B8" stroke="none" fontFamily="ui-monospace, monospace" textAnchor="middle">A</text>
        <text x={-23} y={17} fontSize="6" fill="#94A3B8" stroke="none" fontFamily="ui-monospace, monospace" textAnchor="middle">B</text>
        <text x={23} y={-4} fontSize="6" fill="#94A3B8" stroke="none" fontFamily="ui-monospace, monospace" textAnchor="middle">Y</text>
      </g>
    );
  }

  if (gateKind === 'or' || gateKind === 'nor') {
    const isNor = gateKind === 'nor';
    return (
      <g stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
        <line x1={-30} y1={-10} x2={-9.2} y2={-10} />
        <line x1={-30} y1={10} x2={-9.2} y2={10} />
        <line x1={isNor ? 13 : 12} y1={0} x2={30} y2={0} />
        <path
          d={
            isNor
              ? 'M -10 -12 Q -5 0 -10 12 Q -2 12 7.5 0 Q -2 -12 -10 -12 Z'
              : 'M -10 -12 Q -5 0 -10 12 Q 1 12 12 0 Q 1 -12 -10 -12 Z'
          }
          fill={fill}
        />
        {isNor && <circle cx={10} cy={0} r={2.5} fill={fill} />}
        <text x={-23} y={-14} fontSize="6" fill="#94A3B8" stroke="none" fontFamily="ui-monospace, monospace" textAnchor="middle">A</text>
        <text x={-23} y={17} fontSize="6" fill="#94A3B8" stroke="none" fontFamily="ui-monospace, monospace" textAnchor="middle">B</text>
        <text x={23} y={-4} fontSize="6" fill="#94A3B8" stroke="none" fontFamily="ui-monospace, monospace" textAnchor="middle">Y</text>
      </g>
    );
  }

  if (gateKind === 'xor' || gateKind === 'xnor') {
    const isXnor = gateKind === 'xnor';
    return (
      <g stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
        <line x1={-30} y1={-10} x2={-13.2} y2={-10} />
        <line x1={-30} y1={10} x2={-13.2} y2={10} />
        <line x1={isXnor ? 13 : 12} y1={0} x2={30} y2={0} />
        <path d="M -14 -12 Q -9 0 -14 12" fill="none" />
        <path
          d={
            isXnor
              ? 'M -10 -12 Q -5 0 -10 12 Q -2 12 7.5 0 Q -2 -12 -10 -12 Z'
              : 'M -10 -12 Q -5 0 -10 12 Q 1 12 12 0 Q 1 -12 -10 -12 Z'
          }
          fill={fill}
        />
        {isXnor && <circle cx={10} cy={0} r={2.5} fill={fill} />}
        <text x={-23} y={-14} fontSize="6" fill="#94A3B8" stroke="none" fontFamily="ui-monospace, monospace" textAnchor="middle">A</text>
        <text x={-23} y={17} fontSize="6" fill="#94A3B8" stroke="none" fontFamily="ui-monospace, monospace" textAnchor="middle">B</text>
        <text x={23} y={-4} fontSize="6" fill="#94A3B8" stroke="none" fontFamily="ui-monospace, monospace" textAnchor="middle">Y</text>
      </g>
    );
  }

  if (gateKind === 'not' || gateKind === 'buffer' || gateKind === 'tri_state_buffer') {
    const hasBubble = gateKind === 'not';
    return (
      <g stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
        <line x1={-30} y1={0} x2={-10} y2={0} />
        <line x1={hasBubble ? 12.5 : 10} y1={0} x2={30} y2={0} />
        {gateKind === 'tri_state_buffer' && <line x1={0} y1={20} x2={0} y2={6} />}
        <polygon points={hasBubble ? '-10,-12 7.5,0 -10,12' : '-10,-12 10,0 -10,12'} fill={fill} />
        {hasBubble && <circle cx={10} cy={0} r={2.5} fill={fill} />}
        <text x={-23} y={-4} fontSize="6" fill="#94A3B8" stroke="none" fontFamily="ui-monospace, monospace" textAnchor="middle">A</text>
        <text x={23} y={-4} fontSize="6" fill="#94A3B8" stroke="none" fontFamily="ui-monospace, monospace" textAnchor="middle">Y</text>
      </g>
    );
  }

  if (defLower === 'resistor') {
    return (
      <g stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" fill="none">
        <line x1={-40} y1={0} x2={-20} y2={0} />
        <polyline points="-20,0 -16,-7 -9,7 -2,-7 5,7 12,-7 17,7 20,0" />
        <line x1={20} y1={0} x2={40} y2={0} />
      </g>
    );
  }

  if (defLower === 'capacitor') {
    return (
      <g stroke={stroke} strokeWidth={sw} strokeLinecap="round">
        <line x1={-40} y1={0} x2={-4} y2={0} />
        <line x1={-4} y1={-12} x2={-4} y2={12} />
        <line x1={4} y1={-12} x2={4} y2={12} />
        <line x1={4} y1={0} x2={40} y2={0} />
      </g>
    );
  }

  if (defLower === 'inductor') {
    return (
      <g stroke={stroke} strokeWidth={sw} strokeLinecap="round" fill="none">
        <line x1={-40} y1={0} x2={-18} y2={0} />
        <path d="M -18 0 A 4.5 4.5 0 0 1 -9 0 A 4.5 4.5 0 0 1 0 0 A 4.5 4.5 0 0 1 9 0 A 4.5 4.5 0 0 1 18 0" />
        <line x1={18} y1={0} x2={40} y2={0} />
      </g>
    );
  }

  if (defLower === 'diode' || defLower === 'led' || defLower === 'zener_diode') {
    return (
      <g stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
        <line x1={-40} y1={0} x2={-8} y2={0} />
        <polygon points="-8,-9 8,0 -8,9" fill={fill} />
        <line x1={8} y1={-9} x2={8} y2={9} />
        <line x1={8} y1={0} x2={40} y2={0} />
      </g>
    );
  }

  if (defLower === 'vcc' || defLower === 'vdd') {
    return (
      <g stroke="#F87171" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
        <line x1={0} y1={16} x2={0} y2={-4} />
        <line x1={-10} y1={-4} x2={10} y2={-4} />
        <text
          x={0}
          y={-11}
          textAnchor="middle"
          fontSize="8.5"
          fontWeight="700"
          fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
          fill="#F87171"
          stroke="none"
        >
          {String(comp?.properties?.label || defLower.toUpperCase()).slice(0, 6)}
        </text>
      </g>
    );
  }

  if (defLower === 'vee' || defLower === 'vss') {
    return (
      <g stroke="#60A5FA" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
        <line x1={0} y1={-16} x2={0} y2={4} />
        <line x1={-10} y1={4} x2={10} y2={4} />
        <text
          x={0}
          y={15}
          textAnchor="middle"
          fontSize="8.5"
          fontWeight="700"
          fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
          fill="#60A5FA"
          stroke="none"
        >
          {String(comp?.properties?.label || defLower.toUpperCase()).slice(0, 6)}
        </text>
      </g>
    );
  }

  if (defLower === 'potentiometer') {
    return (
      <g stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" fill="none">
        <line x1={-40} y1={0} x2={-20} y2={0} />
        <polyline points="-20,0 -16,-7 -9,7 -2,-7 5,7 12,-7 17,7 20,0" />
        <line x1={20} y1={0} x2={40} y2={0} />
        <line x1={0} y1={-20} x2={0} y2={-7} />
        <polygon points="-3.5,-11 3.5,-11 0,-5" fill={stroke} stroke="none" />
      </g>
    );
  }

  if (defLower === 'npn_transistor' || defLower === 'pnp_transistor') {
    const isPnp = defLower === 'pnp_transistor';
    return (
      <g stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
        <circle cx={2} cy={0} r={14} fill={fill} strokeOpacity={0.75} />
        {/* Base lead & vertical bar */}
        <line x1={-20} y1={0} x2={-4} y2={0} />
        <line x1={-4} y1={-9} x2={-4} y2={9} strokeWidth={sw + 0.6} />
        {/* Collector leg */}
        <polyline points="-4,-4 10,-14 20,-14 20,-20" fill="none" />
        {/* Emitter leg */}
        <polyline points="-4,4 10,14 20,14 20,20" fill="none" />
        {/* Emitter arrow */}
        {isPnp ? (
          <polygon points="-2.5,5 4.5,6.5 1.5,12" fill={stroke} stroke="none" />
        ) : (
          <polygon points="9.5,13.5 3.5,13 6.5,7.5" fill={stroke} stroke="none" />
        )}
      </g>
    );
  }

  if (
    defLower === 'n_mosfet_enh' ||
    defLower === 'p_mosfet_enh' ||
    defLower === 'n_mosfet_dep' ||
    defLower === 'p_mosfet_dep'
  ) {
    const isPmos = defLower === 'p_mosfet_enh' || defLower === 'p_mosfet_dep';
    return (
      <g stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" fill="none">
        {/* Gate lead & oxide bar */}
        <line x1={-20} y1={0} x2={-6} y2={0} />
        <line x1={-6} y1={-10} x2={-6} y2={10} />
        {/* Broken channel bars */}
        <line x1={-1} y1={-11} x2={-1} y2={-5} />
        <line x1={-1} y1={-3} x2={-1} y2={3} />
        <line x1={-1} y1={5} x2={-1} y2={11} />
        {/* Drain */}
        <polyline points="-1,-8 12,-8 12,-20 20,-20" />
        {/* Source */}
        <polyline points="-1,8 12,8 12,20 20,20" />
        {/* Body arrow */}
        <line x1={-1} y1={0} x2={12} y2={0} />
        <line x1={12} y1={0} x2={12} y2={8} />
        {isPmos ? (
          <polygon points="7,0 2,-3 2,3" fill={stroke} stroke="none" />
        ) : (
          <polygon points="-1,0 4,-3 4,3" fill={stroke} stroke="none" />
        )}
      </g>
    );
  }

  if (defLower === 'op_amp' || defLower === 'comparator') {
    const isComp = defLower === 'comparator';
    return (
      <g stroke={isComp ? SCHEMATIC_THEME.colors.accent : stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
        <line x1={-40} y1={-20} x2={-22} y2={-20} stroke={stroke} />
        <line x1={-40} y1={20} x2={-22} y2={20} stroke={stroke} />
        <line x1={24} y1={0} x2={40} y2={0} stroke={stroke} />
        {!isComp && (
          <>
            <line x1={0} y1={-40} x2={0} y2={-15} stroke="#F87171" />
            <line x1={0} y1={15} x2={0} y2={40} stroke="#94A3B8" />
            <text x={5} y={-26} fontSize="7" fontWeight="700" fill="#F87171" stroke="none" fontFamily="monospace">V+</text>
            <text x={5} y={32} fontSize="7" fontWeight="700" fill="#94A3B8" stroke="none" fontFamily="monospace">V−</text>
          </>
        )}
        <polygon points="-22,-28 24,0 -22,28" fill={fill} />
        <text x={-16} y={-10} fontSize="10" fontWeight="700" fill={stroke} stroke="none" fontFamily="monospace">+</text>
        <text x={-16} y={14} fontSize="11" fontWeight="700" fill={stroke} stroke="none" fontFamily="monospace">−</text>
        {isComp && (
          <polyline
            points="-6,-4 -1,-4 -1,4 4,4"
            fill="none"
            stroke={SCHEMATIC_THEME.colors.accent}
            strokeWidth="1.4"
          />
        )}
      </g>
    );
  }

  if (defLower === 'dc_voltage' || defLower === 'dc_current' || defLower === 'ac_source') {
    return (
      <g stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
        <line x1={0} y1={-40} x2={0} y2={-16} />
        <line x1={0} y1={16} x2={0} y2={40} />
        <circle cx={0} cy={0} r={16} fill={fill} />
        {defLower === 'dc_current' ? (
          <>
            <line x1={0} y1={8} x2={0} y2={-6} />
            <polygon points="-4,-3 4,-3 0,-9" fill={stroke} stroke="none" />
          </>
        ) : defLower === 'ac_source' ? (
          <path d="M -8 0 Q -4 -6 0 0 T 8 0" fill="none" />
        ) : (
          <>
            <text x={0} y={-5} textAnchor="middle" fontSize="10" fontWeight="700" fill={stroke} stroke="none" fontFamily="monospace">+</text>
            <text x={0} y={9} textAnchor="middle" fontSize="11" fontWeight="700" fill={stroke} stroke="none" fontFamily="monospace">−</text>
          </>
        )}
      </g>
    );
  }

  const isNestedIc = isCustomIcComponent(comp) || isCatalogIcComponent(comp);
  const rawPorts = getNestedCompRawPorts(comp, registry, wires);
  if (rawPorts.length > 0 && !gateKind) {
    const layout = buildStandardIcBlockLayout(customPortsToRawIcPins(rawPorts));
    const maxSideLabelChars = layout.pins
      .filter((lp) => lp.side === 'left' || lp.side === 'right')
      .reduce((m, lp) => Math.max(m, String(lp.pin.name || '').length), 1);
    const availableCenterW = Math.max(24, layout.width - (maxSideLabelChars * 6.2 + 12) * 2);
    const innerTitle = isLocked ? 'LOCKED' : gateDisplayName.slice(0, 14);
    const titleFontSize = innerTitle.length * 5.8 <= availableCenterW ? 9.2 : 7.6;

    return (
      <g>
        {layout.pins.map((lp, idx) => (
          <React.Fragment key={`pin-${lp.pin.id || idx}`}>
            <line
              x1={lp.leadStart.x}
              y1={lp.leadStart.y}
              x2={lp.leadEnd.x}
              y2={lp.leadEnd.y}
              stroke={stroke}
              strokeWidth={sw}
              strokeLinecap="round"
            />
          </React.Fragment>
        ))}
        <rect
          x={layout.leftEdge}
          y={layout.topEdge}
          width={layout.width}
          height={layout.height}
          rx={SCHEMATIC_THEME.ic.cornerRadiusPx}
          fill={fill}
          stroke={isLocked ? '#F59E0B' : SCHEMATIC_THEME.colors.accent}
          strokeWidth={sw}
        />
        {layout.pins.map((lp, idx) => (
          <React.Fragment key={`lbl-${lp.pin.id || idx}`}>
            {lp.isClock && lp.side === 'left' && (
              <path
                d={`M${layout.leftEdge},${lp.leadEnd.y - SCHEMATIC_THEME.ic.clkTriangleHalfHeightPx} L${layout.leftEdge + SCHEMATIC_THEME.ic.clkTriangleWidthPx},${lp.leadEnd.y} L${layout.leftEdge},${lp.leadEnd.y + SCHEMATIC_THEME.ic.clkTriangleHalfHeightPx}`}
                fill="none"
                stroke={stroke}
                strokeWidth={1.3}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            <text
              x={lp.labelPos.x}
              y={lp.labelPos.y}
              fontSize={9}
              fontWeight="600"
              fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
              fill={stroke}
              textAnchor={lp.labelAnchor}
              dominantBaseline="central"
            >
              {lp.pin.name}
            </text>
          </React.Fragment>
        ))}
        <text
          x={0}
          y={0}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={titleFontSize}
          fontWeight="700"
          fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
          fill={isLocked ? '#FBBF24' : SCHEMATIC_THEME.labels.valueColor}
        >
          {innerTitle}
        </text>
      </g>
    );
  }

  return (
    <g>
      <rect
        x={isNestedIc ? -44 : -30}
        y={isNestedIc ? -22 : -15}
        width={isNestedIc ? 88 : 60}
        height={isNestedIc ? 44 : 30}
        rx={4}
        fill={fill}
        stroke={isLocked ? '#F59E0B' : isNestedIc ? SCHEMATIC_THEME.colors.accent : stroke}
        strokeWidth={sw}
      />
      <text
        x={0}
        y={0}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize="10"
        fontWeight="600"
        fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
        fill={isLocked ? '#FCD34D' : SCHEMATIC_THEME.labels.valueColor}
        style={SCHEMATIC_LABEL_HALO_STYLE}
      >
        {gateDisplayName.slice(0, 12)}
      </text>
    </g>
  );
}

export interface XRayStackFrame {
  instanceId: string;
  label: string;
  icDef: CustomIcDefinition;
  /** Full prefixed path from root circuit (e.g. `U1__U2__`) for looking up live simulation metrics */
  metricPrefix: string;
}

interface CustomIcXRayModalProps {
  readonly rootFrame: XRayStackFrame;
  readonly registry: ComponentRegistry;
  readonly simulationSummary?: any;
  readonly onClose: () => void;
}

/**
 * "Peek Inside (X-Ray)" drill-down viewer for custom ICs.
 * Shows top breadcrumb navigation and live voltages/currents/states on internal parts.
 */
export const CustomIcXRayModal: React.FC<CustomIcXRayModalProps> = ({
  rootFrame,
  registry,
  simulationSummary,
  onClose,
}) => {
  const [stack, setStack] = useState<XRayStackFrame[]>([rootFrame]);
  const [expandedMap, setExpandedMap] = useState<Map<string, ExpandedIcEntry>>(() => new Map());
  const [expandingAll, setExpandingAll] = useState(false);
  const [drillingLabel, setDrillingLabel] = useState<string | null>(null);
  const [drillNotice, setDrillNotice] = useState<{ kind: 'error' | 'locked'; message: string; retryComp?: any } | null>(null);
  const drillRequestIdRef = useRef<number>(0);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
    width: 840,
    height: 520,
  });
  const [userZoom, setUserZoom] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const panDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startDx: number;
    startDy: number;
    captured: boolean;
  } | null>(null);
  const lastClickRef = useRef<{ compId: string; at: number } | null>(null);
  const lastDrillAtRef = useRef<number>(0);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ width: rect.width, height: rect.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const activeFrame = stack[stack.length - 1];

  useEffect(() => {
    setUserZoom(1);
    setPanOffset({ dx: 0, dy: 0 });
    setDrillNotice(null);
    setExpandedMap(new Map());
  }, [activeFrame.instanceId, stack.length]);

  const normalizedInternal = useMemo(
    () => normalizeInternalCircuit(activeFrame.icDef.internal),
    [activeFrame.icDef.internal]
  );
  const expandedView = useMemo(
    () => expandXRayCircuitInPlace(normalizedInternal.components, normalizedInternal.wires, expandedMap),
    [normalizedInternal.components, normalizedInternal.wires, expandedMap]
  );
  const internalComps = expandedView.components;
  const internalWires = expandedView.wires;
  const groupBoxes = expandedView.groupBoxes;

  const compById = useMemo(() => {
    const map = new Map<string, any>();
    for (const c of internalComps) {
      map.set(c.id, c);
    }
    return map;
  }, [internalComps]);

  const wirePaths = useMemo(() => {
    const { obstacles, avoidPins, pinKeepouts } = collectXRayRoutingGeometry(
      internalComps,
      registry,
      internalWires
    );
    const validWires = internalWires
      .map((w, idx) => {
        const c1 = compById.get(w.from);
        const c2 = compById.get(w.to);
        if (!c1 || !c2) return null;
        const p1 = resolveXRayPinWorldPos(c1, w.fromPin, registry, internalWires);
        const p2 = resolveXRayPinWorldPos(c2, w.toPin, registry, internalWires);
        return {
          id: w.id || `xray_w_${idx}`,
          fromKey: `${w.from}::${String(w.fromPin || '1').trim()}`,
          toKey: `${w.to}::${String(w.toPin || '1').trim()}`,
          start: p1,
          end: p2,
          bendPoints: Array.isArray(w.bendPoints) ? w.bendPoints : [],
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const netByWireId = assignConnectedWireNetKeys(validWires);
    const routedPolys = computeNonOverlappingWirePolylines(
      validWires.map((w) => ({
        ...w,
        netKey: netByWireId[w.id],
      })),
      obstacles,
      14,
      SCHEMATIC_THEME.grid.minParallelWireSpacingPx,
      avoidPins,
      pinKeepouts,
      []
    );

    const routedEntries = validWires.map((w) => {
      const rawPoly = routedPolys[w.id] || [w.start, w.end];
      const poly = simplifyOverlappingBusSegments(rawPoly);
      return {
        id: w.id,
        netKey: netByWireId[w.id],
        poly,
      };
    });

    const wireJunctionAnchors: Point2D[] = internalComps
      .filter((c) => String(c.definitionId || '').toLowerCase() === 'wire_junction')
      .map((c) => ({ x: c.transform?.position?.x ?? 0, y: c.transform?.position?.y ?? 0 }));

    const junctions = computeWireJunctionDots(
      routedEntries.map((e) => e.poly),
      wireJunctionAnchors,
      2.5,
      routedEntries.map((e) => e.netKey)
    );

    const paths = routedEntries.map((entry, idx) => {
      const otherDiffNetPolys = routedEntries
        .filter((other, oIdx) => oIdx !== idx && other.id !== entry.id && other.netKey !== entry.netKey)
        .map((other) => other.poly);
      const d = buildSvgPathWithJumps(
        entry.poly,
        otherDiffNetPolys,
        SCHEMATIC_THEME.markers.jumpArcRadiusPx,
        junctions
      );
      return { id: entry.id, d, poly: entry.poly };
    });

    return { paths, junctions };
  }, [internalComps, internalWires, compById, registry]);

  const cameraViewBox = useMemo(() => {
    if (internalComps.length === 0) {
      return computeXRayCameraViewBox(
        { minX: -120, minY: -80, maxX: 120, maxY: 80 },
        viewportSize
      );
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const c of internalComps) {
      const px = c.transform?.position?.x ?? 0;
      const py = c.transform?.position?.y ?? 0;
      const rawPorts = getNestedCompRawPorts(c, registry, internalWires);
      const halfW = rawPorts.length > 0 ? Math.max(56, buildStandardIcBlockLayout(customPortsToRawIcPins(rawPorts)).width / 2 + 24) : 56;
      const halfH = rawPorts.length > 0 ? Math.max(40, buildStandardIcBlockLayout(customPortsToRawIcPins(rawPorts)).height / 2 + 30) : 40;
      minX = Math.min(minX, px - halfW);
      minY = Math.min(minY, py - halfH);
      maxX = Math.max(maxX, px + halfW);
      maxY = Math.max(maxY, py + halfH);
    }
    for (const wp of wirePaths.paths) {
      for (const pt of wp.poly) {
        if (Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
          minX = Math.min(minX, pt.x - 10);
          minY = Math.min(minY, pt.y - 10);
          maxX = Math.max(maxX, pt.x + 10);
          maxY = Math.max(maxY, pt.y + 10);
        }
      }
    }
    for (const b of groupBoxes) {
      minX = Math.min(minX, b.x - 12);
      minY = Math.min(minY, b.y - 16);
      maxX = Math.max(maxX, b.x + b.width + 12);
      maxY = Math.max(maxY, b.y + b.height + 12);
    }
    return computeXRayCameraViewBox({ minX, minY, maxX, maxY }, viewportSize);
  }, [internalComps, internalWires, wirePaths.paths, groupBoxes, viewportSize, registry]);

  const fetchIcDefForComponent = async (comp: any): Promise<{ icDef: CustomIcDefinition; label: string } | { locked: true; message: string }> => {
    const meta = comp.metadata || {};
    const regDef = resolveRegistryDefForNestedComp(comp, registry);
    const regMeta = regDef?.metadata || {};
    const extras = getCatalogIcExtras(regDef?.id || comp.definitionId);
    const isLocked = isNestedIcWithLock(comp, registry);
    const nestedTitle =
      [
        meta.customIcRef?.displayName,
        meta.customIcSnapshot?.displayName,
        meta.displayName,
        regDef?.displayName,
        comp.displayName,
        comp.properties?.displayName,
        comp.name && String(comp.name).toLowerCase() !== String(comp.definitionId || '').toLowerCase()
          ? comp.name
          : '',
        comp.definitionId,
      ]
        .map((v) => String(v || '').trim())
        .find((v) => v.length > 0 && !isRawUuid(v)) || 'Subcircuit';
    const nestedRef = [
      comp.properties?.reference,
      comp.properties?.designator,
      comp.name && !isRawUuid(comp.name) && comp.name.toLowerCase() !== nestedTitle.toLowerCase()
        ? comp.name
        : undefined,
    ]
      .map((v) => String(v || '').trim())
      .find((v) => v.length > 0 && !isRawUuid(v));

    if (isLocked) {
      return {
        locked: true,
        message: `${nestedTitle} is a Protected Black-Box IC — internal schematic cannot be inspected.`,
      };
    }

    if (isCustomIcComponent(comp)) {
      const embedded = resolveCustomIcSnapshot(comp, (defId) => {
        const rd = registry.getComponent(defId) as any;
        return rd?.metadata?.customIcSnapshot || null;
      });
      if (embedded?.internal && Array.isArray(embedded.internal.components)) {
        if (!canPeekCustomIc(embedded, getCurrentAuthorId(), getCurrentAuthorName())) {
          return {
            locked: true,
            message: `${nestedTitle} is a Protected Black-Box IC — internal schematic cannot be inspected.`,
          };
        }
        return {
          icDef: embedded,
          label: formatXRayBreadcrumbLabel(
            embedded.displayName && !isRawUuid(embedded.displayName) ? embedded.displayName : nestedTitle,
            nestedRef,
            !isRawUuid(embedded.id) ? embedded.id : comp.definitionId
          ),
        };
      }
    }

    const catalogMatch =
      findCatalogIcInfo(regDef?.id || '') ||
      findCatalogIcInfo(comp.icId || '') ||
      findCatalogIcInfo(comp.componentId || '') ||
      findCatalogIcInfo(comp.definitionId || '') ||
      findCatalogIcInfo(nestedTitle);
    const idCandidates = [
      regDef?.id,
      comp.icId,
      comp.componentId,
      meta.icId,
      meta.componentId,
      catalogMatch?.id,
      meta.customIcRef?.icId,
      meta.customIcSnapshot?.id,
      meta.dbId,
      regMeta.dbId,
      meta.customIcId,
      regMeta.customIcId,
      extras?.dbId,
      catalogMatch?.dbId,
      comp.definitionId,
    ].filter((v): v is string => isValidInternalsEndpointId(v));
    const uniqueIds = Array.from(new Set(idCandidates));
    const targetId = uniqueIds[0] || String(comp.definitionId || '').trim();
    const fallbackId = uniqueIds.find((candidate) => candidate !== targetId);
    const isCatalogSource = Boolean(
      isCatalogIcComponent(comp) || regDef?.metadata?.catalogIc || catalogMatch
    );
    const isCustom = !isCatalogSource && (isCustomIcComponent(comp) || isRawUuid(targetId));
    const visibility = normalizeCustomIcVisibility(
      meta.customIcRef?.visibility ??
        meta.customIcSnapshot?.visibility ??
        meta.customIcVisibility ??
        meta.visibility ??
        regMeta.customIcVisibility ??
        regMeta.visibility ??
        extras?.visibility ??
        catalogMatch?.visibility ??
        'public_open'
    );

    const hydrated = await fetchUnifiedIcInternals({
      id: targetId,
      fallbackId,
      displayName: nestedTitle,
      source: isCustom ? 'custom' : 'catalog',
      visibility,
      inspectable: meta.inspectable ?? regMeta.inspectable ?? extras?.inspectable ?? catalogMatch?.inspectable,
      author:
        meta.customIcRef?.author ||
        meta.customIcSnapshot?.author ||
        meta.customIcAuthor ||
        regMeta.customIcAuthor ||
        'SSVISIONLAB Official',
      authorId:
        meta.customIcRef?.authorId ||
        meta.customIcSnapshot?.authorId ||
        meta.customIcAuthorId ||
        regMeta.customIcAuthorId,
      ports: getNestedCompRawPorts(comp, registry, internalWires),
    });
    return {
      icDef: hydrated,
      label: formatXRayBreadcrumbLabel(
        hydrated.displayName && !isRawUuid(hydrated.displayName) ? hydrated.displayName : nestedTitle,
        nestedRef,
        !isRawUuid(hydrated.id) ? hydrated.id : comp.definitionId
      ),
    };
  };

  const handleDecodeFull = async () => {
    if (expandingAll) return;
    const requestId = ++drillRequestIdRef.current;
    setExpandingAll(true);
    setDrillNotice(null);
    setDrillingLabel('all subcircuits');
    try {
      const nextMap = new Map<string, ExpandedIcEntry>(expandedMap);
      const expandRecursively = async (comps: readonly any[], prefix: string, depth: number, visited: Set<string>) => {
        if (depth >= 4) return;
        for (const c of comps) {
          if (drillRequestIdRef.current !== requestId) return;
          if (!c || isPortComponent(c) || !isInspectableXRayComponent(c, registry)) continue;
          const fullId = prefix ? `${prefix}${c.id}` : String(c.id);
          if (visited.has(fullId)) continue;
          let entry = nextMap.get(fullId);
          if (!entry) {
            try {
              const res = await fetchIcDefForComponent(c);
              if ('locked' in res) continue;
              const inner = normalizeInternalCircuit(res.icDef.internal).components.filter((ic) => !isPortComponent(ic));
              if (inner.length === 0) continue;
              entry = { icDef: res.icDef, label: res.label };
              nextMap.set(fullId, entry);
            } catch {
              continue;
            }
          }
          visited.add(fullId);
          const normInner = normalizeInternalCircuit(entry.icDef.internal);
          await expandRecursively(normInner.components, `${fullId}__`, depth + 1, visited);
        }
      };
      await expandRecursively(normalizedInternal.components, '', 0, new Set<string>());
      if (drillRequestIdRef.current !== requestId) return;
      setExpandedMap(nextMap);
      setUserZoom(1);
      setPanOffset({ dx: 0, dy: 0 });
    } finally {
      if (drillRequestIdRef.current === requestId) {
        setExpandingAll(false);
        setDrillingLabel(null);
      }
    }
  };

  const handleCollapseBox = (boxId: string) => {
    setExpandedMap((prev) => {
      const next = new Map(prev);
      for (const k of Array.from(next.keys())) {
        if (k === boxId || k.startsWith(`${boxId}__`)) {
          next.delete(k);
        }
      }
      return next;
    });
  };

  const handleDrillDown = async (comp: any) => {
    if (stack.length >= MAX_XRAY_DRILL_DEPTH) {
      setDrillNotice({
        kind: 'error',
        message: `Maximum X-Ray hierarchy depth (${MAX_XRAY_DRILL_DEPTH}) reached.`,
      });
      return;
    }
    if (!isInspectableXRayComponent(comp, registry)) return;

    const meta = comp.metadata || {};
    const regDef = resolveRegistryDefForNestedComp(comp, registry);

    const isLocked = isNestedIcWithLock(comp, registry);
    const nestedTitle =
      [
        meta.customIcRef?.displayName,
        meta.customIcSnapshot?.displayName,
        meta.displayName,
        regDef?.displayName,
        comp.displayName,
        comp.properties?.displayName,
        comp.name && String(comp.name).toLowerCase() !== String(comp.definitionId || '').toLowerCase()
          ? comp.name
          : '',
        comp.definitionId,
      ]
        .map((v) => String(v || '').trim())
        .find((v) => v.length > 0 && !isRawUuid(v)) || 'Subcircuit';
    const nestedRef = [
      comp.properties?.reference,
      comp.properties?.designator,
      comp.name && !isRawUuid(comp.name) && comp.name.toLowerCase() !== nestedTitle.toLowerCase()
        ? comp.name
        : undefined,
    ]
      .map((v) => String(v || '').trim())
      .find((v) => v.length > 0 && !isRawUuid(v));

    if (isLocked) {
      setDrillNotice({
        kind: 'locked',
        message: `${nestedTitle} is a Protected Black-Box IC — internal schematic cannot be inspected.`,
      });
      return;
    }

    // Check embedded/local snapshot first (instant drill-down for custom ICs)
    if (isCustomIcComponent(comp)) {
      const embedded = resolveCustomIcSnapshot(comp, (defId) => {
        const regDef = registry.getComponent(defId) as any;
        return regDef?.metadata?.customIcSnapshot || null;
      });
      if (embedded?.internal && Array.isArray(embedded.internal.components)) {
        if (!canPeekCustomIc(embedded, getCurrentAuthorId(), getCurrentAuthorName())) {
          setDrillNotice({
            kind: 'locked',
            message: `${nestedTitle} is a Protected Black-Box IC — internal schematic cannot be inspected.`,
          });
          return;
        }
        setDrillNotice(null);
        setExpandedMap((prev) => {
          const next = new Map(prev);
          next.set(String(comp.id), {
            icDef: embedded,
            label: formatXRayBreadcrumbLabel(
              embedded.displayName && !isRawUuid(embedded.displayName)
                ? embedded.displayName
                : nestedTitle,
              nestedRef,
              !isRawUuid(embedded.id) ? embedded.id : comp.definitionId
            ),
          });
          return next;
        });
        return;
      }
    }

    const requestId = ++drillRequestIdRef.current;
    setDrillNotice(null);
    setDrillingLabel(nestedTitle);
    try {
      const res = await fetchIcDefForComponent(comp);
      if (drillRequestIdRef.current !== requestId) return;
      if ('locked' in res) {
        setDrillNotice({ kind: 'locked', message: res.message });
        return;
      }
      const innerCount = normalizeInternalCircuit(res.icDef.internal).components.filter((ic) => !isPortComponent(ic)).length;
      if (innerCount === 0) {
        setDrillNotice({ kind: 'error', message: `No internal components found for "${nestedTitle}".` });
        return;
      }
      // Expand IN-PLACE so siblings and outer wires remain visible!
      setExpandedMap((prev) => {
        const next = new Map(prev);
        next.set(String(comp.id), { icDef: res.icDef, label: res.label });
        return next;
      });
    } catch (err: any) {
      if (drillRequestIdRef.current !== requestId) return;
      const msg = err?.message || `Internal schematic unavailable for "${nestedTitle}".`;
      const lockedErr = msg.toLowerCase().includes('black-box') || msg.toLowerCase().includes('locked');
      setDrillNotice({
        kind: lockedErr ? 'locked' : 'error',
        message: msg,
        retryComp: lockedErr ? undefined : comp,
      });
    } finally {
      if (drillRequestIdRef.current === requestId) {
        setDrillingLabel(null);
      }
    }
  };

  const getMetric = (compId: string) => {
    const metrics = simulationSummary?.componentMetrics;
    if (!metrics) return null;
    return metrics[`${activeFrame.metricPrefix}${compId}`] || metrics[compId] || null;
  };

  const authorDisplay =
    activeFrame.icDef.author ||
    (activeFrame.icDef as any).authorName ||
    'SSVISIONLAB Official';

  const activeViewBox = useMemo(() => {
    const w = cameraViewBox.width / userZoom;
    const h = cameraViewBox.height / userZoom;
    const cx = cameraViewBox.minX + cameraViewBox.width / 2 + panOffset.dx;
    const cy = cameraViewBox.minY + cameraViewBox.height / 2 + panOffset.dy;
    return {
      minX: cx - w / 2,
      minY: cy - h / 2,
      width: w,
      height: h,
    };
  }, [cameraViewBox, userZoom, panOffset]);

  const clampUserZoom = (next: number) => Math.max(0.35, Math.min(4.0, Number(next.toFixed(3))));
  const effectiveZoomPct = Math.round(cameraViewBox.zoom * userZoom * 100);

  const handleWheelZoom = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
    setUserZoom((prev) => clampUserZoom(prev * factor));
  };

  const triggerDrillDownOnce = (comp: any) => {
    const now = Date.now();
    if (now - lastDrillAtRef.current < 220) return;
    lastDrillAtRef.current = now;
    void handleDrillDown(comp);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    // Do NOT capture pointer immediately — capturing on pointerdown suppresses click/dblclick on SVG children.
    panDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startDx: panOffset.dx,
      startDy: panOffset.dy,
      captured: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = panDragRef.current;
    const el = viewportRef.current;
    if (!drag || !el || e.pointerId !== drag.pointerId) return;
    const moveX = e.clientX - drag.startX;
    const moveY = e.clientY - drag.startY;
    if (!drag.captured) {
      if (Math.hypot(moveX, moveY) < 5) return;
      drag.captured = true;
      setIsPanning(true);
      try {
        el.setPointerCapture?.(drag.pointerId);
      } catch {
        // ignore capture errors
      }
    }
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const worldPerPxX = activeViewBox.width / rect.width;
    const worldPerPxY = activeViewBox.height / rect.height;
    setPanOffset({
      dx: drag.startDx - moveX * worldPerPxX,
      dy: drag.startDy - moveY * worldPerPxY,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = panDragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    const wasCaptured = drag.captured;
    panDragRef.current = null;
    if (wasCaptured) {
      setIsPanning(false);
      try {
        (e.currentTarget as HTMLDivElement).releasePointerCapture?.(e.pointerId);
      } catch {
        // ignore release errors
      }
    }
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl h-[84vh] flex flex-col rounded-xl bg-[#0b1220] border border-[#22304a] shadow-2xl overflow-hidden text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Breadcrumb Bar */}
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-[#1d2840] bg-[#080d18]">
          <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto text-xs">
            <Layers className="w-4 h-4 text-[#38BDF8] shrink-0" />
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-white bg-transparent border-none cursor-pointer shrink-0 font-medium"
            >
              Main Circuit
            </button>
            {stack.map((frame, idx) => (
              <React.Fragment key={`${frame.instanceId}-${idx}`}>
                <ChevronRight className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                <button
                  type="button"
                  onClick={() => setStack((prev) => prev.slice(0, idx + 1))}
                  className={`bg-transparent border-none cursor-pointer shrink-0 font-semibold ${
                    idx === stack.length - 1 ? 'text-[#38BDF8]' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {frame.label}
                </button>
              </React.Fragment>
            ))}
            {activeFrame.icDef.verified && (
              <span className="ml-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-semibold shrink-0">
                <ShieldCheck className="w-3 h-3" /> Verified
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex items-center gap-0.5 px-1 py-0.5 rounded-md bg-[#11192b] border border-[#22304a]">
              <button
                type="button"
                onClick={() => setUserZoom((z) => clampUserZoom(z / 1.2))}
                aria-label="Zoom out X-Ray"
                title="Zoom Out"
                className="p-1 rounded text-slate-300 hover:text-white hover:bg-[#19253f] bg-transparent border-none cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="px-1.5 text-[10.5px] font-mono text-slate-300 min-w-[42px] text-center select-none">
                {effectiveZoomPct}%
              </span>
              <button
                type="button"
                onClick={() => setUserZoom((z) => clampUserZoom(z * 1.2))}
                aria-label="Zoom in X-Ray"
                title="Zoom In"
                className="p-1 rounded text-slate-300 hover:text-white hover:bg-[#19253f] bg-transparent border-none cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setUserZoom(1);
                  setPanOffset({ dx: 0, dy: 0 });
                }}
                aria-label="Reset X-Ray view"
                title="Fit & Center"
                className="p-1 rounded text-slate-300 hover:text-white hover:bg-[#19253f] bg-transparent border-none cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => void handleDecodeFull()}
              disabled={expandingAll}
              title="Recursively expand all sub-ICs in place to show the full decoded schematic"
              className="h-7 px-2.5 rounded-md bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-[11px] font-semibold text-sky-200 flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              {expandingAll ? <Loader2 className="w-3 h-3 animate-spin" /> : <Maximize2 className="w-3 h-3" />}
              Decode Full
            </button>
            {expandedMap.size > 0 && (
              <button
                type="button"
                onClick={() => {
                  setExpandedMap(new Map());
                  setUserZoom(1);
                  setPanOffset({ dx: 0, dy: 0 });
                }}
                title="Collapse all expanded sub-ICs back to block view"
                className="h-7 px-2.5 rounded-md bg-[#11192b] hover:bg-[#19253f] border border-[#22304a] text-[11px] text-slate-200 flex items-center gap-1 cursor-pointer"
              >
                <Minimize2 className="w-3 h-3" /> Collapse
              </button>
            )}
            {stack.length > 1 && (
              <button
                type="button"
                onClick={() => setStack((prev) => prev.slice(0, -1))}
                className="h-7 px-2.5 rounded-md bg-[#11192b] hover:bg-[#19253f] border border-[#22304a] text-[11px] text-slate-200 flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-3 h-3" /> Up
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close X-Ray view"
              className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-[#19233a] bg-transparent border-none cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Docked Loading / Error / Locked Notice Bar (never overlaps schematic) */}
        {drillingLabel && (
          <div className="shrink-0 px-4 py-2 border-b border-sky-500/30 bg-[#0b1526] flex items-center justify-center gap-2 text-xs text-sky-200">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
            <span>Loading {drillingLabel} internals...</span>
          </div>
        )}

        {drillNotice && (
          <div
            className={`shrink-0 px-4 py-2 border-b flex items-center justify-between gap-2 text-xs ${
              drillNotice.kind === 'locked'
                ? 'bg-[#1a160b] border-amber-500/40 text-amber-200'
                : 'bg-[#190f18] border-rose-500/40 text-rose-200'
            }`}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 min-w-0">
              {drillNotice.kind === 'locked' ? (
                <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-rose-300 shrink-0" />
              )}
              <span className="truncate">{drillNotice.message}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {drillNotice.retryComp && (
                <button
                  type="button"
                  onClick={() => void handleDrillDown(drillNotice.retryComp)}
                  className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-600 text-[10.5px] font-semibold cursor-pointer shrink-0"
                >
                  Retry
                </button>
              )}
              <button
                type="button"
                onClick={() => setDrillNotice(null)}
                aria-label="Dismiss notice"
                className="p-0.5 rounded text-slate-400 hover:text-white bg-transparent border-none cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* X-Ray Internal Schematic Viewport */}
        <div
          ref={viewportRef}
          onWheel={handleWheelZoom}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`flex-1 relative overflow-hidden select-none touch-none ${
            isPanning ? 'cursor-grabbing' : 'cursor-grab'
          }`}
          style={{
            backgroundColor: SCHEMATIC_THEME.colors.canvasBg,
            backgroundImage: 'radial-gradient(circle, rgba(148,163,184,0.22) 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        >
          <svg
            viewBox={`${activeViewBox.minX} ${activeViewBox.minY} ${activeViewBox.width} ${activeViewBox.height}`}
            className="w-full h-full"
            preserveAspectRatio="xMidYMid meet"
          >
            {/* Expanded Sub-IC Hierarchy Group Boxes */}
            {groupBoxes.map((box) => (
              <g key={`xray-grp-${box.id}`}>
                <rect
                  x={box.x}
                  y={box.y}
                  width={box.width}
                  height={box.height}
                  rx={8}
                  fill="#0c1526"
                  fillOpacity={box.depth === 0 ? 0.55 : 0.35}
                  stroke="#38BDF8"
                  strokeOpacity={Math.max(0.35, 0.75 - box.depth * 0.15)}
                  strokeWidth={1.25}
                  strokeDasharray="6 4"
                />
                <text
                  x={box.x + 10}
                  y={box.y + 16}
                  fontSize="10"
                  fontWeight="700"
                  fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
                  fill="#38BDF8"
                >
                  {box.label}
                </text>
                {box.canCollapse && (
                  <g
                    transform={`translate(${box.x + box.width - 14}, ${box.y + 13})`}
                    style={{ cursor: 'pointer' }}
                    pointerEvents="all"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCollapseBox(box.id);
                    }}
                  >
                    <rect x={-9} y={-9} width={18} height={18} rx={4} fill="#111d33" stroke="#38BDF8" strokeOpacity={0.5} strokeWidth={1} />
                    <text x={0} y={3.5} textAnchor="middle" fontSize="12" fontWeight="700" fill="#cbd5e1">−</text>
                  </g>
                )}
              </g>
            ))}

            {/* Internal Wires */}
            {wirePaths.paths.map((wp) => (
              <path
                key={wp.id}
                d={wp.d}
                fill="none"
                stroke={SCHEMATIC_THEME.colors.idleWire}
                strokeOpacity={SCHEMATIC_THEME.colors.idleWireOpacity}
                strokeWidth={SCHEMATIC_THEME.stroke.wireWidthPx}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}

            {/* Junction Dots */}
            {wirePaths.junctions.map((j, idx) => (
              <circle
                key={`xray-junc-${idx}`}
                cx={j.x}
                cy={j.y}
                r={SCHEMATIC_THEME.markers.junctionDotRadiusPx}
                fill={SCHEMATIC_THEME.colors.idleWire}
              />
            ))}

            {/* Internal Components */}
            {internalComps.map((c, idx) => {
              const px = c.transform?.position?.x ?? 0;
              const py = c.transform?.position?.y ?? 0;
              const rot = Number(c.transform?.rotation ?? 0);
              const isPort = isPortComponent(c);
              const isNestedIc = isCustomIcComponent(c) || isCatalogIcComponent(c);
              const isLocked = isNestedIc && isNestedIcWithLock(c, registry);
              const isDrillable = isInspectableXRayComponent(c, registry) && stack.length < MAX_XRAY_DRILL_DEPTH;
              const defLower = String(c.definitionId || '').toLowerCase();
              const metric = getMetric(c.id);
              const portLabel = isPort
                ? String(
                    c.properties?.name ||
                      (c.name && String(c.name).toLowerCase() !== 'port' ? c.name : '') ||
                      `P${idx + 1}`
                  )
                : '';
              const regDef = resolveRegistryDefForNestedComp(c, registry);
              const shortLabel = isNestedIc
                ? getShortIcTitle(
                    c.metadata?.customIcRef?.displayName ||
                      c.metadata?.customIcSnapshot?.displayName ||
                      c.metadata?.displayName ||
                      regDef?.displayName ||
                      (c as any).displayName ||
                      c.properties?.displayName ||
                      c.name,
                    regDef?.id || c.definitionId
                  )
                : getShortIcTitle(
                    regDef?.displayName ||
                      (c.name && c.name.toLowerCase() !== defLower ? c.name : defLower.toUpperCase()),
                    regDef?.id || c.definitionId
                  );
              const compGateKind = resolveXRaySingleGateKind(c, registry);
              const isClassicSymbol =
                Boolean(compGateKind) ||
                new Set([
                  'resistor',
                  'potentiometer',
                  'capacitor',
                  'inductor',
                  'diode',
                  'led',
                  'zener_diode',
                  'npn_transistor',
                  'pnp_transistor',
                  'n_mosfet_enh',
                  'p_mosfet_enh',
                  'n_mosfet_dep',
                  'p_mosfet_dep',
                  'op_amp',
                  'comparator',
                  'dc_voltage',
                  'dc_current',
                  'ac_source',
                ]).has(defLower);

              const isGenericIcCandidate =
                !isClassicSymbol &&
                !isPort &&
                defLower !== 'ground' &&
                defLower !== 'vcc' &&
                defLower !== 'vee' &&
                defLower !== 'wire_junction';
              const nestedPorts =
                !compGateKind && (isNestedIc || isGenericIcCandidate)
                  ? getNestedCompRawPorts(c, registry, internalWires)
                  : [];
              const nestedLayout =
                !compGateKind &&
                (isNestedIc || isGenericIcCandidate) &&
                nestedPorts.length > 0
                  ? buildStandardIcBlockLayout(customPortsToRawIcPins(nestedPorts))
                  : null;
              const isTitleInsideBox = Boolean(nestedLayout);

              const nestedDesignator = (() => {
                if (!isNestedIc && !isTitleInsideBox) return '';
                const explicitRef = [
                  c.properties?.reference,
                  c.properties?.designator,
                ]
                  .map((v) => String(v || '').trim())
                  .find((v) => v.length > 0 && !isRawUuid(v));
                if (explicitRef) return explicitRef;
                const cName = String(c.name || '').trim();
                if (
                  cName &&
                  !isRawUuid(cName) &&
                  cName.toLowerCase() !== shortLabel.toLowerCase() &&
                  cName.toLowerCase() !== defLower &&
                  cName.toLowerCase() !== 'custom ic'
                ) {
                  return cName.slice(0, 10);
                }
                const cid = String(c.id || '').trim();
                if (/^[a-zA-Z]{1,3}\d+$/.test(cid)) {
                  return cid.toUpperCase();
                }
                return '';
              })();

              const labelY = nestedLayout
                ? nestedLayout.topEdge - 8
                : isNestedIc
                  ? -34
                  : defLower === 'op_amp' || defLower === 'comparator'
                    ? -34
                    : defLower === 'dc_voltage' || defLower === 'dc_current' || defLower === 'ac_source'
                      ? -24
                      : -22;
              const topCaptionText = compGateKind
                ? XRAY_GATE_DISPLAY_LABELS[compGateKind]
                : isTitleInsideBox
                  ? nestedDesignator
                  : shortLabel.slice(0, 18);
              const hitX = nestedLayout ? nestedLayout.leftEdge - 14 : isNestedIc ? -52 : -44;
              const hitW = nestedLayout ? nestedLayout.width + 28 : isNestedIc ? 104 : 88;
              const hitTop = labelY - (isDrillable ? 22 : 10);
              const hitBottom = nestedLayout ? nestedLayout.bottomEdge + 10 : isNestedIc ? 32 : 28;

              return (
                <g
                  key={c.id || `xray-comp-${idx}`}
                  transform={`translate(${px}, ${py})`}
                  pointerEvents="all"
                  onClick={(e) => {
                    if (!isDrillable) return;
                    e.stopPropagation();
                    const compKey = String(c.id || `xray-comp-${idx}`);
                    const now = Date.now();
                    if (
                      lastClickRef.current &&
                      lastClickRef.current.compId === compKey &&
                      now - lastClickRef.current.at <= 380
                    ) {
                      lastClickRef.current = null;
                      triggerDrillDownOnce(c);
                    } else {
                      lastClickRef.current = { compId: compKey, at: now };
                    }
                  }}
                  onDoubleClick={(e) => {
                    if (!isDrillable) return;
                    e.stopPropagation();
                    lastClickRef.current = null;
                    triggerDrillDownOnce(c);
                  }}
                  style={{ cursor: isDrillable ? 'pointer' : 'default' }}
                >
                  {isDrillable && (
                    <rect
                      x={hitX}
                      y={hitTop}
                      width={hitW}
                      height={hitBottom - hitTop}
                      fill="transparent"
                      pointerEvents="all"
                    />
                  )}
                  <g transform={rot ? `rotate(${rot})` : undefined}>
                    {renderXRaySymbolArtwork(c, portLabel, shortLabel, registry, isLocked, internalWires)}
                  </g>
                  {(isClassicSymbol || isNestedIc) &&
                    defLower !== 'ground' &&
                    defLower !== 'vcc' &&
                    defLower !== 'vee' &&
                    defLower !== 'wire_junction' &&
                    topCaptionText && (
                      <text
                        x={0}
                        y={labelY}
                        textAnchor="middle"
                        fontSize="9.5"
                        fontWeight={isTitleInsideBox ? '700' : '600'}
                        fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
                        fill={
                          isTitleInsideBox
                            ? SCHEMATIC_THEME.labels.designatorColor
                            : SCHEMATIC_THEME.labels.valueColor
                        }
                        style={SCHEMATIC_LABEL_HALO_STYLE}
                      >
                        {topCaptionText}
                      </text>
                    )}
                  {metric && (
                    <text
                      x={0}
                      y={nestedLayout ? nestedLayout.bottomEdge + 14 : isNestedIc || defLower === 'op_amp' || defLower === 'comparator' ? 38 : 26}
                      textAnchor="middle"
                      fontSize="9.5"
                      fontWeight="600"
                      fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
                      fill={SCHEMATIC_THEME.colors.thermalHot}
                      style={SCHEMATIC_LABEL_HALO_STYLE}
                    >
                      {`${formatVoltage(metric.voltageAcrossV)} · ${Math.abs(metric.currentMa).toFixed(1)}mA`}
                    </text>
                  )}
                  {isDrillable && (
                    <text
                      x={0}
                      y={topCaptionText ? labelY - 12 : labelY}
                      textAnchor="middle"
                      fontSize="8"
                      fill={isLocked ? '#FBBF24' : SCHEMATIC_THEME.colors.accent}
                      style={SCHEMATIC_LABEL_HALO_STYLE}
                    >
                      {isLocked ? 'Locked' : 'Double-click to peek'}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        {/* Footer Info */}
        <div className="px-4 py-2 border-t border-[#1d2840] bg-[#080d18] flex items-center justify-between text-[11px] text-slate-400">
          <div className="flex items-center gap-2">
            <Cpu className="w-3.5 h-3.5 text-slate-500" />
            <span>
              v{activeFrame.icDef.version} · Author:{' '}
              <strong className="text-slate-200">{authorDisplay}</strong> · {internalComps.length} parts ·{' '}
              {internalWires.length} wires
            </span>
          </div>
          <span>Drag to pan · Scroll to zoom · Depth {stack.length}/{MAX_XRAY_DRILL_DEPTH}</span>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
};
