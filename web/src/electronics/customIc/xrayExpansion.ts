import { isPortComponent, type CustomIcDefinition } from './customIcSchema';
import { resolveCustomIcSnapshot, type ResolveCustomIcFn } from './subcircuitFlattener';

export interface XRayPoint2D {
  x: number;
  y: number;
}

export interface XRayExpansionOptions {
  maxDepth: number;
  isExpandable: (comp: any) => boolean;
  isLocked?: (comp: any) => boolean;
  formatParentLabel?: (comp: any) => string;
  depth?: number;
  prefix?: string;
  visitingStack?: string[];
  parentPath?: string[];
}

export interface XRayExpansionResult {
  components: any[];
  wires: any[];
  hierarchyMap: Map<string, string[]>;
  parentLabelById: Map<string, string>;
  expandedParentIds: Set<string>;
  portAliasMap: Map<string, Array<{ compId: string; pinName: string }>>;
  maxDepthReached: number;
}

const TRANSISTOR_DEF_IDS = new Set([
  'n_mosfet_enh',
  'p_mosfet_enh',
  'n_mosfet_dep',
  'p_mosfet_dep',
  'nmos',
  'pmos',
  'mosfet_n',
  'mosfet_p',
  'npn_transistor',
  'pnp_transistor',
  'npn',
  'pnp',
]);

export function isPmosDefinitionId(defId: string | undefined | null): boolean {
  const lower = String(defId || '').toLowerCase();
  return (
    lower === 'p_mosfet_enh' ||
    lower === 'p_mosfet_dep' ||
    lower === 'pmos' ||
    lower === 'mosfet_p'
  );
}

export function isNmosDefinitionId(defId: string | undefined | null): boolean {
  const lower = String(defId || '').toLowerCase();
  return (
    lower === 'n_mosfet_enh' ||
    lower === 'n_mosfet_dep' ||
    lower === 'nmos' ||
    lower === 'mosfet_n'
  );
}

export function isMosfetDefinitionId(defId: string | undefined | null): boolean {
  return isPmosDefinitionId(defId) || isNmosDefinitionId(defId);
}

export function isTransistorDefinitionId(defId: string | undefined | null): boolean {
  return TRANSISTOR_DEF_IDS.has(String(defId || '').toLowerCase());
}

/**
 * Local terminal coordinates for MOSFET symbols in the X-Ray viewer.
 * - PMOS: Source (S) on TOP, Drain (D) on BOTTOM, Gate (G) on LEFT.
 * - NMOS: Drain (D) on TOP, Source (S) on BOTTOM, Gate (G) on LEFT.
 */
export function resolveMosfetPinLocalPosition(
  defId: string | undefined | null,
  pinName: string | undefined | null
): XRayPoint2D {
  const pin = String(pinName || '').trim().toUpperCase();
  const isPmos = isPmosDefinitionId(defId);

  if (pin === 'D' || pin === 'DRAIN' || pin === '1') {
    return isPmos ? { x: 20, y: 20 } : { x: 20, y: -20 };
  }
  if (pin === 'S' || pin === 'SOURCE' || pin === '3') {
    return isPmos ? { x: 20, y: -20 } : { x: 20, y: 20 };
  }
  return { x: -20, y: 0 };
}

/**
 * Dynamically labels the X-Ray header depth badge from the actual visible layer.
 */
export function computeXRayDepthLayerLabel(
  components: readonly any[],
  expansionDepth: number,
  isExpandable: (comp: any) => boolean
): 'Gates' | 'Sub-Gates' | 'Transistors' {
  let hasTransistor = false;
  let hasExpandable = false;

  for (const c of components) {
    if (!c) continue;
    const defLower = String(c.definitionId || '').toLowerCase();
    if (
      isPortComponent(c) ||
      defLower === 'ground' ||
      defLower === 'vcc' ||
      defLower === 'vdd' ||
      defLower === 'vee' ||
      defLower === 'vss' ||
      defLower === 'wire_junction'
    ) {
      continue;
    }
    if (isTransistorDefinitionId(defLower)) {
      hasTransistor = true;
    }
    if (isExpandable(c)) {
      hasExpandable = true;
    }
  }

  if (expansionDepth <= 1) {
    return hasTransistor && !hasExpandable ? 'Transistors' : 'Gates';
  }
  if (hasTransistor || !hasExpandable) {
    return 'Transistors';
  }
  return 'Sub-Gates';
}

function getCompPos(comp: any): XRayPoint2D {
  return {
    x: Number(comp?.transform?.position?.x ?? comp?.position?.x ?? comp?.x ?? 0),
    y: Number(comp?.transform?.position?.y ?? comp?.position?.y ?? comp?.y ?? 0),
  };
}

function cloneWithPosition(comp: any, id: string, x: number, y: number): any {
  const prevTransform = comp.transform || {};
  return {
    ...comp,
    id,
    x,
    y,
    transform: {
      ...prevTransform,
      position: { x, y },
      rotation: Number(prevTransform.rotation ?? comp.rotation ?? 0),
    },
    properties: comp.properties ? { ...comp.properties } : {},
    metadata: comp.metadata ? { ...comp.metadata } : {},
    pins: Array.isArray(comp.pins)
      ? comp.pins.map((p: any) => ({ ...p, parentComponentId: id }))
      : [],
  };
}

function lookupPortAliases(
  portAliasMap: Map<string, Array<{ compId: string; pinName: string }>>,
  scopedCompId: string,
  rawPinName: string
): Array<{ compId: string; pinName: string }> {
  const pinUpper = String(rawPinName || '').trim().toUpperCase();
  const exact = portAliasMap.get(`${scopedCompId}::${pinUpper}`);
  if (exact && exact.length > 0) return exact;

  const fallbackAliases: string[] = [];
  if (pinUpper === 'VCC' || pinUpper === 'VDD') fallbackAliases.push('VDD', 'VCC', 'V+');
  else if (pinUpper === 'GND' || pinUpper === 'VSS') fallbackAliases.push('VSS', 'GND', 'V-');
  else if (pinUpper === 'IN' || pinUpper === '1') fallbackAliases.push('A', 'IN', 'IN1');
  else if (pinUpper === 'A') fallbackAliases.push('IN', 'IN1', '1');
  else if (pinUpper === 'OUT' || pinUpper === '2') fallbackAliases.push('Y', 'OUT', 'Q');
  else if (pinUpper === 'Y') fallbackAliases.push('OUT', 'Q', '2');

  for (const alias of fallbackAliases) {
    const found = portAliasMap.get(`${scopedCompId}::${alias}`);
    if (found && found.length > 0) return found;
  }
  return [];
}

function computeCenteredBounds(components: readonly any[]): {
  cx: number;
  cy: number;
  width: number;
  height: number;
} {
  if (components.length === 0) {
    return { cx: 0, cy: 0, width: 120, height: 100 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const c of components) {
    const p = getCompPos(c);
    minX = Math.min(minX, p.x - 42);
    minY = Math.min(minY, p.y - 36);
    maxX = Math.max(maxX, p.x + 42);
    maxY = Math.max(maxY, p.y + 36);
  }
  return {
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    width: Math.max(110, maxX - minX + 36),
    height: Math.max(100, maxY - minY + 48),
  };
}

/**
 * Expands all non-locked inspectable sub-components (both catalog gates and custom ICs)
 * in-place for the X-Ray viewer, offsetting each expanded child block around its parent's
 * coordinates and spreading sibling frames when needed so nothing overlaps.
 *
 * Unlike `flattenSubcircuits` (used by electrical simulation), this never drops a
 * component whose internals are missing/locked, and never touches the solver.
 */
export function expandXRayCircuitAtDepth(
  rootComponents: readonly any[],
  rootWires: readonly any[],
  resolveDef: ResolveCustomIcFn,
  options: XRayExpansionOptions
): XRayExpansionResult {
  const prefix = options.prefix || '';
  const depth = options.depth ?? 1;
  const maxDepth = Math.max(1, options.maxDepth);
  const visitingStack = options.visitingStack ? [...options.visitingStack] : [];
  const parentPath = options.parentPath ? [...options.parentPath] : [];
  const scopedId = (id: string) => (prefix ? `${prefix}${id}` : id);

  const hierarchyMap = new Map<string, string[]>();
  const parentLabelById = new Map<string, string>();
  const expandedParentIds = new Set<string>();

  if (depth >= maxDepth) {
    const components = (rootComponents || [])
      .filter((c) => c && c.id)
      .map((c) => {
        const cid = scopedId(c.id);
        const pos = getCompPos(c);
        if (parentPath.length > 0) {
          hierarchyMap.set(cid, [...parentPath]);
        }
        return cloneWithPosition(c, cid, pos.x, pos.y);
      });
    const wires = (rootWires || [])
      .filter(Boolean)
      .map((w) => ({
        ...w,
        id: scopedId(w.id),
        from: scopedId(w.from),
        to: scopedId(w.to),
      }));
    return {
      components,
      wires,
      hierarchyMap,
      parentLabelById,
      expandedParentIds,
      portAliasMap: new Map(),
      maxDepthReached: depth,
    };
  }

  // First pass: recursively prepare any component that can expand at this depth.
  interface PreparedExpansion {
    comp: any;
    instanceScopedId: string;
    subResult: XRayExpansionResult;
    bounds: { cx: number; cy: number; width: number; height: number };
    internalPortNeighbors: Map<string, Array<{ compId: string; pinName: string }>>;
    portToPortLinks: Array<[string, string]>;
  }

  const preparedByCompId = new Map<string, PreparedExpansion>();

  for (const comp of rootComponents || []) {
    if (!comp || !comp.id) continue;
    if (options.isLocked?.(comp)) continue;
    if (!options.isExpandable(comp)) continue;

    const icDef: CustomIcDefinition | null = resolveCustomIcSnapshot(comp, resolveDef);
    const rawInternalComps = Array.isArray(icDef?.internal?.components) ? icDef!.internal!.components : [];
    const nonPortComps = rawInternalComps.filter((ic) => ic && ic.id && !isPortComponent(ic));
    if (!icDef || nonPortComps.length === 0) continue;

    const cycleKey = String(icDef.id || comp.definitionId || '').toLowerCase();
    if (cycleKey && visitingStack.includes(cycleKey)) continue;

    const rawInternalWires = Array.isArray(icDef.internal?.wires) ? icDef!.internal!.wires : [];
    const internalPortById = new Map<string, string>();
    const internalPortNeighbors = new Map<string, Array<{ compId: string; pinName: string }>>();

    for (const ic of rawInternalComps) {
      if (isPortComponent(ic)) {
        const pName = String(ic.properties?.name || ic.name || '').trim().toUpperCase();
        if (pName) {
          internalPortById.set(ic.id, pName);
          if (!internalPortNeighbors.has(pName)) internalPortNeighbors.set(pName, []);
        }
      }
    }

    const internalNonPortWires: any[] = [];
    const portToPortLinks: Array<[string, string]> = [];

    for (const w of rawInternalWires) {
      if (!w) continue;
      const fromIsPort = internalPortById.has(w.from);
      const toIsPort = internalPortById.has(w.to);
      if (fromIsPort && toIsPort) {
        portToPortLinks.push([internalPortById.get(w.from)!, internalPortById.get(w.to)!]);
      } else if (fromIsPort) {
        const pName = internalPortById.get(w.from)!;
        internalPortNeighbors.get(pName)?.push({ compId: w.to, pinName: w.toPin });
      } else if (toIsPort) {
        const pName = internalPortById.get(w.to)!;
        internalPortNeighbors.get(pName)?.push({ compId: w.from, pinName: w.fromPin });
      } else {
        internalNonPortWires.push(w);
      }
    }

    const instanceScopedId = scopedId(comp.id);
    const internalPrefix = `${instanceScopedId}__`;
    const subResult = expandXRayCircuitAtDepth(nonPortComps, internalNonPortWires, resolveDef, {
      ...options,
      depth: depth + 1,
      prefix: internalPrefix,
      visitingStack: cycleKey ? [...visitingStack, cycleKey] : visitingStack,
      parentPath: [...parentPath, instanceScopedId],
    });

    const bounds = computeCenteredBounds(subResult.components);
    preparedByCompId.set(comp.id, {
      comp,
      instanceScopedId,
      subResult,
      bounds,
      internalPortNeighbors,
      portToPortLinks,
    });
  }

  // If nothing expanded at this level, keep current level as-is.
  if (preparedByCompId.size === 0) {
    const components = (rootComponents || [])
      .filter((c) => c && c.id)
      .map((c) => {
        const cid = scopedId(c.id);
        const pos = getCompPos(c);
        if (parentPath.length > 0) {
          hierarchyMap.set(cid, [...parentPath]);
        }
        return cloneWithPosition(c, cid, pos.x, pos.y);
      });
    const wires = (rootWires || [])
      .filter(Boolean)
      .map((w) => ({
        ...w,
        id: scopedId(w.id),
        from: scopedId(w.from),
        to: scopedId(w.to),
      }));
    return {
      components,
      wires,
      hierarchyMap,
      parentLabelById,
      expandedParentIds,
      portAliasMap: new Map(),
      maxDepthReached: depth,
    };
  }

  // Compute gentle layout spread so expanded child container frames never overlap.
  const allPositions = (rootComponents || []).filter((c) => c && c.id).map(getCompPos);
  const originX = allPositions.reduce((s, p) => s + p.x, 0) / Math.max(1, allPositions.length);
  const originY = allPositions.reduce((s, p) => s + p.y, 0) / Math.max(1, allPositions.length);

  const preparedList = Array.from(preparedByCompId.values());
  let scaleX = 1;
  let scaleY = 1;

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < preparedList.length; i++) {
      const a = preparedList[i];
      const pa = getCompPos(a.comp);
      for (let j = i + 1; j < preparedList.length; j++) {
        const b = preparedList[j];
        const pb = getCompPos(b.comp);
        const dx = Math.abs(pb.x - pa.x);
        const dy = Math.abs(pb.y - pa.y);
        const minW = (a.bounds.width + b.bounds.width) / 2 + 44;
        const minH = (a.bounds.height + b.bounds.height) / 2 + 52;
        const scaledDx = dx * scaleX;
        const scaledDy = dy * scaleY;
        if (scaledDx < minW && scaledDy < minH) {
          if (dx > 0 && (dy === 0 || dx >= dy)) {
            scaleX = Math.max(scaleX, Math.min(6, minW / dx));
          } else if (dy > 0) {
            scaleY = Math.max(scaleY, Math.min(6, minH / dy));
          }
        }
      }
    }
  }

  const mapRootPos = (p: XRayPoint2D): XRayPoint2D => ({
    x: Math.round(originX + (p.x - originX) * scaleX),
    y: Math.round(originY + (p.y - originY) * scaleY),
  });

  const flatComponents: any[] = [];
  const flatWires: any[] = [];
  const portAliasMap = new Map<string, Array<{ compId: string; pinName: string }>>();
  let maxDepthReached = depth;

  for (const comp of rootComponents || []) {
    if (!comp || !comp.id) continue;
    const prepared = preparedByCompId.get(comp.id);
    const parentTarget = mapRootPos(getCompPos(comp));

    if (!prepared) {
      const clonedId = scopedId(comp.id);
      flatComponents.push(cloneWithPosition(comp, clonedId, parentTarget.x, parentTarget.y));
      if (parentPath.length > 0) {
        hierarchyMap.set(clonedId, [...parentPath]);
      }
      continue;
    }

    const { instanceScopedId, subResult, bounds, internalPortNeighbors, portToPortLinks } = prepared;
    expandedParentIds.add(instanceScopedId);
    const label = options.formatParentLabel
      ? options.formatParentLabel(comp)
      : String(comp.name || comp.definitionId || comp.id);
    parentLabelById.set(instanceScopedId, label);

    maxDepthReached = Math.max(maxDepthReached, subResult.maxDepthReached);
    subResult.hierarchyMap.forEach((v, k) => hierarchyMap.set(k, v));
    subResult.parentLabelById.forEach((v, k) => parentLabelById.set(k, v));
    subResult.expandedParentIds.forEach((id) => expandedParentIds.add(id));
    subResult.portAliasMap.forEach((v, k) => portAliasMap.set(k, v));

    const offsetX = Math.round(parentTarget.x - bounds.cx);
    const offsetY = Math.round(parentTarget.y - bounds.cy);

    for (const sc of subResult.components) {
      const sp = getCompPos(sc);
      flatComponents.push(cloneWithPosition(sc, sc.id, sp.x + offsetX, sp.y + offsetY));
    }

    for (const sw of subResult.wires) {
      flatWires.push({
        ...sw,
        bendPoints: [],
      });
    }

    const internalPrefix = `${instanceScopedId}__`;
    const resolveNeighborEndpoints = (
      neighbors: Array<{ compId: string; pinName: string }>
    ): Array<{ compId: string; pinName: string }> => {
      const resolved: Array<{ compId: string; pinName: string }> = [];
      for (const n of neighbors) {
        const scopedCompId = `${internalPrefix}${n.compId}`;
        const nestedAliases = lookupPortAliases(portAliasMap, scopedCompId, n.pinName);
        if (nestedAliases.length > 0) {
          resolved.push(...nestedAliases);
        } else {
          resolved.push({ compId: scopedCompId, pinName: n.pinName });
        }
      }
      return resolved;
    };

    for (const [pName, neighbors] of internalPortNeighbors.entries()) {
      portAliasMap.set(`${instanceScopedId}::${pName}`, resolveNeighborEndpoints(neighbors));
    }

    for (const [pA, pB] of portToPortLinks) {
      const listA = portAliasMap.get(`${instanceScopedId}::${pA}`) || [];
      const listB = portAliasMap.get(`${instanceScopedId}::${pB}`) || [];
      if (listA.length > 0 && listB.length > 0) {
        flatWires.push({
          id: `${internalPrefix}feed_${pA}_${pB}`,
          from: listA[0].compId,
          fromPin: listA[0].pinName,
          to: listB[0].compId,
          toPin: listB[0].pinName,
          color: '#34D399',
          bendPoints: [],
        });
      }
    }
  }

  // Rewire root wires to expanded internal endpoints.
  for (const w of rootWires || []) {
    if (!w) continue;
    const fromExpanded = preparedByCompId.has(w.from);
    const toExpanded = preparedByCompId.has(w.to);

    if (!fromExpanded && !toExpanded) {
      flatWires.push({
        ...w,
        id: scopedId(w.id),
        from: scopedId(w.from),
        to: scopedId(w.to),
        bendPoints: [],
      });
      continue;
    }

    const fromTargets = fromExpanded
      ? lookupPortAliases(portAliasMap, scopedId(w.from), w.fromPin)
      : [{ compId: scopedId(w.from), pinName: w.fromPin }];
    const toTargets = toExpanded
      ? lookupPortAliases(portAliasMap, scopedId(w.to), w.toPin)
      : [{ compId: scopedId(w.to), pinName: w.toPin }];

    if (fromTargets.length === 0 || toTargets.length === 0) continue;

    let subIdx = 0;
    for (const ft of fromTargets) {
      for (const tt of toTargets) {
        if (ft.compId === tt.compId && ft.pinName === tt.pinName) continue;
        flatWires.push({
          ...w,
          id: `${scopedId(w.id)}__xr_${subIdx++}`,
          from: ft.compId,
          fromPin: ft.pinName,
          to: tt.compId,
          toPin: tt.pinName,
          bendPoints: [],
        });
      }
    }
  }

  return {
    components: flatComponents,
    wires: flatWires,
    hierarchyMap,
    parentLabelById,
    expandedParentIds,
    portAliasMap,
    maxDepthReached,
  };
}
