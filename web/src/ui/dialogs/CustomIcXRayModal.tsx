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
} from 'lucide-react';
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
  getCachedCustomIcInternals,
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
import { resolveCustomIcSnapshot, ResolveCustomIcFn } from '../../electronics/customIc/subcircuitFlattener';
import {
  computeXRayDepthLayerLabel,
  expandXRayCircuitAtDepth,
  isMosfetDefinitionId,
  isPmosDefinitionId,
  isTransistorDefinitionId,
  resolveMosfetPinLocalPosition,
} from '../../electronics/customIc/xrayExpansion';
import {
  SCHEMATIC_LABEL_HALO_STYLE,
  SCHEMATIC_THEME,
  buildStandardIcBlockLayout,
  getShortIcTitle,
} from '../../editor/workspace/schematicTheme';
import { resolveGateKind } from '../../electronics/catalog/catalogMetadata';
import {
  BRIDGE_HOP_RADIUS_PX,
  OBSTACLE_PADDING_PX,
  WIRE_GRID_SIZE,
  WIRE_VISUAL_STANDARD,
  routeSchematicWires,
  type PinKeepoutInfo,
  type Point2D,
  type Rect2D,
} from '../../editor/workspace/wireRouter';
import { ComponentRegistry } from '../../electronics/component/ComponentRegistry';
import {
  resolveXRayPortEndpointLocal,
  resolveXRayPortSide,
} from '../../electronics/customIc/xrayPortLayout';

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
  const gk = resolveGateKind(comp);
  if (gk) {
    return gk as XRayGateKind;
  }
  const regDef = resolveRegistryDefForNestedComp(comp, registry);
  const gkReg = resolveGateKind(regDef);
  if (gkReg) {
    return gkReg as XRayGateKind;
  }
  const defLower = String(comp?.definitionId || '').trim().toLowerCase();
  // Never collapse full multi-gate DIP IC packages into a single gate symbol
  if (/(?:sn)?74(?:hc|ls)?(?:00|02|04|08|32|86|266)|cd40\d+/i.test(defLower)) {
    return null;
  }
  const direct = XRAY_DIRECT_GATE_MAP[defLower];
  if (direct) return direct;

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
    local = resolveXRayPortEndpointLocal(resolveXRayPortSide(comp));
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
    local = resolveMosfetPinLocalPosition(defLower, pin);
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
      const side = resolveXRayPortSide(comp);
      if (side === 'right') {
        obstacles.push(toWorldRect(cx, cy, rot, -8, -9, 30, 18));
        addPin(cx, cy, rot, { x: -40, y: 0 }, { x: -8, y: 0 }, { x: -1, y: 0 });
      } else if (side === 'top') {
        obstacles.push(toWorldRect(cx, cy, rot, -9, -22, 18, 30));
        addPin(cx, cy, rot, { x: 0, y: 40 }, { x: 0, y: 8 }, { x: 0, y: 1 });
      } else if (side === 'bottom') {
        obstacles.push(toWorldRect(cx, cy, rot, -9, -8, 18, 30));
        addPin(cx, cy, rot, { x: 0, y: -40 }, { x: 0, y: -8 }, { x: 0, y: -1 });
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
    const portSide = resolveXRayPortSide(comp);
    const outRight = portSide === 'right';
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
    if (portSide === 'top' || portSide === 'bottom') {
      const top = portSide === 'top';
      return (
        <g>
          <line
            x1={0}
            y1={top ? 8 : -40}
            x2={0}
            y2={top ? 40 : -8}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinecap="round"
          />
          <polygon
            points={top ? '-9,-22 9,-22 9,0 0,8 -9,0' : '-9,22 9,22 9,0 0,-8 -9,0'}
            fill="#0C2938"
            stroke={SCHEMATIC_THEME.colors.accent}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <text
            x={0}
            y={top ? -10 : 10}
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
    const isPmos = isPmosDefinitionId(defLower);
    return (
      <g stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" fill="none">
        {/* Gate lead & oxide bar */}
        <line x1={-20} y1={0} x2={-6} y2={0} />
        <line x1={-6} y1={-10} x2={-6} y2={10} />
        {/* Broken channel bars */}
        <line x1={-1} y1={-11} x2={-1} y2={-5} />
        <line x1={-1} y1={-3} x2={-1} y2={3} />
        <line x1={-1} y1={5} x2={-1} y2={11} />
        {/* Top terminal: Source (S) for PMOS, Drain (D) for NMOS */}
        <polyline points="-1,-8 12,-8 12,-20 20,-20" />
        {/* Bottom terminal: Drain (D) for PMOS, Source (S) for NMOS */}
        <polyline points="-1,8 12,8 12,20 20,20" />
        {/* Body tie to Source (upward for PMOS, downward for NMOS) */}
        <line x1={-1} y1={0} x2={12} y2={0} />
        <line x1={12} y1={0} x2={12} y2={isPmos ? -8 : 8} />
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
  const [drillingLabel, setDrillingLabel] = useState<string | null>(null);
  const [drillNotice, setDrillNotice] = useState<{ kind: 'error' | 'locked'; message: string; retryExpand?: boolean } | null>(null);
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

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const nextW = Math.floor(rect.width);
        const nextH = Math.floor(rect.height);
        setViewportSize((prev) =>
          prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH }
        );
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const activeFrame = stack[stack.length - 1];
  const [expansionDepth, setExpansionDepth] = useState<number>(1);
  const [cacheVersion, setCacheVersion] = useState<number>(0);

  useEffect(() => {
    setUserZoom(1);
    setPanOffset({ dx: 0, dy: 0 });
    setDrillNotice(null);
    setExpansionDepth(1);
  }, [activeFrame.instanceId, stack.length]);

  const resolveDef: ResolveCustomIcFn = (defId, comp) => {
    const candidates: string[] = [];
    if (defId) candidates.push(String(defId));
    const regDef = comp ? resolveRegistryDefForNestedComp(comp, registry) : (registry.getComponent(defId) as any);
    if (regDef?.id) candidates.push(String(regDef.id));
    if (comp?.icId) candidates.push(String(comp.icId));
    if (comp?.componentId) candidates.push(String(comp.componentId));
    if (comp?.definitionId) candidates.push(String(comp.definitionId));
    const catalogMatch =
      findCatalogIcInfo(regDef?.id || '') ||
      findCatalogIcInfo(comp?.icId || '') ||
      findCatalogIcInfo(comp?.componentId || '') ||
      findCatalogIcInfo(comp?.definitionId || '') ||
      findCatalogIcInfo(defId || '');
    if (catalogMatch?.id) candidates.push(catalogMatch.id);
    if (catalogMatch?.dbId) candidates.push(catalogMatch.dbId);

    for (const candidate of candidates) {
      const cached = getCachedCustomIcInternals(candidate);
      if (cached?.internal && Array.isArray(cached.internal.components) && cached.internal.components.length > 0) {
        return cached;
      }
    }
    const snap = resolveCustomIcSnapshot(comp, (id) => {
      const rd = registry.getComponent(id) as any;
      return (rd?.metadata?.customIcSnapshot || rd || null) as any;
    });
    if (snap?.internal && Array.isArray(snap.internal.components) && snap.internal.components.length > 0) {
      return snap;
    }
    if (regDef?.metadata?.customIcSnapshot?.internal) return regDef.metadata.customIcSnapshot;
    if (regDef?.internal) return regDef as any;
    return null;
  };

  const isExpandableComp = (comp: any): boolean =>
    isInspectableXRayComponent(comp, registry) && !isNestedIcWithLock(comp, registry);

  const flattenedResult = useMemo(() => {
    const baseNorm = normalizeInternalCircuit(activeFrame.icDef.internal);
    if (expansionDepth <= 1) {
      return {
        components: baseNorm.components,
        wires: baseNorm.wires,
        hierarchyMap: new Map<string, string[]>(),
        parentLabelById: new Map<string, string>(),
        expandedParentIds: new Set<string>(),
        maxDepthReached: 1,
      };
    }
    return expandXRayCircuitAtDepth(baseNorm.components, baseNorm.wires, resolveDef, {
      maxDepth: expansionDepth,
      isExpandable: (c) => isInspectableXRayComponent(c, registry),
      isLocked: (c) => isNestedIcWithLock(c, registry),
      formatParentLabel: (c) => {
        const rd = resolveRegistryDefForNestedComp(c, registry);
        const rawTitle =
          c.metadata?.customIcRef?.displayName ||
          c.metadata?.customIcSnapshot?.displayName ||
          c.metadata?.displayName ||
          rd?.displayName ||
          c.name ||
          c.definitionId ||
          c.id;
        return formatXRayBreadcrumbLabel(String(rawTitle), '', String(c.id || c.definitionId || ''));
      },
    });
  }, [activeFrame.icDef.internal, expansionDepth, registry, cacheVersion]);

  const internalComps = flattenedResult.components;
  const internalWires = flattenedResult.wires;
  const hierarchyMap = flattenedResult.hierarchyMap;
  const parentLabelById = flattenedResult.parentLabelById;

  const hasExpandableInCurrentView = useMemo(
    () => internalComps.some((c) => isExpandableComp(c)),
    [internalComps, registry]
  );

  const depthLayerLabel = useMemo(
    () => computeXRayDepthLayerLabel(internalComps, expansionDepth, (c) => isExpandableComp(c)),
    [internalComps, expansionDepth, registry]
  );

  const compById = useMemo(() => {
    const map = new Map<string, any>();
    for (const c of internalComps) {
      map.set(c.id, c);
    }
    return map;
  }, [internalComps]);

  const transistorDesignators = useMemo(() => {
    let mosfetIndex = 0;
    let bjtIndex = 0;
    const refs = new Map<string, string>();
    for (const comp of internalComps) {
      const defId = String(comp.definitionId || '').toLowerCase();
      const isMosfet = isMosfetDefinitionId(defId);
      if (!isMosfet && !isTransistorDefinitionId(defId)) continue;
      const explicitRef = [comp.properties?.reference, comp.properties?.designator, comp.name]
        .map((value) => String(value || '').trim())
        .find((value) => isMosfet ? /^M\d+$/i.test(value) : /^Q\d+$/i.test(value));
      const fallbackRef = isMosfet ? `M${++mosfetIndex}` : `Q${++bjtIndex}`;
      refs.set(comp.id, explicitRef?.toUpperCase() || fallbackRef);
    }
    return refs;
  }, [internalComps]);

  const containerFrames = useMemo(() => {
    if (expansionDepth <= 1) return [];
    const groupMap = new Map<string, any[]>();
    for (const c of internalComps) {
      const path = hierarchyMap.get(c.id);
      if (path && path.length > 0) {
        const topParentId = path[0];
        if (!groupMap.has(topParentId)) groupMap.set(topParentId, []);
        groupMap.get(topParentId)?.push(c);
      }
    }
    const frames: Array<{ id: string; label: string; minX: number; minY: number; width: number; height: number }> = [];
    groupMap.forEach((comps, parentId) => {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const c of comps) {
        const px = c.transform?.position?.x ?? 0;
        const py = c.transform?.position?.y ?? 0;
        minX = Math.min(minX, px - 42);
        minY = Math.min(minY, py - 34);
        maxX = Math.max(maxX, px + 42);
        maxY = Math.max(maxY, py + 34);
      }
      if (minX < maxX && minY < maxY) {
        const storedLabel = parentLabelById.get(parentId);
        const parentComp = compById.get(parentId);
        const label =
          storedLabel ||
          (parentComp ? parentComp.name || parentComp.definitionId || parentId : parentId);
        frames.push({
          id: parentId,
          label: formatXRayBreadcrumbLabel(label, '', parentId),
          minX: minX - 16,
          minY: minY - 26,
          width: maxX - minX + 32,
          height: maxY - minY + 46,
        });
      }
    });
    return frames;
  }, [internalComps, hierarchyMap, parentLabelById, expansionDepth, compById]);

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

    const wireJunctionAnchors: Point2D[] = internalComps
      .filter((c) => String(c.definitionId || '').toLowerCase() === 'wire_junction')
      .map((c) => ({ x: c.transform?.position?.x ?? 0, y: c.transform?.position?.y ?? 0 }));

    const routed = routeSchematicWires(validWires, obstacles, {
      gridSize: WIRE_GRID_SIZE,
      obstaclePadding: OBSTACLE_PADDING_PX,
      laneSpacing: WIRE_GRID_SIZE,
      jumpRadius: BRIDGE_HOP_RADIUS_PX,
      junctionAnchors: wireJunctionAnchors,
      junctionTolerance: 2.5,
      avoidPins,
      pinKeepouts,
      headerKeepouts: [],
    });

    const paths = routed.orderedEntries.map((entry) => ({
      id: entry.id,
      d: entry.pathD,
      poly: entry.poly,
    }));

    return { paths, junctions: routed.junctionDots };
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
    return computeXRayCameraViewBox({ minX, minY, maxX, maxY }, viewportSize);
  }, [internalComps, internalWires, wirePaths.paths, viewportSize, registry]);

  const expandAllAtNextDepth = async () => {
    const MAX_EXPAND_DEPTH = 3;
    if (expansionDepth >= MAX_EXPAND_DEPTH) return;

    const expandableComps = internalComps.filter((c) => isExpandableComp(c));
    if (expandableComps.length === 0) return;

    // Collect unique uncached child definitions (e.g., 6 NOT gates -> 1 fetch).
    const pendingByKey = new Map<string, any>();
    for (const comp of expandableComps) {
      if (resolveDef(comp.definitionId, comp)) continue;
      const key = String(comp.icId || comp.componentId || comp.definitionId || '').toLowerCase();
      if (key && !pendingByKey.has(key)) {
        pendingByKey.set(key, comp);
      }
    }

    if (pendingByKey.size === 0) {
      setDrillNotice(null);
      setExpansionDepth((d) => Math.min(MAX_EXPAND_DEPTH, d + 1));
      return;
    }

    const requestId = ++drillRequestIdRef.current;
    setDrillNotice(null);
    setDrillingLabel(
      pendingByKey.size === 1
        ? String(Array.from(pendingByKey.values())[0]?.name || Array.from(pendingByKey.keys())[0])
        : `${pendingByKey.size} sub-blocks`
    );

    let loadedCount = 0;
    let firstError = '';
    try {
      await Promise.all(
        Array.from(pendingByKey.values()).map(async (comp) => {
          const meta = comp.metadata || {};
          const regDef = resolveRegistryDefForNestedComp(comp, registry);
          const regMeta = regDef?.metadata || {};
          const extras = getCatalogIcExtras(regDef?.id || comp.definitionId);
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
          const catalogMatch =
            findCatalogIcInfo(regDef?.id || '') ||
            findCatalogIcInfo(comp.icId || '') ||
            findCatalogIcInfo(comp.componentId || '') ||
            findCatalogIcInfo(comp.definitionId || '') ||
            findCatalogIcInfo(nestedTitle);
          const definitionLower = String(comp.definitionId || '').toLowerCase();
          const isNe555Alias =
            ['ne555', 'ne555_timer', 'ne555_precision_timer', '555_timer', 'timer_555'].includes(definitionLower) ||
            String(comp.properties?.icPartNumber || '').trim().toLowerCase() === 'ne555';
          const idCandidates = [
            ...(isNe555Alias ? ['timer_555'] : []),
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

          try {
            const hydrated = await fetchUnifiedIcInternals({
              id: targetId,
              fallbackId,
              displayName: nestedTitle,
              source: isCustom ? 'custom' : 'catalog',
              visibility,
              inspectable:
                meta.inspectable ?? regMeta.inspectable ?? extras?.inspectable ?? catalogMatch?.inspectable,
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
            if (hydrated?.internal?.components?.length) {
              loadedCount += 1;
            }
          } catch (err: any) {
            if (!firstError) {
              firstError = err?.message || `Internal schematic unavailable for "${nestedTitle}".`;
            }
          }
        })
      );

      if (drillRequestIdRef.current !== requestId) return;

      if (loadedCount > 0) {
        setCacheVersion((v) => v + 1);
        setExpansionDepth((d) => Math.min(MAX_EXPAND_DEPTH, d + 1));
      } else if (firstError) {
        const lowerErr = firstError.toLowerCase();
        const lockedErr = lowerErr.includes('black-box') || lowerErr.includes('locked');
        setDrillNotice({
          kind: lockedErr ? 'locked' : 'error',
          message: firstError,
          retryExpand: !lockedErr,
        });
      }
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
            <div className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#11192b] border border-[#22304a] text-xs">
              <span className="text-slate-400 font-medium">Depth {expansionDepth}:</span>
              <span className="text-[#38BDF8] font-semibold">
                {depthLayerLabel}
              </span>
              <button
                type="button"
                onClick={() => setExpansionDepth((d) => Math.max(1, d - 1))}
                disabled={expansionDepth <= 1}
                className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 cursor-pointer"
                title="Collapse all to previous depth"
              >
                -
              </button>
              <button
                type="button"
                onClick={() => void expandAllAtNextDepth()}
                disabled={expansionDepth >= 3 || !hasExpandableInCurrentView || Boolean(drillingLabel)}
                className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 cursor-pointer"
                title="Expand all sub-components in-place"
              >
                +
              </button>
            </div>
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

        <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-1.5 border-b border-[#1d2840] bg-[#080d18] text-[10px] text-slate-400">
          <span>Depth {expansionDepth}: {depthLayerLabel}</span>
          {expansionDepth < 3 && (
            <span>Double-click to expand all</span>
          )}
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
              {drillNotice.retryExpand && (
                <button
                  type="button"
                  onClick={() => void expandAllAtNextDepth()}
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
            {/* Container Frames for Expanded Sub-Blocks */}
            {containerFrames.map((frame) => (
              <g key={`container-frame-${frame.id}`}>
                <rect
                  x={frame.minX}
                  y={frame.minY}
                  width={frame.width}
                  height={frame.height}
                  rx={8}
                  fill="rgba(56, 189, 248, 0.03)"
                  stroke="#38BDF8"
                  strokeWidth={1.2}
                  strokeDasharray="4 4"
                  strokeOpacity={0.6}
                />
                <text
                  x={frame.minX + 12}
                  y={frame.minY + 14}
                  fontSize={10}
                  fontWeight="700"
                  fill="#38BDF8"
                  fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
                >
                  {frame.label}
                </text>
              </g>
            ))}

            {/* Internal Wires (unified CAD wire standard) */}
            {wirePaths.paths.map((wp) => (
              <path
                key={wp.id}
                d={wp.d}
                fill="none"
                stroke={WIRE_VISUAL_STANDARD.idleColor}
                strokeOpacity={WIRE_VISUAL_STANDARD.idleOpacity}
                strokeWidth={WIRE_VISUAL_STANDARD.idleWidth}
                strokeLinecap={WIRE_VISUAL_STANDARD.lineCap}
                strokeLinejoin={WIRE_VISUAL_STANDARD.lineJoin}
              />
            ))}

            {/* Junction Dots (strictly 3+ same-net wire directions) */}
            {wirePaths.junctions.map((j, idx) => (
              <circle
                key={`xray-junc-${idx}`}
                cx={j.x}
                cy={j.y}
                r={WIRE_VISUAL_STANDARD.junctionRadius}
                fill={WIRE_VISUAL_STANDARD.idleColor}
                stroke={SCHEMATIC_THEME.colors.canvasBg}
                strokeWidth={1}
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
              const isPmos = defLower.includes('p_mosfet') || defLower === 'pmos';
              const isNmos = defLower.includes('n_mosfet') || defLower === 'nmos';
              const mosfetShort = isPmos ? 'PMOS' : isNmos ? 'NMOS' : '';
              const transistorDesignator = transistorDesignators.get(c.id) || '';
              const topCaptionText = compGateKind
                ? XRAY_GATE_DISPLAY_LABELS[compGateKind]
                : mosfetShort
                  ? `${transistorDesignator} · ${mosfetShort}`
                  : transistorDesignator
                    ? `${transistorDesignator} · ${shortLabel}`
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
                  onDoubleClick={(e) => {
                    if (!isDrillable || isLocked) return;
                    e.stopPropagation();
                    void expandAllAtNextDepth();
                  }}
                  style={{ cursor: isDrillable && !isLocked ? 'pointer' : 'default' }}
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
                  {isDrillable && isLocked && (
                    <text
                      x={0}
                      y={topCaptionText ? labelY - 12 : labelY}
                      textAnchor="middle"
                      fontSize="8"
                      fill="#FBBF24"
                      style={SCHEMATIC_LABEL_HALO_STYLE}
                    >
                      Locked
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
          <span>Drag to pan · Scroll to zoom · Depth {expansionDepth}/{MAX_XRAY_DRILL_DEPTH}</span>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
};
