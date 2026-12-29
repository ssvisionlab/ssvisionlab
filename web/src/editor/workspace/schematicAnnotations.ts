export interface Point2D {
  x: number;
  y: number;
}

export interface Rect2D {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ComponentLabelInfo {
  reference: string;
  value: string;
}

export interface AnnotatableComponent {
  id: string;
  definitionId: string;
  name?: string;
  definition?: {
    displayName?: string;
  };
  properties?: Record<string, any>;
}

/**
 * Returns the standard KiCad-style reference designator prefix for a component definition.
 */
export function getReferencePrefix(definitionId: string): string {
  const id = (definitionId || '').toLowerCase();
  if (id.includes('potentiometer') || id.includes('trim')) return 'RV';
  if (id.includes('resistor')) return 'R';
  if (id.includes('capacitor') || id.includes('cap_')) return 'C';
  if (id.includes('inductor') || id.includes('coil')) return 'L';
  if (id.includes('fuse')) return 'F';
  if (id.includes('zener')) return 'DZ';
  if (id.includes('led')) return 'D';
  if (id.includes('diode') || id.includes('schottky')) return 'D';
  if (id.includes('mosfet') || id.includes('fet')) return 'M';
  if (id.includes('transistor') || id.includes('npn') || id.includes('pnp') || id.includes('bjt')) return 'Q';
  if (id.includes('switch') || id.includes('button') || id.includes('relay')) return 'SW';
  if (id.includes('ground') || id === 'gnd') return 'GND';
  if (id.includes('battery') || id.includes('voltage') || id.includes('source') || id.includes('vcc') || id.includes('power')) return 'V';
  if (id.includes('crystal') || id.includes('oscillator')) return 'Y';
  if (id.includes('connector') || id.includes('header') || id.includes('pin_')) return 'J';
  return 'U';
}

function formatWithUnit(raw: unknown, unit: string): string {
  if (raw === undefined || raw === null) return '';
  const text = String(raw).trim();
  if (!text) return '';
  const lower = text.toLowerCase();
  if (unit === 'Ω') {
    if (text.includes('Ω') || lower.includes('ohm')) return text.replace(/ohm(s)?/gi, 'Ω').trim();
    return `${text}Ω`;
  }
  if (lower.endsWith(unit.toLowerCase())) return text;
  return `${text}${unit}`;
}

/**
 * Formats the dynamic primary electrical value shown below a schematic symbol (KiCad style).
 */
export function resolveComponentValue(comp: AnnotatableComponent): string {
  const props = comp.properties || {};
  const id = (comp.definitionId || '').toLowerCase();

  if (id.includes('ground') || id === 'gnd') {
    return '';
  }

  if (props.value !== undefined && String(props.value).trim() !== '') {
    return String(props.value).trim();
  }
  if (props.resistance !== undefined && String(props.resistance).trim() !== '') {
    return formatWithUnit(props.resistance, 'Ω');
  }
  if (props.total_resistance !== undefined && String(props.total_resistance).trim() !== '') {
    return formatWithUnit(props.total_resistance, 'Ω');
  }
  if (props.capacitance !== undefined && String(props.capacitance).trim() !== '') {
    return formatWithUnit(props.capacitance, 'F');
  }
  if (props.inductance !== undefined && String(props.inductance).trim() !== '') {
    return formatWithUnit(props.inductance, 'H');
  }
  if (props.voltage !== undefined && String(props.voltage).trim() !== '') {
    return formatWithUnit(props.voltage, 'V');
  }
  if (props.frequency !== undefined && String(props.frequency).trim() !== '') {
    return formatWithUnit(props.frequency, 'Hz');
  }
  if (props.current !== undefined && String(props.current).trim() !== '') {
    return formatWithUnit(props.current, 'A');
  }
  if (props.partNumber !== undefined && String(props.partNumber).trim() !== '') {
    return String(props.partNumber).trim();
  }
  if (props.model !== undefined && String(props.model).trim() !== '') {
    return String(props.model).trim();
  }

  // Sensible defaults matching KiCad clarity when a newly placed passive has no explicit value yet
  if (id.includes('resistor')) return '10kΩ';
  if (id.includes('capacitor')) return '100nF';
  if (id.includes('inductor')) return '10µH';
  if (id.includes('battery')) return '9V';
  if (id.includes('led')) return typeof props.color === 'string' && props.color ? props.color.toUpperCase() : 'LED';

  return comp.definition?.displayName || comp.name || '';
}

/**
 * Computes deterministic, KiCad-style reference designators (R1, R2, C1, ...) and dynamic
 * value strings for every component on the canvas.
 */
export function buildComponentLabelMap(
  components: readonly AnnotatableComponent[]
): Map<string, ComponentLabelInfo> {
  const result = new Map<string, ComponentLabelInfo>();
  const counters = new Map<string, number>();

  for (const comp of components) {
    if ((comp.definitionId || '').toLowerCase() === 'wire_junction') {
      continue;
    }
    const props = comp.properties || {};
    const prefix = getReferencePrefix(comp.definitionId);
    const explicitRef =
      typeof props.reference === 'string' && props.reference.trim()
        ? props.reference.trim()
        : typeof props.designator === 'string' && props.designator.trim()
          ? props.designator.trim()
          : '';

    let reference: string;
    if (explicitRef) {
      reference = explicitRef;
    } else if (prefix === 'GND') {
      reference = 'GND';
    } else {
      const next = (counters.get(prefix) || 0) + 1;
      counters.set(prefix, next);
      reference = `${prefix}${next}`;
    }

    result.set(comp.id, {
      reference,
      value: resolveComponentValue(comp),
    });
  }

  return result;
}

/**
 * Tests whether an axis-aligned segment intersects the interior of a rectangle.
 */
export function segmentIntersectsRect(a: Point2D, b: Point2D, rect: Rect2D): boolean {
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);

  const rLeft = rect.x;
  const rRight = rect.x + rect.width;
  const rTop = rect.y;
  const rBottom = rect.y + rect.height;

  // Strictly inside (touching the exact outer boundary edge is allowed)
  return maxX > rLeft && minX < rRight && maxY > rTop && minY < rBottom;
}

function polylineHitsAnyObstacle(points: readonly Point2D[], obstacles: readonly Rect2D[]): boolean {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    for (const rect of obstacles) {
      if (segmentIntersectsRect(a, b, rect)) {
        return true;
      }
    }
  }
  return false;
}

function polylineLength(points: readonly Point2D[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.abs(points[i].x - points[i - 1].x) + Math.abs(points[i].y - points[i - 1].y);
  }
  return total;
}

function dedupePolylinePoints(points: readonly Point2D[]): Point2D[] {
  if (points.length === 0) return [];
  const deduped: Point2D[] = [{ x: points[0].x, y: points[0].y }];
  for (let i = 1; i < points.length; i++) {
    const prev = deduped[deduped.length - 1];
    if (Math.abs(points[i].x - prev.x) > 0.01 || Math.abs(points[i].y - prev.y) > 0.01) {
      deduped.push({ x: points[i].x, y: points[i].y });
    }
  }
  return deduped;
}

function pointsToSvgPath(points: readonly Point2D[]): string {
  const deduped = dedupePolylinePoints(points);
  if (deduped.length === 0) return '';
  if (deduped.length === 1) {
    return `M ${deduped[0].x} ${deduped[0].y} L ${deduped[0].x} ${deduped[0].y}`;
  }
  return deduped
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${Math.round(p.x * 100) / 100} ${Math.round(p.y * 100) / 100}`)
    .join(' ');
}

/**
 * Formats an orthogonal polyline as an SVG path string with small upward semicircular
 * bridge/jump arcs wherever a horizontal segment crosses strictly through a vertical
 * segment of another wire (indicating no electrical connection at the crossing).
 */
export function buildSvgPathWithJumps(
  points: readonly Point2D[],
  otherPolylines: readonly (readonly Point2D[])[],
  jumpRadius: number = 5.5
): string {
  const deduped = dedupePolylinePoints(points);
  if (deduped.length === 0) return '';
  if (deduped.length === 1) {
    return `M ${deduped[0].x} ${deduped[0].y} L ${deduped[0].x} ${deduped[0].y}`;
  }
  if (otherPolylines.length === 0 || jumpRadius <= 0) {
    return pointsToSvgPath(deduped);
  }

  const round = (v: number) => Math.round(v * 100) / 100;
  const endpointMargin = Math.max(4, jumpRadius + 2.5);
  const eps = 0.5;

  const verticalSegs: Array<{ x: number; minY: number; maxY: number }> = [];
  for (const poly of otherPolylines) {
    const clean = dedupePolylinePoints(poly);
    for (let j = 0; j < clean.length - 1; j++) {
      const a = clean[j];
      const b = clean[j + 1];
      if (Math.abs(a.x - b.x) < eps && Math.abs(b.y - a.y) > endpointMargin * 2) {
        verticalSegs.push({
          x: (a.x + b.x) / 2,
          minY: Math.min(a.y, b.y),
          maxY: Math.max(a.y, b.y),
        });
      }
    }
  }

  if (verticalSegs.length === 0) {
    return pointsToSvgPath(deduped);
  }

  const parts: string[] = [`M ${round(deduped[0].x)} ${round(deduped[0].y)}`];

  for (let i = 0; i < deduped.length - 1; i++) {
    const a = deduped[i];
    const b = deduped[i + 1];
    const isHorizontal = Math.abs(a.y - b.y) < eps && Math.abs(b.x - a.x) > endpointMargin * 2;

    if (!isHorizontal) {
      parts.push(`L ${round(b.x)} ${round(b.y)}`);
      continue;
    }

    const segY = (a.y + b.y) / 2;
    const minX = Math.min(a.x, b.x);
    const maxX = Math.max(a.x, b.x);
    const leftToRight = b.x > a.x;

    const rawCrossings: number[] = [];
    for (const v of verticalSegs) {
      if (
        v.x > minX + endpointMargin &&
        v.x < maxX - endpointMargin &&
        segY > v.minY + endpointMargin &&
        segY < v.maxY - endpointMargin
      ) {
        rawCrossings.push(v.x);
      }
    }

    if (rawCrossings.length === 0) {
      parts.push(`L ${round(b.x)} ${round(b.y)}`);
      continue;
    }

    rawCrossings.sort((p, q) => (leftToRight ? p - q : q - p));
    const crossings: number[] = [];
    for (const cx of rawCrossings) {
      if (crossings.length === 0 || Math.abs(cx - crossings[crossings.length - 1]) > 1.5) {
        crossings.push(cx);
      }
    }

    let cursorX = a.x;
    for (let k = 0; k < crossings.length; k++) {
      const cx = crossings[k];
      const nextStopX = k < crossings.length - 1 ? (cx + crossings[k + 1]) / 2 : b.x;
      const distFromCursor = Math.abs(cx - cursorX);
      const distToNext = Math.abs(nextStopX - cx);
      const r = Math.min(jumpRadius, distFromCursor - 0.5, distToNext - 0.5);
      if (r < 2) {
        continue;
      }

      if (leftToRight) {
        const startX = cx - r;
        const endX = cx + r;
        parts.push(`L ${round(startX)} ${round(segY)}`);
        parts.push(`A ${round(r)} ${round(r)} 0 0 1 ${round(endX)} ${round(segY)}`);
        cursorX = endX;
      } else {
        const startX = cx + r;
        const endX = cx - r;
        parts.push(`L ${round(startX)} ${round(segY)}`);
        parts.push(`A ${round(r)} ${round(r)} 0 0 0 ${round(endX)} ${round(segY)}`);
        cursorX = endX;
      }
    }

    parts.push(`L ${round(b.x)} ${round(b.y)}`);
  }

  return parts.join(' ');
}

function shrinkRect(rect: Rect2D, inset: number): Rect2D | null {
  const w = rect.width - inset * 2;
  const h = rect.height - inset * 2;
  if (w <= 0 || h <= 0) return null;
  return { x: rect.x + inset, y: rect.y + inset, width: w, height: h };
}

function pointInsideOrOnRect(pt: Point2D, rect: Rect2D, margin = 2): boolean {
  return (
    pt.x >= rect.x - margin &&
    pt.x <= rect.x + rect.width + margin &&
    pt.y >= rect.y - margin &&
    pt.y <= rect.y + rect.height + margin
  );
}

/**
 * Computes an outward orthogonal stub just outside the host box containing `pinPt`
 * so wires exit from pins toward the outside perimeter rather than crossing back through the body.
 */
function computeOutwardExitPoint(
  pinPt: Point2D,
  hostBoxes: readonly Rect2D[],
  otherBoxes: readonly Rect2D[],
  towardPt: Point2D,
  clearance: number
): Point2D {
  if (hostBoxes.length === 0) return pinPt;

  const host = hostBoxes[0];
  const leftDist = Math.abs(pinPt.x - host.x);
  const rightDist = Math.abs(host.x + host.width - pinPt.x);
  const topDist = Math.abs(pinPt.y - host.y);
  const bottomDist = Math.abs(host.y + host.height - pinPt.y);

  const candidates: Array<{ pt: Point2D; edgeDist: number }> = [
    { pt: { x: host.x - clearance, y: pinPt.y }, edgeDist: leftDist },
    { pt: { x: host.x + host.width + clearance, y: pinPt.y }, edgeDist: rightDist },
    { pt: { x: pinPt.x, y: host.y - clearance }, edgeDist: topDist },
    { pt: { x: pinPt.x, y: host.y + host.height + clearance }, edgeDist: bottomDist },
  ];

  candidates.sort((a, b) => {
    const scoreA = a.edgeDist * 4 + Math.hypot(a.pt.x - towardPt.x, a.pt.y - towardPt.y) * 0.15;
    const scoreB = b.edgeDist * 4 + Math.hypot(b.pt.x - towardPt.x, b.pt.y - towardPt.y) * 0.15;
    return scoreA - scoreB;
  });

  const nonHostColliders = otherBoxes
    .map((r) => shrinkRect(r, 1))
    .filter((r): r is Rect2D => r !== null);

  for (const cand of candidates) {
    // Push past any immediately adjacent obstacle overlapping this exit point
    let resolved = { ...cand.pt };
    for (let guard = 0; guard < 3; guard++) {
      const blocking = nonHostColliders.find((r) => pointInsideOrOnRect(resolved, r, 0));
      if (!blocking) break;
      if (Math.abs(resolved.y - pinPt.y) < 0.5) {
        resolved =
          resolved.x < pinPt.x
            ? { x: blocking.x - clearance, y: resolved.y }
            : { x: blocking.x + blocking.width + clearance, y: resolved.y };
      } else {
        resolved =
          resolved.y < pinPt.y
            ? { x: resolved.x, y: blocking.y - clearance }
            : { x: resolved.x, y: blocking.y + blocking.height + clearance };
      }
    }
    if (
      !nonHostColliders.some((r) => pointInsideOrOnRect(resolved, r, 0)) &&
      !nonHostColliders.some((r) => segmentIntersectsRect(pinPt, resolved, r))
    ) {
      return resolved;
    }
  }

  return candidates[0].pt;
}

function dedupeSortedCoords(values: number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of sorted) {
    if (out.length === 0 || Math.abs(v - out[out.length - 1]) > 0.75) {
      out.push(v);
    }
  }
  return out;
}

/**
 * Finds the shortest, minimal-bend orthogonal polyline from `start` to `end` that avoids
 * all obstacle interiors and routes around the outside of components/boards.
 */
function routeOrthogonalAStar(
  start: Point2D,
  end: Point2D,
  interiorObstacles: readonly Rect2D[],
  clearance: number
): Point2D[] | null {
  const xCoords: number[] = [start.x, end.x, (start.x + end.x) / 2];
  const yCoords: number[] = [start.y, end.y, (start.y + end.y) / 2];

  let minObsX = Math.min(start.x, end.x);
  let maxObsX = Math.max(start.x, end.x);
  let minObsY = Math.min(start.y, end.y);
  let maxObsY = Math.max(start.y, end.y);

  for (const r of interiorObstacles) {
    const left = r.x - clearance;
    const right = r.x + r.width + clearance;
    const top = r.y - clearance;
    const bottom = r.y + r.height + clearance;
    xCoords.push(left, right);
    yCoords.push(top, bottom);
    minObsX = Math.min(minObsX, left);
    maxObsX = Math.max(maxObsX, right);
    minObsY = Math.min(minObsY, top);
    maxObsY = Math.max(maxObsY, bottom);
  }

  // Add mid-gap channel highways between adjacent obstacles so narrow corridors stay routable
  const sortedByX = [...interiorObstacles].sort((a, b) => a.x - b.x);
  for (let i = 0; i < sortedByX.length - 1; i++) {
    const gapStart = sortedByX[i].x + sortedByX[i].width;
    const gapEnd = sortedByX[i + 1].x;
    if (gapEnd - gapStart >= 4) {
      xCoords.push((gapStart + gapEnd) / 2);
    }
  }
  const sortedByY = [...interiorObstacles].sort((a, b) => a.y - b.y);
  for (let i = 0; i < sortedByY.length - 1; i++) {
    const gapStart = sortedByY[i].y + sortedByY[i].height;
    const gapEnd = sortedByY[i + 1].y;
    if (gapEnd - gapStart >= 4) {
      yCoords.push((gapStart + gapEnd) / 2);
    }
  }

  // Outer perimeter highways guarantee a clear wrap-around path even in dense clusters
  xCoords.push(minObsX - clearance * 1.5, maxObsX + clearance * 1.5);
  yCoords.push(minObsY - clearance * 1.5, maxObsY + clearance * 1.5);

  const xs = dedupeSortedCoords(xCoords);
  const ys = dedupeSortedCoords(yCoords);

  const findNearestIdx = (arr: number[], target: number): number => {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < arr.length; i++) {
      const d = Math.abs(arr[i] - target);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  };

  const sx = findNearestIdx(xs, start.x);
  const sy = findNearestIdx(ys, start.y);
  const ex = findNearestIdx(xs, end.x);
  const ey = findNearestIdx(ys, end.y);

  const W = xs.length;
  const H = ys.length;
  // Direction: 0 = none, 1 = H, 2 = V
  const stateCount = W * H * 3;
  const gScore = new Float64Array(stateCount).fill(Infinity);
  const parent = new Int32Array(stateCount).fill(-1);
  const closed = new Uint8Array(stateCount);

  const encode = (ix: number, iy: number, dir: number) => (iy * W + ix) * 3 + dir;

  interface HeapNode {
    state: number;
    ix: number;
    iy: number;
    dir: number;
    f: number;
    g: number;
  }

  const heap: HeapNode[] = [];
  const pushHeap = (node: HeapNode) => {
    heap.push(node);
    let idx = heap.length - 1;
    while (idx > 0) {
      const pIdx = (idx - 1) >> 1;
      if (heap[pIdx].f <= heap[idx].f) break;
      const tmp = heap[pIdx];
      heap[pIdx] = heap[idx];
      heap[idx] = tmp;
      idx = pIdx;
    }
  };
  const popHeap = (): HeapNode | undefined => {
    if (heap.length === 0) return undefined;
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let idx = 0;
      const n = heap.length;
      while (true) {
        let best = idx;
        const l = idx * 2 + 1;
        const r = l + 1;
        if (l < n && heap[l].f < heap[best].f) best = l;
        if (r < n && heap[r].f < heap[best].f) best = r;
        if (best === idx) break;
        const tmp = heap[idx];
        heap[idx] = heap[best];
        heap[best] = tmp;
        idx = best;
      }
    }
    return top;
  };

  const sState = encode(sx, sy, 0);
  gScore[sState] = 0;
  pushHeap({
    state: sState,
    ix: sx,
    iy: sy,
    dir: 0,
    g: 0,
    f: Math.abs(xs[ex] - xs[sx]) + Math.abs(ys[ey] - ys[sy]),
  });

  const dirs: Array<[number, number, number]> = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 2],
    [0, -1, 2],
  ];

  const bendPenalty = 36;
  let goalState = -1;
  let expansions = 0;
  const maxExpansions = Math.min(18000, W * H * 6);

  while (heap.length > 0 && expansions < maxExpansions) {
    const curr = popHeap()!;
    if (closed[curr.state]) continue;
    closed[curr.state] = 1;
    expansions++;

    if (curr.ix === ex && curr.iy === ey) {
      goalState = curr.state;
      break;
    }

    const ax = xs[curr.ix];
    const ay = ys[curr.iy];

    for (const [dx, dy, moveDir] of dirs) {
      const nx = curr.ix + dx;
      const ny = curr.iy + dy;
      if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;

      const bx = xs[nx];
      const by = ys[ny];
      const a = { x: ax, y: ay };
      const b = { x: bx, y: by };

      if (interiorObstacles.some((obs) => segmentIntersectsRect(a, b, obs))) {
        continue;
      }

      const nState = encode(nx, ny, moveDir);
      if (closed[nState]) continue;

      const segLen = Math.abs(bx - ax) + Math.abs(by - ay);
      const turnCost = curr.dir !== 0 && curr.dir !== moveDir ? bendPenalty : 0;
      const nextG = curr.g + segLen + turnCost;

      if (nextG < gScore[nState]) {
        gScore[nState] = nextG;
        parent[nState] = curr.state;
        const h = Math.abs(xs[ex] - bx) + Math.abs(ys[ey] - by);
        pushHeap({ state: nState, ix: nx, iy: ny, dir: moveDir, g: nextG, f: nextG + h });
      }
    }
  }

  if (goalState === -1) return null;

  const rawPts: Point2D[] = [];
  let cursor = goalState;
  while (cursor !== -1) {
    const cell = Math.floor(cursor / 3);
    const ix = cell % W;
    const iy = Math.floor(cell / W);
    rawPts.push({ x: xs[ix], y: ys[iy] });
    cursor = parent[cursor];
  }
  rawPts.reverse();
  // Ensure exact float endpoints
  if (rawPts.length > 0) {
    rawPts[0] = { ...start };
    rawPts[rawPts.length - 1] = { ...end };
  }
  return rawPts;
}

/**
 * Computes the exact orthogonal Manhattan polyline vertices for a wire,
 * guaranteeing obstacle-free outer routing around component bodies and boards.
 */
export function getRoutedWirePoints(
  start: Point2D,
  end: Point2D,
  bendPoints: readonly Point2D[] = [],
  obstacles: readonly Rect2D[] = [],
  clearance: number = 14
): Point2D[] {
  const interiorObstacles = obstacles
    .map((r) => shrinkRect(r, 1))
    .filter((r): r is Rect2D => r !== null);

  const nonEndObstacles = obstacles.filter((r) => {
    const onStart = pointInsideOrOnRect(start, r, 1);
    const onEnd = pointInsideOrOnRect(end, r, 1);
    return !onStart && !onEnd;
  });

  if (bendPoints && bendPoints.length > 0) {
    const pts: Point2D[] = [{ x: start.x, y: start.y }];
    let current = start;
    for (const bp of bendPoints) {
      pts.push({ x: bp.x, y: current.y });
      pts.push({ x: bp.x, y: bp.y });
      current = bp;
    }
    pts.push({ x: end.x, y: current.y });
    pts.push({ x: end.x, y: end.y });
    const simplified = simplifyWireVertices(pts);

    const blocked =
      obstacles.length > 0 &&
      simplified.some((segA, idx) => {
        if (idx >= simplified.length - 1) return false;
        const segB = simplified[idx + 1];
        if (nonEndObstacles.some((obs) => segmentIntersectsRect(segA, segB, obs))) {
          return true;
        }
        if (idx > 0 && idx < simplified.length - 2) {
          return interiorObstacles.some((obs) => segmentIntersectsRect(segA, segB, obs));
        }
        return false;
      });

    if (!blocked) {
      return simplified;
    }
  }

  // 1. Fast path: simple direct / 1-bend / 2-bend orthogonal line clear of ALL obstacle interiors
  const midX = (start.x + end.x) / 2;
  const midY = (start.y + end.y) / 2;
  const simpleCandidates: Point2D[][] = [
    [start, { x: end.x, y: start.y }, end],
    [start, { x: start.x, y: end.y }, end],
    [start, { x: midX, y: start.y }, { x: midX, y: end.y }, end],
    [start, { x: start.x, y: midY }, { x: end.x, y: midY }, end],
  ];

  // Ensure direct horizontal/vertical lines work immediately when aligned and unblocked
  if (Math.abs(start.x - end.x) < 0.5 || Math.abs(start.y - end.y) < 0.5) {
    simpleCandidates.unshift([start, end]);
  }

  const clearSimple = simpleCandidates
    .filter(
      (pts) =>
        !polylineHitsAnyObstacle(pts, interiorObstacles) &&
        !polylineHitsAnyObstacle(pts, nonEndObstacles)
    )
    .sort((a, b) => polylineLength(a) - polylineLength(b));

  if (clearSimple.length > 0) {
    return simplifyWireVertices(clearSimple[0]);
  }

  // 2. Host-box outward stubbing (crucial when pins are near/inside board frames or component edges)
  const startHosts = obstacles.filter((r) => pointInsideOrOnRect(start, r, 1));
  const endHosts = obstacles.filter((r) => pointInsideOrOnRect(end, r, 1));

  const exitPt = computeOutwardExitPoint(start, startHosts, nonEndObstacles, end, clearance);
  const entryPt = computeOutwardExitPoint(end, endHosts, nonEndObstacles, start, clearance);

  // If the only issue was colliding obstacles along simple path, first test fast outer detours around hitting cluster
  const hitting = nonEndObstacles.filter((r) =>
    simpleCandidates.some((pts) => polylineHitsAnyObstacle(pts, [r]))
  );
  if (hitting.length > 0 && startHosts.length === 0 && endHosts.length === 0) {
    const minY = Math.min(...hitting.map((r) => r.y)) - clearance;
    const maxY = Math.max(...hitting.map((r) => r.y + r.height)) + clearance;
    const minX = Math.min(...hitting.map((r) => r.x)) - clearance;
    const maxX = Math.max(...hitting.map((r) => r.x + r.width)) + clearance;
    const detours: Point2D[][] = [
      [start, { x: start.x, y: minY }, { x: end.x, y: minY }, end],
      [start, { x: start.x, y: maxY }, { x: end.x, y: maxY }, end],
      [start, { x: minX, y: start.y }, { x: minX, y: end.y }, end],
      [start, { x: maxX, y: start.y }, { x: maxX, y: end.y }, end],
    ];
    const clearDetours = detours
      .filter((pts) => !polylineHitsAnyObstacle(pts, interiorObstacles))
      .sort((a, b) => polylineLength(a) - polylineLength(b));
    if (clearDetours.length > 0) {
      return simplifyWireVertices(clearDetours[0]);
    }
  }

  // 3. Full orthogonal channel A* routing strictly on the outside of every component & board
  const astarBody = routeOrthogonalAStar(exitPt, entryPt, interiorObstacles, clearance);
  if (astarBody) {
    const full = [
      start,
      ...(Math.hypot(exitPt.x - start.x, exitPt.y - start.y) > 0.5 ? [exitPt] : []),
      ...astarBody.slice(1, -1),
      ...(Math.hypot(entryPt.x - end.x, entryPt.y - end.y) > 0.5 ? [entryPt] : []),
      end,
    ];
    return simplifyWireVertices(full);
  }

  // 4. Outer envelope fallback
  if (obstacles.length > 0) {
    const envTop = Math.min(...obstacles.map((r) => r.y)) - clearance * 2;
    const envBot = Math.max(...obstacles.map((r) => r.y + r.height)) + clearance * 2;
    const envLeft = Math.min(...obstacles.map((r) => r.x)) - clearance * 2;
    const envRight = Math.max(...obstacles.map((r) => r.x + r.width)) + clearance * 2;
    const candidates: Point2D[][] = [
      [start, exitPt, { x: exitPt.x, y: envTop }, { x: entryPt.x, y: envTop }, entryPt, end],
      [start, exitPt, { x: exitPt.x, y: envBot }, { x: entryPt.x, y: envBot }, entryPt, end],
      [start, exitPt, { x: envLeft, y: exitPt.y }, { x: envLeft, y: entryPt.y }, entryPt, end],
      [start, exitPt, { x: envRight, y: exitPt.y }, { x: envRight, y: entryPt.y }, entryPt, end],
    ];
    candidates.sort((a, b) => polylineLength(a) - polylineLength(b));
    return simplifyWireVertices(candidates[0]);
  }

  return simplifyWireVertices(simpleCandidates[0]);
}

export interface RoutableWireInput {
  id: string;
  start: Point2D;
  end: Point2D;
}

function isStrictlyOrthogonal(pts: readonly Point2D[]): boolean {
  for (let i = 0; i < pts.length - 1; i++) {
    const dx = Math.abs(pts[i].x - pts[i + 1].x);
    const dy = Math.abs(pts[i].y - pts[i + 1].y);
    if (dx > 0.5 && dy > 0.5) return false;
  }
  return true;
}

/**
 * Computes obstacle-free outer routes for an entire set of wires and separates
 * overlapping parallel track segments into distinct spaced channels (`laneSpacing` px apart).
 */
export function routeWiresWithChannelSpacing(
  wires: readonly RoutableWireInput[],
  obstacles: readonly Rect2D[],
  clearance: number = 14,
  laneSpacing: number = 8
): Record<string, Point2D[]> {
  const result: Record<string, Point2D[]> = {};
  const interiorObstacles = obstacles
    .map((r) => shrinkRect(r, 1))
    .filter((r): r is Rect2D => r !== null);

  interface TrackSpan {
    coord: number;
    min: number;
    max: number;
    orientation: 'H' | 'V';
  }
  const usedTracks: TrackSpan[] = [];

  for (const w of wires) {
    let basePoly = getRoutedWirePoints(w.start, w.end, [], obstacles, clearance);
    const nonEndObs = obstacles.filter(
      (r) => !pointInsideOrOnRect(w.start, r, 1) && !pointInsideOrOnRect(w.end, r, 1)
    );

    const conflictsAt = (orientation: 'H' | 'V', c: number, spanMin: number, spanMax: number) =>
      usedTracks.some(
        (t) =>
          t.orientation === orientation &&
          Math.abs(t.coord - c) < laneSpacing * 0.7 &&
          Math.min(t.max, spanMax) - Math.max(t.min, spanMin) > 2
      );

    // Promote straight or 1-bend L-route to a clean Z-jog if it shares a corridor with an existing track
    if (basePoly.length === 2 || basePoly.length === 3) {
      let hasOverlap = false;
      for (let i = 0; i < basePoly.length - 1; i++) {
        const a = basePoly[i];
        const b = basePoly[i + 1];
        const isH = Math.abs(a.y - b.y) < 0.5 && Math.abs(a.x - b.x) > 4;
        const isV = Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) > 4;
        if (!isH && !isV) continue;
        const orient: 'H' | 'V' = isH ? 'H' : 'V';
        const coord = isH ? a.y : a.x;
        const min = isH ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
        const max = isH ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
        if (conflictsAt(orient, coord, min, max)) {
          hasOverlap = true;
          break;
        }
      }

      if (hasOverlap && basePoly.length === 3) {
        const altCorner =
          Math.abs(basePoly[0].x - basePoly[1].x) < 0.5
            ? { x: basePoly[2].x, y: basePoly[0].y }
            : { x: basePoly[0].x, y: basePoly[2].y };
        const altPoly = [basePoly[0], altCorner, basePoly[2]];
        if (!polylineHitsAnyObstacle(altPoly, interiorObstacles) && !polylineHitsAnyObstacle(altPoly, nonEndObs)) {
          basePoly = altPoly;
        } else {
          const midX = (w.start.x + w.end.x) / 2;
          const midY = (w.start.y + w.end.y) / 2;
          const zPoly = [w.start, { x: midX, y: w.start.y }, { x: midX, y: w.end.y }, w.end];
          const zPolyH = [w.start, { x: w.start.x, y: midY }, { x: w.end.x, y: midY }, w.end];
          if (!polylineHitsAnyObstacle(zPoly, interiorObstacles) && !polylineHitsAnyObstacle(zPoly, nonEndObs)) {
            basePoly = simplifyWireVertices(zPoly);
          } else if (!polylineHitsAnyObstacle(zPolyH, interiorObstacles) && !polylineHitsAnyObstacle(zPolyH, nonEndObs)) {
            basePoly = simplifyWireVertices(zPolyH);
          }
        }
      }
    }

    if (basePoly.length <= 2) {
      if (basePoly.length === 2) {
        const a = basePoly[0];
        const b = basePoly[1];
        if (Math.abs(a.y - b.y) < 0.5) {
          usedTracks.push({ orientation: 'H', coord: a.y, min: Math.min(a.x, b.x), max: Math.max(a.x, b.x) });
        } else if (Math.abs(a.x - b.x) < 0.5) {
          usedTracks.push({ orientation: 'V', coord: a.x, min: Math.min(a.y, b.y), max: Math.max(a.y, b.y) });
        }
      }
      result[w.id] = [];
      continue;
    }

    const working = basePoly.map((p) => ({ ...p }));

    // Separate intermediate segments (index 1 .. working.length - 3) that collide on the exact same corridor line
    for (let i = 1; i < working.length - 2; i++) {
      const prev = working[i - 1];
      const a = working[i];
      const b = working[i + 1];
      const next = working[i + 2];
      const isHoriz = Math.abs(a.y - b.y) < 0.5 && Math.abs(a.x - b.x) > 4;
      const isVert = Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) > 4;
      if (!isHoriz && !isVert) continue;

      // Require strictly perpendicular adjacent segments so shifting never introduces diagonals
      if (isHoriz && (Math.abs(prev.x - a.x) > 0.5 || Math.abs(next.x - b.x) > 0.5)) continue;
      if (isVert && (Math.abs(prev.y - a.y) > 0.5 || Math.abs(next.y - b.y) > 0.5)) continue;

      const orientation: 'H' | 'V' = isHoriz ? 'H' : 'V';
      const baseCoord = isHoriz ? a.y : a.x;
      const spanMin = isHoriz ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
      const spanMax = isHoriz ? Math.max(a.x, b.x) : Math.max(a.y, b.y);

      // Prefer shifting OUTWARD away from nearby obstacle centers first
      const dirOrder: number[] = (() => {
        if (interiorObstacles.length === 0) return [-1, 1];
        const segMid = isHoriz
          ? { x: (a.x + b.x) / 2, y: baseCoord }
          : { x: baseCoord, y: (a.y + b.y) / 2 };
        let nearestObs = interiorObstacles[0];
        let nearestDist = Infinity;
        for (const r of interiorObstacles) {
          const cx = r.x + r.width / 2;
          const cy = r.y + r.height / 2;
          const d = Math.hypot(segMid.x - cx, segMid.y - cy);
          if (d < nearestDist) {
            nearestDist = d;
            nearestObs = r;
          }
        }
        const obsCenter = isHoriz
          ? nearestObs.y + nearestObs.height / 2
          : nearestObs.x + nearestObs.width / 2;
        return baseCoord < obsCenter ? [-1, 1] : [1, -1];
      })();

      let chosenCoord = baseCoord;
      if (conflictsAt(orientation, baseCoord, spanMin, spanMax)) {
        for (let step = 1; step <= 14; step++) {
          for (const dir of dirOrder) {
            const candidateCoord = baseCoord + dir * step * laneSpacing;
            if (conflictsAt(orientation, candidateCoord, spanMin, spanMax)) continue;
            const testPts = isHoriz
              ? [prev, { x: a.x, y: candidateCoord }, { x: b.x, y: candidateCoord }, next]
              : [prev, { x: candidateCoord, y: a.y }, { x: candidateCoord, y: b.y }, next];
            if (!isStrictlyOrthogonal(testPts)) continue;
            const midSeg = [testPts[1], testPts[2]];
            if (polylineHitsAnyObstacle(midSeg, interiorObstacles)) continue;
            if (polylineHitsAnyObstacle(testPts, nonEndObs)) continue;
            if (i > 1 && i + 2 < working.length - 1 && polylineHitsAnyObstacle(testPts, interiorObstacles)) {
              continue;
            }
            chosenCoord = candidateCoord;
            step = 99;
            break;
          }
        }
      }

      if (Math.abs(chosenCoord - baseCoord) > 0.1) {
        if (isHoriz) {
          working[i].y = chosenCoord;
          working[i + 1].y = chosenCoord;
        } else {
          working[i].x = chosenCoord;
          working[i + 1].x = chosenCoord;
        }
      }

      usedTracks.push({ orientation, coord: chosenCoord, min: spanMin, max: spanMax });
    }

    const simplified = simplifyWireVertices(working);
    result[w.id] = simplified.length > 2 ? simplified.slice(1, -1) : [];
  }

  return result;
}

/**
 * Generates an obstacle-aware orthogonal Manhattan wire path that keeps wires clear
 * of component bodies so they never overlap device artwork.
 */
export function buildRoutedWirePath(
  start: Point2D,
  end: Point2D,
  bendPoints: readonly Point2D[] = [],
  obstacles: readonly Rect2D[] = [],
  clearance: number = 14
): string {
  return pointsToSvgPath(getRoutedWirePoints(start, end, bendPoints, obstacles, clearance));
}

/**
 * Projects a world coordinate onto the nearest segment of an orthogonal polyline.
 */
export function projectPointToPolyline(
  pt: Point2D,
  points: readonly Point2D[]
): { point: Point2D; segIndex: number; distance: number } {
  if (points.length === 0) {
    return { point: { ...pt }, segIndex: 0, distance: Infinity };
  }
  if (points.length === 1) {
    return {
      point: { ...points[0] },
      segIndex: 0,
      distance: Math.hypot(pt.x - points[0].x, pt.y - points[0].y),
    };
  }

  let bestDist = Infinity;
  let bestSeg = 0;
  let bestPoint: Point2D = { ...points[0] };

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0.0001) {
      t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq));
    }
    const proj = { x: a.x + dx * t, y: a.y + dy * t };
    const dist = Math.hypot(pt.x - proj.x, pt.y - proj.y);
    if (dist < bestDist) {
      bestDist = dist;
      bestSeg = i;
      bestPoint = proj;
    }
  }

  return { point: bestPoint, segIndex: bestSeg, distance: bestDist };
}

/**
 * Strips redundant collinear vertices between adjacent points.
 */
export function simplifyWireVertices(points: readonly Point2D[]): Point2D[] {
  const deduped = dedupePolylinePoints(points);
  if (deduped.length <= 2) return deduped;
  const out: Point2D[] = [deduped[0]];
  for (let i = 1; i < deduped.length - 1; i++) {
    const prev = out[out.length - 1];
    const curr = deduped[i];
    const next = deduped[i + 1];
    const sameX = Math.abs(prev.x - curr.x) < 0.1 && Math.abs(curr.x - next.x) < 0.1;
    const sameY = Math.abs(prev.y - curr.y) < 0.1 && Math.abs(curr.y - next.y) < 0.1;
    if (!sameX && !sameY) {
      out.push(curr);
    }
  }
  out.push(deduped[deduped.length - 1]);
  return out;
}

/**
 * Computes new intermediate `bendPoints` when dragging segment `segIndex` orthogonally.
 */
export function computeMovedSegmentBendPoints(
  poly: readonly Point2D[],
  segIndex: number,
  targetPt: Point2D,
  snapFn: (x: number, y: number) => Point2D = (x, y) => ({ x, y })
): Point2D[] {
  if (poly.length < 2 || segIndex < 0 || segIndex >= poly.length - 1) {
    return poly.length > 2 ? poly.slice(1, -1) : [];
  }

  const a = poly[segIndex];
  const b = poly[segIndex + 1];
  const snapped = snapFn(targetPt.x, targetPt.y);
  const isHorizontal = Math.abs(a.y - b.y) <= Math.abs(a.x - b.x);
  const pts = poly.map((p) => ({ ...p }));

  if (segIndex > 0 && segIndex < pts.length - 2) {
    if (isHorizontal) {
      pts[segIndex].y = snapped.y;
      pts[segIndex + 1].y = snapped.y;
    } else {
      pts[segIndex].x = snapped.x;
      pts[segIndex + 1].x = snapped.x;
    }
    const simplified = simplifyWireVertices(pts);
    return simplified.length > 2 ? simplified.slice(1, -1) : [];
  }

  if (pts.length === 2) {
    if (isHorizontal) {
      const next = [
        { x: a.x, y: a.y },
        { x: a.x, y: snapped.y },
        { x: b.x, y: snapped.y },
        { x: b.x, y: b.y },
      ];
      const simplified = simplifyWireVertices(next);
      return simplified.length > 2 ? simplified.slice(1, -1) : [];
    }
    const next = [
      { x: a.x, y: a.y },
      { x: snapped.x, y: a.y },
      { x: snapped.x, y: b.y },
      { x: b.x, y: b.y },
    ];
    const simplified = simplifyWireVertices(next);
    return simplified.length > 2 ? simplified.slice(1, -1) : [];
  }

  // Segment touches start or end pin: translate the entire segment cleanly as one piece (never split at midpoint)
  if (segIndex === 0) {
    const rest = pts.slice(2);
    const next = isHorizontal
      ? [{ x: a.x, y: a.y }, { x: a.x, y: snapped.y }, { x: b.x, y: snapped.y }, ...rest]
      : [{ x: a.x, y: a.y }, { x: snapped.x, y: a.y }, { x: snapped.x, y: b.y }, ...rest];
    const simplified = simplifyWireVertices(next);
    return simplified.length > 2 ? simplified.slice(1, -1) : [];
  } else {
    // segIndex === pts.length - 2 (touches end pin b)
    const head = pts.slice(0, -2);
    const next = isHorizontal
      ? [...head, { x: a.x, y: snapped.y }, { x: b.x, y: snapped.y }, { x: b.x, y: b.y }]
      : [...head, { x: snapped.x, y: a.y }, { x: snapped.x, y: b.y }, { x: b.x, y: b.y }];
    const simplified = simplifyWireVertices(next);
    return simplified.length > 2 ? simplified.slice(1, -1) : [];
  }
}

/**
 * Computes new intermediate `bendPoints` when dragging corner vertex `vertexIndex` (1..poly.length-2).
 */
export function computeMovedCornerBendPoints(
  poly: readonly Point2D[],
  vertexIndex: number,
  targetPt: Point2D,
  snapFn: (x: number, y: number) => Point2D = (x, y) => ({ x, y })
): Point2D[] {
  if (vertexIndex <= 0 || vertexIndex >= poly.length - 1) {
    return poly.length > 2 ? poly.slice(1, -1) : [];
  }
  const snapped = snapFn(targetPt.x, targetPt.y);
  const pts = poly.map((p) => ({ ...p }));
  const prev = pts[vertexIndex - 1];
  const curr = pts[vertexIndex];
  const next = pts[vertexIndex + 1];

  const prevHorizontal = Math.abs(prev.y - curr.y) <= Math.abs(prev.x - curr.x);
  const nextHorizontal = Math.abs(curr.y - next.y) <= Math.abs(curr.x - next.x);

  if (vertexIndex - 1 > 0) {
    if (prevHorizontal) {
      pts[vertexIndex - 1].y = snapped.y;
    } else {
      pts[vertexIndex - 1].x = snapped.x;
    }
  }
  if (vertexIndex + 1 < pts.length - 1) {
    if (nextHorizontal) {
      pts[vertexIndex + 1].y = snapped.y;
    } else {
      pts[vertexIndex + 1].x = snapped.x;
    }
  }
  pts[vertexIndex] = { x: snapped.x, y: snapped.y };
  const simplified = simplifyWireVertices(pts);
  return simplified.length > 2 ? simplified.slice(1, -1) : [];
}

/**
 * Splits a wire's polyline bend points at a junction node on segment `segIndex`.
 */
export function splitWireBendPointsAtPoint(
  poly: readonly Point2D[],
  splitPt: Point2D,
  segIndex: number
): { before: Point2D[]; after: Point2D[] } {
  if (poly.length <= 2) {
    return { before: [], after: [] };
  }
  const clampedSeg = Math.max(0, Math.min(poly.length - 2, segIndex));
  const beforeRaw = simplifyWireVertices([...poly.slice(0, clampedSeg + 1), splitPt]);
  const afterRaw = simplifyWireVertices([splitPt, ...poly.slice(clampedSeg + 1)]);
  return {
    before: beforeRaw.length > 2 ? beforeRaw.slice(1, -1) : [],
    after: afterRaw.length > 2 ? afterRaw.slice(1, -1) : [],
  };
}

