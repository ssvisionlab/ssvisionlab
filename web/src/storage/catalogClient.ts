import { resolveApiBaseUrl, readEnvApiUrl } from '../core/api/apiConfig';
import { getClientIdentityHeaders } from './deviceSync';
import type { ComponentRegistry } from '../electronics/component/ComponentRegistry';
import {
  buildIcThumbnailSvg,
  buildStandardIcBlockLayout,
  humanizeComponentId,
  renderStandardIcBlockSvg,
  type IcRawPinInput,
} from '../editor/workspace/schematicTheme';
import {
  clearCatalogShells,
  getSyncMeta,
  listCatalogShells,
  normalizeCatalogShellRecord,
  replaceCatalogShells,
  setSyncMeta,
  type CatalogShellPort,
  type CatalogShellRecord,
} from './localVault';
import {
  buildDynamicSchematic,
  normalizeCatalogLimitsMeta,
  normalizeCatalogPhysicalMeta,
  normalizeCatalogSchematicMeta,
  type CatalogLimitsMeta,
  type CatalogPhysicalMeta,
  type CatalogSchematicMeta,
} from '../electronics/catalog/catalogMetadata';

export type CatalogIcPort = CatalogShellPort;
export type CatalogIcShell = CatalogShellRecord;

export type CatalogItemSource = 'primitive' | 'officialIC';

export interface CatalogIcPayloadItem extends CatalogIcShell {
  version?: number | string;
  params?: Record<string, any>;
  paramSchema?: Record<string, any> | any[];
  sortOrder?: number;
  partNumber?: string;
  catalogSource?: CatalogItemSource;
  catalogCategory?: string;
  description?: string;
  tags?: string[];
  icPartNumber?: string;
  visibility?: string;
  dbId?: string;
  inspectable?: boolean;
  verified?: boolean;
  isOfficial?: boolean;
  authorId?: string;
  schematic?: CatalogSchematicMeta;
  physical?: CatalogPhysicalMeta;
  limits?: CatalogLimitsMeta;
}

export type CatalogStatus = 'idle' | 'loading' | 'ready' | 'offline';

export interface CatalogState {
  status: CatalogStatus;
  count: number;
  fromCache: boolean;
  offline: boolean;
  lastError?: string;
  etag?: string | null;
}

const CATALOG_ETAG_META_KEY = 'catalog_etag';
const CATALOG_EXTRAS_META_KEY = 'catalog_extras';

export interface CatalogIcExtraMeta {
  id?: string;
  displayName?: string;
  ports?: CatalogIcPort[];
  version?: number | string;
  params?: Record<string, any>;
  paramSchema?: Record<string, any> | any[];
  sortOrder?: number;
  partNumber?: string;
  catalogSource?: CatalogItemSource;
  catalogCategory?: string;
  description?: string;
  tags?: string[];
  icPartNumber?: string;
  visibility?: string;
  dbId?: string;
  inspectable?: boolean;
  verified?: boolean;
  isOfficial?: boolean;
  authorId?: string;
  schematic?: CatalogSchematicMeta;
  physical?: CatalogPhysicalMeta;
  limits?: CatalogLimitsMeta;
}

let catalogExtrasById: Record<string, CatalogIcExtraMeta> = {};

export function getCatalogIcExtras(icId: string): CatalogIcExtraMeta | null {
  const key = String(icId || '').trim();
  return key ? catalogExtrasById[key] || null : null;
}

export function findCatalogIcInfo(idOrName: string): (CatalogIcExtraMeta & { id: string }) | null {
  const key = String(idOrName || '').trim();
  if (!key) return null;
  const direct = catalogExtrasById[key];
  if (direct) return { ...direct, id: direct.id || key };
  const lower = key.toLowerCase();
  const compact = lower.replace(/[\s_-]+/g, '');
  for (const [entryId, meta] of Object.entries(catalogExtrasById)) {
    if (!meta) continue;
    const idMatch = entryId.toLowerCase() === lower || entryId.toLowerCase().replace(/[\s_-]+/g, '') === compact;
    const dbMatch = meta.dbId && meta.dbId.toLowerCase() === lower;
    const nameMatch =
      meta.displayName &&
      (meta.displayName.trim().toLowerCase() === lower ||
        meta.displayName.trim().toLowerCase().replace(/[\s_-]+/g, '') === compact);
    if (idMatch || dbMatch || nameMatch) {
      return { ...meta, id: meta.id || entryId };
    }
  }
  return null;
}

const CATEGORY_ALIASES: Array<{ match: (raw: string) => boolean; id: string; displayName: string }> = [
  {
    match: (r) => r === 'sequential' || r === 'flip_flops' || r === 'flipflops' || r === 'latches' || r === 'counters' || r === 'registers',
    id: 'sequential',
    displayName: 'Sequential',
  },
  {
    match: (r) => r === 'analog' || r === 'analogics' || r === 'analog_ics' || r === 'analog_ic' || r === 'opamps',
    id: 'analogICs',
    displayName: 'Analog ICs',
  },
  {
    match: (r) => r === 'mixedsignal' || r === 'mixed_signal' || r === 'converters' || r === 'timers',
    id: 'mixedSignal',
    displayName: 'Mixed-Signal',
  },
  {
    match: (r) => r === 'arithmetic' || r === 'alu' || r === 'adders',
    id: 'arithmetic',
    displayName: 'Arithmetic',
  },
  {
    match: (r) => r === 'memory' || r === 'ram' || r === 'rom',
    id: 'memory',
    displayName: 'Memory',
  },
  {
    match: (r) => r === 'digital' || r === 'digital_ics' || r === 'digital_ic',
    id: 'digital',
    displayName: 'Digital ICs',
  },
  {
    match: (r) => r === 'logic' || r === 'gates',
    id: 'logic',
    displayName: 'Logic',
  },
  {
    match: (r) => r === 'custom' || r === 'custom_ic' || r === 'custom_ics',
    id: 'custom_ics',
    displayName: 'Custom ICs',
  },
  {
    match: (r) => r === 'mcu' || r === 'mcus' || r === 'microcontrollers',
    id: 'mcus',
    displayName: 'MCU',
  },
  {
    match: (r) => r === 'comm' || r === 'communication' || r === 'interface',
    id: 'comm',
    displayName: 'Communication',
  },
  {
    match: (r) => r === 'power' || r === 'regulators' || r === 'pmic',
    id: 'power',
    displayName: 'Power',
  },
];

let catalogState: CatalogState = {
  status: 'idle',
  count: 0,
  fromCache: false,
  offline: false,
  etag: null,
};

const stateListeners = new Set<(state: CatalogState) => void>();
const registeredCatalogIds = new Set<string>();
let activeLoadPromise: Promise<CatalogState> | null = null;
let activePayloadPromise: Promise<CatalogIcExtraMeta[]> | null = null;
let lastFreshCatalogFetchMs = 0;
let catalogRateLimitedUntilMs = 0;
const CATALOG_SESSION_TTL_MS = 5 * 60 * 1000;
const CATALOG_RATE_LIMIT_COOLDOWN_MS = 60 * 1000;

export function getCachedCatalogExtras(): CatalogIcExtraMeta[] {
  return Object.values(catalogExtrasById).filter((item) => Boolean(item?.id));
}

export function isCatalogRateLimited(): boolean {
  return Date.now() < catalogRateLimitedUntilMs;
}

export function getCatalogRateLimitRemainingSec(): number {
  return Math.max(0, Math.ceil((catalogRateLimitedUntilMs - Date.now()) / 1000));
}

function setCatalogState(next: CatalogState): CatalogState {
  catalogState = { ...next };
  for (const listener of Array.from(stateListeners)) {
    try {
      listener(catalogState);
    } catch {
      // ignore subscriber errors
    }
  }
  return catalogState;
}

export function getCatalogState(): CatalogState {
  return { ...catalogState };
}

export function subscribeCatalogState(listener: (state: CatalogState) => void): () => void {
  stateListeners.add(listener);
  try {
    listener(getCatalogState());
  } catch {
    // ignore subscriber errors
  }
  return () => {
    stateListeners.delete(listener);
  };
}

function humanizeCategoryLabel(raw: string): string {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return 'Other';
  const words = cleaned.replace(/[_-]+/g, ' ').trim().split(/\s+/);
  return words
    .map((w) => (w.length <= 3 && w === w.toUpperCase() ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ');
}

export function resolveCatalogCategory(rawCategory?: string): { id: string; displayName: string } {
  const cleaned = String(rawCategory || 'Sequential').trim();
  const norm = cleaned.toLowerCase().replace(/[\s-]+/g, '_');
  for (const alias of CATEGORY_ALIASES) {
    if (alias.match(norm)) {
      return { id: alias.id, displayName: alias.displayName };
    }
  }
  if (!norm) {
    return { id: 'sequential', displayName: 'Sequential' };
  }
  return {
    id: norm,
    displayName: humanizeCategoryLabel(cleaned) || 'Integrated Circuits',
  };
}

function normalizePortSide(rawSide?: string): 'left' | 'right' | 'top' | 'bottom' {
  const s = String(rawSide || 'left').trim().toLowerCase();
  if (s === 'right' || s === 'top' || s === 'bottom') return s;
  return 'left';
}

function normalizeElectricalType(rawType?: string, rawDirection?: string): string {
  const t = String(rawType || '').trim().toLowerCase();
  if (t) return t;
  const d = String(rawDirection || '').trim().toUpperCase();
  if (d === 'IN' || d === 'INPUT') return 'input';
  if (d === 'OUT' || d === 'OUTPUT') return 'output';
  if (d === 'BIDIR' || d === 'IO' || d === 'BIDIRECTIONAL') return 'bidirectional';
  return 'passive';
}

export function catalogPortsToRawIcPins(ports: readonly CatalogIcPort[]): IcRawPinInput[] {
  const bySide: Record<'left' | 'right' | 'top' | 'bottom', CatalogIcPort[]> = {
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
    bySide[side].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  });

  const rawPins: IcRawPinInput[] = [];
  (['left', 'right', 'top', 'bottom'] as const).forEach((side) => {
    bySide[side].forEach((port, idx) => {
      const id = String(port.id || port.name || `${side}_${idx + 1}`).trim();
      const name = String(port.name || port.id || id).trim();
      rawPins.push({
        id,
        name,
        side,
        direction: port.direction,
        electricalType: normalizeElectricalType(port.type, port.direction),
        ...(port.clock ? { clock: true } : {}),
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

  return rawPins;
}

function buildCatalogIcDefinition(
  shell: CatalogIcShell,
  extra?: CatalogIcExtraMeta
): any {
  const normalizedShell = normalizeCatalogShellRecord(shell);
  const resolvedDisplayName =
    (normalizedShell.displayName || '').trim() || humanizeComponentId(normalizedShell.id);
  const effectiveSchematic: CatalogSchematicMeta | undefined = extra?.schematic
    ? extra.schematic
    : normalizedShell.ports.length > 0
      ? normalizeCatalogSchematicMeta({
          renderType: normalizedShell.renderType || 'ic_box',
          ports: normalizedShell.ports,
        })
      : undefined;
  const effectiveRenderType = effectiveSchematic?.shape || normalizedShell.renderType || 'ic_box';
  const rawCatalogCategory = String(extra?.catalogCategory || normalizedShell.category || '').trim();
  const cat = resolveCatalogCategory(rawCatalogCategory || normalizedShell.category);

  const isPureGate =
    String(effectiveSchematic?.shape || effectiveRenderType).toLowerCase() === 'gate' &&
    !String(extra?.physical?.package || '').trim();
  const isPrimitive = extra?.catalogSource === 'primitive' || (!extra?.catalogSource && String(effectiveSchematic?.shape || '').toLowerCase() === 'symbol');
  const isPackagedOfficialIc = !isPrimitive && !isPureGate;

  let componentSvg: string;
  let iconSvg: string;
  let pins: any[];
  let visibleBounds: { x: number; y: number; width: number; height: number };
  let normalizedBounds: { x: number; y: number; width: number; height: number };

  if (effectiveSchematic) {
    const built = buildDynamicSchematic(effectiveSchematic, resolvedDisplayName, normalizedShell.id);
    componentSvg = built.componentSvg;
    iconSvg = built.iconSvg;
    pins = built.pins;
    visibleBounds = built.visibleBounds;
    normalizedBounds = built.normalizedBounds;
  } else {
    const rawPins = catalogPortsToRawIcPins(normalizedShell.ports);
    const layout = buildStandardIcBlockLayout(rawPins);
    componentSvg = renderStandardIcBlockSvg(layout);
    iconSvg = buildIcThumbnailSvg(rawPins, normalizedShell.id, resolvedDisplayName);
    pins = layout.pins.map((lp) => {
      const rawMatch = rawPins.find((r) => r.id === lp.pin.id);
      const angle = lp.side === 'left' ? 180 : lp.side === 'top' ? 270 : lp.side === 'bottom' ? 90 : 0;
      return {
        id: lp.pin.id,
        name: lp.pin.name,
        side: lp.side,
        type: rawMatch?.electricalType || 'passive',
        electricalType: rawMatch?.electricalType || 'passive',
        direction: rawMatch?.direction,
        position: { x: lp.leadStart.x, y: lp.leadStart.y },
        angle,
      };
    });
    visibleBounds = {
      x: layout.leftEdge,
      y: layout.topEdge,
      width: layout.width,
      height: layout.height,
    };
    normalizedBounds = {
      x: layout.viewBoxMinX,
      y: layout.viewBoxMinY,
      width: layout.viewBoxWidth,
      height: layout.viewBoxHeight,
    };
  }

  const defaultParams =
    extra?.params && typeof extra.params === 'object' ? { ...extra.params } : {};
  const partNumber =
    extra?.physical?.partNumber ||
    extra?.partNumber ||
    extra?.icPartNumber ||
    (typeof defaultParams.icPartNumber === 'string' ? defaultParams.icPartNumber : undefined);
  const visibility = typeof extra?.visibility === 'string' && extra.visibility.trim()
    ? extra.visibility.trim()
    : undefined;

  const baseTags = isPackagedOfficialIc
    ? ['ic', 'catalog_ic', cat.id.toLowerCase()]
    : isPureGate
      ? ['gate', 'logic', 'catalog_gate', cat.id.toLowerCase()]
      : ['primitive', 'catalog_primitive', cat.id.toLowerCase()];

  const tags = Array.from(
    new Set([
      ...baseTags,
      ...(Array.isArray(extra?.tags) ? extra!.tags.map((t) => String(t).toLowerCase()) : []),
    ])
  );

  const description =
    extra?.description ||
    (isPackagedOfficialIc
      ? `${resolvedDisplayName} integrated circuit`
      : isPureGate
        ? `${resolvedDisplayName} logic gate`
        : resolvedDisplayName);

  const resolvedSource: CatalogItemSource = isPrimitive ? 'primitive' : 'officialIC';
  const resolvedAuthorId =
    typeof extra?.authorId === 'string' && extra.authorId.trim()
      ? extra.authorId.trim()
      : undefined;
  const resolvedIsOfficial =
    typeof extra?.isOfficial === 'boolean'
      ? extra.isOfficial
      : resolvedSource === 'officialIC' &&
        (!resolvedAuthorId || resolvedAuthorId === 'ssvisionlab-official');

  return {
    id: normalizedShell.id,
    displayName: resolvedDisplayName,
    categoryId: cat.id,
    description,
    svgPath: `virtual-catalog-ic://${normalizedShell.id}/component.svg`,
    icon: isPackagedOfficialIc ? 'Cpu' : 'CircuitBoard',
    simulationClass: class {},
    tags,
    metadata: {
      catalogIc: isPackagedOfficialIc,
      catalogSource: resolvedSource,
      isOfficial: resolvedIsOfficial,
      ...(resolvedAuthorId ? { authorId: resolvedAuthorId } : {}),
      ...(rawCatalogCategory ? { catalogCategory: rawCatalogCategory } : {}),
      ...(typeof extra?.sortOrder === 'number' && Number.isFinite(extra.sortOrder)
        ? { sortOrder: extra.sortOrder }
        : {}),
      ...(extra?.paramSchema !== undefined ? { paramSchema: extra.paramSchema } : {}),
      icId: normalizedShell.id,
      ...(extra?.dbId ? { dbId: extra.dbId, customIcId: extra.dbId } : {}),
      ...(extra?.inspectable !== undefined ? { inspectable: extra.inspectable } : {}),
      ...(extra?.verified !== undefined ? { verified: extra.verified } : {}),
      ...(extra?.version !== undefined ? { icVersion: extra.version } : {}),
      ...(visibility ? { visibility, customIcVisibility: visibility } : {}),
      renderType: effectiveRenderType,
      ports: effectiveSchematic?.ports || normalizedShell.ports,
      ...(effectiveSchematic ? { schematic: effectiveSchematic } : {}),
      ...(extra?.physical ? { physical: extra.physical } : {}),
      ...(extra?.limits ? { limits: extra.limits } : {}),
      defaultParams,
      ...(partNumber ? { icPartNumber: partNumber, partNumber } : {}),
      electrical: {
        type: isPackagedOfficialIc ? 'ic' : isPureGate ? 'logic' : rawCatalogCategory.toLowerCase() || 'primitive',
      },
    },
    manifest: {
      id: normalizedShell.id,
      name: resolvedDisplayName,
      version: extra?.version !== undefined ? String(extra.version) : '1.0.0',
      categoryId: cat.id,
      renderType: effectiveRenderType,
      tags,
      description: extra?.description || '',
    },
    pins,
    packages: [],
    simulation: {
      modelType: isPackagedOfficialIc ? 'CATALOG_IC' : isPureGate ? 'CATALOG_GATE' : 'CATALOG_PRIMITIVE',
      modelName: normalizedShell.id,
      parameters: defaultParams,
    },
    iconSvg,
    componentSvg,
    visibleBounds,
    normalizedBounds,
  };
}

/**
 * Registers or updates a backend catalog component definition inside ComponentRegistry
 * using the generic metadata-driven renderer from `schematic` / `ports[]`.
 */
export function registerCatalogIcInRegistry(
  registry: ComponentRegistry,
  shell: CatalogIcShell,
  extra?: CatalogIcExtraMeta
): string {
  const normalized = normalizeCatalogShellRecord(shell);
  if (!normalized.id) {
    throw new Error('Catalog IC shell requires a non-empty id.');
  }

  const cat = resolveCatalogCategory(extra?.catalogCategory || normalized.category);
  if (!registry.getCategory(cat.id)) {
    registry.registerCategory({ id: cat.id, displayName: cat.displayName });
  }

  const def = buildCatalogIcDefinition(normalized, extra);
  const existing = registry.getComponent(normalized.id);
  if (existing) {
    registry.unregisterComponent(normalized.id);
  }
  registry.registerComponent(def);
  registeredCatalogIds.add(normalized.id);
  return normalized.id;
}

/**
 * Restores an IC definition on demand from circuit JSON (`type: "ic"`), even offline.
 */
export function ensureCatalogIcRegistered(
  registry: ComponentRegistry,
  icData: {
    id: string;
    displayName?: string;
    category?: string;
    renderType?: string;
    ports?: readonly CatalogIcPort[];
    version?: number | string;
    params?: Record<string, any>;
    schematic?: CatalogSchematicMeta;
    physical?: CatalogPhysicalMeta;
    limits?: CatalogLimitsMeta;
  }
): string {
  const id = String(icData.id || '').trim();
  const existing = registry.getComponent(id);
  if (existing) {
    return id;
  }
  const cachedExtra = catalogExtrasById[id];
  return registerCatalogIcInRegistry(
    registry,
    {
      id,
      displayName: icData.displayName || id,
      category: icData.category || 'Sequential',
      renderType: icData.renderType || 'ic_box',
      ports: Array.isArray(icData.ports) ? [...icData.ports] : [],
    },
    {
      version: icData.version ?? cachedExtra?.version,
      params: icData.params ?? cachedExtra?.params,
      schematic: icData.schematic ?? cachedExtra?.schematic,
      physical: icData.physical ?? cachedExtra?.physical,
      limits: icData.limits ?? cachedExtra?.limits,
    }
  );
}

/**
 * Returns true if the given component instance comes from the dynamic backend catalog
 * (and is not a user-packaged Custom IC).
 */
export function isCatalogIcComponent(comp: any): boolean {
  if (!comp) return false;
  const meta = comp.metadata || {};
  const defMeta = (comp.definition as any)?.metadata || {};
  if (meta.isCustomIc || defMeta.isCustomIc || meta.customIcSnapshot || meta.customIcRef) {
    return false;
  }
  return Boolean(
    meta.catalogIc === true ||
      defMeta.catalogIc === true ||
      String(meta.renderType || defMeta.renderType || '').toLowerCase() === 'ic_box'
  );
}

const EXCLUDED_CATALOG_BOARD_RE = /\bbasys\s*3?\b|\bbasys3_fpga\b|\bfpga[\s_-]*board\b/i;

export function isExcludedCatalogBoardEntry(entry: { id?: string; displayName?: string; category?: string }): boolean {
  const id = String(entry?.id || '');
  const name = String(entry?.displayName || '');
  const cat = String(entry?.category || '').toLowerCase();
  return (
    EXCLUDED_CATALOG_BOARD_RE.test(id) ||
    EXCLUDED_CATALOG_BOARD_RE.test(name) ||
    ((cat === 'fpga' || cat === 'fpgas') && /\bboard\b/i.test(`${id} ${name}`))
  );
}

function parseCatalogResponsePayload(raw: any): CatalogIcPayloadItem[] {
  const taggedEntries: Array<{ item: any; source: CatalogItemSource }> = [];

  if (Array.isArray(raw)) {
    for (const item of raw) {
      taggedEntries.push({ item, source: 'officialIC' });
    }
  } else {
    if (Array.isArray(raw?.primitives)) {
      for (const item of raw.primitives) {
        taggedEntries.push({ item, source: 'primitive' });
      }
    }
    const icList = Array.isArray(raw?.officialICs)
      ? raw.officialICs
      : Array.isArray(raw?.items)
        ? raw.items
        : Array.isArray(raw?.catalog)
          ? raw.catalog
          : Array.isArray(raw?.components)
            ? raw.components
            : Array.isArray(raw?.ics)
              ? raw.ics
              : [];
    for (const item of icList) {
      taggedEntries.push({ item, source: 'officialIC' });
    }
  }

  const seenIds = new Set<string>();
  const results: CatalogIcPayloadItem[] = [];

  for (const { item, source } of taggedEntries) {
    if (!item || typeof item !== 'object') continue;
    const rawId = String(item.id || '').trim();
    if (!rawId) continue;
    if (seenIds.has(rawId)) continue;
    if (isExcludedCatalogBoardEntry({ id: rawId, displayName: item.displayName || item.name, category: item.category })) {
      continue;
    }
    seenIds.add(rawId);

    const schematic = normalizeCatalogSchematicMeta(item);
    const physical = normalizeCatalogPhysicalMeta(item);
    const limits = normalizeCatalogLimitsMeta(item);
    const shellSource =
      schematic && (!Array.isArray(item.ports) || item.ports.length === 0)
        ? {
            ...item,
            renderType: item.renderType || schematic.shape || (source === 'primitive' ? 'symbol' : 'ic_box'),
            ports: schematic.ports.map((p) => ({
              id: p.id,
              name: p.name,
              side: p.side,
              order: p.order,
              ...(p.direction ? { direction: p.direction } : {}),
              ...(p.type ? { type: p.type } : {}),
              ...(p.clock ? { clock: p.clock } : {}),
              ...(p.inverted ? { inverted: p.inverted } : {}),
            })),
          }
        : {
            ...item,
            renderType: item.renderType || schematic?.shape || (source === 'primitive' ? 'symbol' : 'ic_box'),
          };
    const shell = normalizeCatalogShellRecord(shellSource);
    const rawParams =
      item.params && typeof item.params === 'object'
        ? item.params
        : item.defaultParams && typeof item.defaultParams === 'object'
          ? item.defaultParams
          : undefined;
    const sortOrder =
      typeof item.sortOrder === 'number' && Number.isFinite(item.sortOrder)
        ? item.sortOrder
        : typeof item.sort_order === 'number' && Number.isFinite(item.sort_order)
          ? item.sort_order
          : undefined;
    const partNumber =
      typeof item.partNumber === 'string' && item.partNumber.trim()
        ? item.partNumber.trim()
        : typeof item.icPartNumber === 'string' && item.icPartNumber.trim()
          ? item.icPartNumber.trim()
          : physical?.partNumber;
    const paramSchema =
      item.paramSchema && typeof item.paramSchema === 'object'
        ? item.paramSchema
        : item.param_schema && typeof item.param_schema === 'object'
          ? item.param_schema
          : undefined;
    const catalogCategory =
      typeof item.category === 'string' && item.category.trim() ? item.category.trim() : undefined;

    results.push({
      ...shell,
      version: item.version,
      params: rawParams ? { ...rawParams } : undefined,
      ...(paramSchema !== undefined ? { paramSchema } : {}),
      ...(sortOrder !== undefined ? { sortOrder } : {}),
      ...(partNumber ? { partNumber } : {}),
      catalogSource: source,
      ...(catalogCategory ? { catalogCategory } : {}),
      description: typeof item.description === 'string' ? item.description : undefined,
      tags: Array.isArray(item.tags) ? item.tags.map(String) : undefined,
      icPartNumber: partNumber,
      visibility: typeof item.visibility === 'string' ? item.visibility : undefined,
      dbId: typeof item.dbId === 'string' && item.dbId.trim() ? item.dbId.trim() : undefined,
      inspectable: typeof item.inspectable === 'boolean' ? item.inspectable : undefined,
      verified: typeof item.verified === 'boolean' ? item.verified : undefined,
      ...(typeof item.isOfficial === 'boolean' ? { isOfficial: item.isOfficial } : {}),
      ...(typeof item.authorId === 'string' && item.authorId.trim()
        ? { authorId: item.authorId.trim() }
        : typeof item.author_id === 'string' && item.author_id.trim()
          ? { authorId: item.author_id.trim() }
          : {}),
      ...(schematic ? { schematic } : {}),
      ...(physical ? { physical } : {}),
      ...(limits ? { limits } : {}),
    });
  }

  return results;
}

function getDefaultCatalogEndpointUrl(explicitBaseUrl?: string): string {
  const baseUrl =
    explicitBaseUrl !== undefined
      ? explicitBaseUrl.replace(/\/+$/, '')
      : resolveApiBaseUrl({
          envUrl: readEnvApiUrl(),
          location: typeof window !== 'undefined' ? window.location : null,
        });
  return `${baseUrl}/api/catalog`;
}

export interface LoadCatalogOptions {
  fetcher?: typeof fetch;
  apiBaseUrl?: string;
}

/**
 * Loads the dynamic IC catalog on boot:
 * 1. Hydrates cached lightweight shells (`id`, `displayName`, `category`, `renderType`, `ports`) from IndexedDB immediately.
 * 2. Sends the public `GET /api/catalog` endpoint with `If-None-Match` if an ETag is cached.
 * 3. Updates IndexedDB + ComponentRegistry on 200 OK, keeps cache on 304 Not Modified, or enters
 *    clean `"offline"` state when backend is unreachable with empty cache (never falls back to hardcoded ICs).
 */
export async function loadCatalogWithCache(
  registry: ComponentRegistry,
  options: LoadCatalogOptions = {}
): Promise<CatalogState> {
  if (activeLoadPromise) {
    return activeLoadPromise;
  }

  activeLoadPromise = (async () => {
    const fetcher = options.fetcher || globalThis.fetch.bind(globalThis);
    const url = getDefaultCatalogEndpointUrl(options.apiBaseUrl);

    let cachedShells: CatalogIcShell[] = [];
    let cachedEtag: string | null = null;
    let cachedExtras: Record<string, CatalogIcExtraMeta> = {};

    try {
      cachedShells = await listCatalogShells();
      cachedEtag = await getSyncMeta<string>(CATALOG_ETAG_META_KEY);
      const rawExtras = await getSyncMeta<Record<string, CatalogIcExtraMeta>>(CATALOG_EXTRAS_META_KEY);
      if (rawExtras && typeof rawExtras === 'object') {
        cachedExtras = rawExtras;
        catalogExtrasById = { ...rawExtras };
      }
    } catch {
      cachedShells = [];
      cachedEtag = null;
      cachedExtras = {};
    }

    if (cachedShells.length > 0) {
      cachedShells = cachedShells.filter((shell) => !isExcludedCatalogBoardEntry(shell));
      for (const shell of cachedShells) {
        const prevExtra = cachedExtras[shell.id] || {};
        catalogExtrasById[shell.id] = {
          ...prevExtra,
          id: shell.id,
          displayName: shell.displayName || prevExtra.displayName,
          ports: Array.isArray(shell.ports) && shell.ports.length > 0 ? shell.ports : prevExtra.ports,
        };
        registerCatalogIcInRegistry(registry, shell, cachedExtras[shell.id]);
      }
      setCatalogState({
        status: 'ready',
        count: cachedShells.length,
        fromCache: true,
        offline: false,
        etag: cachedEtag,
      });
    } else {
      setCatalogState({
        status: 'loading',
        count: 0,
        fromCache: false,
        offline: false,
        etag: cachedEtag,
      });
    }

    try {
      const headers: Record<string, string> = {
        Accept: 'application/json',
        ...(!options.fetcher ? getClientIdentityHeaders() : {}),
      };
      if (cachedEtag && cachedShells.length > 0) {
        headers['If-None-Match'] = cachedEtag;
      }

      const response = await fetcher(url, {
        method: 'GET',
        headers,
      });

      if (response.status === 304) {
        lastFreshCatalogFetchMs = Date.now();
        return setCatalogState({
          status: cachedShells.length > 0 ? 'ready' : 'offline',
          count: cachedShells.length,
          fromCache: true,
          offline: false,
          etag: cachedEtag,
        });
      }

      if (response.status === 429) {
        catalogRateLimitedUntilMs = Date.now() + CATALOG_RATE_LIMIT_COOLDOWN_MS;
        throw new Error('HTTP 429 Too Many Requests');
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText || 'Catalog request failed'}`.trim());
      }

      const payload = await response.json();
      const items = parseCatalogResponsePayload(payload);
      const shellsOnly: CatalogIcShell[] = items.map((item) => normalizeCatalogShellRecord(item));
      const nextIds = new Set(shellsOnly.map((s) => s.id));

      for (const prevId of Array.from(registeredCatalogIds)) {
        if (!nextIds.has(prevId)) {
          registry.unregisterComponent(prevId);
          registeredCatalogIds.delete(prevId);
        }
      }

      const nextExtras: Record<string, CatalogIcExtraMeta> = {};
      for (const item of items) {
        const extra: CatalogIcExtraMeta = {
          id: item.id,
          displayName: item.displayName,
          ports: Array.isArray(item.ports) ? item.ports : undefined,
          version: item.version,
          params: item.params,
          ...(item.paramSchema !== undefined ? { paramSchema: item.paramSchema } : {}),
          ...(item.sortOrder !== undefined ? { sortOrder: item.sortOrder } : {}),
          ...(item.partNumber ? { partNumber: item.partNumber } : {}),
          ...(item.catalogSource ? { catalogSource: item.catalogSource } : {}),
          ...(item.catalogCategory ? { catalogCategory: item.catalogCategory } : {}),
          description: item.description,
          tags: item.tags,
          icPartNumber: item.icPartNumber,
          visibility: item.visibility,
          dbId: item.dbId,
          inspectable: item.inspectable,
          verified: item.verified,
          ...(item.isOfficial !== undefined ? { isOfficial: item.isOfficial } : {}),
          ...(item.authorId ? { authorId: item.authorId } : {}),
          ...(item.schematic ? { schematic: item.schematic } : {}),
          ...(item.physical ? { physical: item.physical } : {}),
          ...(item.limits ? { limits: item.limits } : {}),
        };
        nextExtras[item.id] = extra;
        registerCatalogIcInRegistry(registry, item, extra);
      }

      catalogExtrasById = nextExtras;
      await replaceCatalogShells(shellsOnly);
      await setSyncMeta(CATALOG_EXTRAS_META_KEY, nextExtras);
      const responseEtag = response.headers?.get?.('etag') || null;
      if (responseEtag) {
        await setSyncMeta(CATALOG_ETAG_META_KEY, responseEtag);
      } else if (cachedEtag) {
        await setSyncMeta(CATALOG_ETAG_META_KEY, null);
      }

      lastFreshCatalogFetchMs = Date.now();
      catalogRateLimitedUntilMs = 0;

      return setCatalogState({
        status: 'ready',
        count: shellsOnly.length,
        fromCache: false,
        offline: false,
        etag: responseEtag || null,
      });
    } catch (err: any) {
      const errorMsg = err?.message || 'Backend unreachable';
      if (cachedShells.length > 0) {
        return setCatalogState({
          status: 'ready',
          count: cachedShells.length,
          fromCache: true,
          offline: true,
          lastError: errorMsg,
          etag: cachedEtag,
        });
      }
      return setCatalogState({
        status: 'offline',
        count: 0,
        fromCache: false,
        offline: true,
        lastError: errorMsg,
        etag: null,
      });
    }
  })().finally(() => {
    activeLoadPromise = null;
  });

  return activeLoadPromise;
}

export async function retryLoadCatalog(
  registry: ComponentRegistry,
  options: LoadCatalogOptions = {}
): Promise<CatalogState> {
  return loadCatalogWithCache(registry, options);
}

/**
 * Reuses already-hydrated in-memory catalog entries (or IndexedDB cache),
 * deduplicates concurrent GET /api/catalog requests into one shared promise,
 * and avoids re-fetching while fresh or during a 429 cooldown window.
 */
export async function fetchCatalogExtrasShared(
  options: LoadCatalogOptions & { forceRefresh?: boolean } = {},
): Promise<{
  items: CatalogIcExtraMeta[];
  source: 'memory' | 'indexeddb' | 'network' | 'none';
  rateLimited: boolean;
  error?: string;
}> {
  const existing = getCachedCatalogExtras();
  const isFresh = existing.length > 0 && Date.now() - lastFreshCatalogFetchMs < CATALOG_SESSION_TTL_MS;
  if (!options.forceRefresh && isFresh) {
    return { items: existing, source: 'memory', rateLimited: false };
  }

  // Hydrate from IndexedDB before hitting the network if memory is empty
  let idbItems: CatalogIcExtraMeta[] = existing;
  if (idbItems.length === 0) {
    try {
      const [shells, rawExtras] = await Promise.all([
        listCatalogShells(),
        getSyncMeta<Record<string, CatalogIcExtraMeta>>(CATALOG_EXTRAS_META_KEY),
      ]);
      if (rawExtras && typeof rawExtras === 'object') {
        catalogExtrasById = { ...rawExtras };
      }
      if (Array.isArray(shells) && shells.length > 0) {
        for (const shell of shells) {
          if (isExcludedCatalogBoardEntry(shell)) continue;
          const prev = catalogExtrasById[shell.id] || {};
          catalogExtrasById[shell.id] = {
            ...prev,
            id: shell.id,
            displayName: shell.displayName || prev.displayName,
            catalogCategory: prev.catalogCategory || shell.category,
            ports: Array.isArray(shell.ports) && shell.ports.length > 0 ? shell.ports : prev.ports,
          };
        }
      }
      idbItems = getCachedCatalogExtras();
    } catch {
      idbItems = [];
    }
  }

  if (isCatalogRateLimited()) {
    return {
      items: idbItems,
      source: idbItems.length > 0 ? 'indexeddb' : 'none',
      rateLimited: true,
      error: 'HTTP 429 Too Many Requests — using cached catalog during cooldown.',
    };
  }

  if (!options.forceRefresh && idbItems.length > 0 && activeLoadPromise) {
    try {
      await activeLoadPromise;
      return { items: getCachedCatalogExtras(), source: 'network', rateLimited: isCatalogRateLimited() };
    } catch (err: any) {
      return {
        items: idbItems,
        source: 'indexeddb',
        rateLimited: isCatalogRateLimited(),
        error: err?.message,
      };
    }
  }

  if (activeLoadPromise) {
    try {
      await activeLoadPromise;
      const items = getCachedCatalogExtras();
      return {
        items: items.length > 0 ? items : idbItems,
        source: items.length > 0 ? 'network' : idbItems.length > 0 ? 'indexeddb' : 'none',
        rateLimited: isCatalogRateLimited(),
      };
    } catch (err: any) {
      return {
        items: idbItems,
        source: idbItems.length > 0 ? 'indexeddb' : 'none',
        rateLimited: isCatalogRateLimited(),
        error: err?.message,
      };
    }
  }

  if (activePayloadPromise) {
    try {
      const items = await activePayloadPromise;
      return { items, source: 'network', rateLimited: false };
    } catch (err: any) {
      const is429 = isCatalogRateLimited() || /\b429\b/.test(String(err?.message || ''));
      return {
        items: idbItems,
        source: idbItems.length > 0 ? 'indexeddb' : 'none',
        rateLimited: is429,
        error: err?.message,
      };
    }
  }

  let caughtError: string | undefined;
  let caught429 = false;
  activePayloadPromise = (async () => {
    const fetcher = options.fetcher || globalThis.fetch.bind(globalThis);
    const url = getDefaultCatalogEndpointUrl(options.apiBaseUrl);
    const cachedEtag = await getSyncMeta<string>(CATALOG_ETAG_META_KEY).catch(() => null);
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(!options.fetcher ? getClientIdentityHeaders() : {}),
    };
    if (cachedEtag && idbItems.length > 0 && !options.forceRefresh) {
      headers['If-None-Match'] = cachedEtag;
    }

    const response = await fetcher(url, { method: 'GET', headers });
    if (response.status === 304) {
      lastFreshCatalogFetchMs = Date.now();
      return idbItems;
    }
    if (response.status === 429) {
      catalogRateLimitedUntilMs = Date.now() + CATALOG_RATE_LIMIT_COOLDOWN_MS;
      throw new Error('HTTP 429 Too Many Requests');
    }
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText || 'Catalog request failed'}`.trim());
    }

    const payload = await response.json();
    const items = parseCatalogResponsePayload(payload);
    const shellsOnly: CatalogIcShell[] = items.map((item) => normalizeCatalogShellRecord(item));
    const nextExtras: Record<string, CatalogIcExtraMeta> = {};
    for (const item of items) {
      nextExtras[item.id] = {
        id: item.id,
        displayName: item.displayName,
        ports: Array.isArray(item.ports) ? item.ports : undefined,
        version: item.version,
        params: item.params,
        ...(item.paramSchema !== undefined ? { paramSchema: item.paramSchema } : {}),
        ...(item.sortOrder !== undefined ? { sortOrder: item.sortOrder } : {}),
        ...(item.partNumber ? { partNumber: item.partNumber } : {}),
        ...(item.catalogSource ? { catalogSource: item.catalogSource } : {}),
        ...(item.catalogCategory ? { catalogCategory: item.catalogCategory } : {}),
        description: item.description,
        tags: item.tags,
        icPartNumber: item.icPartNumber,
        visibility: item.visibility,
        dbId: item.dbId,
        inspectable: item.inspectable,
        verified: item.verified,
        ...(item.isOfficial !== undefined ? { isOfficial: item.isOfficial } : {}),
        ...(item.authorId ? { authorId: item.authorId } : {}),
        ...(item.schematic ? { schematic: item.schematic } : {}),
        ...(item.physical ? { physical: item.physical } : {}),
        ...(item.limits ? { limits: item.limits } : {}),
      };
    }

    catalogExtrasById = nextExtras;
    lastFreshCatalogFetchMs = Date.now();
    catalogRateLimitedUntilMs = 0;

    try {
      await replaceCatalogShells(shellsOnly);
      await setSyncMeta(CATALOG_EXTRAS_META_KEY, nextExtras);
      const responseEtag = response.headers?.get?.('etag') || null;
      if (responseEtag) {
        await setSyncMeta(CATALOG_ETAG_META_KEY, responseEtag);
      }
    } catch {
      // ignore storage quota errors
    }

    return Object.values(nextExtras);
  })();

  try {
    const items = await activePayloadPromise;
    return { items, source: 'network', rateLimited: false };
  } catch (err: any) {
    caughtError = err?.message || 'Backend unreachable';
    caught429 = isCatalogRateLimited() || /\b429\b/.test(caughtError || '');
    return {
      items: idbItems,
      source: idbItems.length > 0 ? 'indexeddb' : 'none',
      rateLimited: caught429,
      error: caughtError,
    };
  } finally {
    activePayloadPromise = null;
  }
}

export async function resetCatalogStateForTests(registry?: ComponentRegistry): Promise<void> {
  activeLoadPromise = null;
  activePayloadPromise = null;
  lastFreshCatalogFetchMs = 0;
  catalogRateLimitedUntilMs = 0;
  catalogExtrasById = {};
  if (registry) {
    for (const id of Array.from(registeredCatalogIds)) {
      registry.unregisterComponent(id);
    }
  }
  registeredCatalogIds.clear();
  await clearCatalogShells();
  await setSyncMeta(CATALOG_ETAG_META_KEY, null);
  await setSyncMeta(CATALOG_EXTRAS_META_KEY, null);
  setCatalogState({
    status: 'idle',
    count: 0,
    fromCache: false,
    offline: false,
    etag: null,
  });
}
