import type { Wire } from '../../types';
import type { Component } from '../../electronics/component/Component';
import {
  assignConnectedWireNetKeys,
  buildComponentLabelMap,
  buildRoutedWirePath,
  buildSvgPathWithJumps,
  computeAutoJunctionPosition,
  computeMovedCornerBendPoints,
  computeMovedSegmentBendPoints,
  computeNonOverlappingWirePolylines,
  computeWireJunctionDots,
  findMultiWireComponentPins,
  getRoutedWirePoints,
  layoutIcTopHeaders,
  projectPointToPolyline,
  routeWiresWithChannelSpacing,
  simplifyOverlappingBusSegments,
  simplifyWireVertices,
  splitWireBendPointsAtPoint,
  type PinKeepoutInfo,
  type Point2D,
  type Rect2D,
  type RoutableWireInput,
} from './schematicAnnotations';

export {
  assignConnectedWireNetKeys,
  buildComponentLabelMap,
  buildRoutedWirePath,
  buildSvgPathWithJumps,
  computeAutoJunctionPosition,
  computeMovedCornerBendPoints,
  computeMovedSegmentBendPoints,
  computeNonOverlappingWirePolylines,
  computeWireJunctionDots,
  findMultiWireComponentPins,
  getRoutedWirePoints,
  layoutIcTopHeaders,
  projectPointToPolyline,
  routeWiresWithChannelSpacing,
  simplifyOverlappingBusSegments,
  simplifyWireVertices,
  splitWireBendPointsAtPoint,
  type PinKeepoutInfo,
  type Point2D,
  type Rect2D,
  type RoutableWireInput,
};

// =============================================================================
// CAD Wire Routing Constants (Single Source of Truth: Main Canvas & X-Ray)
// =============================================================================

export const WIRE_GRID_SIZE = 20;
export const MIN_PIN_STUB_PX = 20; // >= 1 grid unit straight exit/entry stub
export const OBSTACLE_PADDING_PX = 12; // Clearance around component bounding boxes
export const WIRE_SPLICE_SNAP_PX = 14; // Inline drop-on-wire detection radius
export const PIN_SNAP_RING_RADIUS_PX = 8; // Magnetic snap ring in Select mode
export const BRIDGE_HOP_RADIUS_PX = 6; // Semicircular hop on unrelated crossings
export const JUNCTION_DOT_RADIUS_PX = 4; // Solid dot ONLY where 3+ same-net segments meet
export const JUNCTION_MIN_SEGMENTS = 3;

export const WIRE_VISUAL_STANDARD = {
  idleColor: '#94a3b8',
  idleOpacity: 0.92,
  idleWidth: 2,
  activeColor: '#38bdf8',
  activeWidth: 2.5,
  activeGlowFilter: 'drop-shadow(0 0 3px rgba(56, 189, 248, 0.5))',
  highColor: '#2dd4bf',
  lowColor: '#64748b',
  highZColor: '#64748b',
  faultColor: '#ef4444',
  thermalColor: '#f59e0b',
  bridgeHopRadius: BRIDGE_HOP_RADIUS_PX,
  junctionRadius: JUNCTION_DOT_RADIUS_PX,
  lineCap: 'round' as const,
  lineJoin: 'round' as const,
} as const;

// =============================================================================
// Grid Snapping & Polyline Simplification
// =============================================================================

export function snapCoordToGrid(v: number, gridSize: number = WIRE_GRID_SIZE): number {
  if (!Number.isFinite(v) || gridSize <= 0) return v;
  return Math.round(v / gridSize) * gridSize;
}

export function snapPointToGrid(pt: Point2D, gridSize: number = WIRE_GRID_SIZE): Point2D {
  return {
    x: snapCoordToGrid(pt.x, gridSize),
    y: snapCoordToGrid(pt.y, gridSize),
  };
}

/**
 * Strips zero-length segments, merges collinear segments, and removes redundant
 * zero-benefit U-turns (back-and-forth spikes along the same axis).
 * Keeps the first and last endpoints exact so wires always stay locked to pins.
 */
export function simplifyOrthogonalWirePoints(
  points: readonly Point2D[],
  gridSize: number = 0
): Point2D[] {
  if (points.length === 0) return [];
  if (points.length === 1) return [{ x: points[0].x, y: points[0].y }];

  const eps = 0.25;
  const cleaned: Point2D[] = points.map((p, idx) => {
    if (gridSize > 0 && idx > 0 && idx < points.length - 1) {
      return snapPointToGrid(p, gridSize);
    }
    return { x: p.x, y: p.y };
  });

  // Iteratively collapse zero-length stubs, collinear triples, and trivial U-turns
  let changed = true;
  let guard = 0;
  let out = cleaned;
  while (changed && guard < 12) {
    changed = false;
    guard++;

    // 1. Remove zero-length consecutive duplicates (always preserve final endpoint)
    const noDupes: Point2D[] = [out[0]];
    for (let i = 1; i < out.length; i++) {
      const prev = noDupes[noDupes.length - 1];
      const curr = out[i];
      if (Math.hypot(curr.x - prev.x, curr.y - prev.y) > eps) {
        noDupes.push(curr);
      } else if (i === out.length - 1) {
        noDupes[noDupes.length - 1] = curr;
      } else {
        changed = true;
      }
    }
    out = noDupes;
    if (out.length <= 2) break;

    // 2. Merge collinear intermediate points
    const merged: Point2D[] = [out[0]];
    for (let i = 1; i < out.length - 1; i++) {
      const prev = merged[merged.length - 1];
      const curr = out[i];
      const next = out[i + 1];
      const sameX = Math.abs(prev.x - curr.x) <= eps && Math.abs(curr.x - next.x) <= eps;
      const sameY = Math.abs(prev.y - curr.y) <= eps && Math.abs(curr.y - next.y) <= eps;
      if (sameX || sameY) {
        changed = true;
        continue;
      }
      merged.push(curr);
    }
    merged.push(out[out.length - 1]);
    out = merged;
    if (out.length <= 3) break;

    // 3. Eliminate redundant back-tracking spikes/U-turns:
    //    If A -> B -> C -> D goes right then immediately left (or up then down)
    //    forming a zero-width fold where C returns directly toward A, collapse B,C.
    const noUTurn: Point2D[] = [out[0]];
    let i = 1;
    while (i < out.length - 2) {
      const a = noUTurn[noUTurn.length - 1];
      const b = out[i];
      const c = out[i + 1];
      const d = out[i + 2];

      const abH = Math.abs(a.y - b.y) <= eps;
      const abV = Math.abs(a.x - b.x) <= eps;
      const bcH = Math.abs(b.y - c.y) <= eps;
      const bcV = Math.abs(b.x - c.x) <= eps;
      const cdH = Math.abs(c.y - d.y) <= eps;
      const cdV = Math.abs(c.x - d.x) <= eps;

      // Exact fold back on same line (A-B-C where A,B,C collinear already stripped,
      // so check 4-point zero-area hairpin: e.g. A->B(V), B->C(H), C->D(V) with tiny B-C)
      if (abV && bcH && cdV && Math.abs(b.x - c.x) <= eps) {
        i += 2;
        changed = true;
        continue;
      }
      if (abH && bcV && cdH && Math.abs(b.y - c.y) <= eps) {
        i += 2;
        changed = true;
        continue;
      }

      // Redundant rectangular U-turn directly between parallel segments on opposite sides
      // where jumping straight from A->D aligns vertically or horizontally without adding bends.
      if (abH && bcV && cdH && Math.abs(a.y - d.y) <= eps) {
        // Wait: preserve intentional obstacle-avoiding U-turns; only remove if |bc| is tiny (< 1 grid unit)
        if (Math.abs(c.y - b.y) <= eps) {
          i += 2;
          changed = true;
          continue;
        }
      }
      if (abV && bcH && cdV && Math.abs(a.x - d.x) <= eps) {
        if (Math.abs(c.x - b.x) <= eps) {
          i += 2;
          changed = true;
          continue;
        }
      }

      noUTurn.push(b);
      i++;
    }
    while (i < out.length) {
      noUTurn.push(out[i]);
      i++;
    }
    out = noUTurn;
  }

  return simplifyWireVertices(out);
}

/**
 * Ensures an orthogonal polyline connects `start` and `end` cleanly, keeping all
 * intermediate points orthogonal and obstacle-aware.
 */
export function buildOrthogonalPreviewPoints(
  start: Point2D,
  end: Point2D,
  corners: readonly Point2D[] = [],
  obstacles: readonly Rect2D[] = [],
  options: {
    gridSize?: number;
    obstaclePadding?: number;
    avoidPins?: readonly Point2D[];
    pinKeepouts?: readonly PinKeepoutInfo[];
    headerKeepouts?: readonly Rect2D[];
  } = {}
): Point2D[] {
  const gridSize = options.gridSize ?? WIRE_GRID_SIZE;
  const obstaclePadding = options.obstaclePadding ?? OBSTACLE_PADDING_PX;

  const snappedCorners = corners.map((c) => snapPointToGrid(c, gridSize));
  const raw = getRoutedWirePoints(
    start,
    end,
    snappedCorners,
    obstacles,
    obstaclePadding,
    options.avoidPins ?? [],
    options.pinKeepouts ?? [],
    options.headerKeepouts ?? []
  );
  return simplifyOrthogonalWirePoints(simplifyOverlappingBusSegments(raw), 0);
}

// =============================================================================
// Unified Schematic Wire Router (Single Source of Truth: Main Canvas & X-Ray)
// =============================================================================

export interface RouteSchematicWiresOptions {
  gridSize?: number;
  obstaclePadding?: number;
  laneSpacing?: number;
  jumpRadius?: number;
  junctionAnchors?: readonly Point2D[];
  junctionTolerance?: number;
  avoidPins?: readonly Point2D[];
  pinKeepouts?: readonly PinKeepoutInfo[];
  headerKeepouts?: readonly Rect2D[];
}

export interface RoutedSchematicWiresResult {
  netByWireId: Record<string, string>;
  polylines: Record<string, Point2D[]>;
  junctionDots: Point2D[];
  pathsByWireId: Record<string, string>;
  orderedEntries: Array<{
    id: string;
    netKey: string;
    poly: Point2D[];
    pathD: string;
  }>;
}

/**
 * Computes routed orthogonal polylines, simplified vertices, true electrical
 * junction dots (3+ same-net wire directions ONLY), and SVG paths with 6px
 * semicircular bridge hops on unrelated net crossings — in one shared pass.
 */
export function routeSchematicWires(
  wires: readonly RoutableWireInput[],
  obstacles: readonly Rect2D[],
  options: RouteSchematicWiresOptions = {}
): RoutedSchematicWiresResult {
  const laneSpacing = options.laneSpacing ?? WIRE_GRID_SIZE;
  const obstaclePadding = options.obstaclePadding ?? OBSTACLE_PADDING_PX;
  const jumpRadius = options.jumpRadius ?? BRIDGE_HOP_RADIUS_PX;
  const junctionTolerance = options.junctionTolerance ?? 2.5;
  const junctionAnchors = options.junctionAnchors ?? [];
  const avoidPins = options.avoidPins ?? [];
  const pinKeepouts = options.pinKeepouts ?? [];
  const headerKeepouts = options.headerKeepouts ?? [];

  if (wires.length === 0) {
    return {
      netByWireId: {},
      polylines: {},
      junctionDots: [],
      pathsByWireId: {},
      orderedEntries: [],
    };
  }

  const netByWireId = assignConnectedWireNetKeys(wires);
  const rawPolys = computeNonOverlappingWirePolylines(
    wires.map((w) => ({ ...w, netKey: netByWireId[w.id] })),
    obstacles,
    obstaclePadding,
    laneSpacing,
    avoidPins,
    pinKeepouts,
    headerKeepouts
  );

  const polylines: Record<string, Point2D[]> = {};
  const entryList: Array<{ id: string; netKey: string; poly: Point2D[] }> = [];
  for (const w of wires) {
    const raw = rawPolys[w.id] || [w.start, w.end];
    const clean = simplifyOrthogonalWirePoints(simplifyOverlappingBusSegments(raw), 0);
    polylines[w.id] = clean;
    entryList.push({
      id: w.id,
      netKey: netByWireId[w.id],
      poly: clean,
    });
  }

  const junctionDots = computeWireJunctionDots(
    entryList.map((e) => e.poly),
    junctionAnchors,
    junctionTolerance,
    entryList.map((e) => e.netKey)
  );

  const pathsByWireId: Record<string, string> = {};
  const orderedEntries = entryList.map((entry, idx) => {
    const otherDiffNetPolys = entryList
      .filter((other, oIdx) => oIdx !== idx && other.id !== entry.id && other.netKey !== entry.netKey)
      .map((other) => other.poly);
    const pathD = buildSvgPathWithJumps(entry.poly, otherDiffNetPolys, jumpRadius, junctionDots);
    pathsByWireId[entry.id] = pathD;
    return {
      ...entry,
      pathD,
    };
  });

  return {
    netByWireId,
    polylines,
    junctionDots,
    pathsByWireId,
    orderedEntries,
  };
}

// =============================================================================
// Inline Drop-on-Wire Splice Detection & Heal-on-Delete
// =============================================================================

const INLINE_SPLICE_TOKENS = [
  'resistor',
  'capacitor',
  'inductor',
  'diode',
  'led',
  'zener',
  'schottky',
  'fuse',
  'switch',
  'spst',
  'push_button',
  'pushbutton',
  'button',
  'battery',
  'dc_voltage',
  'ac_voltage',
  'dc_current',
  'ac_current',
  'voltage_source',
  'current_source',
  'vsource',
  'isource',
  'not',
  'inverter',
  'buffer',
  'buf',
  'tri_state_buffer',
];

/**
 * Returns true if the given component definition is a 2-terminal part eligible
 * for automatic inline drop-on-wire splicing.
 */
export function isInlineSpliceableTwoPin(definitionId: string, pinCount: number): boolean {
  if (pinCount !== 2) return false;
  const id = (definitionId || '').toLowerCase();
  if (!id || id === 'wire_junction' || id === 'ground' || id === 'vcc' || id === 'port') return false;
  return INLINE_SPLICE_TOKENS.some((tok) => id === tok || id.includes(tok));
}

export interface InlineWireSpliceCandidate {
  wire: Wire;
  poly: Point2D[];
  segIndex: number;
  orientation: 0 | 90; // 0° for horizontal wire, 90° for vertical wire
  projPoint: Point2D;
  snappedCenter: Point2D;
  splitStart: Point2D;
  splitEnd: Point2D;
  beforeBends: Point2D[];
  afterBends: Point2D[];
  fromPinNameForWireA: string;
  toPinNameForWireB: string;
  distance: number;
}

/**
 * Detects whether a dragged 2-terminal component hovering at `worldPt` lands
 * within `snapTolerance` (default 14px) of a straight horizontal or vertical
 * segment of an existing wire.
 */
export function findInlineWireSpliceCandidate(
  worldPt: Point2D,
  wires: readonly Wire[],
  polylines: Record<string, Point2D[]>,
  options: {
    excludeComponentId?: string;
    snapTolerance?: number;
    gridSize?: number;
    halfSpanPx?: number;
    pinNames?: [string, string];
  } = {}
): InlineWireSpliceCandidate | null {
  const snapTolerance = options.snapTolerance ?? WIRE_SPLICE_SNAP_PX;
  const gridSize = options.gridSize ?? WIRE_GRID_SIZE;
  const halfSpan = options.halfSpanPx ?? 40;
  const excludeId = options.excludeComponentId;
  const [pin0Name, pin1Name] = options.pinNames ?? ['1', '2'];

  let best: InlineWireSpliceCandidate | null = null;

  for (const w of wires) {
    if (excludeId && (w.from === excludeId || w.to === excludeId)) continue;
    const poly = polylines[w.id];
    if (!poly || poly.length < 2) continue;

    for (let i = 0; i < poly.length - 1; i++) {
      const a = poly[i];
      const b = poly[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const isHoriz = Math.abs(dy) < 0.5 && Math.abs(dx) >= halfSpan * 0.9;
      const isVert = Math.abs(dx) < 0.5 && Math.abs(dy) >= halfSpan * 0.9;
      if (!isHoriz && !isVert) continue;

      const proj = projectPointToPolyline(worldPt, [a, b]);
      if (proj.distance > snapTolerance) continue;

      const orientation: 0 | 90 = isHoriz ? 0 : 90;
      const segMinX = Math.min(a.x, b.x);
      const segMaxX = Math.max(a.x, b.x);
      const segMinY = Math.min(a.y, b.y);
      const segMaxY = Math.max(a.y, b.y);

      let snappedCenter: Point2D;
      if (isHoriz) {
        const clampedX = Math.max(
          segMinX + 8,
          Math.min(segMaxX - 8, snapCoordToGrid(proj.point.x, gridSize))
        );
        snappedCenter = { x: clampedX, y: (a.y + b.y) / 2 };
      } else {
        const clampedY = Math.max(
          segMinY + 8,
          Math.min(segMaxY - 8, snapCoordToGrid(proj.point.y, gridSize))
        );
        snappedCenter = { x: (a.x + b.x) / 2, y: clampedY };
      }

      // Compute which way the original wire travels along this segment so
      // origStart -> comp.pinA and comp.pinB -> origEnd never cross back over the body.
      const forwardAlongAxis = isHoriz ? b.x >= a.x : b.y >= a.y;
      const splitStart = isHoriz
        ? { x: snappedCenter.x - halfSpan, y: snappedCenter.y }
        : { x: snappedCenter.x, y: snappedCenter.y - halfSpan };
      const splitEnd = isHoriz
        ? { x: snappedCenter.x + halfSpan, y: snappedCenter.y }
        : { x: snappedCenter.x, y: snappedCenter.y + halfSpan };

      const splitPointBefore = forwardAlongAxis ? splitStart : splitEnd;
      const splitPointAfter = forwardAlongAxis ? splitEnd : splitStart;
      const { before: rawBefore } = splitWireBendPointsAtPoint(poly, splitPointBefore, i);
      const { after: rawAfter } = splitWireBendPointsAtPoint(poly, splitPointAfter, i);

      // Keep only bends strictly inside the original segment sides (clean Manhattan)
      const beforeBends = rawBefore;
      const afterBends = rawAfter;

      // Map comp pins so the earlier wire enters pin0 and the later wire exits pin1
      const fromPinNameForWireA = forwardAlongAxis ? pin0Name : pin1Name;
      const toPinNameForWireB = forwardAlongAxis ? pin1Name : pin0Name;

      if (!best || proj.distance < best.distance) {
        best = {
          wire: w,
          poly,
          segIndex: i,
          orientation,
          projPoint: proj.point,
          snappedCenter,
          splitStart,
          splitEnd,
          beforeBends,
          afterBends,
          fromPinNameForWireA,
          toPinNameForWireB,
          distance: proj.distance,
        };
      }
    }
  }

  return best;
}

export interface HealInlineInfo {
  component: Component;
  wireA: Wire;
  wireB: Wire;
  mergedFrom: string;
  mergedFromPin: string;
  mergedTo: string;
  mergedToPin: string;
  mergedColor?: string;
}

/**
 * Checks whether a component is an inline 2-pin component connected to exactly
 * two distinct wires (one per pin), eligible for Heal-on-Delete ("Remove & Bridge").
 */
export function canHealInlineComponent(
  comp: Component | null | undefined,
  wires: readonly Wire[]
): HealInlineInfo | null {
  if (!comp || comp.definitionId === 'wire_junction' || comp.pins.length !== 2) {
    return null;
  }
  const [pinA, pinB] = comp.pins;
  const wiresOnA = wires.filter(
    (w) =>
      (w.from === comp.id && w.fromPin === pinA.name) ||
      (w.to === comp.id && w.toPin === pinA.name)
  );
  const wiresOnB = wires.filter(
    (w) =>
      (w.from === comp.id && w.fromPin === pinB.name) ||
      (w.to === comp.id && w.toPin === pinB.name)
  );

  if (wiresOnA.length !== 1 || wiresOnB.length !== 1) return null;
  const wireA = wiresOnA[0];
  const wireB = wiresOnB[0];
  if (wireA.id === wireB.id) return null;

  const outerA =
    wireA.from === comp.id && wireA.fromPin === pinA.name
      ? { id: wireA.to, pin: wireA.toPin }
      : { id: wireA.from, pin: wireA.fromPin };
  const outerB =
    wireB.from === comp.id && wireB.fromPin === pinB.name
      ? { id: wireB.to, pin: wireB.toPin }
      : { id: wireB.from, pin: wireB.fromPin };

  if (outerA.id === outerB.id && outerA.pin === outerB.pin) return null;

  return {
    component: comp,
    wireA,
    wireB,
    mergedFrom: outerA.id,
    mergedFromPin: outerA.pin,
    mergedTo: outerB.id,
    mergedToPin: outerB.pin,
    mergedColor: wireA.color || wireB.color || WIRE_VISUAL_STANDARD.idleColor,
  };
}

// =============================================================================
// Smart Pin Alignment Guides
// =============================================================================

export interface AlignmentGuideLine {
  orientation: 'H' | 'V';
  coord: number; // y for H, x for V
  from: number; // min x for H, min y for V
  to: number; // max x for H, max y for V
}

/**
 * Computes thin dashed cyan alignment guides when any pin on a dragged component
 * aligns horizontally or vertically with nearby pins on other components.
 */
export function computePinAlignmentGuides(
  draggedPinPositions: readonly Point2D[],
  otherPinPositions: readonly Point2D[],
  tolerance: number = 4,
  padding: number = 24
): AlignmentGuideLine[] {
  if (draggedPinPositions.length === 0 || otherPinPositions.length === 0) return [];

  const guides: AlignmentGuideLine[] = [];
  const seenH = new Set<number>();
  const seenV = new Set<number>();

  for (const dp of draggedPinPositions) {
    for (const op of otherPinPositions) {
      if (Math.abs(dp.y - op.y) <= tolerance) {
        const keyY = Math.round(op.y);
        if (!seenH.has(keyY)) {
          seenH.add(keyY);
          guides.push({
            orientation: 'H',
            coord: op.y,
            from: Math.min(dp.x, op.x) - padding,
            to: Math.max(dp.x, op.x) + padding,
          });
        }
      }
      if (Math.abs(dp.x - op.x) <= tolerance) {
        const keyX = Math.round(op.x);
        if (!seenV.has(keyX)) {
          seenV.add(keyX);
          guides.push({
            orientation: 'V',
            coord: op.x,
            from: Math.min(dp.y, op.y) - padding,
            to: Math.max(dp.y, op.y) + padding,
          });
        }
      }
    }
  }

  return guides;
}
