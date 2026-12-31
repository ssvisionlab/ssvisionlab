import { CustomIcDefinition, isPortComponent } from './customIcSchema';
import { normalizeInternalCircuit } from './customIcService';

export interface ExpandedIcEntry {
  icDef: CustomIcDefinition;
  label: string;
}

export interface ExpandedGroupBox {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
  canCollapse: boolean;
}

export interface ExpandedCircuitResult {
  components: any[];
  wires: any[];
  groupBoxes: ExpandedGroupBox[];
}

function normalizePortKey(name: unknown): string {
  return String(name || '')
    .trim()
    .toUpperCase();
}

function getPortComponentName(comp: any, fallbackIndex: number): string {
  return normalizePortKey(
    comp?.properties?.name ||
      comp?.properties?.label ||
      (comp?.name && String(comp.name).toLowerCase() !== 'port' ? comp.name : '') ||
      `P${fallbackIndex + 1}`
  );
}

/**
 * Recursively expands any component whose ID exists in `expandedMap` IN-PLACE,
 * keeping all sibling components and outer wires visible and wrapped in non-overlapping
 * dashed hierarchy group boxes.
 */
export function expandXRayCircuitInPlace(
  rootComps: readonly any[],
  rootWires: readonly any[],
  expandedMap: ReadonlyMap<string, ExpandedIcEntry>
): ExpandedCircuitResult {
  if (expandedMap.size === 0) {
    return {
      components: [...rootComps],
      wires: [...rootWires],
      groupBoxes: [],
    };
  }

  // Recursive helper that returns expanded comps/wires/boxes and a port-alias map
  // for the current level.
  function expandLevel(
    comps: readonly any[],
    wires: readonly any[],
    prefix: string,
    depth: number
  ): {
    components: any[];
    wires: any[];
    groupBoxes: ExpandedGroupBox[];
    resolveEndpoint: (compId: string, pinName: string) => Array<{ compId: string; pinName: string }>;
  } {
    const outComps: any[] = [];
    const outWires: any[] = [];
    const outBoxes: ExpandedGroupBox[] = [];
    // Map local compId -> (PORT_KEY -> inner target endpoints[])
    const expandedAliases = new Map<string, Map<string, Array<{ compId: string; pinName: string }>>>();

    const snap20 = (n: number) => Math.round(n / 20) * 20;

    // Pass 1: expand each component and compute its local bounding box
    interface PlacedItem {
      localId: string;
      cx: number;
      cy: number;
      origHalfW: number;
      origHalfH: number;
      halfW: number;
      halfH: number;
      isExpanded: boolean;
      comps: any[];
      wires: any[];
      boxes: ExpandedGroupBox[];
      label: string;
    }

    const placed: PlacedItem[] = [];

    for (const c of comps) {
      const localId = String(c.id || '');
      const fullId = prefix ? `${prefix}${localId}` : localId;
      const cx = Number(c.transform?.position?.x ?? 0);
      const cy = Number(c.transform?.position?.y ?? 0);
      const entry = expandedMap.get(fullId);

      if (!entry || depth >= 5) {
        const cloned = {
          ...c,
          id: fullId,
          transform: {
            ...(c.transform || {}),
            position: { x: cx, y: cy },
          },
        };
        placed.push({
          localId,
          cx,
          cy,
          origHalfW: 60,
          origHalfH: 40,
          halfW: 60,
          halfH: 40,
          isExpanded: false,
          comps: [cloned],
          wires: [],
          boxes: [],
          label: '',
        });
        continue;
      }

      const norm = normalizeInternalCircuit(entry.icDef.internal);
      const innerPorts = norm.components.filter((ic) => isPortComponent(ic));
      const innerPortIds = new Map<string, string>();
      innerPorts.forEach((p, idx) => {
        innerPortIds.set(String(p.id), getPortComponentName(p, idx));
      });
      const innerBodies = norm.components.filter((ic) => !isPortComponent(ic));

      if (innerBodies.length === 0) {
        const cloned = {
          ...c,
          id: fullId,
          transform: {
            ...(c.transform || {}),
            position: { x: cx, y: cy },
          },
        };
        placed.push({
          localId,
          cx,
          cy,
          origHalfW: 60,
          origHalfH: 40,
          halfW: 60,
          halfH: 40,
          isExpanded: false,
          comps: [cloned],
          wires: [],
          boxes: [],
          label: '',
        });
        continue;
      }

      // Recursively expand nested sub-ICs inside this block first!
      const subPrefix = `${fullId}__`;
      const subExpanded = expandLevel(innerBodies, norm.wires, subPrefix, depth + 1);

      // Build port -> inner endpoint aliases from inner wires that touch inner port stubs
      const aliasMap = new Map<string, Array<{ compId: string; pinName: string }>>();
      const addAlias = (portKey: string, ep: { compId: string; pinName: string }) => {
        if (!portKey) return;
        const arr = aliasMap.get(portKey) || [];
        if (!arr.some((x) => x.compId === ep.compId && x.pinName === ep.pinName)) {
          arr.push(ep);
          aliasMap.set(portKey, arr);
        }
      };

      const keptInnerWires: any[] = [];
      for (const w of norm.wires) {
        const fromPort = innerPortIds.get(String(w.from));
        const toPort = innerPortIds.get(String(w.to));
        if (fromPort && toPort) continue;
        if (fromPort) {
          for (const ep of subExpanded.resolveEndpoint(String(w.to), String(w.toPin || '1'))) {
            addAlias(fromPort, ep);
          }
          continue;
        }
        if (toPort) {
          for (const ep of subExpanded.resolveEndpoint(String(w.from), String(w.fromPin || '1'))) {
            addAlias(toPort, ep);
          }
          continue;
        }
        keptInnerWires.push(w);
      }

      // Also carry forward already-rewired internal wires (exclude any referencing removed port stubs)
      const filteredSubWires = subExpanded.wires.filter((w) => {
        const rawFrom = String(w.from || '').startsWith(subPrefix)
          ? String(w.from).slice(subPrefix.length)
          : String(w.from || '');
        const rawTo = String(w.to || '').startsWith(subPrefix)
          ? String(w.to).slice(subPrefix.length)
          : String(w.to || '');
        return !innerPortIds.has(rawFrom) && !innerPortIds.has(rawTo);
      });

      expandedAliases.set(localId, aliasMap);

      // Compute tight bounding box of the inner components (and nested boxes)
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const ic of subExpanded.components) {
        const ix = Number(ic.transform?.position?.x ?? 0);
        const iy = Number(ic.transform?.position?.y ?? 0);
        minX = Math.min(minX, ix - 60);
        minY = Math.min(minY, iy - 40);
        maxX = Math.max(maxX, ix + 60);
        maxY = Math.max(maxY, iy + 40);
      }
      for (const b of subExpanded.groupBoxes) {
        minX = Math.min(minX, b.x);
        minY = Math.min(minY, b.y);
        maxX = Math.max(maxX, b.x + b.width);
        maxY = Math.max(maxY, b.y + b.height);
      }
      if (!Number.isFinite(minX)) {
        minX = -60;
        maxX = 60;
        minY = -40;
        maxY = 40;
      }

      const padX = 24;
      const padTop = 34;
      const padBottom = 20;
      const boxW = snap20(maxX - minX + padX * 2);
      const boxH = snap20(maxY - minY + padTop + padBottom);
      const innerCenterX = (minX + maxX) / 2;
      const innerCenterY = (minY + maxY) / 2;
      const shiftX = snap20(cx - innerCenterX);
      const shiftY = snap20(cy - innerCenterY);

      const shiftedComps = subExpanded.components.map((ic) => ({
        ...ic,
        transform: {
          ...(ic.transform || {}),
          position: {
            x: Number(ic.transform?.position?.x ?? 0) + shiftX,
            y: Number(ic.transform?.position?.y ?? 0) + shiftY,
          },
        },
      }));
      const shiftedWires = filteredSubWires.map((w) => ({
        ...w,
        bendPoints: Array.isArray(w.bendPoints)
          ? w.bendPoints.map((bp: any) => ({
              x: Number(bp.x ?? 0) + shiftX,
              y: Number(bp.y ?? 0) + shiftY,
            }))
          : [],
      }));
      const shiftedBoxes = subExpanded.groupBoxes.map((b) => ({
        ...b,
        x: b.x + shiftX,
        y: b.y + shiftY,
      }));
      shiftedBoxes.unshift({
        id: fullId,
        label: entry.label,
        x: snap20(cx - boxW / 2),
        y: snap20(cy - boxH / 2),
        width: boxW,
        height: boxH,
        depth,
        canCollapse: depth === 0 || expandedMap.has(fullId),
      });

      // Keep track of non-port wires we need for alias resolution only
      void keptInnerWires;

      placed.push({
        localId,
        cx,
        cy,
        origHalfW: 60,
        origHalfH: 40,
        halfW: boxW / 2,
        halfH: boxH / 2,
        isExpanded: true,
        comps: shiftedComps,
        wires: shiftedWires,
        boxes: shiftedBoxes,
        label: entry.label,
      });
    }

    // Pass 2: Gently separate overlapping items horizontally/vertically (sorted left-to-right)
    const sorted = [...placed].sort((a, b) => a.cx - b.cx || a.cy - b.cy);
    const gap = 40;
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i];
      for (let j = i + 1; j < sorted.length; j++) {
        const b = sorted[j];
        const overlapX = a.cx + a.halfW + gap - (b.cx - b.halfW);
        const overlapY = Math.min(a.cy + a.halfH, b.cy + b.halfH) - Math.max(a.cy - a.halfH, b.cy - b.halfH);
        if (overlapX > 0 && overlapY > -20) {
          const pushX = snap20(overlapX);
          b.cx += pushX;
          for (const ic of b.comps) {
            ic.transform = {
              ...(ic.transform || {}),
              position: {
                x: Number(ic.transform?.position?.x ?? 0) + pushX,
                y: Number(ic.transform?.position?.y ?? 0),
              },
            };
          }
          for (const w of b.wires) {
            if (Array.isArray(w.bendPoints)) {
              w.bendPoints = w.bendPoints.map((bp: any) => ({
                x: Number(bp.x ?? 0) + pushX,
                y: Number(bp.y ?? 0),
              }));
            }
          }
          for (const box of b.boxes) {
            box.x += pushX;
          }
        }
      }
    }

    for (const item of placed) {
      outComps.push(...item.comps);
      outWires.push(...item.wires);
      outBoxes.push(...item.boxes);
    }

    const resolveEndpoint = (compId: string, pinName: string): Array<{ compId: string; pinName: string }> => {
      const aliasMap = expandedAliases.get(compId);
      if (aliasMap) {
        const pk = normalizePortKey(pinName);
        const targets = aliasMap.get(pk);
        if (targets && targets.length > 0) return targets;
      }
      return [{ compId: prefix ? `${prefix}${compId}` : compId, pinName }];
    };

    // Re-wire outer wires at this level through any expanded port aliases
    let wireCounter = 0;
    for (const w of wires) {
      const fromEps = resolveEndpoint(String(w.from || ''), String(w.fromPin || '1'));
      const toEps = resolveEndpoint(String(w.to || ''), String(w.toPin || '1'));
      const touchesExpanded = expandedAliases.has(String(w.from || '')) || expandedAliases.has(String(w.to || ''));
      for (const fep of fromEps) {
        for (const tep of toEps) {
          wireCounter++;
          outWires.push({
            ...w,
            id: `${prefix}${w.id || 'w'}_${wireCounter}`,
            from: fep.compId,
            fromPin: fep.pinName,
            to: tep.compId,
            toPin: tep.pinName,
            startComponentId: fep.compId,
            startPin: fep.pinName,
            endComponentId: tep.compId,
            endPin: tep.pinName,
            // Clear stale bendPoints if this wire was re-routed into an expanded box
            bendPoints: touchesExpanded ? [] : w.bendPoints,
          });
        }
      }
    }

    return { components: outComps, wires: outWires, groupBoxes: outBoxes, resolveEndpoint };
  }

  const final = expandLevel(rootComps, rootWires, '', 0);
  return {
    components: final.components,
    wires: final.wires,
    groupBoxes: final.groupBoxes,
  };
}
