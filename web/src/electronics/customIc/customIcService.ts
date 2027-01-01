import { apiClient } from '../../core/api/ApiClient';
import { auth } from '../../core/services/firebase';
import { getOrCreateDeviceId } from '../../storage/deviceSync';
import {
  deletePrivateIcRecord,
  listPrivateIcRecords,
  savePrivateIcRecord,
} from '../../storage/localVault';
import {
  CustomIcDefinition,
  CustomIcInternalCircuit,
  CustomIcPort,
  CustomIcVisibility,
  canForkCustomIc,
  canPeekCustomIc,
  isCustomIcComponent,
  isPublicCustomIcVisibility,
  normalizeCustomIcVisibility,
  registerCustomIcInRegistry,
  validateCustomIcPorts,
} from './customIcSchema';
import { isCatalogIcComponent } from '../../storage/catalogClient';
import { normalizeSingleLogicGateKey } from '../electrical/realWorldModel';
import { ResolveCustomIcFn, verifyCustomIcSubcircuit } from './subcircuitFlattener';
import { ComponentRegistry } from '../component/ComponentRegistry';
import type {
  SerializedComponentData,
  SerializedWireData,
} from '../../editor/workspace/ProjectSerializer';

const STORAGE_KEY = 'ssvisionlab_custom_ics_v1';
const listeners = new Set<() => void>();
const runtimeInternalCache = new Map<string, CustomIcDefinition>();

export interface CreateCustomIcInput {
  displayName: string;
  category: string;
  description: string;
  visibility: CustomIcVisibility;
  ports: CustomIcPort[];
  internal: {
    components: SerializedComponentData[];
    wires: SerializedWireData[];
  };
}

export function subscribeCustomIcsChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emitChanged(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  });
}

export function getCurrentAuthorName(): string {
  const user = auth?.currentUser;
  if (user?.displayName) return user.displayName;
  if (user?.email) return user.email.split('@')[0];
  return 'Local Maker';
}

export function getCurrentAuthorId(): string {
  const user = auth?.currentUser;
  if (user?.uid) return user.uid;
  return getOrCreateDeviceId();
}

function normalizeInternalPosition(raw: any): { x: number; y: number } | null {
  const tx = Number(raw?.transform?.position?.x);
  const ty = Number(raw?.transform?.position?.y);
  if (raw?.transform?.position && Number.isFinite(tx) && Number.isFinite(ty)) {
    return { x: tx, y: ty };
  }
  const px = Number(raw?.position?.x);
  const py = Number(raw?.position?.y);
  if (raw?.position && Number.isFinite(px) && Number.isFinite(py)) {
    return { x: px, y: py };
  }
  const x = Number(raw?.x);
  const y = Number(raw?.y);
  if (raw?.x !== undefined && raw?.y !== undefined && Number.isFinite(x) && Number.isFinite(y)) {
    return { x, y };
  }
  return null;
}

const INTERNAL_TYPE_ALIASES: Record<string, string> = {
  xor: 'xor',
  xor_gate: 'xor',
  xorgate: 'xor',
  xor2: 'xor',
  xnor: 'xnor',
  xnor_gate: 'xnor',
  xnorgate: 'xnor',
  xnor2: 'xnor',
  and: 'and',
  and_gate: 'and',
  andgate: 'and',
  and2: 'and',
  nand: 'nand',
  nand_gate: 'nand',
  nandgate: 'nand',
  nand2: 'nand',
  or: 'or',
  or_gate: 'or',
  orgate: 'or',
  or2: 'or',
  nor: 'nor',
  nor_gate: 'nor',
  norgate: 'nor',
  nor2: 'nor',
  not: 'not',
  not_gate: 'not',
  notgate: 'not',
  inverter: 'not',
  inv: 'not',
  buffer: 'buffer',
  buffer_gate: 'buffer',
  buf: 'buffer',
  tri_state_buffer: 'tri_state_buffer',
  tristate_buffer: 'tri_state_buffer',
  port: 'port',
  io_port: 'port',
  terminal: 'port',
  resistor: 'resistor',
  res: 'resistor',
  r: 'resistor',
  potentiometer: 'potentiometer',
  pot: 'potentiometer',
  capacitor: 'capacitor',
  cap: 'capacitor',
  c: 'capacitor',
  inductor: 'inductor',
  ind: 'inductor',
  l: 'inductor',
  fuse: 'fuse',
  diode: 'diode',
  d: 'diode',
  led: 'led',
  zener: 'zener_diode',
  zener_diode: 'zener_diode',
  npn: 'npn_transistor',
  npn_transistor: 'npn_transistor',
  bjt_npn: 'npn_transistor',
  npn_bjt: 'npn_transistor',
  q_npn: 'npn_transistor',
  pnp: 'pnp_transistor',
  pnp_transistor: 'pnp_transistor',
  bjt_pnp: 'pnp_transistor',
  pnp_bjt: 'pnp_transistor',
  q_pnp: 'pnp_transistor',
  nmos: 'n_mosfet_enh',
  n_mosfet: 'n_mosfet_enh',
  n_mosfet_enh: 'n_mosfet_enh',
  nmos_enh: 'n_mosfet_enh',
  nfet: 'n_mosfet_enh',
  mosfet_n: 'n_mosfet_enh',
  pmos: 'p_mosfet_enh',
  p_mosfet: 'p_mosfet_enh',
  p_mosfet_enh: 'p_mosfet_enh',
  pmos_enh: 'p_mosfet_enh',
  pfet: 'p_mosfet_enh',
  mosfet_p: 'p_mosfet_enh',
  op_amp: 'op_amp',
  opamp: 'op_amp',
  operational_amplifier: 'op_amp',
  lm741: 'op_amp',
  u741: 'op_amp',
  comparator: 'comparator',
  lm311: 'comparator',
  lm339: 'comparator',
  lm393: 'comparator',
  timer_555: '555_timer',
  timer555: '555_timer',
  '555_timer': '555_timer',
  ne555: '555_timer',
  lm555: '555_timer',
  vcc: 'vcc',
  vdd: 'vcc',
  v_pos: 'vcc',
  v_supply: 'vcc',
  power: 'vcc',
  vee: 'vee',
  vss: 'vee',
  v_neg: 'vee',
  dc_voltage: 'dc_voltage',
  voltage_source: 'dc_voltage',
  v_source: 'dc_voltage',
  dc_source: 'dc_voltage',
  dc_current: 'dc_current',
  current_source: 'dc_current',
  i_source: 'dc_current',
  ground: 'ground',
  gnd: 'ground',
  earth: 'ground',
  wire_junction: 'wire_junction',
  junction: 'wire_junction',
};

export function normalizeInternalComponentType(raw: any): string {
  const candidates = [
    raw?.definitionId,
    raw?.type,
    raw?.componentType,
    raw?.kind,
    raw?.gate,
  ];
  for (const cand of candidates) {
    const trimmed = String(cand || '').trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase().replace(/[\s-]+/g, '_');
    if (INTERNAL_TYPE_ALIASES[key]) {
      return INTERNAL_TYPE_ALIASES[key];
    }
    return trimmed;
  }
  const nameFallback = String(raw?.name || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (INTERNAL_TYPE_ALIASES[nameFallback]) {
    return INTERNAL_TYPE_ALIASES[nameFallback];
  }
  return 'unknown';
}

function normalizeWireEndpointRef(
  compVal: unknown,
  pinVal: unknown
): { componentId: string; pin: string } {
  if (compVal && typeof compVal === 'object') {
    const obj = compVal as Record<string, any>;
    return {
      componentId: String(obj.componentId ?? obj.id ?? obj.nodeId ?? '').trim(),
      pin: String(obj.pin ?? obj.pinId ?? obj.pinName ?? pinVal ?? '1').trim() || '1',
    };
  }
  return {
    componentId: String(compVal ?? '').trim(),
    pin: String(pinVal ?? '1').trim() || '1',
  };
}

function autoLayoutInternalComponents(
  components: SerializedComponentData[],
  wires: SerializedWireData[]
): SerializedComponentData[] {
  if (components.length === 0) return components;

  const isOutputPort = (c: SerializedComponentData): boolean => {
    const t = String(c.definitionId || '').toLowerCase();
    if (t !== 'port') return false;
    const dir = String(c.properties?.direction || c.metadata?.direction || '').toUpperCase();
    const side = String(c.properties?.side || c.metadata?.side || '').toLowerCase();
    return dir === 'OUT' || dir === 'OUTPUT' || side === 'right';
  };

  const isInputPort = (c: SerializedComponentData): boolean => {
    const t = String(c.definitionId || '').toLowerCase();
    if (t !== 'port') return false;
    return !isOutputPort(c);
  };

  const inPorts = components.filter(isInputPort);
  const outPorts = components.filter(isOutputPort);
  const middleComps = components.filter((c) => !isInputPort(c) && !isOutputPort(c));

  // Topological depth from input ports & sources
  const adj = new Map<string, string[]>();
  const depth = new Map<string, number>();
  for (const c of components) {
    adj.set(c.id, []);
    depth.set(c.id, isInputPort(c) ? 0 : 1);
  }
  for (const w of wires) {
    if (w.from && w.to && w.from !== w.to) {
      adj.get(w.from)?.push(w.to);
    }
  }

  // Relax edges up to components.length iterations to prevent cycles
  const maxMiddleCol = Math.max(1, middleComps.length);
  for (let iter = 0; iter < components.length; iter++) {
    let changed = false;
    for (const w of wires) {
      const fromComp = components.find((c) => c.id === w.from);
      const toComp = components.find((c) => c.id === w.to);
      if (!fromComp || !toComp || isOutputPort(toComp)) continue;
      const dFrom = depth.get(fromComp.id) ?? 0;
      const dTo = depth.get(toComp.id) ?? 1;
      const nextDepth = Math.min(maxMiddleCol, dFrom + 1);
      if (nextDepth > dTo) {
        depth.set(toComp.id, nextDepth);
        changed = true;
      }
    }
    if (!changed) break;
  }

  const columns = new Map<number, SerializedComponentData[]>();
  const addToCol = (col: number, c: SerializedComponentData) => {
    const list = columns.get(col) || [];
    list.push(c);
    columns.set(col, list);
  };

  inPorts.forEach((c) => addToCol(0, c));
  let maxColIndex = 1;
  middleComps.forEach((c) => {
    const col = Math.max(1, depth.get(c.id) ?? 1);
    maxColIndex = Math.max(maxColIndex, col);
    addToCol(col, c);
  });
  const outCol = middleComps.length > 0 ? maxColIndex + 1 : 1;
  outPorts.forEach((c) => addToCol(outCol, c));

  const sortedCols = Array.from(columns.keys()).sort((a, b) => a - b);
  const colToX = new Map<number, number>();
  const xStep = 200;
  const totalWidth = (sortedCols.length - 1) * xStep;
  sortedCols.forEach((col, i) => {
    colToX.set(col, i * xStep - totalWidth / 2);
  });

  const yStep = 100;
  const posById = new Map<string, { x: number; y: number }>();
  for (const col of sortedCols) {
    const list = columns.get(col) || [];
    const totalH = (list.length - 1) * yStep;
    const x = colToX.get(col) ?? 0;
    list.forEach((c, idx) => {
      posById.set(c.id, { x, y: idx * yStep - totalH / 2 });
    });
  }

  return components.map((c) => {
    const pos = posById.get(c.id) || { x: 0, y: 0 };
    return {
      ...c,
      transform: {
        position: pos,
        rotation: c.transform?.rotation ?? 0,
        scale: c.transform?.scale ?? { x: 1, y: 1 },
      },
    };
  });
}

/**
 * Normalizes incoming internal subcircuit components and wires from local snapshots
 * or `GET /api/custom-ics/:id/internals`, supporting `{ x, y }`, `{ position }`,
 * `{ transform.position }`, case-insensitive gate/port types, and automatic left-to-right layout.
 */
export function normalizeInternalCircuit(rawInternal: any): CustomIcInternalCircuit {
  const rawComps: any[] = Array.isArray(rawInternal?.components)
    ? rawInternal.components
    : Array.isArray(rawInternal?.nodes)
      ? rawInternal.nodes
      : Array.isArray(rawInternal?.parts)
        ? rawInternal.parts
        : [];
  const rawWires: any[] = Array.isArray(rawInternal?.wires)
    ? rawInternal.wires
    : Array.isArray(rawInternal?.connections)
      ? rawInternal.connections
      : Array.isArray(rawInternal?.edges)
        ? rawInternal.edges
        : [];

  let allMissingOrCollapsed = rawComps.length > 0;
  let seenNonZero = false;
  const parsedPositions: Array<{ x: number; y: number } | null> = [];

  const normalizedComps: SerializedComponentData[] = rawComps.map((raw, idx) => {
    const id = String(raw?.id || raw?.componentId || `internal_${idx + 1}`).trim();
    const defId = normalizeInternalComponentType(raw);
    const pos = normalizeInternalPosition(raw);
    parsedPositions.push(pos);
    if (pos && (Math.abs(pos.x) > 0.5 || Math.abs(pos.y) > 0.5)) {
      seenNonZero = true;
    }
    const rot = Number(raw?.transform?.rotation ?? raw?.rotation ?? 0);
    const props = raw?.properties && typeof raw.properties === 'object' ? { ...raw.properties } : {};
    if (defId === 'port') {
      if (!props.name && raw?.name && String(raw.name).toLowerCase() !== 'port') {
        props.name = String(raw.name).trim();
      }
      if (!props.direction && (raw?.direction || raw?.metadata?.direction)) {
        props.direction = raw.direction || raw.metadata.direction;
      }
      if (!props.side && (raw?.side || raw?.metadata?.side)) {
        props.side = raw.side || raw.metadata.side;
      }
    }

    return {
      ...raw,
      id,
      definitionId: defId,
      name: String(raw?.name || props.name || defId).trim(),
      transform: {
        position: pos || { x: 0, y: 0 },
        rotation: Number.isFinite(rot) ? rot : 0,
        scale:
          raw?.transform?.scale && typeof raw.transform.scale === 'object'
            ? {
                x: Number(raw.transform.scale.x ?? 1) || 1,
                y: Number(raw.transform.scale.y ?? 1) || 1,
              }
            : { x: 1, y: 1 },
      },
      properties: props,
      metadata: raw?.metadata && typeof raw.metadata === 'object' ? { ...raw.metadata } : {},
    };
  });

  // Detect missing coordinates, all (0,0), or multi-part identical stacked positions
  const hasAnyMissing = parsedPositions.some((p) => p === null);
  const distinctPosCount = new Set(
    parsedPositions.filter(Boolean).map((p) => `${Math.round(p!.x)}:${Math.round(p!.y)}`)
  ).size;
  if (
    !hasAnyMissing &&
    seenNonZero &&
    (normalizedComps.length <= 1 || distinctPosCount > 1)
  ) {
    allMissingOrCollapsed = false;
  }

  const normalizedWires: SerializedWireData[] = rawWires.map((w, idx) => {
    const startRef = normalizeWireEndpointRef(
      w?.from ?? w?.fromComponentId ?? w?.startComponentId ?? w?.source,
      w?.fromPin ?? w?.startPin ?? w?.sourcePin
    );
    const endRef = normalizeWireEndpointRef(
      w?.to ?? w?.toComponentId ?? w?.endComponentId ?? w?.target,
      w?.toPin ?? w?.endPin ?? w?.targetPin
    );
    return {
      id: String(w?.id || w?.wireId || `xray_wire_${idx + 1}`).trim(),
      from: startRef.componentId,
      fromPin: startRef.pin,
      to: endRef.componentId,
      toPin: endRef.pin,
      color: w?.color,
      bendPoints: Array.isArray(w?.bendPoints) ? w.bendPoints : [],
    };
  });

  const finalComps = allMissingOrCollapsed
    ? autoLayoutInternalComponents(normalizedComps, normalizedWires)
    : normalizedComps;

  return {
    components: finalComps,
    wires: normalizedWires,
  };
}

export function isRawUuid(value?: string): boolean {
  const s = String(value || '').trim();
  if (!s) return false;
  return (
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) ||
    /^[0-9a-f]{32}$/i.test(s)
  );
}

function normalizeIcRecord(raw: any): CustomIcDefinition {
  const candidateNames = [raw?.displayName, raw?.display_name, raw?.name]
    .map((v) => String(v ?? '').trim())
    .filter((v) => v.length > 0 && !isRawUuid(v));
  const fallbackNonUuidId =
    raw?.displayName === undefined &&
    raw?.display_name === undefined &&
    raw?.name === undefined &&
    raw?.id &&
    !isRawUuid(raw.id)
      ? String(raw.id).trim()
      : '';
  const displayName = candidateNames[0] || fallbackNonUuidId;
  const author = String(raw?.author ?? raw?.authorName ?? raw?.author_name ?? '').trim();
  const normalized: CustomIcDefinition = {
    ...raw,
    displayName,
    author,
    authorId: raw?.authorId ?? raw?.author_id,
    visibility: normalizeCustomIcVisibility(raw?.visibility),
    verified: Boolean(raw?.verified),
    starsCount: Number(raw?.starsCount ?? raw?.stars_count ?? 0),
    isStarred: Boolean(raw?.isStarred ?? raw?.is_starred ?? false),
    ports: Array.isArray(raw?.ports) ? raw.ports : [],
  };
  if (raw?.internal) {
    normalized.internal = normalizeInternalCircuit(raw.internal);
  }
  return normalized;
}

export const XRAY_MIN_ZOOM = 0.4;
export const XRAY_MAX_ZOOM = 1.4;
export const XRAY_VIEWPORT_PADDING_PX = 60;

export function computeXRayCameraViewBox(
  content: { minX: number; minY: number; maxX: number; maxY: number },
  viewport: { width: number; height: number }
): { minX: number; minY: number; width: number; height: number; zoom: number } {
  const vw = Math.max(240, Number.isFinite(viewport.width) ? viewport.width : 840);
  const vh = Math.max(200, Number.isFinite(viewport.height) ? viewport.height : 520);
  const contentW = Math.max(80, content.maxX - content.minX);
  const contentH = Math.max(60, content.maxY - content.minY);
  const availW = Math.max(80, vw - XRAY_VIEWPORT_PADDING_PX * 2);
  const availH = Math.max(60, vh - XRAY_VIEWPORT_PADDING_PX * 2);
  const rawZoom = Math.min(availW / contentW, availH / contentH);
  const zoom = Math.max(
    XRAY_MIN_ZOOM,
    Math.min(XRAY_MAX_ZOOM, Number.isFinite(rawZoom) && rawZoom > 0 ? rawZoom : 1)
  );
  const vbW = vw / zoom;
  const vbH = vh / zoom;
  const cx = (content.minX + content.maxX) / 2;
  const cy = (content.minY + content.maxY) / 2;
  return {
    minX: cx - vbW / 2,
    minY: cy - vbH / 2,
    width: vbW,
    height: vbH,
    zoom,
  };
}

export function formatXRayBreadcrumbLabel(
  displayName?: string,
  reference?: string,
  fallbackId?: string
): string {
  const rawTitle = String(displayName || '').trim();
  const isCustomIcStr = /^custom[_-]ic$/i.test(rawTitle);
  const safeTitle = rawTitle && !isRawUuid(rawTitle) && !isCustomIcStr ? rawTitle : '';
  const safeFallback = fallbackId && !isRawUuid(fallbackId) && !/^custom[_-]ic$/i.test(fallbackId) ? fallbackId : '';
  const title = safeTitle || humanizeFallbackTitle(safeFallback);
  const rawRef = String(reference || '').trim();
  const ref = rawRef && !isRawUuid(rawRef) && !/^custom[_-]ic$/i.test(rawRef) ? rawRef : '';
  if (!ref) return title;
  if (title.toLowerCase().startsWith(`${ref.toLowerCase()} ·`)) {
    return title;
  }
  if (ref.toLowerCase() === title.toLowerCase()) {
    return title;
  }
  return `${ref} · ${title}`;
}

function humanizeFallbackTitle(definitionId?: string): string {
  if (!definitionId || isRawUuid(definitionId)) return 'Custom IC';
  const cleaned = String(definitionId || '')
    .trim()
    .replace(/^custom[_-]ic[_-]/i, '')
    .split(/[_-]+/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
  return cleaned || 'Custom IC';
}

function readLocalStore(): CustomIcDefinition[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(normalizeIcRecord) : [];
  } catch {
    return [];
  }
}

function writeLocalStore(items: CustomIcDefinition[]): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore quota or iframe sandbox restrictions
  }
}

function upsertLegacyLocal(ic: CustomIcDefinition): void {
  const items = readLocalStore().filter((x) => x.id !== ic.id);
  writeLocalStore([ic, ...items]);
}

async function upsertVaultAndLegacy(ic: CustomIcDefinition): Promise<void> {
  if (ic.internal) {
    runtimeInternalCache.set(ic.id, ic);
  }
  upsertLegacyLocal(ic);
  if (normalizeCustomIcVisibility(ic.visibility) === 'private') {
    await savePrivateIcRecord(ic.id, ic, { name: ic.displayName });
  }
  emitChanged();
}

function slugifyId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);
  const rand = Math.random().toString(36).slice(2, 6);
  return `custom_ic_${slug || 'block'}_${rand}`;
}

async function readPrivateVaultMerged(): Promise<CustomIcDefinition[]> {
  const vaultRecords = await listPrivateIcRecords();
  const byId = new Map<string, CustomIcDefinition>();

  for (const rec of vaultRecords) {
    if (rec?.data && (rec.data as any).id) {
      const normalized = normalizeIcRecord(rec.data);
      byId.set(normalized.id, normalized);
      if (normalized.internal) {
        runtimeInternalCache.set(normalized.id, normalized);
      }
    }
  }

  for (const legacy of readLocalStore()) {
    if (!byId.has(legacy.id)) {
      byId.set(legacy.id, legacy);
      if (legacy.internal) {
        runtimeInternalCache.set(legacy.id, legacy);
      }
      if (legacy.visibility === 'private') {
        void savePrivateIcRecord(legacy.id, legacy, { name: legacy.displayName });
      }
    }
  }

  return Array.from(byId.values()).sort(
    (a, b) => Date.parse(b.updatedAt || '') - Date.parse(a.updatedAt || '')
  );
}

export function getCachedCustomIcInternals(id: string): CustomIcDefinition | null {
  const cached = runtimeInternalCache.get(id);
  if (cached?.internal) return cached;
  const legacy = readLocalStore().find((x) => x.id === id);
  if (legacy?.internal) return legacy;
  return null;
}

/**
 * Lists saved custom ICs for `'mine'` (IndexedDB private vault + user's ICs),
 * `'public'`, or `'starred'` (`GET /api/custom-ics?scope=public|starred&q=...`).
 */
export async function listCustomIcs(
  scope: 'mine' | 'public' | 'starred',
  query = ''
): Promise<{ items: CustomIcDefinition[]; source: 'backend' | 'local'; offlineNote?: string }> {
  const cleanQuery = query.trim();
  const matchesQuery = (ic: CustomIcDefinition): boolean => {
    if (!cleanQuery) return true;
    const q = cleanQuery.toLowerCase();
    return (
      ic.displayName.toLowerCase().includes(q) ||
      (ic.description || '').toLowerCase().includes(q) ||
      (ic.author || '').toLowerCase().includes(q) ||
      (ic.category || '').toLowerCase().includes(q)
    );
  };

  if (scope === 'mine') {
    const localPrivate = (await readPrivateVaultMerged()).filter(matchesQuery);
    let backendMine: CustomIcDefinition[] = [];
    let source: 'backend' | 'local' = 'local';
    try {
      const params = new URLSearchParams({ scope: 'mine' });
      if (cleanQuery) params.set('q', cleanQuery);
      const res = await apiClient.get<{ items?: CustomIcDefinition[] } | CustomIcDefinition[]>(
        `/api/custom-ics?${params.toString()}`,
        undefined,
        { silent: true }
      );
      const rawList = Array.isArray(res) ? res : Array.isArray(res?.items) ? res.items : null;
      if (rawList) {
        backendMine = rawList.map(normalizeIcRecord);
        source = 'backend';
      }
    } catch {
      // Private vault lives locally in IndexedDB and syncs via Drive appDataFolder
    }

    const seen = new Set(localPrivate.map((i) => i.id));
    const merged = [...localPrivate, ...backendMine.filter((b) => !seen.has(b.id))];
    return { items: merged, source };
  }

  const params = new URLSearchParams({ scope });
  if (cleanQuery) params.set('q', cleanQuery);

  let backendItems: CustomIcDefinition[] | null = null;
  let offlineNote: string | undefined;

  try {
    const res = await apiClient.get<{ items?: CustomIcDefinition[] } | CustomIcDefinition[]>(
      `/api/custom-ics?${params.toString()}`,
      undefined,
      { silent: true }
    );
    const rawList = Array.isArray(res) ? res : Array.isArray(res?.items) ? res.items : null;
    if (rawList) {
      backendItems = rawList.map(normalizeIcRecord);
    }
  } catch {
    offlineNote = 'Community API unavailable — showing locally cached community ICs.';
  }

  const localCached = (await readPrivateVaultMerged()).filter((ic) => {
    if (!isPublicCustomIcVisibility(ic.visibility)) return false;
    if (scope === 'starred' && !ic.isStarred) return false;
    return matchesQuery(ic);
  });

  if (backendItems !== null) {
    const seen = new Set(backendItems.map((b) => b.id));
    const merged = [...backendItems, ...localCached.filter((l) => !seen.has(l.id))];
    return { items: merged, source: 'backend' };
  }

  return { items: localCached, source: 'local', offlineNote };
}

/**
 * Validates ports, runs recursive flattener verification check, and persists Custom IC v2:
 * - `private`: saved in IndexedDB `private_ics` store (auto-synced to Google Drive `appDataFolder`)
 * - `public_locked` | `public_open`: published via `POST /api/custom-ics/publish`
 */
export async function createCustomIc(
  input: CreateCustomIcInput,
  registry: ComponentRegistry,
  resolveDef?: ResolveCustomIcFn
): Promise<{ ic: CustomIcDefinition; savedTo: 'backend' | 'local'; verificationErrors: string[] }> {
  const portCheck = validateCustomIcPorts(input.ports);
  if (!portCheck.valid) {
    throw new Error(portCheck.errors.join(' '));
  }

  const visibility = normalizeCustomIcVisibility(input.visibility);
  const now = new Date().toISOString();
  const draft: CustomIcDefinition = {
    id: slugifyId(input.displayName),
    version: 1,
    displayName: input.displayName.trim(),
    category: input.category.trim() || 'Custom ICs',
    description: input.description.trim(),
    author: getCurrentAuthorName(),
    authorId: getCurrentAuthorId(),
    visibility,
    verified: false,
    starsCount: 0,
    isStarred: false,
    ports: input.ports.map((p, idx) => ({ ...p, order: p.order ?? idx })),
    internal: JSON.parse(JSON.stringify(input.internal)),
    createdAt: now,
    updatedAt: now,
  };

  const verification = verifyCustomIcSubcircuit(draft, resolveDef);
  draft.verified = verification.verified;

  let finalIc = draft;
  let savedTo: 'backend' | 'local' = 'local';

  if (isPublicCustomIcVisibility(visibility)) {
    try {
      const res = await apiClient.post<CustomIcDefinition | { item?: CustomIcDefinition }>(
        '/api/custom-ics/publish',
        draft,
        undefined,
        { silent: true }
      );
      const published = (res as any)?.item || res;
      if (published && published.id && Array.isArray(published.ports)) {
        finalIc = normalizeIcRecord({
          ...draft,
          ...published,
          verified: Boolean(published.verified ?? draft.verified),
        });
        savedTo = 'backend';
      }
    } catch {
      savedTo = 'local';
    }
  }

  await upsertVaultAndLegacy(finalIc);
  registerCustomIcInRegistry(registry, finalIc);

  return {
    ic: finalIc,
    savedTo,
    verificationErrors: verification.errors,
  };
}

/**
 * Toggles star state on a Community IC via `POST /api/custom-ics/:id/star`.
 */
export async function starCustomIc(
  icId: string,
  optimisticNextStarred?: boolean
): Promise<{ starred: boolean; starsCount: number }> {
  const res = await apiClient.post<{ starred?: boolean; isStarred?: boolean; starsCount?: number }>(
    `/api/custom-ics/${encodeURIComponent(icId)}/star`,
    {},
    undefined,
    { silent: true }
  );
  const starred = Boolean(res.starred ?? res.isStarred ?? optimisticNextStarred);
  const starsCount = Number(res.starsCount ?? (starred ? 1 : 0));
  emitChanged();
  return { starred, starsCount };
}

export type XRayInternalsSource = 'catalog' | 'custom' | 'auto';

export interface FetchUnifiedIcInternalsInput {
  id: string;
  fallbackId?: string;
  displayName?: string;
  source?: XRayInternalsSource;
  visibility?: string;
  inspectable?: boolean;
  author?: string;
  authorId?: string;
  ports?: CustomIcPort[];
  version?: number;
  verified?: boolean;
}

const ATOMIC_XRAY_PRIMITIVES = new Set<string>([
  'port',
  'wire_junction',
  'junction',
  'ground',
  'gnd',
  'vcc',
  'vdd',
  'vee',
  'vss',
  'resistor',
  'potentiometer',
  'capacitor',
  'inductor',
  'fuse',
  'diode',
  'led',
  'zener_diode',
  'npn_transistor',
  'pnp_transistor',
  'n_mosfet_enh',
  'p_mosfet_enh',
  'n_mosfet_dep',
  'p_mosfet_dep',
  'dc_voltage',
  'dc_current',
  'ac_source',
  'function_generator',
  'clock',
  'switch',
  'spst_switch',
  'spdt_switch',
  'push_button',
  'logic_toggle',
  'logic_lamp',
  'buzzer',
  'cro_probe',
  'multimeter',
  'dmm',
  'logic_analyzer_probe',
  'logic_probe',
  'probe',
  'unknown',
]);

export function isAtomicXRayPrimitiveType(defId?: string): boolean {
  if (normalizeSingleLogicGateKey(String(defId || ''))) {
    return false;
  }
  const norm = normalizeInternalComponentType({ definitionId: defId });
  return ATOMIC_XRAY_PRIMITIVES.has(norm.toLowerCase());
}

/**
 * Returns true if the given component should be inspectable / drillable inside
 * the unified multi-level X-Ray viewer (official ICs, catalog ICs, logic gates,
 * op-amps, comparators, and custom ICs). Atomic passives/transistors/ports/rails return false.
 */
export function isInspectableXRayComponent(
  comp: any,
  registry?: ComponentRegistry
): boolean {
  if (!comp) return false;
  if (isCustomIcComponent(comp)) return true;
  if (isCatalogIcComponent(comp)) return true;
  const meta = comp.metadata || {};
  const regMeta = (registry?.getComponent(comp.definitionId) as any)?.metadata || {};
  if (
    meta.dbId ||
    regMeta.dbId ||
    meta.customIcId ||
    regMeta.customIcId ||
    meta.catalogIc ||
    regMeta.catalogIc ||
    meta.inspectable === true ||
    regMeta.inspectable === true
  ) {
    return true;
  }
  return !isAtomicXRayPrimitiveType(comp.definitionId || comp.type);
}

export function isValidInternalsEndpointId(value: unknown): value is string {
  const s = String(value ?? '').trim();
  return s.length > 0 && !/\s/.test(s);
}

/**
 * Computes ordered backend internals endpoints for an IC based on its source hint.
 * Official/catalog ICs query `/api/catalog/:id/internals` first; custom ICs query
 * `/api/custom-ics/:id/internals` first. Display names containing whitespace are skipped.
 */
export function resolveInternalsEndpointOrder(
  input: Pick<FetchUnifiedIcInternalsInput, 'id' | 'fallbackId' | 'source'>
): string[] {
  const id = String(input.id || '').trim();
  const fallbackId = String(input.fallbackId || '').trim();
  const primaryCandidate = isValidInternalsEndpointId(id) ? id : fallbackId;
  const source: XRayInternalsSource =
    input.source ||
    (isRawUuid(primaryCandidate) || primaryCandidate.toLowerCase().startsWith('custom_ic_')
      ? 'custom'
      : 'catalog');

  const ids = [id, fallbackId].filter(
    (v, idx, arr) => isValidInternalsEndpointId(v) && arr.indexOf(v) === idx
  );
  const catalogPaths = ids.map((tid) => `/api/catalog/${encodeURIComponent(tid)}/internals`);
  const customPaths = ids.map((tid) => `/api/custom-ics/${encodeURIComponent(tid)}/internals`);

  return source === 'custom'
    ? [...customPaths, ...catalogPaths]
    : [...catalogPaths, ...customPaths];
}

function isLockedBackendError(err: any): boolean {
  const status = Number(err?.status ?? err?.statusCode ?? err?.response?.status ?? 0);
  const msg = String(err?.message || '').toLowerCase();
  return (
    status === 403 ||
    msg.includes('locked') ||
    msg.includes('black-box') ||
    msg.includes('protected') ||
    msg.includes('forbidden')
  );
}

function extractInternalPayload(res: any): { payload: any; rawInternal: any } | null {
  const payload = res?.item || res?.data || res;
  if (!payload || typeof payload !== 'object') return null;

  const candidate =
    payload?.internal ||
    payload?.schematic ||
    payload?.circuit ||
    res?.internal ||
    res?.schematic ||
    res?.circuit ||
    (Array.isArray(payload?.components) ||
    Array.isArray(payload?.nodes) ||
    Array.isArray(payload?.parts)
      ? payload
      : null);

  if (!candidate || typeof candidate !== 'object') return null;
  const list = candidate.components || candidate.nodes || candidate.parts;
  if (!Array.isArray(list)) return null;
  return { payload, rawInternal: candidate };
}

/**
 * Fetches internal schematic for ANY inspectable IC (official/catalog IC via
 * `GET /api/catalog/:id/internals` or custom IC via `GET /api/custom-ics/:id/internals`).
 * Strictly blocks non-owner `public_locked` and `inspectable === false` ICs.
 */
export async function fetchUnifiedIcInternals(
  input: FetchUnifiedIcInternalsInput,
  options?: {
    fetcher?: (path: string) => Promise<any>;
    skipCache?: boolean;
  }
): Promise<CustomIcDefinition> {
  const id = String(input.id || '').trim();
  const fallbackId = String(input.fallbackId || '').trim();
  const displayLabel =
    [input.displayName, fallbackId, id]
      .map((v) => String(v || '').trim())
      .find((v) => v.length > 0 && !isRawUuid(v)) || 'IC';

  const normalizedVisibility = normalizeCustomIcVisibility(
    input.visibility ?? 'public_open'
  );
  if (
    input.inspectable === false ||
    !canPeekCustomIc(
      {
        visibility: normalizedVisibility,
        authorId: input.authorId,
        author: input.author ?? '',
      },
      getCurrentAuthorId(),
      getCurrentAuthorName()
    )
  ) {
    throw new Error('Protected Black-Box IC: internal schematic cannot be inspected.');
  }

  if (!options?.skipCache) {
    const cachedPrimary = id ? getCachedCustomIcInternals(id) : null;
    if (cachedPrimary?.internal && Array.isArray(cachedPrimary.internal.components)) {
      return normalizeIcRecord(cachedPrimary);
    }
    const cachedFallback = fallbackId ? getCachedCustomIcInternals(fallbackId) : null;
    if (cachedFallback?.internal && Array.isArray(cachedFallback.internal.components)) {
      return normalizeIcRecord(cachedFallback);
    }
  }

  const requester =
    options?.fetcher ||
    ((path: string) => apiClient.get<any>(path, undefined, { silent: true }));

  const endpoints = resolveInternalsEndpointOrder(input);
  let fetched: { payload: any; rawInternal: any } | null = null;
  let lastError: any = null;

  for (const path of endpoints) {
    try {
      const res = await requester(path);
      const extracted = extractInternalPayload(res);
      if (!extracted) continue;
      if (extracted.payload?.inspectable === false) {
        throw new Error('Protected Black-Box IC: internal schematic cannot be inspected.');
      }
      const respVis = extracted.payload?.visibility ?? extracted.payload?.customIcVisibility;
      if (
        respVis &&
        !canPeekCustomIc(
          {
            visibility: normalizeCustomIcVisibility(respVis),
            authorId: extracted.payload?.authorId ?? input.authorId,
            author: extracted.payload?.author ?? input.author,
          },
          getCurrentAuthorId(),
          getCurrentAuthorName()
        )
      ) {
        throw new Error('Protected Black-Box IC: internal schematic cannot be inspected.');
      }
      fetched = extracted;
      break;
    } catch (err: any) {
      if (isLockedBackendError(err)) {
        throw new Error('Protected Black-Box IC: internal schematic cannot be inspected.');
      }
      lastError = err;
    }
  }

  // Extra lookup via catalog dbId when custom IC lookup failed on a slug ID
  if (!fetched && !options?.fetcher && !apiClient.isKernelCoolingDown()) {
    const catalogRes = await apiClient
      .get<{ officialICs?: Array<{ id?: string; dbId?: string; displayName?: string; name?: string }> }>(
        '/api/catalog',
        undefined,
        { silent: true }
      )
      .catch(() => null);
    const nameLower = displayLabel.toLowerCase();
    const matchedEntry = catalogRes?.officialICs?.find(
      (entry) =>
        (id && entry?.id === id) ||
        (fallbackId && entry?.id === fallbackId) ||
        (entry?.displayName && entry.displayName.trim().toLowerCase() === nameLower) ||
        (entry?.name && entry.name.trim().toLowerCase() === nameLower)
    );
    const matchedSlug = matchedEntry?.id;
    const matchedDbId = matchedEntry?.dbId;
    const retryEndpoints = [
      matchedSlug && matchedSlug !== id && matchedSlug !== fallbackId && isValidInternalsEndpointId(matchedSlug)
        ? `/api/catalog/${encodeURIComponent(matchedSlug)}/internals`
        : null,
      matchedDbId && matchedDbId !== id && isValidInternalsEndpointId(matchedDbId)
        ? `/api/custom-ics/${encodeURIComponent(matchedDbId)}/internals`
        : null,
    ].filter((v): v is string => Boolean(v));
    for (const retryPath of retryEndpoints) {
      try {
        const res = await requester(retryPath);
        fetched = extractInternalPayload(res);
        if (fetched) break;
      } catch (err: any) {
        if (isLockedBackendError(err)) {
          throw new Error('Protected Black-Box IC: internal schematic cannot be inspected.');
        }
        lastError = err;
      }
    }
  }

  if (!fetched) {
    const detail =
      lastError?.message && !String(lastError.message).includes('404')
        ? ` (${lastError.message})`
        : '';
    throw new Error(
      `Internal schematic unavailable for "${displayLabel}" from backend${detail}.`
    );
  }

  const payloadName = [
    fetched.payload?.displayName,
    fetched.payload?.display_name,
    fetched.payload?.name,
  ]
    .map((v) => String(v ?? '').trim())
    .find((v) => v.length > 0 && !isRawUuid(v));
  const inputName =
    input.displayName && !isRawUuid(input.displayName)
      ? String(input.displayName).trim()
      : '';

  const hydrated: CustomIcDefinition = normalizeIcRecord({
    id: id || fallbackId || 'ic_internals',
    version: Number(fetched.payload?.version ?? input.version ?? 1),
    category: String(fetched.payload?.category || 'Official ICs'),
    description: String(fetched.payload?.description || ''),
    createdAt: String(fetched.payload?.createdAt || new Date().toISOString()),
    updatedAt: String(fetched.payload?.updatedAt || new Date().toISOString()),
    ...fetched.payload,
    displayName: payloadName || inputName || displayLabel,
    author:
      String(
        fetched.payload?.author ??
          fetched.payload?.authorName ??
          input.author ??
          ''
      ).trim() || 'SSVISIONLAB Official',
    authorId: fetched.payload?.authorId ?? input.authorId,
    visibility: normalizeCustomIcVisibility(
      fetched.payload?.visibility ?? input.visibility ?? 'public_open'
    ),
    verified: Boolean(fetched.payload?.verified ?? input.verified),
    ports:
      Array.isArray(fetched.payload?.ports) && fetched.payload.ports.length > 0
        ? fetched.payload.ports
        : input.ports || [],
    internal: fetched.rawInternal,
  });

  if (id) runtimeInternalCache.set(id, hydrated);
  if (fallbackId) runtimeInternalCache.set(fallbackId, hydrated);
  if (hydrated.id) runtimeInternalCache.set(hydrated.id, hydrated);
  const payloadDbId = String(fetched.payload?.dbId ?? '').trim();
  if (payloadDbId) runtimeInternalCache.set(payloadDbId, hydrated);
  return hydrated;
}

/**
 * Fetches internal schematic of a Custom IC via `GET /api/custom-ics/:id/internals`
 * (or returns cached/local internals for private/owned ICs). Throws for non-owner `public_locked`.
 */
export async function fetchCustomIcInternals(
  icOrId: CustomIcDefinition | string
): Promise<CustomIcDefinition> {
  const id = typeof icOrId === 'string' ? icOrId : icOrId.id;
  const knownIc = typeof icOrId === 'string' ? null : icOrId;

  if (knownIc && !canPeekCustomIc(knownIc, getCurrentAuthorId(), getCurrentAuthorName())) {
    throw new Error('Protected Black-Box IC: internal schematic cannot be inspected.');
  }

  const cached = getCachedCustomIcInternals(id);
  if (cached?.internal && Array.isArray(cached.internal.components)) {
    return normalizeIcRecord(cached);
  }

  if (knownIc?.internal && Array.isArray(knownIc.internal.components)) {
    const normalizedKnown = normalizeIcRecord(knownIc);
    runtimeInternalCache.set(id, normalizedKnown);
    return normalizedKnown;
  }

  return fetchUnifiedIcInternals({
    id,
    displayName: knownIc?.displayName,
    source: 'custom',
    visibility: knownIc?.visibility ?? 'public_open',
    author: knownIc?.author,
    authorId: knownIc?.authorId,
    ports: knownIc?.ports,
    version: knownIc?.version,
    verified: knownIc?.verified,
  });
}

/**
 * Forks an open community IC into the user's private library via `POST /api/custom-ics/:id/fork`.
 * Blocks forking non-owner `public_locked` ICs.
 */
export async function forkCustomIc(
  sourceIc: CustomIcDefinition,
  registry: ComponentRegistry
): Promise<{ ic: CustomIcDefinition; savedTo: 'backend' | 'local' }> {
  if (!canForkCustomIc(sourceIc, getCurrentAuthorId(), getCurrentAuthorName())) {
    throw new Error('Protected Black-Box IC: locked ICs cannot be forked.');
  }

  const hydratedSource = sourceIc.internal ? sourceIc : await fetchCustomIcInternals(sourceIc).catch(() => sourceIc);
  const now = new Date().toISOString();
  let forked: CustomIcDefinition = {
    ...JSON.parse(JSON.stringify(hydratedSource)),
    id: slugifyId(`${hydratedSource.displayName} Fork`),
    version: 1,
    displayName: `${hydratedSource.displayName} (Fork)`,
    author: getCurrentAuthorName(),
    authorId: getCurrentAuthorId(),
    visibility: 'private',
    starsCount: 0,
    isStarred: false,
    forkedFromId: hydratedSource.id,
    createdAt: now,
    updatedAt: now,
  };
  let savedTo: 'backend' | 'local' = 'local';

  try {
    const res = await apiClient.post<CustomIcDefinition | { item?: CustomIcDefinition }>(
      `/api/custom-ics/${encodeURIComponent(sourceIc.id)}/fork`,
      {},
      undefined,
      { silent: true }
    );
    const created = (res as any)?.item || res;
    if (created && created.id && Array.isArray(created.ports)) {
      forked = normalizeIcRecord({
        ...forked,
        ...created,
        visibility: 'private',
      });
      savedTo = 'backend';
    }
  } catch {
    savedTo = 'local';
  }

  await upsertVaultAndLegacy(forked);
  registerCustomIcInRegistry(registry, forked);
  return { ic: forked, savedTo };
}

export function deleteLocalCustomIc(id: string, registry?: ComponentRegistry): void {
  runtimeInternalCache.delete(id);
  const next = readLocalStore().filter((x) => x.id !== id);
  writeLocalStore(next);
  void deletePrivateIcRecord(id);
  if (registry && registry.getComponent(id)) {
    registry.unregisterComponent(id);
  }
  emitChanged();
}

export function getLocalCustomIcById(id: string): CustomIcDefinition | null {
  return runtimeInternalCache.get(id) || readLocalStore().find((x) => x.id === id) || null;
}

/**
 * Synchronously registers legacy/cached custom ICs into ComponentRegistry on startup.
 */
export function preloadLocalCustomIcs(registry: ComponentRegistry): CustomIcDefinition[] {
  const items = readLocalStore();
  for (const ic of items) {
    try {
      if (ic.internal) runtimeInternalCache.set(ic.id, ic);
      registerCustomIcInRegistry(registry, ic);
    } catch {
      // ignore invalid legacy entry
    }
  }
  void preloadVaultCustomIcs(registry);
  return items;
}

/**
 * Asynchronously loads private custom ICs from IndexedDB `ssvisionlab_vault` (`private_ics` store).
 */
export async function preloadVaultCustomIcs(registry: ComponentRegistry): Promise<CustomIcDefinition[]> {
  const items = await readPrivateVaultMerged();
  for (const ic of items) {
    try {
      registerCustomIcInRegistry(registry, ic);
    } catch {
      // ignore invalid vault entry
    }
  }
  return items;
}

/**
 * Publishes an existing Private IC to Community (`public_open` or `public_locked`) via `POST /api/custom-ics/publish`.
 */
export async function publishExistingCustomIc(
  ic: CustomIcDefinition,
  visibility: 'public_locked' | 'public_open',
  registry?: ComponentRegistry,
  resolveDef?: ResolveCustomIcFn
): Promise<{ ic: CustomIcDefinition; savedTo: 'backend' | 'local' }> {
  const hydrated = ic.internal ? ic : await fetchCustomIcInternals(ic).catch(() => ic);
  const now = new Date().toISOString();
  const draft: CustomIcDefinition = normalizeIcRecord({
    ...JSON.parse(JSON.stringify(hydrated)),
    visibility,
    author: hydrated.author || getCurrentAuthorName(),
    authorId: hydrated.authorId || getCurrentAuthorId(),
    updatedAt: now,
  });

  if (draft.internal) {
    const verification = verifyCustomIcSubcircuit(draft, resolveDef);
    draft.verified = verification.verified;
  }

  let finalIc = draft;
  let savedTo: 'backend' | 'local' = 'local';

  try {
    const res = await apiClient.post<CustomIcDefinition | { item?: CustomIcDefinition }>(
      '/api/custom-ics/publish',
      draft,
      undefined,
      { silent: true }
    );
    const published = (res as any)?.item || res;
    if (published && published.id && Array.isArray(published.ports)) {
      finalIc = normalizeIcRecord({
        ...draft,
        ...published,
        verified: Boolean(published.verified ?? draft.verified),
      });
      savedTo = 'backend';
    }
  } catch {
    savedTo = 'local';
  }

  await upsertVaultAndLegacy(finalIc);
  if (registry) {
    registerCustomIcInRegistry(registry, finalIc);
  }
  return { ic: finalIc, savedTo };
}

/**
 * Imports one or more Custom ICs from exported JSON into My ICs (or publishes if requested).
 */
export async function importCustomIcJson(
  rawJson: string,
  registry: ComponentRegistry,
  visibilityOverride: CustomIcVisibility = 'private',
  resolveDef?: ResolveCustomIcFn
): Promise<{ imported: CustomIcDefinition[]; savedTo: 'backend' | 'local' }> {
  let parsed: any;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid JSON file. Please select a valid Custom IC export.');
  }

  const rawCandidates: any[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.items)
      ? parsed.items
      : parsed?.item
        ? [parsed.item]
        : [parsed];

  if (rawCandidates.length === 0) {
    throw new Error('No Custom IC definitions found in JSON file.');
  }

  const imported: CustomIcDefinition[] = [];
  let savedTo: 'backend' | 'local' = 'local';
  const now = new Date().toISOString();

  for (const candidate of rawCandidates) {
    const name = String(candidate?.displayName || candidate?.name || '').trim();
    const ports: CustomIcPort[] = Array.isArray(candidate?.ports) ? candidate.ports : [];
    if (!name) {
      throw new Error('Imported Custom IC is missing a displayName.');
    }
    const check = validateCustomIcPorts(ports);
    if (!check.valid) {
      throw new Error(check.errors[0]);
    }

    const internal = candidate?.internal && Array.isArray(candidate.internal.components)
      ? {
          components: candidate.internal.components,
          wires: Array.isArray(candidate.internal.wires) ? candidate.internal.wires : [],
        }
      : { components: [], wires: [] };

    const vis = normalizeCustomIcVisibility(visibilityOverride || candidate?.visibility || 'private');
    const draft: CustomIcDefinition = normalizeIcRecord({
      ...candidate,
      id: slugifyId(name),
      version: Number(candidate?.version || 1),
      displayName: name,
      category: String(candidate?.category || 'Custom ICs'),
      description: String(candidate?.description || ''),
      author: getCurrentAuthorName(),
      authorId: getCurrentAuthorId(),
      visibility: vis,
      starsCount: 0,
      isStarred: false,
      ports: ports.map((p, idx) => ({ ...p, order: p.order ?? idx })),
      internal,
      createdAt: now,
      updatedAt: now,
    });

    if (internal.components.length > 0) {
      draft.verified = verifyCustomIcSubcircuit(draft, resolveDef).verified;
    }

    let finalIc = draft;
    if (isPublicCustomIcVisibility(vis)) {
      try {
        const res = await apiClient.post<CustomIcDefinition | { item?: CustomIcDefinition }>(
          '/api/custom-ics/publish',
          draft,
          undefined,
          { silent: true }
        );
        const published = (res as any)?.item || res;
        if (published && published.id && Array.isArray(published.ports)) {
          finalIc = normalizeIcRecord({
            ...draft,
            ...published,
            verified: Boolean(published.verified ?? draft.verified),
          });
          savedTo = 'backend';
        }
      } catch {
        // fallback to local cache if backend unavailable
      }
    }

    await upsertVaultAndLegacy(finalIc);
    registerCustomIcInRegistry(registry, finalIc);
    imported.push(finalIc);
  }

  return { imported, savedTo };
}
