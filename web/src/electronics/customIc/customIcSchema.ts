import {
  SCHEMATIC_THEME,
  buildIcThumbnailSvg,
  buildStandardIcBlockLayout,
  humanizeComponentId,
  renderStandardIcBlockSvg,
} from '../../editor/workspace/schematicTheme';
import { ComponentRegistry } from '../component/ComponentRegistry';
import type {
  SerializedComponentData,
  SerializedWireData,
} from '../../editor/workspace/ProjectSerializer';

export const MAX_SUBCIRCUIT_DEPTH = 5;
export const MAX_XRAY_DRILL_DEPTH = 10;

export type PortDirection = 'IN' | 'OUT' | 'BIDIR';
export type PortSide = 'left' | 'right' | 'top' | 'bottom';
export type CustomIcVisibility = 'private' | 'public_locked' | 'public_open';

export interface CustomIcPort {
  id: string;
  name: string;
  direction: PortDirection;
  side: PortSide;
  order?: number;
}

export interface CustomIcInternalCircuit {
  components: SerializedComponentData[];
  wires: SerializedWireData[];
}

export interface CustomIcDefinition {
  id: string;
  version: number;
  displayName: string;
  category: string;
  description: string;
  author: string;
  authorId?: string;
  visibility: CustomIcVisibility;
  verified: boolean;
  starsCount?: number;
  isStarred?: boolean;
  ports: CustomIcPort[];
  internal?: CustomIcInternalCircuit;
  createdAt: string;
  updatedAt: string;
  forkedFromId?: string;
}

export interface SerializedCustomIcReference {
  type: 'custom_ic';
  icId: string;
  version: number;
  displayName: string;
  visibility: CustomIcVisibility;
  ports: CustomIcPort[];
  author?: string;
  authorId?: string;
  verified?: boolean;
}

export interface CustomIcValidationResult {
  valid: boolean;
  errors: string[];
}

const PORT_NAME_REGEX = /^[A-Za-z][A-Za-z0-9_~-]{0,15}$/;

export function normalizeCustomIcVisibility(raw: unknown): CustomIcVisibility {
  const s = String(raw || 'private').trim().toLowerCase();
  if (s === 'public_locked' || s === 'locked') return 'public_locked';
  if (s === 'public_open' || s === 'public' || s === 'open') return 'public_open';
  return 'private';
}

export function isPublicCustomIcVisibility(raw: unknown): boolean {
  const v = normalizeCustomIcVisibility(raw);
  return v === 'public_locked' || v === 'public_open';
}

export function isCustomIcOwner(
  ic: Pick<CustomIcDefinition, 'authorId' | 'author'> | null | undefined,
  currentUserId?: string | null,
  currentAuthorName?: string | null
): boolean {
  if (!ic) return false;
  if (ic.authorId && currentUserId && ic.authorId === currentUserId) return true;
  if (!ic.authorId && ic.author && currentAuthorName && ic.author === currentAuthorName) return true;
  return false;
}

export function canPeekCustomIc(
  ic: Pick<CustomIcDefinition, 'visibility' | 'authorId' | 'author'> | null | undefined,
  currentUserId?: string | null,
  currentAuthorName?: string | null
): boolean {
  if (!ic) return false;
  const vis = normalizeCustomIcVisibility(ic.visibility);
  if (vis !== 'public_locked') return true;
  return isCustomIcOwner(ic, currentUserId, currentAuthorName);
}

export function canForkCustomIc(
  ic: Pick<CustomIcDefinition, 'visibility' | 'authorId' | 'author'> | null | undefined,
  currentUserId?: string | null,
  currentAuthorName?: string | null
): boolean {
  if (!ic) return false;
  const vis = normalizeCustomIcVisibility(ic.visibility);
  if (vis !== 'public_locked') return true;
  return isCustomIcOwner(ic, currentUserId, currentAuthorName);
}

export function buildCustomIcReference(icDef: CustomIcDefinition): SerializedCustomIcReference {
  return {
    type: 'custom_ic',
    icId: icDef.id,
    version: icDef.version,
    displayName: icDef.displayName,
    visibility: normalizeCustomIcVisibility(icDef.visibility),
    ports: (icDef.ports || []).map((p) => ({ ...p })),
    author: icDef.author,
    authorId: icDef.authorId,
    verified: Boolean(icDef.verified),
  };
}

export function isPortComponent(comp: { definitionId?: string; type?: string } | null | undefined): boolean {
  if (!comp) return false;
  const def = (comp.definitionId || '').toLowerCase();
  const type = (comp.type || '').toLowerCase();
  return def === 'port' || type === 'port';
}

export function isCustomIcComponent(
  comp: { definitionId?: string; type?: string; metadata?: Record<string, any> } | null | undefined
): boolean {
  if (!comp) return false;
  const def = (comp.definitionId || '').toLowerCase();
  const type = (comp.type || '').toLowerCase();
  return (
    type === 'custom_ic' ||
    def.startsWith('custom_ic_') ||
    Boolean(comp.metadata?.customIcSnapshot) ||
    comp.metadata?.customIcRef?.type === 'custom_ic' ||
    Boolean(comp.metadata?.isCustomIc)
  );
}

/**
 * Normalizes a Port component's direction prop into IN | OUT | BIDIR.
 */
export function normalizePortDirection(raw: unknown): PortDirection {
  const s = String(raw || 'BIDIR').trim().toUpperCase();
  if (s === 'IN' || s === 'INPUT') return 'IN';
  if (s === 'OUT' || s === 'OUTPUT') return 'OUT';
  return 'BIDIR';
}

/**
 * Normalizes a Port component's side prop into left | right | top | bottom.
 */
export function normalizePortSide(raw: unknown): PortSide {
  const s = String(raw || 'left').trim().toLowerCase();
  if (s === 'right' || s === 'top' || s === 'bottom') return s;
  return 'left';
}

/**
 * Validates custom IC ports before packaging, flattening, or publishing.
 */
export function validateCustomIcPorts(ports: readonly CustomIcPort[]): CustomIcValidationResult {
  const errors: string[] = [];
  if (!Array.isArray(ports) || ports.length === 0) {
    return { valid: false, errors: ['At least 1 Port component is required to package a custom IC.'] };
  }

  const seenNames = new Set<string>();
  const seenIds = new Set<string>();

  ports.forEach((port, idx) => {
    const cleanName = (port.name || '').trim();
    if (!cleanName) {
      errors.push(`Port #${idx + 1} is missing a name.`);
    } else if (!PORT_NAME_REGEX.test(cleanName)) {
      errors.push(
        `Port "${cleanName}" must start with a letter and contain only letters, numbers, "_", "-", or "~" (max 16 chars).`
      );
    }
    const key = cleanName.toUpperCase();
    if (key && seenNames.has(key)) {
      errors.push(`Duplicate port name "${cleanName}". Every port must have a unique name.`);
    }
    if (key) seenNames.add(key);

    if (port.id) {
      if (seenIds.has(port.id)) {
        errors.push(`Duplicate port ID "${port.id}".`);
      }
      seenIds.add(port.id);
    }

    if (!['IN', 'OUT', 'BIDIR'].includes(port.direction)) {
      errors.push(`Port "${cleanName || idx + 1}" has invalid direction "${String(port.direction)}".`);
    }
    if (!['left', 'right', 'top', 'bottom'].includes(port.side)) {
      errors.push(`Port "${cleanName || idx + 1}" has invalid side "${String(port.side)}".`);
    }
  });

  return { valid: errors.length === 0, errors };
}

/**
 * Extracts ordered CustomIcPort entries from any workspace component list containing Port primitives.
 */
export function extractPortsFromComponents(components: readonly any[]): CustomIcPort[] {
  const rawPorts = (components || []).filter(isPortComponent);
  const bySide: Record<PortSide, any[]> = { left: [], right: [], top: [], bottom: [] };

  for (const p of rawPorts) {
    const side = normalizePortSide(p.properties?.side || p.metadata?.side);
    bySide[side].push(p);
  }

  // Sort left/right top-to-bottom and top/bottom left-to-right for natural ordering
  bySide.left.sort((a, b) => (a.transform?.position?.y ?? 0) - (b.transform?.position?.y ?? 0));
  bySide.right.sort((a, b) => (a.transform?.position?.y ?? 0) - (b.transform?.position?.y ?? 0));
  bySide.top.sort((a, b) => (a.transform?.position?.x ?? 0) - (b.transform?.position?.x ?? 0));
  bySide.bottom.sort((a, b) => (a.transform?.position?.x ?? 0) - (b.transform?.position?.x ?? 0));

  const ports: CustomIcPort[] = [];
  (['left', 'right', 'top', 'bottom'] as PortSide[]).forEach((side) => {
    bySide[side].forEach((p, idx) => {
      const fallbackName = side === 'left' ? `IN${idx + 1}` : side === 'right' ? `OUT${idx + 1}` : `P${ports.length + 1}`;
      const rawName = String(p.properties?.name || p.name || fallbackName).trim();
      const safeName = rawName.replace(/[^A-Za-z0-9_~-]/g, '_') || fallbackName;
      ports.push({
        id: p.id,
        name: safeName,
        direction: normalizePortDirection(p.properties?.direction || p.metadata?.direction),
        side,
        order: idx,
      });
    });
  });

  return ports;
}

/**
 * Generates a clean EDA schematic SVG symbol for the `Port` primitive (`2.0px` stroke, `20px` lead).
 */
export function buildPortSymbolSvg(): string {
  const sw = SCHEMATIC_THEME.stroke.symbolWidthPx;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-40 -20 80 40" width="80" height="40" fill="none">
  <line x1="8" y1="0" x2="40" y2="0" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />
  <polygon points="-22,-9 0,-9 8,0 0,9 -22,9" fill="${SCHEMATIC_THEME.colors.componentFill}" stroke="currentColor" stroke-width="${sw}" stroke-linejoin="round" />
  <text id="port-label" x="-10" y="0" font-family="${SCHEMATIC_THEME.labels.valueFontFamily}" font-size="8.5" font-weight="700" fill="${SCHEMATIC_THEME.colors.accent}" text-anchor="middle" dominant-baseline="central">P1</text>
</svg>`;
}

/**
 * Builds raw IC pins array compatible with `buildStandardIcBlockLayout` from CustomIcPorts.
 */
export function customPortsToRawIcPins(ports: readonly CustomIcPort[]) {
  const bySide: Record<PortSide, CustomIcPort[]> = { left: [], right: [], top: [], bottom: [] };
  for (const port of ports) {
    bySide[port.side].push(port);
  }
  (['left', 'right', 'top', 'bottom'] as PortSide[]).forEach((side) => {
    bySide[side].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  });

  const out: Array<{
    id: string;
    name: string;
    side: PortSide;
    direction: PortDirection;
    position: { x: number; y: number };
    electricalType: string;
  }> = [];

  (['left', 'right', 'top', 'bottom'] as PortSide[]).forEach((side) => {
    bySide[side].forEach((port, idx) => {
      const electricalType =
        port.direction === 'IN' ? 'input' : port.direction === 'OUT' ? 'output' : 'bidirectional';
      out.push({
        id: port.name,
        name: port.name,
        side,
        direction: port.direction,
        position:
          side === 'left'
            ? { x: -40, y: idx * 20 }
            : side === 'right'
              ? { x: 40, y: idx * 20 }
              : side === 'top'
                ? { x: idx * 20, y: -40 }
                : { x: idx * 20, y: 40 },
        electricalType,
      });
    });
  });

  return out;
}

/**
 * Converts a CustomIcDefinition into a registry-ready UnifiedComponentDefinition
 * rendered strictly via `schematicTheme.ts` (20px grid, 2.0px stroke, 10px pin labels, header above box).
 */
export function buildCustomIcUnifiedDefinition(
  icDef: CustomIcDefinition,
  idOverride?: string
): any {
  const effectiveId = idOverride || icDef.id;
  const resolvedDisplayName = (icDef.displayName || '').trim() || humanizeComponentId(effectiveId);
  const rawPins = customPortsToRawIcPins(icDef.ports);
  const layout = buildStandardIcBlockLayout(rawPins);
  const componentSvg = renderStandardIcBlockSvg(layout);
  const iconSvg = buildIcThumbnailSvg(rawPins, effectiveId, resolvedDisplayName);

  const pins = layout.pins.map((lp) => {
    const rawMatch = rawPins.find((r) => r.id === lp.pin.id);
    const angle = lp.side === 'left' ? 180 : lp.side === 'top' ? 270 : lp.side === 'bottom' ? 90 : 0;
    return {
      id: lp.pin.id,
      name: lp.pin.name,
      side: lp.side,
      type: rawMatch?.electricalType || 'bidirectional',
      position: { x: lp.leadStart.x, y: lp.leadStart.y },
      angle,
    };
  });

  const normalizedVis = normalizeCustomIcVisibility(icDef.visibility);
  const customIcRef = buildCustomIcReference({
    ...icDef,
    displayName: resolvedDisplayName,
    visibility: normalizedVis,
  });
  const snapshot: CustomIcDefinition = JSON.parse(
    JSON.stringify({
      ...icDef,
      displayName: resolvedDisplayName,
      visibility: normalizedVis,
    })
  );

  return {
    id: effectiveId,
    displayName: resolvedDisplayName,
    categoryId: 'custom_ics',
    description: icDef.description || `Custom IC by ${icDef.author || 'SSVISIONLAB Official'}`,
    svgPath: `virtual-custom-ic://${effectiveId}/component.svg`,
    icon: 'Cpu',
    simulationClass: class {},
    tags: ['custom_ic', (icDef.category || 'custom').toLowerCase(), normalizedVis, icDef.verified ? 'verified' : 'unverified'],
    metadata: {
      isCustomIc: true,
      renderType: 'ic_box',
      customIcId: icDef.id,
      customIcVersion: icDef.version,
      customIcAuthor: icDef.author,
      customIcAuthorId: icDef.authorId,
      customIcVisibility: normalizedVis,
      customIcVerified: icDef.verified,
      customIcStarsCount: icDef.starsCount ?? 0,
      customIcIsStarred: Boolean(icDef.isStarred),
      customIcRef,
      ...(snapshot.internal ? { customIcSnapshot: snapshot } : {}),
      electrical: {
        type: 'custom_ic',
      },
    },
    manifest: {
      id: effectiveId,
      name: resolvedDisplayName,
      version: `${icDef.version}.0.0`,
      categoryId: 'custom_ics',
      renderType: 'ic_box',
      tags: ['custom_ic'],
      description: icDef.description || '',
    },
    pins,
    packages: [],
    simulation: {
      modelType: 'SUBCIRCUIT',
      modelName: effectiveId,
      parameters: {},
    },
    iconSvg,
    componentSvg,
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

/**
 * Registers the `custom_ics` category (if missing) and inserts/updates the custom IC definition.
 */
export function registerCustomIcInRegistry(
  registry: ComponentRegistry,
  icDef: CustomIcDefinition,
  idOverride?: string
): string {
  if (!registry.getAllCategories().some((c) => c.id === 'custom_ics')) {
    registry.registerCategory({ id: 'custom_ics', displayName: 'Custom ICs' });
  }
  const effectiveId = idOverride || icDef.id;
  if (registry.getComponent(effectiveId)) {
    registry.unregisterComponent(effectiveId);
  }
  registry.registerComponent(buildCustomIcUnifiedDefinition(icDef, effectiveId));
  return effectiveId;
}

/**
 * Registers the built-in `Port` primitive (`type: "port"`) in the component registry.
 */
export function registerPortPrimitive(registry: ComponentRegistry): void {
  if (!registry.getAllCategories().some((c) => c.id === 'support')) {
    registry.registerCategory({ id: 'support', displayName: 'Ports & Support' });
  }
  if (registry.getComponent('port')) return;
  registry.registerComponent({
    id: 'port',
    displayName: 'Port',
    categoryId: 'support',
    description: 'Subcircuit interface port (IN / OUT / BIDIR) used when packaging a custom IC.',
    svgPath: '',
    icon: 'ArrowRightToLine',
    simulationClass: class {},
    tags: ['port', 'pin', 'subcircuit', 'custom_ic', 'io', 'in', 'out', 'bidir'],
    metadata: {
      type: 'port',
      electrical: {
        type: 'port',
        name: 'P1',
        direction: 'BIDIR',
        side: 'left',
      },
    },
    pins: [
      {
        id: '1',
        name: '1',
        side: 'right',
        position: { x: 40, y: 0 },
        type: 'bidirectional',
        electricalType: 'bidirectional',
        angle: 0,
      },
    ],
    componentSvg: buildPortSymbolSvg(),
    normalizedBounds: { x: -40, y: -20, width: 80, height: 40 },
    visibleBounds: { x: -24, y: -11, width: 64, height: 22 },
  } as any);
}
