import {
  CustomIcDefinition,
  MAX_SUBCIRCUIT_DEPTH,
  isCustomIcComponent,
  isPortComponent,
  validateCustomIcPorts,
} from './customIcSchema';

export interface FlattenedCircuitResult {
  components: any[];
  wires: any[];
  errors: string[];
  maxDepthReached: number;
  /** Maps `${instanceId}__${internalCompId}` -> owning custom_ic path */
  hierarchyMap: Map<string, string[]>;
  /** Tracks which custom IC IDs were flattened */
  expandedIcIds: string[];
  /** Internal map of `${scopedIcInstanceId}::${PORT_UPPER}` -> resolved primitive endpoints */
  portAliasMap: Map<string, Array<{ compId: string; pinName: string }>>;
}

export type ResolveCustomIcFn = (
  definitionId: string,
  component: any
) => CustomIcDefinition | null | undefined;

/**
 * Resolves a CustomIcDefinition from a component's pinned snapshot first,
 * falling back to an external registry/service resolver.
 */
export function resolveCustomIcSnapshot(
  comp: any,
  fallbackResolve?: ResolveCustomIcFn
): CustomIcDefinition | null {
  const snap = comp?.metadata?.customIcSnapshot;
  if (snap && Array.isArray(snap.ports) && snap.internal && Array.isArray(snap.internal.components)) {
    return snap as CustomIcDefinition;
  }
  if (fallbackResolve) {
    const resolvedId =
      comp?.metadata?.customIcRef?.icId ||
      comp?.metadata?.customIcId ||
      comp?.definitionId ||
      '';
    const resolved = fallbackResolve(resolvedId, comp);
    if (resolved) return resolved;
  }
  return null;
}

/**
 * Recursively flattens all `custom_ic` components into primitive components and wires.
 * Enforces:
 *   - Strict cycle detection (A -> A, A -> B -> A, etc.)
 *   - Maximum nesting depth of 5 (`MAX_SUBCIRCUIT_DEPTH`)
 *   - Pinned snapshot isolation so author edits never break existing user schematics
 */
export function flattenSubcircuits(
  rootComponents: readonly any[],
  rootWires: readonly any[],
  resolveDef?: ResolveCustomIcFn,
  options: {
    prefix?: string;
    depth?: number;
    visitingStack?: string[];
    parentPath?: string[];
    maxDepth?: number;
  } = {}
): FlattenedCircuitResult {
  const prefix = options.prefix || '';
  const depth = options.depth ?? 0;
  const maxDepth = options.maxDepth ?? MAX_SUBCIRCUIT_DEPTH;
  const visitingStack = options.visitingStack ? [...options.visitingStack] : [];
  const parentPath = options.parentPath ? [...options.parentPath] : [];

  const flatComponents: any[] = [];
  const flatWires: any[] = [];
  const errors: string[] = [];
  const hierarchyMap = new Map<string, string[]>();
  const expandedIcIds: string[] = [];
  let maxDepthReached = depth;

  // Map: `${icInstanceId}::${PORT_NAME_UPPER}` -> array of internal target endpoints ({ compId, pinName })
  const portAliasMap = new Map<string, Array<{ compId: string; pinName: string }>>();
  const expandedIcInstanceIds = new Set<string>();

  const scopedId = (id: string) => (prefix ? `${prefix}${id}` : id);

  for (const comp of rootComponents || []) {
    if (!comp || !comp.id) continue;

    if (!isCustomIcComponent(comp)) {
      const clonedId = scopedId(comp.id);
      const clonedComp = {
        ...comp,
        id: clonedId,
        properties: comp.properties ? { ...comp.properties } : {},
        metadata: comp.metadata ? { ...comp.metadata } : {},
        pins: Array.isArray(comp.pins)
          ? comp.pins.map((p: any) => ({ ...p, parentComponentId: clonedId }))
          : [],
      };
      flatComponents.push(clonedComp);
      if (parentPath.length > 0) {
        hierarchyMap.set(clonedId, [...parentPath]);
      }
      continue;
    }

    const icDef = resolveCustomIcSnapshot(comp, resolveDef);
    if (!icDef) {
      errors.push(`Custom IC "${comp.name || comp.id}" (${comp.definitionId}) is missing its subcircuit definition.`);
      continue;
    }

    const nextDepth = depth + 1;
    if (nextDepth > maxDepth) {
      errors.push(
        `Maximum subcircuit nesting depth (${maxDepth}) exceeded while expanding "${icDef.displayName}" (${icDef.id}).`
      );
      continue;
    }

    if (visitingStack.includes(icDef.id)) {
      const cycleChain = [...visitingStack, icDef.id].join(' -> ');
      errors.push(`Circular subcircuit reference detected: ${cycleChain}`);
      continue;
    }

    const portValidation = validateCustomIcPorts(icDef.ports);
    if (!portValidation.valid) {
      errors.push(
        `Invalid ports on custom IC "${icDef.displayName}": ${portValidation.errors.join(' ')}`
      );
      continue;
    }

    const instanceScopedId = scopedId(comp.id);
    expandedIcInstanceIds.add(comp.id);
    expandedIcIds.push(icDef.id);

    const internalPrefix = `${instanceScopedId}__`;
    const internalRawComps = Array.isArray(icDef.internal?.components) ? icDef.internal.components : [];
    const internalRawWires = Array.isArray(icDef.internal?.wires) ? icDef.internal.wires : [];

    // Locate internal Port primitives and map each port name -> internal wire neighbors
    const internalPortById = new Map<string, string>(); // raw port comp id -> UPPER port name
    const internalPortNeighbors = new Map<string, Array<{ compId: string; pinName: string }>>();

    for (const ic of internalRawComps) {
      if (isPortComponent(ic)) {
        const pName = String(ic.properties?.name || ic.name || '').trim().toUpperCase();
        if (pName) {
          internalPortById.set(ic.id, pName);
          if (!internalPortNeighbors.has(pName)) internalPortNeighbors.set(pName, []);
        }
      }
    }

    // Build adjacency inside subcircuit (non-port <-> port links AND port <-> port passthroughs)
    const internalNonPortComps = internalRawComps.filter((c) => !isPortComponent(c));
    const internalNonPortWires: any[] = [];
    const portToPortLinks: Array<[string, string]> = [];

    for (const w of internalRawWires) {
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

    // Recursively flatten any nested custom ICs inside this subcircuit
    const subResult = flattenSubcircuits(internalNonPortComps, internalNonPortWires, resolveDef, {
      prefix: internalPrefix,
      depth: nextDepth,
      visitingStack: [...visitingStack, icDef.id],
      parentPath: [...parentPath, instanceScopedId],
      maxDepth,
    });

    maxDepthReached = Math.max(maxDepthReached, subResult.maxDepthReached);
    errors.push(...subResult.errors);
    expandedIcIds.push(...subResult.expandedIcIds);
    subResult.hierarchyMap.forEach((v, k) => hierarchyMap.set(k, v));
    subResult.portAliasMap.forEach((v, k) => portAliasMap.set(k, v));

    flatComponents.push(...subResult.components);
    flatWires.push(...subResult.wires);

    // Resolve port aliases through nested ICs (if a port connected directly to a nested custom_ic pin)
    const resolveNeighborEndpoints = (
      neighbors: Array<{ compId: string; pinName: string }>
    ): Array<{ compId: string; pinName: string }> => {
      const resolved: Array<{ compId: string; pinName: string }> = [];
      for (const n of neighbors) {
        const scopedCompId = `${internalPrefix}${n.compId}`;
        const nestedKey = `${scopedCompId}::${String(n.pinName || '').trim().toUpperCase()}`;
        const nestedAliases = portAliasMap.get(nestedKey);
        if (nestedAliases && nestedAliases.length > 0) {
          resolved.push(...nestedAliases);
        } else {
          resolved.push({ compId: scopedCompId, pinName: n.pinName });
        }
      }
      return resolved;
    };

    for (const [pName, neighbors] of internalPortNeighbors.entries()) {
      const targets = resolveNeighborEndpoints(neighbors);
      portAliasMap.set(`${instanceScopedId}::${pName}`, targets);
    }

    // Connect port-to-port direct internal feedthroughs by creating a zero-length alias between their endpoints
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

  // Rewire root wires: any endpoint hitting an expanded custom_ic pin connects to its internal port target(s)
  for (const w of rootWires || []) {
    if (!w) continue;
    const fromExpanded = expandedIcInstanceIds.has(w.from);
    const toExpanded = expandedIcInstanceIds.has(w.to);

    if (!fromExpanded && !toExpanded) {
      flatWires.push({
        ...w,
        id: scopedId(w.id),
        from: scopedId(w.from),
        to: scopedId(w.to),
      });
      continue;
    }

    const fromTargets = fromExpanded
      ? portAliasMap.get(`${scopedId(w.from)}::${String(w.fromPin || '').trim().toUpperCase()}`) || []
      : [{ compId: scopedId(w.from), pinName: w.fromPin }];

    const toTargets = toExpanded
      ? portAliasMap.get(`${scopedId(w.to)}::${String(w.toPin || '').trim().toUpperCase()}`) || []
      : [{ compId: scopedId(w.to), pinName: w.toPin }];

    if (fromTargets.length === 0 || toTargets.length === 0) {
      // Unconnected internal port — skip cleanly without throwing
      continue;
    }

    let subIdx = 0;
    for (const ft of fromTargets) {
      for (const tt of toTargets) {
        if (ft.compId === tt.compId && ft.pinName === tt.pinName) continue;
        flatWires.push({
          ...w,
          id: `${scopedId(w.id)}__ic_${subIdx++}`,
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
    errors,
    maxDepthReached,
    hierarchyMap,
    expandedIcIds,
    portAliasMap,
  };
}

/**
 * Validates and dry-runs flattening of a custom IC definition before marking `verified: true`.
 */
export function verifyCustomIcSubcircuit(
  icDef: CustomIcDefinition,
  resolveDef?: ResolveCustomIcFn
): { verified: boolean; errors: string[]; flatComponentCount: number; flatWireCount: number } {
  const portCheck = validateCustomIcPorts(icDef.ports);
  if (!portCheck.valid) {
    return {
      verified: false,
      errors: portCheck.errors,
      flatComponentCount: 0,
      flatWireCount: 0,
    };
  }

  const nonPortInternal = (icDef.internal?.components || []).filter((c) => !isPortComponent(c));
  if (nonPortInternal.length === 0) {
    return {
      verified: false,
      errors: ['Subcircuit must contain at least 1 internal component besides Ports.'],
      flatComponentCount: 0,
      flatWireCount: 0,
    };
  }

  const syntheticWrapper = {
    id: '__verify_ic__',
    definitionId: icDef.id,
    name: icDef.displayName,
    type: 'custom_ic',
    metadata: { customIcSnapshot: icDef },
    pins: icDef.ports.map((p) => ({ id: p.name, name: p.name })),
  };

  const result = flattenSubcircuits([syntheticWrapper], [], resolveDef, {
    maxDepth: MAX_SUBCIRCUIT_DEPTH,
  });

  return {
    verified: result.errors.length === 0,
    errors: result.errors,
    flatComponentCount: result.components.length,
    flatWireCount: result.wires.length,
  };
}
