import {
  buildIcThumbnailSvg,
  buildStandardIcBlockLayout,
  renderStandardIcBlockSvg,
  type IcRawPinInput,
} from '../../editor/workspace/schematicTheme';
import {
  buildCustomSvgPathSchematic,
  buildGenericSymbolSchematic,
} from './symbolShapes';

export type CatalogPinRole =
  | 'power'
  | 'ground'
  | 'nc'
  | 'clock'
  | 'signal'
  | 'input'
  | 'output'
  | 'bidirectional'
  | 'passive';

export type CanonicalPinVisualRole = 'power' | 'ground' | 'nc' | 'clock' | 'signal';

export type CatalogSchematicShape = 'ic_box' | 'opamp_triangle' | 'seven_segment' | 'gate' | (string & {});

export interface CatalogSchematicPort {
  readonly id: string;
  readonly name: string;
  readonly side: 'left' | 'right' | 'top' | 'bottom';
  readonly order: number;
  readonly role?: CatalogPinRole | string;
  readonly direction?: string;
  readonly type?: string;
  readonly clock?: boolean;
  readonly inverted?: boolean;
}

export interface CatalogSchematicMeta {
  readonly shape: CatalogSchematicShape;
  readonly gateType?: string;
  readonly svgPath?: string;
  readonly ports: CatalogSchematicPort[];
}

export type CatalogPhysicalPackage =
  | 'DIP-8'
  | 'DIP-14'
  | 'DIP-16'
  | 'DIP-20'
  | 'DIP-10-7SEG'
  | 'XO-4'
  | 'SMD-4'
  | 'TO-92'
  | 'TO-220'
  | (string & {});

export interface CatalogPhysicalPinMapEntry {
  readonly pin: number;
  readonly label: string;
  readonly portId?: string;
  readonly role?: CatalogPinRole | string;
}

export interface CatalogPhysicalMeta {
  readonly package?: CatalogPhysicalPackage;
  readonly partNumber?: string;
  readonly pinMap?: CatalogPhysicalPinMapEntry[];
}

export interface CatalogLimitsMeta {
  readonly vccMin?: number;
  readonly vccMax?: number;
  readonly maxPinCurrentMa?: number;
  readonly maxPowerMw?: number;
  readonly [key: string]: unknown;
}

export interface ResolvedComponentCatalogMeta {
  readonly schematic?: CatalogSchematicMeta;
  readonly physical?: CatalogPhysicalMeta;
  readonly limits?: CatalogLimitsMeta;
}

export interface DynamicSchematicPinDef {
  readonly id: string;
  readonly name: string;
  readonly side: 'left' | 'right' | 'top' | 'bottom';
  readonly role?: string;
  readonly type: string;
  readonly electricalType: string;
  readonly direction?: string;
  readonly position: { x: number; y: number };
  readonly angle: number;
}

export interface DynamicSchematicResult {
  readonly componentSvg: string;
  readonly iconSvg: string;
  readonly pins: DynamicSchematicPinDef[];
  readonly visibleBounds: { x: number; y: number; width: number; height: number };
  readonly normalizedBounds: { x: number; y: number; width: number; height: number };
}

export type LimitDiagnosticStatus = 'idle' | 'ok' | 'warn' | 'fault';

export interface CatalogLimitDiagnostic {
  readonly status: LimitDiagnosticStatus;
  readonly badgeLabel: string;
  readonly detail: string;
  readonly vccRangeText: string | null;
  readonly maxPinCurrentText: string | null;
  readonly maxPowerText: string | null;
  readonly measuredVccV: number | null;
  readonly measuredMaxPinMa: number | null;
  readonly measuredPowerMw: number | null;
}

function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function normalizePortSide(rawSide?: unknown): 'left' | 'right' | 'top' | 'bottom' {
  const s = String(rawSide || 'left').trim().toLowerCase();
  if (s === 'right' || s === 'top' || s === 'bottom') return s;
  return 'left';
}

export function normalizeCanonicalPinRole(
  rawRole?: unknown,
  label?: string
): CanonicalPinVisualRole | null {
  const r = String(rawRole || '').trim().toLowerCase();
  if (r === 'power' || r === 'vcc' || r === 'vdd' || r === 'supply') return 'power';
  if (r === 'ground' || r === 'gnd' || r === 'vss' || r === 'vee') return 'ground';
  if (r === 'nc' || r === 'n/c' || r === 'no_connect' || r === 'noconnect' || r === 'unconnected' || r === 'unused') {
    return 'nc';
  }
  if (r === 'clock' || r === 'clk') return 'clock';
  if (r === 'signal' || r === 'input' || r === 'output' || r === 'io' || r === 'bidir' || r === 'bidirectional' || r === 'analog' || r === 'passive') {
    return 'signal';
  }

  // Fallback only if rawRole wasn't provided
  if (label) {
    const upper = String(label).trim().toUpperCase();
    if (upper === 'NC' || upper === 'N/C') return 'nc';
    if (upper === 'VCC' || upper === 'VDD' || upper === 'V+' || upper === '+V' || upper === 'AVCC' || upper === 'DVCC') {
      return 'power';
    }
    if (upper === 'GND' || upper === 'VSS' || upper === 'V-' || upper === 'VEE' || upper === '0V' || upper === 'AGND' || upper === 'DGND') {
      return 'ground';
    }
  }
  return null;
}

function inferElectricalTypeFromRoleOrDirection(role?: string, type?: string, direction?: string): string {
  const t = String(type || '').trim().toLowerCase();
  if (t) return t;
  const r = String(role || '').trim().toLowerCase();
  if (r === 'power' || r === 'ground' || r === 'vcc' || r === 'gnd') return 'power';
  if (r === 'nc') return 'nc';
  if (r === 'input' || r === 'clock') return 'input';
  if (r === 'output') return 'output';
  if (r === 'bidirectional' || r === 'bidir' || r === 'io') return 'bidirectional';
  const d = String(direction || '').trim().toUpperCase();
  if (d === 'IN' || d === 'INPUT') return 'input';
  if (d === 'OUT' || d === 'OUTPUT') return 'output';
  if (d === 'BIDIR' || d === 'IO' || d === 'BIDIRECTIONAL') return 'bidirectional';
  return 'passive';
}

function inferDirectionFromRole(role?: string, direction?: string): string | undefined {
  if (typeof direction === 'string' && direction.trim()) return direction.trim();
  const r = String(role || '').trim().toLowerCase();
  if (r === 'input' || r === 'clock') return 'IN';
  if (r === 'output') return 'OUT';
  if (r === 'bidirectional' || r === 'bidir' || r === 'io') return 'BIDIR';
  if (r === 'power' || r === 'ground') return 'PWR';
  return undefined;
}

export function normalizeCatalogSchematicMeta(rawItem: any): CatalogSchematicMeta | undefined {
  if (!rawItem || typeof rawItem !== 'object') return undefined;
  const rawSchematic = rawItem.schematic && typeof rawItem.schematic === 'object' ? rawItem.schematic : null;
  const rawPorts: any[] = Array.isArray(rawSchematic?.ports)
    ? rawSchematic.ports
    : Array.isArray(rawItem.ports)
      ? rawItem.ports
      : [];

  if (!rawSchematic && rawPorts.length === 0) return undefined;

  const shapeRaw = String(rawSchematic?.shape || rawItem.renderType || 'ic_box').trim().toLowerCase();
  const gk = resolveGateKind(rawItem);
  const shape: CatalogSchematicShape = shapeRaw || 'ic_box';
  const gateType =
    typeof rawSchematic?.gateType === 'string' && rawSchematic.gateType.trim()
      ? rawSchematic.gateType.trim().toLowerCase()
      : (gk || undefined);
  const svgPath =
    typeof rawSchematic?.svgPath === 'string' && rawSchematic.svgPath.trim()
      ? rawSchematic.svgPath.trim()
      : undefined;

  const ports: CatalogSchematicPort[] = rawPorts
    .filter((p) => p && typeof p === 'object')
    .filter((p) => {
      if (shape === 'gate') {
        const pName = String(p.name || p.id || '').trim().toLowerCase();
        const pRole = String(p.role || '').trim().toLowerCase();
        if (['vdd', 'vcc', 'vss', 'gnd', '+v', '-v'].includes(pName) || pRole === 'power' || pRole === 'ground') {
          return false;
        }
      }
      return true;
    })
    .map((p, idx) => {
      const id = String(p.id || p.name || p.label || `P${idx + 1}`).trim();
      const name = String(p.name || p.label || p.id || id).trim();
      const side = normalizePortSide(p.side);
      const order = typeof p.order === 'number' && Number.isFinite(p.order) ? p.order : idx;
      const role = typeof p.role === 'string' && p.role.trim() ? p.role.trim().toLowerCase() : undefined;
      const isClock = Boolean(p.clock) || role === 'clock';
      return {
        id,
        name,
        side,
        order,
        ...(role ? { role } : {}),
        ...(inferDirectionFromRole(role, p.direction) ? { direction: inferDirectionFromRole(role, p.direction) } : {}),
        type: inferElectricalTypeFromRoleOrDirection(role, p.type, p.direction),
        ...(isClock ? { clock: true } : {}),
        ...(p.inverted ? { inverted: true } : {}),
      };
    });

  return {
    shape,
    ...(gateType ? { gateType } : {}),
    ...(svgPath ? { svgPath } : {}),
    ports,
  };
}

export function normalizeCatalogPhysicalMeta(rawItem: any): CatalogPhysicalMeta | undefined {
  if (!rawItem || typeof rawItem !== 'object') return undefined;
  const rawPhys = rawItem.physical && typeof rawItem.physical === 'object' ? rawItem.physical : null;
  if (!rawPhys) return undefined;

  const pkg =
    typeof rawPhys.package === 'string' && rawPhys.package.trim()
      ? rawPhys.package.trim().toUpperCase()
      : undefined;
  const partNumber =
    typeof rawPhys.partNumber === 'string' && rawPhys.partNumber.trim()
      ? rawPhys.partNumber.trim()
      : undefined;

  const rawPinMap: any[] = Array.isArray(rawPhys.pinMap) ? rawPhys.pinMap : [];
  const pinMap: CatalogPhysicalPinMapEntry[] = rawPinMap
    .filter((entry) => entry && typeof entry === 'object')
    .map((entry) => {
      const pinNum = Number(entry.pin ?? entry.pinNumber);
      const label = String(entry.label ?? entry.signal ?? entry.name ?? '').trim();
      const portId =
        typeof entry.portId === 'string' && entry.portId.trim()
          ? entry.portId.trim()
          : undefined;
      const role =
        typeof entry.role === 'string' && entry.role.trim()
          ? entry.role.trim().toLowerCase()
          : undefined;
      return {
        pin: Number.isFinite(pinNum) ? Math.round(pinNum) : 0,
        label: label || (Number.isFinite(pinNum) ? String(pinNum) : ''),
        ...(portId ? { portId } : {}),
        ...(role ? { role } : {}),
      };
    })
    .filter((entry) => entry.pin > 0);

  if (!pkg && !partNumber && pinMap.length === 0) return undefined;

  return {
    ...(pkg ? { package: pkg } : {}),
    ...(partNumber ? { partNumber } : {}),
    ...(pinMap.length > 0 ? { pinMap } : {}),
  };
}

export function normalizeCatalogLimitsMeta(rawItem: any): CatalogLimitsMeta | undefined {
  if (!rawItem || typeof rawItem !== 'object') return undefined;
  const rawLimits = rawItem.limits && typeof rawItem.limits === 'object' ? rawItem.limits : null;
  if (!rawLimits) return undefined;

  const out: Record<string, unknown> = { ...rawLimits };
  const toFiniteNum = (v: unknown): number | undefined => {
    const n = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) : NaN;
    return Number.isFinite(n) ? n : undefined;
  };
  const vccMin = toFiniteNum(rawLimits.vccMin);
  const vccMax = toFiniteNum(rawLimits.vccMax);
  const maxPinCurrentMa = toFiniteNum(rawLimits.maxPinCurrentMa);
  const maxPowerMw = toFiniteNum(rawLimits.maxPowerMw);

  if (vccMin !== undefined) out.vccMin = vccMin;
  else delete out.vccMin;
  if (vccMax !== undefined) out.vccMax = vccMax;
  else delete out.vccMax;
  if (maxPinCurrentMa !== undefined) out.maxPinCurrentMa = maxPinCurrentMa;
  else delete out.maxPinCurrentMa;
  if (maxPowerMw !== undefined) out.maxPowerMw = maxPowerMw;
  else delete out.maxPowerMw;

  return Object.keys(out).length > 0 ? (out as CatalogLimitsMeta) : undefined;
}

export function getComponentCatalogMeta(comp: any): ResolvedComponentCatalogMeta {
  if (!comp) return {};
  const meta = comp.metadata || {};
  const defMeta = comp.definition?.metadata || {};
  return {
    schematic: meta.schematic || defMeta.schematic || undefined,
    physical: meta.physical || defMeta.physical || undefined,
    limits: meta.limits || defMeta.limits || undefined,
  };
}

export function parseDipPackagePinCount(pkg?: string): number | null {
  const upper = String(pkg || '').trim().toUpperCase();
  if (!upper || upper === 'DIP-10-7SEG') return null;
  const match = upper.match(/^DIP[-_]?(\d+)$/);
  if (!match) return null;
  const n = parseInt(match[1], 10);
  if (!Number.isFinite(n) || n < 4 || n % 2 !== 0) return null;
  return n;
}

export function isSevenSegmentPackageOrShape(comp: any): boolean {
  const { schematic, physical } = getComponentCatalogMeta(comp);
  if (String(schematic?.shape || '').toLowerCase() === 'seven_segment') return true;
  if (String(physical?.package || '').toUpperCase() === 'DIP-10-7SEG') return true;
  return false;
}

export function isKnownCatalogPhysicalPackage(pkg?: string): boolean {
  const upper = String(pkg || '').trim().toUpperCase();
  if (!upper) return false;
  if (
    upper === 'DIP-10-7SEG' ||
    upper === 'TO-92' ||
    upper === 'TO-220' ||
    upper === 'XO-4' ||
    upper === 'XO4' ||
    upper === 'SMD-4' ||
    upper === 'SMD4' ||
    upper === 'OSC-4' ||
    upper === 'OSC4'
  ) {
    return true;
  }
  return parseDipPackagePinCount(upper) !== null;
}

function normalizePinMatchToken(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/^~/, '')
    .replace(/^!/, '')
    .replace(/[^A-Z0-9_+-]/g, '_');
}

export function resolveComponentPinRole(
  comp: any,
  pinNameOrId: string
): CanonicalPinVisualRole | null {
  if (!comp || !pinNameOrId) return null;
  const { physical, schematic } = getComponentCatalogMeta(comp);
  const target = normalizePinMatchToken(pinNameOrId);

  if (physical?.pinMap && physical.pinMap.length > 0) {
    const match = physical.pinMap.find(
      (entry) =>
        (entry.portId && normalizePinMatchToken(entry.portId) === target) ||
        normalizePinMatchToken(entry.label) === target ||
        String(entry.pin) === target
    );
    if (match) {
      return normalizeCanonicalPinRole(match.role, match.label);
    }
  }

  if (schematic?.ports && schematic.ports.length > 0) {
    const match = schematic.ports.find(
      (port) =>
        normalizePinMatchToken(port.id) === target ||
        normalizePinMatchToken(port.name) === target
    );
    if (match) {
      return normalizeCanonicalPinRole(match.role, match.name || match.id);
    }
  }

  return null;
}

export function sortSchematicPortsBySide(
  ports: readonly CatalogSchematicPort[]
): Record<'left' | 'right' | 'top' | 'bottom', CatalogSchematicPort[]> {
  const bySide: Record<'left' | 'right' | 'top' | 'bottom', CatalogSchematicPort[]> = {
    left: [],
    right: [],
    top: [],
    bottom: [],
  };
  ports.forEach((port, idx) => {
    const side = normalizePortSide(port.side);
    bySide[side].push({
      ...port,
      side,
      order: typeof port.order === 'number' && Number.isFinite(port.order) ? port.order : idx,
    });
  });
  (['left', 'right', 'top', 'bottom'] as const).forEach((side) => {
    bySide[side].sort((a, b) => a.order - b.order);
  });
  return bySide;
}

export function resolveGateKind(
  gateTypeOrItem?: string | any,
  id?: string,
  displayName?: string
): string | null {
  const allowedSlugs = new Set([
    'and_gate', 'or_gate', 'cmos_not', 'cmos_nand', 'cmos_nor',
    'xor_gate', 'xnor_gate', 'buffer_gate', 'tristate_buffer', 'tri_state_buffer',
    'and', 'or', 'not', 'nand', 'nor', 'xor', 'xnor', 'buffer'
  ]);
  const allowedNames = new Set([
    'and', 'or', 'not', 'nand', 'nor', 'xor', 'xnor', 'buffer',
    'and gate', 'or gate', 'not gate', 'nand gate', 'nor gate', 'xor gate', 'xnor gate', 'buffer gate',
    'tristate buffer', 'tri state buffer', 'tri-state buffer'
  ]);

  let checkId = '';
  let checkName = '';
  let checkType = '';

  if (gateTypeOrItem && typeof gateTypeOrItem === 'object') {
    const item = gateTypeOrItem;
    checkId = String(item.id || item.definitionId || '').trim().toLowerCase();
    checkName = String(item.displayName || item.name || '').trim().toLowerCase();
    checkType = String(item.gateType || item.schematic?.gateType || '').trim().toLowerCase();
  } else {
    checkType = String(gateTypeOrItem || '').trim().toLowerCase();
    checkId = String(id || '').trim().toLowerCase();
    checkName = String(displayName || '').trim().toLowerCase();
  }

  const multiPinKeywords = ['74hc', '74ls', 'cd40', 'lm', 'ne555', 'uln', 'l293', 'dip', 'quad', 'hex', 'dual'];
  const fullText = `${checkId} ${checkName} ${checkType}`;
  if (multiPinKeywords.some((kw) => fullText.includes(kw))) {
    return null;
  }

  const testValues = [checkId, checkName, checkType].filter(Boolean);
  for (const val of testValues) {
    const normVal = val.replace(/[\s-]+/g, '_');
    const cleanName = val.replace(/[\s_-]+/g, ' ');

    if (allowedSlugs.has(normVal) || allowedNames.has(cleanName)) {
      let kind: string | null = null;
      if (normVal.includes('xnor')) kind = 'xnor';
      else if (normVal.includes('xor')) kind = 'xor';
      else if (normVal.includes('nand')) kind = 'nand';
      else if (normVal.includes('nor')) kind = 'nor';
      else if (normVal.includes('tri_state') || normVal.includes('tristate') || normVal.includes('3state')) kind = 'tri_state_buffer';
      else if (normVal.includes('buffer') || normVal.includes('buf')) kind = 'buffer';
      else if (normVal.includes('not') || normVal.includes('inverter')) kind = 'not';
      else if (normVal.includes('and')) kind = 'and';
      else if (normVal.includes('or')) kind = 'or';
      if (kind) return kind;
    }
  }

  return null;
}

function buildOpAmpTriangleSchematic(
  schematic: CatalogSchematicMeta,
  displayName: string
): DynamicSchematicResult {
  const bySide = sortSchematicPortsBySide(schematic.ports);
  const leftPorts = bySide.left;
  const rightPorts = bySide.right;
  const topPorts = bySide.top;
  const bottomPorts = bySide.bottom;

  const pins: DynamicSchematicPinDef[] = [];

  // Default triangle geometry aligned cleanly on 20px grid
  const leadsMarkup: string[] = [];
  const labelsMarkup: string[] = [];

  const leftYs =
    leftPorts.length === 1
      ? [0]
      : leftPorts.length === 2
        ? [-20, 20]
        : leftPorts.map((_, i) => -Math.floor(((leftPorts.length - 1) * 20) / 2) + i * 20);

  leftPorts.forEach((p, idx) => {
    const y = leftYs[idx] ?? 0;
    const role = normalizeCanonicalPinRole(p.role, p.name);
    const stroke = role === 'power' ? '#F87171' : role === 'ground' ? '#94A3B8' : role === 'nc' ? '#475569' : '#CBD5E1';
    leadsMarkup.push(`<line x1="-60" y1="${y}" x2="-30" y2="${y}" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>`);
    const labelText = p.name.toUpperCase().includes('+') || p.name.endsWith('P') ? '+' : p.name.toUpperCase().includes('-') || p.name.endsWith('N') ? '−' : p.name;
    labelsMarkup.push(`<text x="-22" y="${y}" text-anchor="start" dominant-baseline="central" font-size="11" font-family="ui-monospace, monospace" font-weight="700" fill="#CBD5E1">${escapeXml(labelText.slice(0, 4))}</text>`);
    pins.push({
      id: p.id,
      name: p.name,
      side: 'left',
      role: p.role,
      type: p.type || 'input',
      electricalType: p.type || 'input',
      direction: p.direction || 'IN',
      position: { x: -60, y },
      angle: 180,
    });
  });

  const rightYs =
    rightPorts.length <= 1
      ? [0]
      : rightPorts.map((_, i) => -Math.floor(((rightPorts.length - 1) * 20) / 2) + i * 20);
  rightPorts.forEach((p, idx) => {
    const y = rightYs[idx] ?? 0;
    leadsMarkup.push(`<line x1="30" y1="${y}" x2="60" y2="${y}" stroke="#CBD5E1" stroke-width="2.0" stroke-linecap="round"/>`);
    pins.push({
      id: p.id,
      name: p.name,
      side: 'right',
      role: p.role,
      type: p.type || 'output',
      electricalType: p.type || 'output',
      direction: p.direction || 'OUT',
      position: { x: 60, y },
      angle: 0,
    });
  });

  topPorts.forEach((p, idx) => {
    const x = topPorts.length === 1 ? 0 : (idx - (topPorts.length - 1) / 2) * 20;
    const role = normalizeCanonicalPinRole(p.role, p.name) || 'power';
    const stroke = role === 'power' ? '#F87171' : '#CBD5E1';
    const tipY = -30 + Math.abs(x) * 0.5;
    leadsMarkup.push(`<line x1="${x}" y1="-40" x2="${x}" y2="${tipY.toFixed(1)}" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>`);
    labelsMarkup.push(`<text x="${x + 6}" y="-34" text-anchor="start" font-size="8" font-family="ui-monospace, monospace" font-weight="700" fill="${stroke}">${escapeXml(p.name)}</text>`);
    pins.push({
      id: p.id,
      name: p.name,
      side: 'top',
      role: p.role || 'power',
      type: p.type || 'power',
      electricalType: p.type || 'power',
      direction: p.direction || 'PWR',
      position: { x, y: -40 },
      angle: 270,
    });
  });

  bottomPorts.forEach((p, idx) => {
    const x = bottomPorts.length === 1 ? 0 : (idx - (bottomPorts.length - 1) / 2) * 20;
    const role = normalizeCanonicalPinRole(p.role, p.name) || 'ground';
    const stroke = role === 'ground' ? '#94A3B8' : '#CBD5E1';
    const tipY = 30 - Math.abs(x) * 0.5;
    leadsMarkup.push(`<line x1="${x}" y1="40" x2="${x}" y2="${tipY.toFixed(1)}" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>`);
    labelsMarkup.push(`<text x="${x + 6}" y="38" text-anchor="start" font-size="8" font-family="ui-monospace, monospace" font-weight="700" fill="${stroke}">${escapeXml(p.name)}</text>`);
    pins.push({
      id: p.id,
      name: p.name,
      side: 'bottom',
      role: p.role || 'ground',
      type: p.type || 'power',
      electricalType: p.type || 'power',
      direction: p.direction || 'PWR',
      position: { x, y: 40 },
      angle: 90,
    });
  });

  const componentSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-70 -50 140 100" width="140" height="100" overflow="visible">
    ${leadsMarkup.join('')}
    <polygon points="-30,-35 30,0 -30,35" fill="#0F172A" stroke="#CBD5E1" stroke-width="2.0" stroke-linejoin="round"/>
    ${labelsMarkup.join('')}
  </svg>`;

  const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-36 -30 72 60" width="48" height="40">
    <line x1="-32" y1="-12" x2="-18" y2="-12" stroke="#94A3B8" stroke-width="2"/>
    <line x1="-32" y1="12" x2="-18" y2="12" stroke="#94A3B8" stroke-width="2"/>
    <line x1="18" y1="0" x2="32" y2="0" stroke="#94A3B8" stroke-width="2"/>
    <polygon points="-18,-20 18,0 -18,20" fill="#0F172A" stroke="#38BDF8" stroke-width="2" stroke-linejoin="round"/>
    <text x="-13" y="-9" font-size="8" font-family="ui-monospace, monospace" fill="#E2E8F0">+</text>
    <text x="-13" y="14" font-size="8" font-family="ui-monospace, monospace" fill="#E2E8F0">−</text>
    <title>${escapeXml(displayName)}</title>
  </svg>`;

  return {
    componentSvg,
    iconSvg,
    pins,
    visibleBounds: { x: -30, y: -35, width: 60, height: 70 },
    normalizedBounds: { x: -70, y: -50, width: 140, height: 100 },
  };
}

function buildSevenSegmentSchematic(
  schematic: CatalogSchematicMeta,
  displayName: string
): DynamicSchematicResult {
  const bySide = sortSchematicPortsBySide(schematic.ports);
  const pins: DynamicSchematicPinDef[] = [];
  const leadsMarkup: string[] = [];
  const labelsMarkup: string[] = [];

  const maxSide = Math.max(bySide.left.length, bySide.right.length, 4);
  const bodyH = Math.max(100, maxSide * 20 + 20);
  const topY = -bodyH / 2;
  const botY = bodyH / 2;
  const bodyW = 72;
  const leftX = -bodyW / 2;
  const rightX = bodyW / 2;

  const placeVerticalSide = (list: CatalogSchematicPort[], side: 'left' | 'right') => {
    const startY = -((list.length - 1) * 20) / 2;
    list.forEach((p, idx) => {
      const y = startY + idx * 20;
      const role = normalizeCanonicalPinRole(p.role, p.name);
      const stroke = role === 'power' ? '#F87171' : role === 'ground' ? '#94A3B8' : '#CBD5E1';
      const xStart = side === 'left' ? leftX - 20 : rightX + 20;
      const xEnd = side === 'left' ? leftX : rightX;
      leadsMarkup.push(`<line x1="${xStart}" y1="${y}" x2="${xEnd}" y2="${y}" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>`);
      labelsMarkup.push(`<text x="${side === 'left' ? leftX + 6 : rightX - 6}" y="${y}" text-anchor="${side === 'left' ? 'start' : 'end'}" dominant-baseline="central" font-size="8" font-family="ui-monospace, monospace" font-weight="600" fill="${role === 'power' ? '#F87171' : '#94A3B8'}">${escapeXml(p.name)}</text>`);
      pins.push({
        id: p.id,
        name: p.name,
        side,
        role: p.role,
        type: p.type || 'input',
        electricalType: p.type || 'input',
        direction: p.direction,
        position: { x: xStart, y },
        angle: side === 'left' ? 180 : 0,
      });
    });
  };

  placeVerticalSide(bySide.left, 'left');
  placeVerticalSide(bySide.right, 'right');

  const placeHorizontalSide = (list: CatalogSchematicPort[], side: 'top' | 'bottom') => {
    const startX = -((list.length - 1) * 20) / 2;
    list.forEach((p, idx) => {
      const x = startX + idx * 20;
      const role = normalizeCanonicalPinRole(p.role, p.name);
      const stroke = role === 'power' ? '#F87171' : role === 'ground' ? '#94A3B8' : '#CBD5E1';
      const yStart = side === 'top' ? topY - 20 : botY + 20;
      const yEnd = side === 'top' ? topY : botY;
      leadsMarkup.push(`<line x1="${x}" y1="${yStart}" x2="${x}" y2="${yEnd}" stroke="${stroke}" stroke-width="2.0" stroke-linecap="round"/>`);
      labelsMarkup.push(`<text x="${x}" y="${side === 'top' ? topY + 10 : botY - 8}" text-anchor="middle" font-size="7.5" font-family="ui-monospace, monospace" font-weight="600" fill="${stroke}">${escapeXml(p.name)}</text>`);
      pins.push({
        id: p.id,
        name: p.name,
        side,
        role: p.role,
        type: p.type || 'power',
        electricalType: p.type || 'power',
        direction: p.direction,
        position: { x, y: yStart },
        angle: side === 'top' ? 270 : 90,
      });
    });
  };

  placeHorizontalSide(bySide.top, 'top');
  placeHorizontalSide(bySide.bottom, 'bottom');

  const vbMinX = leftX - 30;
  const vbMinY = topY - 30;
  const vbW = bodyW + 60;
  const vbH = bodyH + 60;

  const componentSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vbMinX} ${vbMinY} ${vbW} ${vbH}" width="${vbW}" height="${vbH}" overflow="visible">
    ${leadsMarkup.join('')}
    <rect x="${leftX}" y="${topY}" width="${bodyW}" height="${bodyH}" rx="4" fill="#0B1120" stroke="#CBD5E1" stroke-width="2.0"/>
    <line id="seg-a" x1="-10" y1="-20" x2="10" y2="-20" stroke="#1E293B" stroke-width="3.6" stroke-linecap="round"/>
    <line id="seg-b" x1="12" y1="-17" x2="12" y2="-2" stroke="#1E293B" stroke-width="3.6" stroke-linecap="round"/>
    <line id="seg-c" x1="12" y1="2" x2="12" y2="17" stroke="#1E293B" stroke-width="3.6" stroke-linecap="round"/>
    <line id="seg-d" x1="-10" y1="20" x2="10" y2="20" stroke="#1E293B" stroke-width="3.6" stroke-linecap="round"/>
    <line id="seg-e" x1="-12" y1="2" x2="-12" y2="17" stroke="#1E293B" stroke-width="3.6" stroke-linecap="round"/>
    <line id="seg-f" x1="-12" y1="-17" x2="-12" y2="-2" stroke="#1E293B" stroke-width="3.6" stroke-linecap="round"/>
    <line id="seg-g" x1="-10" y1="0" x2="10" y2="0" stroke="#1E293B" stroke-width="3.6" stroke-linecap="round"/>
    <circle id="seg-dp" cx="20" cy="21" r="2.6" fill="#1E293B"/>
    <g id="seg-fault-badge" opacity="0" transform="translate(${rightX - 10}, ${topY + 10})">
      <circle r="6" fill="#450A0A" stroke="#EF4444" stroke-width="1.2"/>
      <text x="0" y="0.5" text-anchor="middle" dominant-baseline="central" font-size="8" font-weight="800" fill="#FCA5A5">!</text>
    </g>
    ${labelsMarkup.join('')}
  </svg>`;

  const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 -24 40 48" width="40" height="48">
    <rect x="-15" y="-20" width="30" height="40" rx="3" fill="#0B1120" stroke="#38BDF8" stroke-width="1.6"/>
    <line x1="-6" y1="-11" x2="6" y2="-11" stroke="#F87171" stroke-width="2.4" stroke-linecap="round"/>
    <line x1="8" y1="-9" x2="8" y2="-1" stroke="#F87171" stroke-width="2.4" stroke-linecap="round"/>
    <line x1="8" y1="1" x2="8" y2="9" stroke="#F87171" stroke-width="2.4" stroke-linecap="round"/>
    <line x1="-6" y1="11" x2="6" y2="11" stroke="#F87171" stroke-width="2.4" stroke-linecap="round"/>
    <line x1="-6" y1="0" x2="6" y2="0" stroke="#F87171" stroke-width="2.4" stroke-linecap="round"/>
    <circle cx="11" cy="12" r="1.4" fill="#F87171"/>
    <title>${escapeXml(displayName)}</title>
  </svg>`;

  return {
    componentSvg,
    iconSvg,
    pins,
    visibleBounds: { x: leftX, y: topY, width: bodyW, height: bodyH },
    normalizedBounds: { x: vbMinX, y: vbMinY, width: vbW, height: vbH },
  };
}

function buildGateSchematic(
  schematic: CatalogSchematicMeta,
  displayName: string,
  id: string
): DynamicSchematicResult {
  const gateKey = resolveGateKind(schematic.gateType, id, displayName);
  const bySide = sortSchematicPortsBySide(schematic.ports);
  const leftPorts = bySide.left;
  const rightPorts = bySide.right;
  const bottomPorts = bySide.bottom;
  const pins: DynamicSchematicPinDef[] = [];

  const leftYs =
    leftPorts.length <= 1
      ? [0]
      : leftPorts.length === 2
        ? [-10, 10]
        : leftPorts.map((_, i) => -Math.floor(((leftPorts.length - 1) * 10) / 2) + i * 10);

  const leadsMarkup: string[] = [];
  leftPorts.forEach((p, idx) => {
    const y = leftYs[idx] ?? 0;
    const xEnd = gateKey === 'or' || gateKey === 'nor' ? -13 : gateKey === 'xor' || gateKey === 'xnor' ? -18 : -16;
    leadsMarkup.push(`<line x1="-40" y1="${y}" x2="${xEnd}" y2="${y}" stroke="#CBD5E1" stroke-width="2.0" stroke-linecap="round"/>`);
    pins.push({
      id: p.id,
      name: p.name,
      side: 'left',
      role: p.role,
      type: p.type || 'input',
      electricalType: p.type || 'input',
      direction: p.direction || 'IN',
      position: { x: -40, y },
      angle: 180,
    });
  });

  const outPort = rightPorts[0] || { id: 'Y', name: 'Y', side: 'right' as const, order: 0 };
  const hasBubble = gateKey === 'nand' || gateKey === 'nor' || gateKey === 'xnor' || gateKey === 'not';
  leadsMarkup.push(`<line x1="${hasBubble ? 17.4 : 16}" y1="0" x2="40" y2="0" stroke="#CBD5E1" stroke-width="2.0" stroke-linecap="round"/>`);
  pins.push({
    id: outPort.id,
    name: outPort.name,
    side: 'right',
    role: outPort.role,
    type: outPort.type || 'output',
    electricalType: outPort.type || 'output',
    direction: outPort.direction || 'OUT',
    position: { x: 40, y: 0 },
    angle: 0,
  });

  if (bottomPorts.length > 0) {
    const enPort = bottomPorts[0];
    leadsMarkup.push(`<line x1="0" y1="20" x2="0" y2="6.5" stroke="#CBD5E1" stroke-width="2.0" stroke-linecap="round"/>`);
    pins.push({
      id: enPort.id,
      name: enPort.name,
      side: 'bottom',
      role: enPort.role,
      type: enPort.type || 'input',
      electricalType: enPort.type || 'input',
      direction: enPort.direction || 'IN',
      position: { x: 0, y: 20 },
      angle: 90,
    });
  }

  let shapeSvg = '';
  switch (gateKey) {
    case 'and':
      shapeSvg = `<path d="M -16 -14 L 2 -14 A 14 14 0 0 1 16 0 A 14 14 0 0 1 2 14 L -16 14 Z" fill="#0F172A" stroke="#CBD5E1" stroke-width="2.0" stroke-linejoin="round"/>`;
      break;
    case 'nand':
      shapeSvg = `<path d="M -16 -14 L -3 -14 A 14 14 0 0 1 11 0 A 14 14 0 0 1 -3 14 L -16 14 Z" fill="#0F172A" stroke="#CBD5E1" stroke-width="2.0" stroke-linejoin="round"/><circle cx="14.2" cy="0" r="3.2" fill="#0F172A" stroke="#CBD5E1" stroke-width="2.0"/>`;
      break;
    case 'or':
      shapeSvg = `<path d="M -16 -14 Q -8 0 -16 14 Q 2 14 16 0 Q 2 -14 -16 -14 Z" fill="#0F172A" stroke="#CBD5E1" stroke-width="2.0" stroke-linejoin="round"/>`;
      break;
    case 'nor':
      shapeSvg = `<path d="M -16 -14 Q -8 0 -16 14 Q -2 14 11 0 Q -2 -14 -16 -14 Z" fill="#0F172A" stroke="#CBD5E1" stroke-width="2.0" stroke-linejoin="round"/><circle cx="14.2" cy="0" r="3.2" fill="#0F172A" stroke="#CBD5E1" stroke-width="2.0"/>`;
      break;
    case 'xor':
      shapeSvg = `<path d="M -20 -14 Q -12 0 -20 14" fill="none" stroke="#CBD5E1" stroke-width="2.0" stroke-linecap="round"/><path d="M -14 -14 Q -6 0 -14 14 Q 3 14 16 0 Q 3 -14 -14 -14 Z" fill="#0F172A" stroke="#CBD5E1" stroke-width="2.0" stroke-linejoin="round"/>`;
      break;
    case 'xnor':
      shapeSvg = `<path d="M -20 -14 Q -12 0 -20 14" fill="none" stroke="#CBD5E1" stroke-width="2.0" stroke-linecap="round"/><path d="M -14 -14 Q -6 0 -14 14 Q -1 14 11 0 Q -1 -14 -14 -14 Z" fill="#0F172A" stroke="#CBD5E1" stroke-width="2.0" stroke-linejoin="round"/><circle cx="14.2" cy="0" r="3.2" fill="#0F172A" stroke="#CBD5E1" stroke-width="2.0"/>`;
      break;
    case 'not':
      shapeSvg = `<polygon points="-16,-14 11,0 -16,14" fill="#0F172A" stroke="#CBD5E1" stroke-width="2.0" stroke-linejoin="round"/><circle cx="14.2" cy="0" r="3.2" fill="#0F172A" stroke="#CBD5E1" stroke-width="2.0"/>`;
      break;
    case 'tri_state_buffer':
    case 'buffer':
    default:
      shapeSvg = `<polygon points="-16,-14 14,0 -16,14" fill="#0F172A" stroke="#CBD5E1" stroke-width="2.0" stroke-linejoin="round"/>`;
      break;
  }

  const componentSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-46 -22 92 48" width="92" height="48" overflow="visible">
    ${leadsMarkup.join('')}
    ${shapeSvg}
  </svg>`;

  const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-32 -22 64 44" width="48" height="36">
    ${shapeSvg.replace(/#CBD5E1/g, '#38BDF8')}
    <title>${escapeXml(displayName)}</title>
  </svg>`;

  return {
    componentSvg,
    iconSvg,
    pins,
    visibleBounds: { x: -20, y: -16, width: 40, height: 32 },
    normalizedBounds: { x: -46, y: -22, width: 92, height: 48 },
  };
}

export function buildDynamicSchematic(
  schematic: CatalogSchematicMeta,
  displayName: string,
  id: string
): DynamicSchematicResult {
  const shape = String(schematic.shape || 'ic_box').trim().toLowerCase();

  if (schematic.svgPath && schematic.svgPath.trim()) {
    return buildCustomSvgPathSchematic(schematic, displayName);
  }
  if (shape === 'opamp_triangle') {
    return buildOpAmpTriangleSchematic(schematic, displayName);
  }
  if (shape === 'seven_segment') {
    return buildSevenSegmentSchematic(schematic, displayName);
  }
  if (shape === 'gate') {
    return buildGateSchematic(schematic, displayName, id);
  }
  if (shape !== 'ic_box') {
    return buildGenericSymbolSchematic(schematic, displayName, id);
  }

  // Default: dynamic ic_box respecting schematic.ports (side, order, role)
  const bySide = sortSchematicPortsBySide(schematic.ports);
  const rawPins: IcRawPinInput[] = [];
  (['left', 'right', 'top', 'bottom'] as const).forEach((side) => {
    bySide[side].forEach((port, idx) => {
      rawPins.push({
        id: port.id,
        name: port.name,
        side,
        direction: port.direction,
        electricalType: inferElectricalTypeFromRoleOrDirection(port.role, port.type, port.direction),
        ...(port.clock || normalizeCanonicalPinRole(port.role) === 'clock' ? { clock: true } : {}),
        ...(port.inverted ? { inverted: true } : {}),
        position:
          side === 'left'
            ? { x: -40, y: idx * 20 }
            : side === 'right'
              ? { x: 40, y: idx * 20 }
              : side === 'top'
                ? { x: idx * 20, y: -40 }
                : { x: idx * 20, y: 40 },
      });
    });
  });

  const layout = buildStandardIcBlockLayout(rawPins);
  let componentSvg = renderStandardIcBlockSvg(layout);
  // Subtle role tinting for power/ground/nc labels in ic_box schematics
  const roleByName = new Map<string, CanonicalPinVisualRole>();
  schematic.ports.forEach((p) => {
    const r = normalizeCanonicalPinRole(p.role, p.name);
    if (r) {
      roleByName.set(p.name, r);
      roleByName.set(p.id, r);
    }
  });
  for (const [label, role] of roleByName.entries()) {
    if (role !== 'power' && role !== 'ground' && role !== 'nc') continue;
    const tint = role === 'power' ? '#F87171' : role === 'ground' ? '#94A3B8' : '#475569';
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    componentSvg = componentSvg.replace(
      new RegExp(`(<text[^>]*fill=")#[0-9A-Fa-f]{6}("[^>]*>${escaped}</text>)`, 'g'),
      `$1${tint}$2`
    );
  }

  const iconSvg = buildIcThumbnailSvg(rawPins, id, displayName);
  const pins: DynamicSchematicPinDef[] = layout.pins.map((lp) => {
    const rawMatch = rawPins.find((r) => r.id === lp.pin.id);
    const portMeta = schematic.ports.find((p) => p.id === lp.pin.id || p.name === lp.pin.name);
    const angle = lp.side === 'left' ? 180 : lp.side === 'top' ? 270 : lp.side === 'bottom' ? 90 : 0;
    return {
      id: lp.pin.id,
      name: lp.pin.name,
      side: lp.side,
      role: portMeta?.role,
      type: rawMatch?.electricalType || 'passive',
      electricalType: rawMatch?.electricalType || 'passive',
      direction: rawMatch?.direction,
      position: { x: lp.leadStart.x, y: lp.leadStart.y },
      angle,
    };
  });

  return {
    componentSvg,
    iconSvg,
    pins,
    visibleBounds: {
      x: layout.leftEdge,
      y: layout.topEdge,
      width: layout.width,
      height: layout.height,
    },
    normalizedBounds: {
      x: layout.viewBoxMinX,
      y: layout.viewBoxMinY,
      width: layout.viewBoxWidth,
      height: layout.viewBoxHeight,
    },
  };
}

function formatVolts(v: number): string {
  return Number.isInteger(v) ? `${v}V` : `${Number(v.toFixed(2))}V`;
}

function formatMa(ma: number): string {
  return Number.isInteger(ma) ? `${ma}mA` : `${Number(ma.toFixed(1))}mA`;
}

function formatMw(mw: number): string {
  if (mw >= 1000) {
    const w = mw / 1000;
    return Number.isInteger(w) ? `${w}W` : `${Number(w.toFixed(2))}W`;
  }
  return Number.isInteger(mw) ? `${mw}mW` : `${Number(mw.toFixed(1))}mW`;
}

export function evaluateCatalogLimitsDiagnostic(
  limits: CatalogLimitsMeta | null | undefined,
  simMetrics?: any,
  comp?: any
): CatalogLimitDiagnostic | null {
  if (!limits || typeof limits !== 'object') return null;
  const hasVccMin = typeof limits.vccMin === 'number' && Number.isFinite(limits.vccMin);
  const hasVccMax = typeof limits.vccMax === 'number' && Number.isFinite(limits.vccMax);
  const hasMaxPin = typeof limits.maxPinCurrentMa === 'number' && Number.isFinite(limits.maxPinCurrentMa);
  const hasMaxPower = typeof limits.maxPowerMw === 'number' && Number.isFinite(limits.maxPowerMw);
  if (!hasVccMin && !hasVccMax && !hasMaxPin && !hasMaxPower) return null;

  const vccRangeText =
    hasVccMin && hasVccMax
      ? `${formatVolts(limits.vccMin!)} – ${formatVolts(limits.vccMax!)}`
      : hasVccMax
        ? `≤ ${formatVolts(limits.vccMax!)}`
        : hasVccMin
          ? `≥ ${formatVolts(limits.vccMin!)}`
          : null;
  const maxPinCurrentText = hasMaxPin ? `${formatMa(limits.maxPinCurrentMa!)}` : null;
  const maxPowerText = hasMaxPower ? `${formatMw(limits.maxPowerMw!)}` : null;

  // Extract live supply voltage, peak pin current, and power from simulation metrics / pins
  let measuredVccV: number | null = null;
  let measuredMaxPinMa: number | null = null;
  let measuredPowerMw: number | null = null;

  if (simMetrics && typeof simMetrics === 'object') {
    if (typeof simMetrics.supplyVoltage === 'number' && Number.isFinite(simMetrics.supplyVoltage)) {
      measuredVccV = simMetrics.supplyVoltage;
    } else if (typeof simMetrics.vcc === 'number' && Number.isFinite(simMetrics.vcc)) {
      measuredVccV = simMetrics.vcc;
    }
    if (typeof simMetrics.currentMa === 'number' && Number.isFinite(simMetrics.currentMa)) {
      measuredMaxPinMa = Math.abs(simMetrics.currentMa);
    }
    if (typeof simMetrics.maxPinCurrentMa === 'number' && Number.isFinite(simMetrics.maxPinCurrentMa)) {
      measuredMaxPinMa = Math.max(measuredMaxPinMa ?? 0, Math.abs(simMetrics.maxPinCurrentMa));
    }
    if (typeof simMetrics.powerMw === 'number' && Number.isFinite(simMetrics.powerMw)) {
      measuredPowerMw = Math.abs(simMetrics.powerMw);
    } else if (typeof simMetrics.powerW === 'number' && Number.isFinite(simMetrics.powerW)) {
      measuredPowerMw = Math.abs(simMetrics.powerW) * 1000;
    }
  }

  if (comp && Array.isArray(comp.pins) && comp.pins.length > 0) {
    let vPos: number | null = null;
    let vNeg: number | null = null;
    for (const pin of comp.pins) {
      const role = resolveComponentPinRole(comp, pin.name || pin.id);
      const pv = typeof pin.currentVoltage === 'number' && Number.isFinite(pin.currentVoltage) ? pin.currentVoltage : null;
      const pc = typeof pin.currentMa === 'number' && Number.isFinite(pin.currentMa) ? Math.abs(pin.currentMa) : null;
      if (pc !== null && pc > 0) {
        measuredMaxPinMa = Math.max(measuredMaxPinMa ?? 0, pc);
      }
      if (pv !== null && (pin.isConnected || Math.abs(pv) > 1e-4)) {
        if (role === 'power') vPos = pv;
        else if (role === 'ground') vNeg = pv;
      }
    }
    if (measuredVccV === null && vPos !== null) {
      measuredVccV = vNeg !== null ? vPos - vNeg : vPos;
    }
  }

  const hasLiveReading =
    measuredVccV !== null || measuredMaxPinMa !== null || measuredPowerMw !== null || Boolean(simMetrics);
  if (!hasLiveReading) {
    return {
      status: 'idle',
      badgeLabel: 'RATED',
      detail: 'Run simulation for live limit check',
      vccRangeText,
      maxPinCurrentText,
      maxPowerText,
      measuredVccV: null,
      measuredMaxPinMa: null,
      measuredPowerMw: null,
    };
  }

  const faults: string[] = [];
  const warns: string[] = [];

  if (measuredVccV !== null) {
    if (hasVccMax && measuredVccV > limits.vccMax!) {
      faults.push(`VCC ${formatVolts(measuredVccV)} > max ${formatVolts(limits.vccMax!)}`);
    } else if (hasVccMin && measuredVccV < limits.vccMin!) {
      warns.push(`VCC ${formatVolts(measuredVccV)} < min ${formatVolts(limits.vccMin!)}`);
    }
  }

  if (measuredMaxPinMa !== null && hasMaxPin) {
    if (measuredMaxPinMa > limits.maxPinCurrentMa!) {
      faults.push(`Ipin ${formatMa(measuredMaxPinMa)} > max ${formatMa(limits.maxPinCurrentMa!)}`);
    } else if (measuredMaxPinMa > limits.maxPinCurrentMa! * 0.85) {
      warns.push(`Ipin ${formatMa(measuredMaxPinMa)} near ${formatMa(limits.maxPinCurrentMa!)}`);
    }
  }

  if (measuredPowerMw !== null && hasMaxPower) {
    if (measuredPowerMw > limits.maxPowerMw!) {
      faults.push(`P ${formatMw(measuredPowerMw)} > max ${formatMw(limits.maxPowerMw!)}`);
    } else if (measuredPowerMw > limits.maxPowerMw! * 0.85) {
      warns.push(`P ${formatMw(measuredPowerMw)} near ${formatMw(limits.maxPowerMw!)}`);
    }
  }

  if (faults.length > 0) {
    return {
      status: 'fault',
      badgeLabel: 'OVER LIMIT',
      detail: faults.join(' · '),
      vccRangeText,
      maxPinCurrentText,
      maxPowerText,
      measuredVccV,
      measuredMaxPinMa,
      measuredPowerMw,
    };
  }

  if (warns.length > 0) {
    return {
      status: 'warn',
      badgeLabel: 'WARN',
      detail: warns.join(' · '),
      vccRangeText,
      maxPinCurrentText,
      maxPowerText,
      measuredVccV,
      measuredMaxPinMa,
      measuredPowerMw,
    };
  }

  return {
    status: 'ok',
    badgeLabel: 'IN RANGE',
    detail: 'Operating within rated limits',
    vccRangeText,
    maxPinCurrentText,
    maxPowerText,
    measuredVccV,
    measuredMaxPinMa,
    measuredPowerMw,
  };
}
