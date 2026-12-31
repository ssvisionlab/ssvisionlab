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
  if (id.includes('current')) return 'I';
  if (id.includes('battery') || id.includes('voltage') || id.includes('source') || id.includes('vcc') || id.includes('power')) return 'V';
  if (id.includes('crystal') || id.includes('oscillator')) return 'Y';
  if (id === 'port') return 'P';
  if (id.includes('connector') || id.includes('header') || id.includes('pin_')) return 'J';
  if (
    id === 'and' ||
    id === 'or' ||
    id === 'nand' ||
    id === 'nor' ||
    id === 'xor' ||
    id === 'xnor' ||
    id === 'not' ||
    id === 'inverter' ||
    id === 'buffer' ||
    id === 'buf' ||
    id === 'tri_state_buffer' ||
    id === 'and_gate' ||
    id === 'or_gate' ||
    id === 'nand_gate' ||
    id === 'nor_gate' ||
    id === 'xor_gate' ||
    id === 'xnor_gate' ||
    id === 'not_gate' ||
    id === 'buffer_gate'
  ) {
    return 'G';
  }
  return 'U';
}

const SI_PREFIX_SCALES: ReadonlyArray<{ prefix: string; scale: number }> = [
  { prefix: 'G', scale: 1e9 },
  { prefix: 'M', scale: 1e6 },
  { prefix: 'k', scale: 1e3 },
  { prefix: '', scale: 1 },
  { prefix: 'm', scale: 1e-3 },
  { prefix: 'µ', scale: 1e-6 },
  { prefix: 'n', scale: 1e-9 },
  { prefix: 'p', scale: 1e-12 },
];

const INPUT_PREFIX_MULTIPLIERS: Record<string, number> = {
  G: 1e9,
  M: 1e6,
  k: 1e3,
  K: 1e3,
  m: 1e-3,
  u: 1e-6,
  µ: 1e-6,
  μ: 1e-6,
  n: 1e-9,
  p: 1e-12,
};

function formatCompactNumber(val: number): string {
  if (val === 0) return '0';
  const rounded = Number(val.toPrecision(3));
  return String(rounded).replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
}

/**
 * Formats electrical engineering values compactly with SI prefixes on the canvas:
 *   1000Ω -> 1kΩ, 10000Ω -> 10kΩ, 0.0001F -> 100µF, 2200 -> 2.2kΩ, 100uF -> 100µF.
 * Non-numeric values (e.g. "LM358", "RED", "2N2222") are returned unchanged.
 */
export function formatEngineeringSI(raw: unknown, defaultUnit: string = ''): string {
  if (raw === undefined || raw === null) return '';
  const text = String(raw).trim();
  if (!text) return '';

  // Match optional signed number (including scientific notation) + optional SI prefix + optional unit
  const normalized = text
    .replace(/ohms?/gi, 'Ω')
    .replace(/μ/g, 'µ');

  const match = normalized.match(/^([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s*([GMkKmuµnp]?)\s*(Ω|F|H|V|A|Hz|W)?$/i);
  if (!match) {
    // Preserve non-numeric labels (part numbers, colors, names) as-is
    return text;
  }

  const numericPart = parseFloat(match[1]);
  if (!Number.isFinite(numericPart)) return text;

  const prefixChar = match[2] || '';
  const rawUnit = match[3] || '';
  let unit = defaultUnit;
  if (rawUnit) {
    if (rawUnit.toLowerCase() === 'hz') unit = 'Hz';
    else if (rawUnit === 'Ω' || rawUnit === 'F' || rawUnit === 'H' || rawUnit === 'V' || rawUnit === 'A' || rawUnit === 'W') unit = rawUnit;
    else unit = rawUnit.toUpperCase();
  }

  // Require a known unit to scale with SI prefixes
  if (!unit) return text;

  // Guard against misreading "100m" (100 meters or unknown) when unit is missing
  const prefixScale = prefixChar ? (INPUT_PREFIX_MULTIPLIERS[prefixChar] ?? 1) : 1;
  const baseValue = numericPart * prefixScale;
  const abs = Math.abs(baseValue);

  if (abs === 0) return `0${unit}`;

  // Choose the cleanest SI prefix
  for (const tier of SI_PREFIX_SCALES) {
    // Keep voltage neatly in V/mV/kV rather than nV/pV unless tiny
    if (unit === 'V' && tier.scale < 1e-3 && abs >= 1e-3) continue;
    if (abs >= tier.scale * 0.999999) {
      const scaled = baseValue / tier.scale;
      return `${formatCompactNumber(scaled)}${tier.prefix}${unit}`;
    }
  }

  return `${formatCompactNumber(baseValue / 1e-12)}p${unit}`;
}

/**
 * Formats the dynamic primary electrical value shown below a schematic symbol (KiCad style).
 */
export function resolveComponentValue(comp: AnnotatableComponent): string {
  const props = comp.properties || {};
  const electrical = (props.electrical && typeof props.electrical === 'object') ? props.electrical : {};
  const id = (comp.definitionId || '').toLowerCase();

  const pick = (key: string): unknown => {
    if (props[key] !== undefined && String(props[key]).trim() !== '') return props[key];
    if (electrical[key] !== undefined && String(electrical[key]).trim() !== '') return electrical[key];
    return undefined;
  };

  if (id.includes('ground') || id === 'gnd' || id === 'port') {
    return '';
  }

  const defaultUnitForId =
    id.includes('resistor') || id.includes('potentiometer')
      ? 'Ω'
      : id.includes('capacitor')
        ? 'F'
        : id.includes('inductor')
          ? 'H'
          : id.includes('current')
            ? 'A'
            : id.includes('voltage') || id.includes('battery')
              ? 'V'
              : id.includes('crystal') || id.includes('oscillator')
                ? 'Hz'
                : '';

  const explicitVal = pick('value');
  if (explicitVal !== undefined) {
    return formatEngineeringSI(explicitVal, defaultUnitForId);
  }
  const resistance = pick('resistance');
  if (resistance !== undefined) {
    return formatEngineeringSI(resistance, 'Ω');
  }
  const totalResistance = pick('total_resistance');
  if (totalResistance !== undefined) {
    return formatEngineeringSI(totalResistance, 'Ω');
  }
  const capacitance = pick('capacitance');
  if (capacitance !== undefined) {
    return formatEngineeringSI(capacitance, 'F');
  }
  const inductance = pick('inductance');
  if (inductance !== undefined) {
    return formatEngineeringSI(inductance, 'H');
  }
  const voltage = pick('voltage');
  if (voltage !== undefined) {
    return formatEngineeringSI(voltage, 'V');
  }
  const amplitude = pick('amplitude');
  if (amplitude !== undefined) {
    return formatEngineeringSI(amplitude, 'V');
  }
  const current = pick('current');
  if (current !== undefined) {
    return formatEngineeringSI(current, 'A');
  }
  const frequency = pick('frequency');
  if (frequency !== undefined) {
    return formatEngineeringSI(frequency, 'Hz');
  }
  const partNumber = pick('partNumber');
  if (partNumber !== undefined) {
    return String(partNumber).trim();
  }
  const model = pick('model');
  if (model !== undefined) {
    return String(model).trim();
  }

  // Sensible defaults matching KiCad clarity when a newly placed component has no explicit value yet
  if (id.includes('resistor')) return '10kΩ';
  if (id.includes('capacitor')) return '100nF';
  if (id.includes('inductor')) return '10µH';
  if (id.includes('battery')) return '9V';
  if (id.includes('dc_voltage') || id.includes('ac_voltage') || id.includes('voltage_source')) return '5V';
  if (id.includes('dc_current') || id.includes('ac_current') || id.includes('current_source')) return '1mA';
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

function computeSingleNetJunctionDots(
  polylines: readonly (readonly Point2D[])[],
  extraAnchorPoints: readonly Point2D[],
  tolerance: number
): Point2D[] {
  const segments: Array<{ polyIdx: number; a: Point2D; b: Point2D; horiz: boolean; vert: boolean }> = [];
  const rawAnchors: Point2D[] = [];
  const cleanPolys: Point2D[][] = [];

  for (let pIdx = 0; pIdx < polylines.length; pIdx++) {
    const clean = dedupePolylinePoints(polylines[pIdx]);
    cleanPolys.push(clean);
    if (clean.length < 2) continue;
    rawAnchors.push(clean[0], clean[clean.length - 1]);
    for (let i = 0; i < clean.length - 1; i++) {
      const a = clean[i];
      const b = clean[i + 1];
      if (Math.hypot(b.x - a.x, b.y - a.y) < 1) continue;
      segments.push({
        polyIdx: pIdx,
        a,
        b,
        horiz: Math.abs(a.y - b.y) <= tolerance,
        vert: Math.abs(a.x - b.x) <= tolerance,
      });
    }
  }

  // Also include interior vertices of a polyline that touch a DIFFERENT polyline's segment in the same net
  // (catches bus T-junctions where a corner or jog taps a straight bus wire)
  for (let pIdx = 0; pIdx < cleanPolys.length; pIdx++) {
    const clean = cleanPolys[pIdx];
    for (let vIdx = 1; vIdx < clean.length - 1; vIdx++) {
      const pt = clean[vIdx];
      const touchesOther = segments.some((seg) => {
        if (seg.polyIdx === pIdx) return false;
        if (seg.horiz) {
          const y = (seg.a.y + seg.b.y) / 2;
          const minX = Math.min(seg.a.x, seg.b.x);
          const maxX = Math.max(seg.a.x, seg.b.x);
          return Math.abs(pt.y - y) <= tolerance && pt.x >= minX - tolerance && pt.x <= maxX + tolerance;
        }
        if (seg.vert) {
          const x = (seg.a.x + seg.b.x) / 2;
          const minY = Math.min(seg.a.y, seg.b.y);
          const maxY = Math.max(seg.a.y, seg.b.y);
          return Math.abs(pt.x - x) <= tolerance && pt.y >= minY - tolerance && pt.y <= maxY + tolerance;
        }
        return false;
      });
      if (touchesOther) {
        rawAnchors.push(pt);
      }
    }
  }

  for (const pt of extraAnchorPoints) {
    const touchesNet = segments.some((seg) => {
      if (seg.horiz) {
        const y = (seg.a.y + seg.b.y) / 2;
        const minX = Math.min(seg.a.x, seg.b.x);
        const maxX = Math.max(seg.a.x, seg.b.x);
        return Math.abs(pt.y - y) <= tolerance && pt.x >= minX - tolerance && pt.x <= maxX + tolerance;
      }
      if (seg.vert) {
        const x = (seg.a.x + seg.b.x) / 2;
        const minY = Math.min(seg.a.y, seg.b.y);
        const maxY = Math.max(seg.a.y, seg.b.y);
        return Math.abs(pt.x - x) <= tolerance && pt.y >= minY - tolerance && pt.y <= maxY + tolerance;
      }
      return Math.hypot(seg.a.x - pt.x, seg.a.y - pt.y) <= tolerance ||
        Math.hypot(seg.b.x - pt.x, seg.b.y - pt.y) <= tolerance;
    });
    if (touchesNet) {
      rawAnchors.push(pt);
    }
  }

  // Dedupe candidate anchor coordinates within tolerance WITHOUT destructively rounding first
  const candidates: Point2D[] = [];
  for (const pt of rawAnchors) {
    if (!candidates.some((c) => Math.hypot(c.x - pt.x, c.y - pt.y) <= tolerance)) {
      candidates.push({ x: pt.x, y: pt.y });
    }
  }

  const junctions: Point2D[] = [];
  for (const pt of candidates) {
    const dirs = new Set<'L' | 'R' | 'U' | 'D'>();

    for (const seg of segments) {
      const { a, b, horiz, vert } = seg;
      if (horiz) {
        const y = (a.y + b.y) / 2;
        if (Math.abs(pt.y - y) <= tolerance) {
          const minX = Math.min(a.x, b.x);
          const maxX = Math.max(a.x, b.x);
          if (pt.x >= minX - tolerance && pt.x <= maxX + tolerance) {
            if (minX < pt.x - tolerance) dirs.add('L');
            if (maxX > pt.x + tolerance) dirs.add('R');
          }
        }
      } else if (vert) {
        const x = (a.x + b.x) / 2;
        if (Math.abs(pt.x - x) <= tolerance) {
          const minY = Math.min(a.y, b.y);
          const maxY = Math.max(a.y, b.y);
          if (pt.y >= minY - tolerance && pt.y <= maxY + tolerance) {
            if (minY < pt.y - tolerance) dirs.add('U');
            if (maxY > pt.y + tolerance) dirs.add('D');
          }
        }
      } else {
        const distA = Math.hypot(a.x - pt.x, a.y - pt.y);
        const distB = Math.hypot(b.x - pt.x, b.y - pt.y);
        if (distA <= tolerance || distB <= tolerance) {
          const other = distA <= tolerance ? b : a;
          const dx = other.x - pt.x;
          const dy = other.y - pt.y;
          if (Math.hypot(dx, dy) > tolerance) {
            if (Math.abs(dx) >= Math.abs(dy)) {
              dirs.add(dx < 0 ? 'L' : 'R');
            } else {
              dirs.add(dy < 0 ? 'U' : 'D');
            }
          }
        }
      }
    }

    if (dirs.size >= 3) {
      junctions.push({
        x: Math.round(pt.x * 100) / 100,
        y: Math.round(pt.y * 100) / 100,
      });
    }
  }

  return junctions;
}

/**
 * Detects true electrical junction dot locations where 3 or more distinct wire directions
 * of the SAME electrical net meet at a wire endpoint, bus T-junction, or anchor coordinate.
 *
 * Strictly NEVER returns a point for:
 * - 2-segment 90° wire bends
 * - Straight-through collinear wire joins
 * - Unconnected wire crossings (different nets)
 */
export function computeWireJunctionDots(
  polylines: readonly (readonly Point2D[])[],
  extraAnchorPoints: readonly Point2D[] = [],
  tolerance: number = 2.5,
  netKeys?: readonly (string | undefined)[]
): Point2D[] {
  if (!netKeys || netKeys.length !== polylines.length) {
    return computeSingleNetJunctionDots(polylines, extraAnchorPoints, tolerance);
  }

  const byNet = new Map<string, Array<readonly Point2D[]>>();
  for (let i = 0; i < polylines.length; i++) {
    const key = netKeys[i] && String(netKeys[i]).trim() ? String(netKeys[i]).trim() : `__wire_${i}`;
    const list = byNet.get(key) || [];
    list.push(polylines[i]);
    byNet.set(key, list);
  }

  const allJunctions: Point2D[] = [];
  for (const netPolys of byNet.values()) {
    const netDots = computeSingleNetJunctionDots(netPolys, extraAnchorPoints, tolerance);
    for (const d of netDots) {
      if (!allJunctions.some((existing) => Math.hypot(existing.x - d.x, existing.y - d.y) <= tolerance)) {
        allJunctions.push(d);
      }
    }
  }
  return allJunctions;
}

/**
 * Computes a clean grid-snapped world position for an auto-created wire_junction
 * placed 1 grid step outward from a component pin along the dominant outward axis.
 * Avoids colliding with existing occupied component/junction coordinates.
 */
export function computeAutoJunctionPosition(
  pinPos: Point2D,
  componentCenter: Point2D,
  otherEndPos: Point2D,
  gridSize: number = 20,
  occupiedPositions: readonly Point2D[] = []
): Point2D {
  const snap = (v: number) => Math.round(v / gridSize) * gridSize;

  let dx = pinPos.x - componentCenter.x;
  let dy = pinPos.y - componentCenter.y;
  if (Math.hypot(dx, dy) < 1) {
    dx = otherEndPos.x - pinPos.x;
    dy = otherEndPos.y - pinPos.y;
  }

  let ux = 0;
  let uy = 0;
  if (Math.abs(dx) >= Math.abs(dy)) {
    ux = dx >= 0 ? 1 : -1;
  } else {
    uy = dy >= 0 ? 1 : -1;
  }

  // Orthogonal fallback directions around the pin
  const candidates: Point2D[] = [
    { x: snap(pinPos.x + ux * gridSize), y: snap(pinPos.y + uy * gridSize) },
    { x: snap(pinPos.x + ux * gridSize * 2), y: snap(pinPos.y + uy * gridSize * 2) },
    { x: snap(pinPos.x - uy * gridSize), y: snap(pinPos.y + ux * gridSize) },
    { x: snap(pinPos.x + uy * gridSize), y: snap(pinPos.y - ux * gridSize) },
    { x: snap(pinPos.x - ux * gridSize), y: snap(pinPos.y - uy * gridSize) },
  ];

  const isFree = (pt: Point2D) =>
    Math.hypot(pt.x - pinPos.x, pt.y - pinPos.y) >= gridSize * 0.5 &&
    !occupiedPositions.some((occ) => Math.hypot(occ.x - pt.x, occ.y - pt.y) < gridSize * 0.45);

  return candidates.find(isFree) || candidates[0];
}

export interface MultiWirePinGroup {
  componentId: string;
  pinName: string;
  wireIds: string[];
}

/**
 * Returns every non-junction component pin that has 2 or more wires connected directly to it.
 */
export function findMultiWireComponentPins(
  wires: ReadonlyArray<{ id: string; from: string; fromPin: string; to: string; toPin: string }>,
  isJunctionComponentId: (componentId: string) => boolean
): MultiWirePinGroup[] {
  const byPin = new Map<string, MultiWirePinGroup>();
  for (const w of wires) {
    const endpoints: Array<[string, string]> = [
      [w.from, w.fromPin],
      [w.to, w.toPin],
    ];
    for (const [compId, pinName] of endpoints) {
      if (!compId || !pinName || isJunctionComponentId(compId)) continue;
      const key = `${compId}::${pinName}`;
      let group = byPin.get(key);
      if (!group) {
        group = { componentId: compId, pinName, wireIds: [] };
        byPin.set(key, group);
      }
      if (!group.wireIds.includes(w.id)) {
        group.wireIds.push(w.id);
      }
    }
  }
  return Array.from(byPin.values()).filter((g) => g.wireIds.length >= 2);
}

/**
 * Formats an orthogonal polyline as an SVG path string with small upward semicircular
 * bridge/jump arcs wherever a horizontal segment crosses strictly through a vertical
 * segment of another wire (indicating no electrical connection at the crossing).
 */
export function buildSvgPathWithJumps(
  points: readonly Point2D[],
  otherPolylines: readonly (readonly Point2D[])[],
  jumpRadius: number = 6,
  junctionPoints: readonly Point2D[] = []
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
        const overlapsJunction = junctionPoints.some(
          (jp) => Math.hypot(jp.x - v.x, jp.y - segY) <= jumpRadius + 4
        );
        if (!overlapsJunction) {
          rawCrossings.push(v.x);
        }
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

  // Outer perimeter highways stay snug around dense clusters instead of flaring out wildly
  xCoords.push(minObsX - clearance, maxObsX + clearance);
  yCoords.push(minObsY - clearance, maxObsY + clearance);

  // Add clean 20px-grid-snapped escape lines near start, end, and obstacles so wires prefer clean grid lanes
  const snap20 = (v: number) => Math.round(v / 20) * 20;
  for (const r of interiorObstacles) {
    xCoords.push(snap20(r.x - 14), snap20(r.x + r.width + 14));
    yCoords.push(snap20(r.y - 14), snap20(r.y + r.height + 14));
  }
  const step = 20;
  for (let k = 1; k <= 3; k++) {
    xCoords.push(
      snap20(start.x) - step * k,
      snap20(start.x) + step * k,
      snap20(end.x) - step * k,
      snap20(end.x) + step * k
    );
    yCoords.push(
      snap20(start.y) - step * k,
      snap20(start.y) + step * k,
      snap20(end.y) - step * k,
      snap20(end.y) + step * k
    );
  }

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

  const bendPenalty = 80;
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
 * Returns every pin coordinate that does not match `start` or `end` (within `tol` px).
 */
export function filterForeignPins(
  allPins: readonly Point2D[],
  start: Point2D,
  end: Point2D,
  tol: number = 2
): Point2D[] {
  if (!allPins || allPins.length === 0) return [];
  return allPins.filter(
    (p) =>
      Math.hypot(p.x - start.x, p.y - start.y) > tol &&
      Math.hypot(p.x - end.x, p.y - end.y) > tol
  );
}

export interface PinKeepoutInfo {
  /** World coordinate of the outer connectable pin tip (where wires attach). */
  tip: Point2D;
  /** Optional world coordinate where the pin lead attaches to the component body edge. */
  anchor?: Point2D;
  /** Optional outward unit direction vector away from the component body (e.g. {-1, 0} for left pin). */
  outward?: Point2D;
}

function expandRect(rect: Rect2D, margin: number): Rect2D {
  return {
    x: rect.x - margin,
    y: rect.y - margin,
    width: rect.width + margin * 2,
    height: rect.height + margin * 2,
  };
}

/**
 * Builds keepout rectangles around foreign pins so no wire ever passes over
 * or crowds an unrelated pin tip or unconnected pin circle (e.g. Q0 dropping across Q1..Q3 or EN).
 */
function buildPinKeepoutRects(pins: readonly Point2D[], halfSize: number = 6): Rect2D[] {
  return pins.map((p) => ({
    x: p.x - halfSize,
    y: p.y - halfSize,
    width: halfSize * 2,
    height: halfSize * 2,
  }));
}

/**
 * Builds keepout rectangles covering the full metal lead segment between a pin's tip
 * and its body anchor so foreign wires never cut across `D`, `CLK`, `EN`, `K`, or `Q̅` leads.
 */
function buildPinLeadKeepoutRects(
  pinKeepouts: readonly PinKeepoutInfo[],
  start: Point2D,
  end: Point2D,
  halfThick: number = 3.5,
  tol: number = 2
): Rect2D[] {
  const rects: Rect2D[] = [];
  for (const pk of pinKeepouts) {
    const isStart = Math.hypot(pk.tip.x - start.x, pk.tip.y - start.y) <= tol;
    const isEnd = Math.hypot(pk.tip.x - end.x, pk.tip.y - end.y) <= tol;
    if (isStart || isEnd) continue;
    if (pk.anchor) {
      const minX = Math.min(pk.tip.x, pk.anchor.x) - halfThick;
      const maxX = Math.max(pk.tip.x, pk.anchor.x) + halfThick;
      const minY = Math.min(pk.tip.y, pk.anchor.y) - halfThick;
      const maxY = Math.max(pk.tip.y, pk.anchor.y) + halfThick;
      rects.push({ x: minX, y: minY, width: maxX - minX, height: maxY - minY });
    } else {
      rects.push({
        x: pk.tip.x - halfThick,
        y: pk.tip.y - halfThick,
        width: halfThick * 2,
        height: halfThick * 2,
      });
    }
  }
  return rects;
}

/**
 * Builds obstacle rectangles with a visual body margin (`bodyMargin` px) so wires
 * never ride directly along the rounded white border stroke of an IC body.
 * Falls back to `shrinkRect(r, 1)` only if a wire endpoint sits on/inside `r` expanded.
 */
function buildPaddedBodyObstacles(
  obstacles: readonly Rect2D[],
  start: Point2D,
  end: Point2D,
  bodyMargin: number = 6
): Rect2D[] {
  const out: Rect2D[] = [];
  for (const r of obstacles) {
    const expanded = expandRect(r, bodyMargin);
    if (!pointInsideOrOnRect(start, expanded, 0.5) && !pointInsideOrOnRect(end, expanded, 0.5)) {
      out.push(expanded);
    } else {
      const shrunk = shrinkRect(r, 1);
      if (shrunk) out.push(shrunk);
    }
  }
  return out;
}

function findMatchingPinKeepout(
  pt: Point2D,
  pinKeepouts: readonly PinKeepoutInfo[],
  tol: number = 2
): PinKeepoutInfo | undefined {
  return pinKeepouts.find(
    (pk) => pk.outward && Math.hypot(pk.tip.x - pt.x, pk.tip.y - pt.y) <= tol
  );
}

/**
 * Computes a clean outward grid-stepped stub point just off a pin tip along its
 * natural exit axis (left pin exits left, right pin exits right, etc.).
 */
function computePinOutwardStub(
  pinPt: Point2D,
  outward: Point2D | undefined,
  blockedRects: readonly Rect2D[],
  step: number = 20
): Point2D {
  if (!outward || (Math.abs(outward.x) < 0.1 && Math.abs(outward.y) < 0.1)) {
    return pinPt;
  }
  const steps = Array.from(
    new Set([step, Math.round(step * 0.7), Math.max(8, Math.round(step * 0.45)), 7])
  );
  for (const dist of steps) {
    const cand = { x: pinPt.x + outward.x * dist, y: pinPt.y + outward.y * dist };
    if (
      !blockedRects.some((r) => pointInsideOrOnRect(cand, r, 0)) &&
      !blockedRects.some((r) => segmentIntersectsRect(pinPt, cand, r))
    ) {
      return cand;
    }
  }
  return pinPt;
}

/**
 * Computes the exact orthogonal Manhattan polyline vertices for a wire,
 * guaranteeing obstacle-free outer routing around component bodies (with visual margin),
 * pin tips, full pin leads, and (when space permits) IC top headers.
 */
export function getRoutedWirePoints(
  start: Point2D,
  end: Point2D,
  bendPoints: readonly Point2D[] = [],
  obstacles: readonly Rect2D[] = [],
  clearance: number = 14,
  avoidPins: readonly Point2D[] = [],
  pinKeepouts: readonly PinKeepoutInfo[] = [],
  headerKeepouts: readonly Rect2D[] = []
): Point2D[] {
  const paddedBodies = buildPaddedBodyObstacles(obstacles, start, end, 6);
  const interiorObstacles = obstacles
    .map((r) => shrinkRect(r, 1))
    .filter((r): r is Rect2D => r !== null);

  const nonEndObstacles = obstacles.filter((r) => {
    const onStart = pointInsideOrOnRect(start, r, 1);
    const onEnd = pointInsideOrOnRect(end, r, 1);
    return !onStart && !onEnd;
  });

  const foreignPins = filterForeignPins(avoidPins, start, end);
  const foreignPinRects = buildPinKeepoutRects(foreignPins, 6);
  const foreignLeadRects = buildPinLeadKeepoutRects(pinKeepouts, start, end, 3.5);
  const pinAndLeadRects = [...foreignPinRects, ...foreignLeadRects];

  const strictObstacles =
    pinAndLeadRects.length > 0 ? [...paddedBodies, ...pinAndLeadRects] : paddedBodies;
  const activeHeaders = headerKeepouts.filter(
    (h) => !pointInsideOrOnRect(start, h, 0.5) && !pointInsideOrOnRect(end, h, 0.5)
  );
  const strictWithHeaders =
    activeHeaders.length > 0 ? [...strictObstacles, ...activeHeaders] : strictObstacles;

  // Resolve outward pin exit/entry directions so wires never hug the body or drop across sibling pins
  const startPk = findMatchingPinKeepout(start, pinKeepouts);
  const endPk = findMatchingPinKeepout(end, pinKeepouts);

  const segmentExitsCleanly = (a: Point2D, b: Point2D, outward: Point2D | undefined): boolean => {
    if (!outward) return true;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.5) return true;
    return (dx * outward.x + dy * outward.y) / len > 0.25;
  };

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
      simplified.length >= 2 &&
      (obstacles.length > 0 || pinAndLeadRects.length > 0) &&
      (
        !segmentExitsCleanly(simplified[0], simplified[1], startPk?.outward) ||
        !segmentExitsCleanly(
          simplified[simplified.length - 1],
          simplified[simplified.length - 2],
          endPk?.outward
        ) ||
        simplified.some((segA, idx) => {
          if (idx >= simplified.length - 1) return false;
          const segB = simplified[idx + 1];
          if (pinAndLeadRects.some((pinRect) => segmentIntersectsRect(segA, segB, pinRect))) {
            return true;
          }
          if (nonEndObstacles.some((obs) => segmentIntersectsRect(segA, segB, obs))) {
            return true;
          }
          if (paddedBodies.some((obs) => segmentIntersectsRect(segA, segB, obs))) {
            return true;
          }
          return false;
        })
      );

    if (!blocked) {
      return simplified;
    }
  }

  // Direct aligned straight wire facing outward wins immediately when completely clear
  if (
    (Math.abs(start.x - end.x) < 0.5 || Math.abs(start.y - end.y) < 0.5) &&
    segmentExitsCleanly(start, end, startPk?.outward) &&
    segmentExitsCleanly(end, start, endPk?.outward) &&
    !polylineHitsAnyObstacle([start, end], strictObstacles) &&
    !polylineHitsAnyObstacle([start, end], nonEndObstacles)
  ) {
    return simplifyWireVertices([start, end]);
  }

  // Compute outward stub endpoints for pins with known body-exit direction
  const startStub = computePinOutwardStub(start, startPk?.outward, strictObstacles, 20);
  const endStub = computePinOutwardStub(end, endPk?.outward, strictObstacles, 20);
  const hasStartStub = Math.hypot(startStub.x - start.x, startStub.y - start.y) > 0.5;
  const hasEndStub = Math.hypot(endStub.x - end.x, endStub.y - end.y) > 0.5;

  const wrapWithStubs = (inner: Point2D[]): Point2D[] =>
    simplifyWireVertices([
      ...(hasStartStub ? [start] : []),
      ...inner,
      ...(hasEndStub ? [end] : []),
    ]);

  // 1. Fast path: simple direct / 1-bend / 2-bend orthogonal routes between outward stubs
  const midX = (startStub.x + endStub.x) / 2;
  const midY = (startStub.y + endStub.y) / 2;
  const rawInnerCandidates: Point2D[][] = [
    [startStub, { x: endStub.x, y: startStub.y }, endStub],
    [startStub, { x: startStub.x, y: endStub.y }, endStub],
    [startStub, { x: midX, y: startStub.y }, { x: midX, y: endStub.y }, endStub],
    [startStub, { x: startStub.x, y: midY }, { x: endStub.x, y: midY }, endStub],
  ];
  if (Math.abs(startStub.x - endStub.x) < 0.5 || Math.abs(startStub.y - endStub.y) < 0.5) {
    rawInnerCandidates.unshift([startStub, endStub]);
  }

  // Add outward 1G/2G/3G stub candidates so wires leaving a stacked IC pin bank clear sibling pins cleanly
  if (pinAndLeadRects.length > 0) {
    const step = 20;
    for (let k = 1; k <= 3; k++) {
      const off = step * k;
      rawInnerCandidates.push(
        [startStub, { x: startStub.x + off, y: startStub.y }, { x: startStub.x + off, y: endStub.y }, endStub],
        [startStub, { x: startStub.x - off, y: startStub.y }, { x: startStub.x - off, y: endStub.y }, endStub],
        [startStub, { x: startStub.x, y: startStub.y + off }, { x: endStub.x, y: startStub.y + off }, endStub],
        [startStub, { x: startStub.x, y: startStub.y - off }, { x: endStub.x, y: startStub.y - off }, endStub]
      );
    }
  }

  const simpleCandidates = rawInnerCandidates.map(wrapWithStubs);

  const exitsOk = (pts: Point2D[]) =>
    pts.length < 2 ||
    (segmentExitsCleanly(pts[0], pts[1], startPk?.outward) &&
      segmentExitsCleanly(pts[pts.length - 1], pts[pts.length - 2], endPk?.outward));

  // First try strictly avoiding bodies + leads + headers
  const clearSimpleWithHeaders =
    activeHeaders.length > 0
      ? simpleCandidates
          .filter(
            (pts) =>
              exitsOk(pts) &&
              !polylineHitsAnyObstacle(pts, strictWithHeaders) &&
              !polylineHitsAnyObstacle(pts, nonEndObstacles)
          )
          .sort((a, b) => polylineLength(a) - polylineLength(b))
      : [];
  if (clearSimpleWithHeaders.length > 0) {
    return clearSimpleWithHeaders[0];
  }

  // Next try strictly avoiding bodies + leads (header may be skipped only if no header-clear L/Z exists)
  const clearSimple = simpleCandidates
    .filter(
      (pts) =>
        exitsOk(pts) &&
        !polylineHitsAnyObstacle(pts, strictObstacles) &&
        !polylineHitsAnyObstacle(pts, nonEndObstacles)
    )
    .sort((a, b) => polylineLength(a) - polylineLength(b));

  if (clearSimple.length > 0 && activeHeaders.length === 0) {
    return clearSimple[0];
  }

  // 2. Host-box outward stubbing (crucial when pins are near/inside board frames or component edges)
  const startHosts = obstacles.filter((r) => pointInsideOrOnRect(start, r, 1));
  const endHosts = obstacles.filter((r) => pointInsideOrOnRect(end, r, 1));

  const exitPt = hasStartStub
    ? startStub
    : computeOutwardExitPoint(start, startHosts, nonEndObstacles, end, clearance);
  const entryPt = hasEndStub
    ? endStub
    : computeOutwardExitPoint(end, endHosts, nonEndObstacles, start, clearance);

  // If the only issue was colliding obstacles along simple path, test fast outer detours around hitting cluster
  const hitting = nonEndObstacles.filter((r) =>
    simpleCandidates.slice(0, 5).some((pts) => polylineHitsAnyObstacle(pts, [r]))
  );
  if (hitting.length > 0 && startHosts.length === 0 && endHosts.length === 0 && !hasStartStub && !hasEndStub) {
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
      .filter((pts) => !polylineHitsAnyObstacle(pts, strictObstacles))
      .sort((a, b) => polylineLength(a) - polylineLength(b));
    if (clearDetours.length > 0) {
      return simplifyWireVertices(clearDetours[0]);
    }
  }

  // 3. Full orthogonal channel A* routing strictly on the outside of every body, lead, pin, and header
  const assembleAstar = (body: Point2D[]) =>
    simplifyWireVertices([
      start,
      ...(Math.hypot(exitPt.x - start.x, exitPt.y - start.y) > 0.5 ? [exitPt] : []),
      ...body.slice(1, -1),
      ...(Math.hypot(entryPt.x - end.x, entryPt.y - end.y) > 0.5 ? [entryPt] : []),
      end,
    ]);

  if (activeHeaders.length > 0) {
    const astarWithHeaders = routeOrthogonalAStar(exitPt, entryPt, strictWithHeaders, clearance);
    if (astarWithHeaders) {
      return assembleAstar(astarWithHeaders);
    }
  }

  // If header-avoiding A* wasn't possible, prefer a clean simple route over a twisty detour
  if (clearSimple.length > 0) {
    return clearSimple[0];
  }

  const astarBody = routeOrthogonalAStar(exitPt, entryPt, strictObstacles, clearance);
  if (astarBody) {
    return assembleAstar(astarBody);
  }

  // Retry A* with minimal 1px body inset (still strictly preserving pin + lead keepouts!)
  if (pinAndLeadRects.length > 0) {
    const tightPinObs = [...interiorObstacles, ...pinAndLeadRects];
    const astarTight = routeOrthogonalAStar(exitPt, entryPt, tightPinObs, clearance);
    if (astarTight) {
      return assembleAstar(astarTight);
    }
  }

  // Retry A* ignoring pin keepouts only as an absolute last resort if completely trapped
  if (pinAndLeadRects.length > 0) {
    const fallbackAstar = routeOrthogonalAStar(exitPt, entryPt, interiorObstacles, clearance);
    if (fallbackAstar) {
      return assembleAstar(fallbackAstar);
    }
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

  return simpleCandidates[0];
}

export interface RoutableWireInput {
  id: string;
  start: Point2D;
  end: Point2D;
  netKey?: string;
  fromKey?: string;
  toKey?: string;
  bendPoints?: readonly Point2D[];
}

/**
 * Groups wires into connected electrical nets BEFORE routing using explicit `netKey`,
 * endpoint node keys (`fromKey`/`toKey`), or snapped endpoint coordinates as fallback.
 */
export function assignConnectedWireNetKeys(
  wires: readonly RoutableWireInput[]
): Record<string, string> {
  const n = wires.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const byExplicitNet = new Map<string, number>();
  const byEndpointKey = new Map<string, number>();
  const byCoordKey = new Map<string, number>();

  for (let i = 0; i < n; i++) {
    const w = wires[i];
    const explicit = w.netKey && String(w.netKey).trim() ? String(w.netKey).trim() : '';
    if (explicit) {
      const prev = byExplicitNet.get(explicit);
      if (prev !== undefined) union(prev, i);
      else byExplicitNet.set(explicit, i);
    }

    const endpoints = [w.fromKey, w.toKey]
      .map((k) => (k ? String(k).trim() : ''))
      .filter(Boolean);
    for (const ep of endpoints) {
      const prev = byEndpointKey.get(ep);
      if (prev !== undefined) union(prev, i);
      else byEndpointKey.set(ep, i);
    }

    if (!explicit && endpoints.length === 0) {
      const cA = `${Math.round(w.start.x * 2)}:${Math.round(w.start.y * 2)}`;
      const cB = `${Math.round(w.end.x * 2)}:${Math.round(w.end.y * 2)}`;
      for (const ck of [cA, cB]) {
        const prev = byCoordKey.get(ck);
        if (prev !== undefined) union(prev, i);
        else byCoordKey.set(ck, i);
      }
    }
  }

  const rootLabel = new Map<number, string>();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    const explicit = wires[i].netKey && String(wires[i].netKey).trim() ? String(wires[i].netKey).trim() : '';
    if (explicit && !rootLabel.has(r)) {
      rootLabel.set(r, explicit);
    }
  }

  const result: Record<string, string> = {};
  for (let i = 0; i < n; i++) {
    const r = find(i);
    if (!rootLabel.has(r)) {
      rootLabel.set(r, `__net_${r}`);
    }
    result[wires[i].id] = rootLabel.get(r)!;
  }
  return result;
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
 * Computes obstacle-free, pin-safe, non-overlapping full polylines for every wire in a circuit.
 * Groups wires by electrical net BEFORE computing paths, maintains a 20px-grid channel occupancy
 * map so different nets always receive distinct spaced parallel tracks, and shares trunk lanes
 * within the same net for clean T-junction bus routing.
 */
export function computeNonOverlappingWirePolylines(
  wires: readonly RoutableWireInput[],
  obstacles: readonly Rect2D[],
  clearance: number = 14,
  laneSpacing: number = 20,
  avoidPins: readonly Point2D[] = [],
  pinKeepouts: readonly PinKeepoutInfo[] = [],
  headerKeepouts: readonly Rect2D[] = []
): Record<string, Point2D[]> {
  const result: Record<string, Point2D[]> = {};
  const interiorObstacles = obstacles
    .map((r) => shrinkRect(r, 1))
    .filter((r): r is Rect2D => r !== null);

  const resolvedNetByWireId = assignConnectedWireNetKeys(wires);
  const fullTrackGap = Math.max(1, laneSpacing - 0.5);
  const snapLane = (v: number): number =>
    laneSpacing >= 1 ? Math.round(v / laneSpacing) * laneSpacing : v;

  interface TrackSpan {
    wireId: string;
    netKey: string;
    coord: number;
    min: number;
    max: number;
    orientation: 'H' | 'V';
  }
  const usedTracks: TrackSpan[] = [];
  const netPreferredV = new Map<string, number[]>();
  const netPreferredH = new Map<string, number[]>();

  const sameNet = (aNet: string, bNet: string) => aNet === bNet;

  const conflictsAt = (
    wireId: string,
    netKey: string,
    orientation: 'H' | 'V',
    c: number,
    spanMin: number,
    spanMax: number,
    minTrackGap: number = fullTrackGap
  ) =>
    usedTracks.some(
      (t) =>
        t.wireId !== wireId &&
        !sameNet(t.netKey, netKey) &&
        t.orientation === orientation &&
        Math.abs(t.coord - c) < minTrackGap &&
        Math.min(t.max, spanMax) - Math.max(t.min, spanMin) > 1.5
    );

  const polylineHasTrackOverlap = (
    wireId: string,
    netKey: string,
    poly: readonly Point2D[],
    minTrackGap: number = fullTrackGap
  ): boolean => {
    for (let i = 0; i < poly.length - 1; i++) {
      const a = poly[i];
      const b = poly[i + 1];
      const isH = Math.abs(a.y - b.y) < 0.5 && Math.abs(a.x - b.x) > 4;
      const isV = Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) > 4;
      if (!isH && !isV) continue;
      const orient: 'H' | 'V' = isH ? 'H' : 'V';
      const coord = isH ? a.y : a.x;
      const min = isH ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
      const max = isH ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
      if (conflictsAt(wireId, netKey, orient, coord, min, max, minTrackGap)) return true;
    }
    return false;
  };

  const recordPolylineTracks = (
    wireId: string,
    netKey: string,
    poly: readonly Point2D[]
  ) => {
    for (let i = 0; i < poly.length - 1; i++) {
      const a = poly[i];
      const b = poly[i + 1];
      if (Math.abs(a.y - b.y) < 0.5 && Math.abs(a.x - b.x) > 2) {
        usedTracks.push({
          wireId,
          netKey,
          orientation: 'H',
          coord: a.y,
          min: Math.min(a.x, b.x),
          max: Math.max(a.x, b.x),
        });
        if (i > 0 && i + 1 < poly.length - 1 && Math.abs(b.x - a.x) >= laneSpacing) {
          const list = netPreferredH.get(netKey) || [];
          if (!list.some((v) => Math.abs(v - a.y) < 0.5)) {
            list.push(a.y);
            netPreferredH.set(netKey, list);
          }
        }
      } else if (Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) > 2) {
        usedTracks.push({
          wireId,
          netKey,
          orientation: 'V',
          coord: a.x,
          min: Math.min(a.y, b.y),
          max: Math.max(a.y, b.y),
        });
        if (i > 0 && i + 1 < poly.length - 1 && Math.abs(b.y - a.y) >= laneSpacing) {
          const list = netPreferredV.get(netKey) || [];
          if (!list.some((v) => Math.abs(v - a.x) < 0.5)) {
            list.push(a.x);
            netPreferredV.set(netKey, list);
          }
        }
      }
    }
  };

  // Group wires by resolved electrical net BEFORE routing so fan-out nets share bus trunks cleanly
  const netGroupsMap = new Map<string, RoutableWireInput[]>();
  for (const w of wires) {
    const netKey = resolvedNetByWireId[w.id];
    const list = netGroupsMap.get(netKey) || [];
    list.push(w);
    netGroupsMap.set(netKey, list);
  }

  const orderedNetGroups = Array.from(netGroupsMap.entries())
    .map(([netKey, groupWires]) => {
      const sortedGroup = [...groupWires].sort((a, b) => {
        const aManual = a.bendPoints && a.bendPoints.length > 0 ? 0 : 1;
        const bManual = b.bendPoints && b.bendPoints.length > 0 ? 0 : 1;
        if (aManual !== bManual) return aManual - bManual;
        const aLen = Math.abs(a.end.x - a.start.x) + Math.abs(a.end.y - a.start.y);
        const bLen = Math.abs(b.end.x - b.start.x) + Math.abs(b.end.y - b.start.y);
        return aLen - bLen;
      });
      const hasManual = sortedGroup.some((w) => w.bendPoints && w.bendPoints.length > 0);
      const minLen = Math.min(
        ...sortedGroup.map((w) => Math.abs(w.end.x - w.start.x) + Math.abs(w.end.y - w.start.y))
      );
      const minY = Math.min(...sortedGroup.map((w) => Math.min(w.start.y, w.end.y)));
      return { netKey, wires: sortedGroup, hasManual, minLen, minY };
    })
    .sort((a, b) => {
      if (a.hasManual !== b.hasManual) return a.hasManual ? -1 : 1;
      if (a.minLen !== b.minLen) return a.minLen - b.minLen;
      return a.minY - b.minY;
    });

  const ordered = orderedNetGroups.flatMap((g) => g.wires);
  const netCounts = new Map<string, number>(
    orderedNetGroups.map((g) => [g.netKey, g.wires.length])
  );
  const netSpanByKey = new Map<string, { minY: number; maxY: number; minX: number; maxX: number }>();
  for (const g of orderedNetGroups) {
    let minY = Infinity;
    let maxY = -Infinity;
    let minX = Infinity;
    let maxX = -Infinity;
    for (const gw of g.wires) {
      minY = Math.min(minY, gw.start.y, gw.end.y);
      maxY = Math.max(maxY, gw.start.y, gw.end.y);
      minX = Math.min(minX, gw.start.x, gw.end.x);
      maxX = Math.max(maxX, gw.start.x, gw.end.x);
    }
    netSpanByKey.set(g.netKey, { minY, maxY, minX, maxX });
  }

  for (const w of ordered) {
    const netKey = resolvedNetByWireId[w.id];
    const isMultiWireNet = (netCounts.get(netKey) || 1) >= 2;

    const paddedBodies = buildPaddedBodyObstacles(obstacles, w.start, w.end, 6);
    const foreignPinRects = buildPinKeepoutRects(filterForeignPins(avoidPins, w.start, w.end), 6);
    const foreignLeadRects = buildPinLeadKeepoutRects(pinKeepouts, w.start, w.end, 3.5);
    const pinAndLeadRects = [...foreignPinRects, ...foreignLeadRects];
    const strictObs =
      pinAndLeadRects.length > 0 ? [...paddedBodies, ...pinAndLeadRects] : paddedBodies;
    const activeHeaders = headerKeepouts.filter(
      (h) => !pointInsideOrOnRect(w.start, h, 0.5) && !pointInsideOrOnRect(w.end, h, 0.5)
    );
    const strictWithHeaders =
      activeHeaders.length > 0 ? [...strictObs, ...activeHeaders] : strictObs;
    const nonEndObs = obstacles.filter(
      (r) => !pointInsideOrOnRect(w.start, r, 1) && !pointInsideOrOnRect(w.end, r, 1)
    );

    const startPk = findMatchingPinKeepout(w.start, pinKeepouts);
    const endPk = findMatchingPinKeepout(w.end, pinKeepouts);
    const startStub = computePinOutwardStub(w.start, startPk?.outward, strictObs, 20);
    const endStub = computePinOutwardStub(w.end, endPk?.outward, strictObs, 20);

    const segExitsCleanly = (a: Point2D, b: Point2D, outward: Point2D | undefined): boolean => {
      if (!outward) return true;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 0.5) return false;
      return (dx * outward.x + dy * outward.y) / len > 0.25 && len >= 5.5;
    };
    const polyExitsOk = (poly: readonly Point2D[]): boolean =>
      poly.length >= 2 &&
      segExitsCleanly(poly[0], poly[1], startPk?.outward) &&
      segExitsCleanly(poly[poly.length - 1], poly[poly.length - 2], endPk?.outward);

    let basePoly = getRoutedWirePoints(
      w.start,
      w.end,
      w.bendPoints || [],
      obstacles,
      clearance,
      avoidPins,
      pinKeepouts,
      headerKeepouts
    );

    const hasManualBends = Boolean(w.bendPoints && w.bendPoints.length > 0);
    const isManualValid =
      hasManualBends && !polylineHasTrackOverlap(w.id, netKey, basePoly, fullTrackGap);

    const startX = startStub.x;
    const startY = startStub.y;
    const endX = endStub.x;
    const endY = endStub.y;
    const dx = endX - startX;
    const dy = endY - startY;

    const wrapStubPair = (sPt: Point2D, ePt: Point2D, inner: Point2D[]): Point2D[] =>
      simplifyWireVertices([
        ...(Math.hypot(sPt.x - w.start.x, sPt.y - w.start.y) > 0.5 ? [w.start] : []),
        ...inner,
        ...(Math.hypot(ePt.x - w.end.x, ePt.y - w.end.y) > 0.5 ? [w.end] : []),
      ]);

    const tryCandidates = (
      cands: Point2D[][],
      blockObs: readonly Rect2D[],
      minTrackGap: number = fullTrackGap
    ): Point2D[] | null => {
      for (const cand of cands) {
        if (!isStrictlyOrthogonal(cand)) continue;
        if (!polyExitsOk(cand)) continue;
        if (polylineHitsAnyObstacle(cand, blockObs)) continue;
        if (polylineHitsAnyObstacle(cand, nonEndObs)) continue;
        if (polylineHasTrackOverlap(w.id, netKey, cand, minTrackGap)) continue;
        return cand;
      }
      return null;
    };

    // If this wire belongs to a multi-wire net or multi-net corridor with room for centered Z-bus tracks,
    // first check if we can align onto the net's existing shared trunk or a free centered 20px bus track
    if (!hasManualBends && Math.abs(dy) >= 1 && Math.abs(dx) >= laneSpacing * 2) {
      const prefCands: Point2D[][] = [];
      const prefVs = netPreferredV.get(netKey) || [];
      for (const vx of prefVs) {
        prefCands.push(wrapStubPair(startStub, endStub, [startStub, { x: vx, y: startY }, { x: vx, y: endY }, endStub]));
      }
      const prefHs = netPreferredH.get(netKey) || [];
      for (const hy of prefHs) {
        prefCands.push(wrapStubPair(startStub, endStub, [startStub, { x: startX, y: hy }, { x: endX, y: hy }, endStub]));
      }
      const alignedShared =
        tryCandidates(prefCands, strictWithHeaders, fullTrackGap) ||
        tryCandidates(prefCands, strictObs, fullTrackGap);
      if (alignedShared) {
        basePoly = alignedShared;
      } else if (
        wires.length >= 2 &&
        (isMultiWireNet || polylineHasTrackOverlap(w.id, netKey, basePoly, fullTrackGap))
      ) {
        const rawMidX = (startX + endX) / 2;
        const snappedMidX = snapLane(rawMidX);
        const minCorridorX = Math.min(startX, endX);
        const maxCorridorX = Math.max(startX, endX);
        const busCands: Array<{ x: number; poly: Point2D[] }> = [];
        for (let step = 0; step <= 8; step++) {
          const offsets = step === 0 ? [0] : [step * laneSpacing, -step * laneSpacing];
          for (const off of offsets) {
            const cxGrid = snappedMidX + off;
            if (cxGrid >= minCorridorX && cxGrid <= maxCorridorX) {
              busCands.push({
                x: cxGrid,
                poly: wrapStubPair(startStub, endStub, [startStub, { x: cxGrid, y: startY }, { x: cxGrid, y: endY }, endStub]),
              });
            }
            if (Math.abs(snappedMidX - rawMidX) > 0.5) {
              const cxMid = rawMidX + off;
              if (cxMid >= minCorridorX && cxMid <= maxCorridorX) {
                busCands.push({
                  x: cxMid,
                  poly: wrapStubPair(startStub, endStub, [startStub, { x: cxMid, y: startY }, { x: cxMid, y: endY }, endStub]),
                });
              }
            }
          }
        }

        const otherBusXs: number[] = [];
        for (const [otherNet, xs] of netPreferredV.entries()) {
          if (otherNet !== netKey) otherBusXs.push(...xs);
        }
        const netSpan = netSpanByKey.get(netKey);
        const tryBusCandidates = (
          blockObs: readonly Rect2D[],
          requireFullNetSpan: boolean,
          requireDistinctNetColumn: boolean
        ): Point2D[] | null => {
          for (const { x: trunkX, poly: cand } of busCands) {
            if (!isStrictlyOrthogonal(cand)) continue;
            if (!polyExitsOk(cand)) continue;
            if (polylineHitsAnyObstacle(cand, blockObs)) continue;
            if (polylineHitsAnyObstacle(cand, nonEndObs)) continue;
            if (requireDistinctNetColumn && otherBusXs.some((ox) => Math.abs(ox - trunkX) < fullTrackGap)) {
              continue;
            }
            if (
              requireFullNetSpan &&
              netSpan &&
              conflictsAt(w.id, netKey, 'V', trunkX, netSpan.minY, netSpan.maxY, fullTrackGap)
            ) {
              continue;
            }
            if (polylineHasTrackOverlap(w.id, netKey, cand, fullTrackGap)) continue;
            return cand;
          }
          return null;
        };

        const centeredBus =
          (isMultiWireNet &&
            (tryBusCandidates(strictWithHeaders, true, true) ||
              tryBusCandidates(strictObs, true, true) ||
              tryBusCandidates(strictWithHeaders, true, false) ||
              tryBusCandidates(strictObs, true, false))) ||
          tryBusCandidates(strictWithHeaders, false, true) ||
          tryBusCandidates(strictObs, false, true) ||
          tryBusCandidates(strictWithHeaders, false, false) ||
          tryBusCandidates(strictObs, false, false);
        if (centeredBus) {
          basePoly = centeredBus;
        }
      }
    }

    if (!isManualValid && polylineHasTrackOverlap(w.id, netKey, basePoly, fullTrackGap)) {
      const stubDists = [20, 14, 10, 7];
      const outwardStubPairs: Array<{ s: Point2D; e: Point2D }> = [{ s: startStub, e: endStub }];
      for (const sd of stubDists) {
        const sCand = computePinOutwardStub(w.start, startPk?.outward, strictObs, sd);
        const eCand = computePinOutwardStub(w.end, endPk?.outward, strictObs, sd);
        outwardStubPairs.push({ s: sCand, e: endStub });
        outwardStubPairs.push({ s: startStub, e: eCand });
        outwardStubPairs.push({ s: sCand, e: eCand });
      }

      const quickList: Point2D[][] = [];
      for (const pair of outwardStubPairs) {
        const { s, e } = pair;
        if (dx !== 0 && dy !== 0) {
          const ym = snapLane((s.y + e.y) / 2);
          const xm = snapLane((s.x + e.x) / 2);
          quickList.push(wrapStubPair(s, e, [s, { x: xm, y: s.y }, { x: xm, y: e.y }, e]));
          quickList.push(wrapStubPair(s, e, [s, { x: s.x, y: ym }, { x: e.x, y: ym }, e]));
          const rawXm = (s.x + e.x) / 2;
          const rawYm = (s.y + e.y) / 2;
          if (Math.abs(rawXm - xm) > 0.5) {
            quickList.push(wrapStubPair(s, e, [s, { x: rawXm, y: s.y }, { x: rawXm, y: e.y }, e]));
          }
          if (Math.abs(rawYm - ym) > 0.5) {
            quickList.push(wrapStubPair(s, e, [s, { x: s.x, y: rawYm }, { x: e.x, y: rawYm }, e]));
          }
        }
        quickList.push(wrapStubPair(s, e, [s, { x: e.x, y: s.y }, e]));
        quickList.push(wrapStubPair(s, e, [s, { x: s.x, y: e.y }, e]));
      }

      let found: Point2D[] | null =
        tryCandidates(quickList, strictWithHeaders, fullTrackGap) ||
        tryCandidates(quickList, strictObs, fullTrackGap);

      if (!found) {
        const dirX = dx >= 0 ? 1 : -1;
        const dirY = dy >= 0 ? 1 : -1;
        const snappedMidX = snapLane((startX + endX) / 2);
        const snappedMidY = snapLane((startY + endY) / 2);
        const spacingPasses = [
          fullTrackGap,
          laneSpacing * 0.65,
          Math.max(8, laneSpacing * 0.4),
        ];
        for (const minGap of spacingPasses) {
          if (found) break;
          if (minGap < fullTrackGap) {
            found = tryCandidates(quickList, strictObs, minGap);
            if (found) break;
          }
          for (const blockObs of activeHeaders.length > 0 ? [strictWithHeaders, strictObs] : [strictObs]) {
            for (let step = 1; step <= 18 && !found; step++) {
              const off = step * laneSpacing;
              const x1 = startX + dirX * off;
              const x2 = startX - dirX * off;
              const y1 = startY + dirY * off;
              const y2 = startY - dirY * off;
              const gx1 = snappedMidX + off;
              const gx2 = snappedMidX - off;
              const gy1 = snappedMidY + off;
              const gy2 = snappedMidY - off;
              const xm1 = (startX + endX) / 2 + off;
              const xm2 = (startX + endX) / 2 - off;
              const ym1 = (startY + endY) / 2 + off;
              const ym2 = (startY + endY) / 2 - off;
              found = tryCandidates(
                [
                  wrapStubPair(startStub, endStub, [startStub, { x: gx1, y: startY }, { x: gx1, y: endY }, endStub]),
                  wrapStubPair(startStub, endStub, [startStub, { x: gx2, y: startY }, { x: gx2, y: endY }, endStub]),
                  wrapStubPair(startStub, endStub, [startStub, { x: startX, y: gy1 }, { x: endX, y: gy1 }, endStub]),
                  wrapStubPair(startStub, endStub, [startStub, { x: startX, y: gy2 }, { x: endX, y: gy2 }, endStub]),
                  wrapStubPair(startStub, endStub, [startStub, { x: xm1, y: startY }, { x: xm1, y: endY }, endStub]),
                  wrapStubPair(startStub, endStub, [startStub, { x: xm2, y: startY }, { x: xm2, y: endY }, endStub]),
                  wrapStubPair(startStub, endStub, [startStub, { x: startX, y: ym1 }, { x: endX, y: ym1 }, endStub]),
                  wrapStubPair(startStub, endStub, [startStub, { x: startX, y: ym2 }, { x: endX, y: ym2 }, endStub]),
                  wrapStubPair(startStub, endStub, [startStub, { x: x1, y: startY }, { x: x1, y: endY }, endStub]),
                  wrapStubPair(startStub, endStub, [startStub, { x: startX, y: y1 }, { x: endX, y: y1 }, endStub]),
                  wrapStubPair(startStub, endStub, [startStub, { x: x2, y: startY }, { x: x2, y: endY }, endStub]),
                  wrapStubPair(startStub, endStub, [startStub, { x: startX, y: y2 }, { x: endX, y: y2 }, endStub]),
                ],
                blockObs,
                minGap
              );
            }
            if (found) break;
          }
        }
      }

      if (found) {
        basePoly = found;
      }
    }

    const working = basePoly.map((p) => ({ ...p }));

    // Final per-segment sweep for 4+ pt polylines whose intermediate segment still shares a lane
    if (working.length >= 4) {
      for (let i = 1; i < working.length - 2; i++) {
        const prev = working[i - 1];
        const a = working[i];
        const b = working[i + 1];
        const next = working[i + 2];
        const isHoriz = Math.abs(a.y - b.y) < 0.5 && Math.abs(a.x - b.x) > 4;
        const isVert = Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) > 4;
        if (!isHoriz && !isVert) continue;

        if (isHoriz && (Math.abs(prev.x - a.x) > 0.5 || Math.abs(next.x - b.x) > 0.5)) continue;
        if (isVert && (Math.abs(prev.y - a.y) > 0.5 || Math.abs(next.y - b.y) > 0.5)) continue;

        const orientation: 'H' | 'V' = isHoriz ? 'H' : 'V';
        const baseCoord = isHoriz ? a.y : a.x;
        const spanMin = isHoriz ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
        const spanMax = isHoriz ? Math.max(a.x, b.x) : Math.max(a.y, b.y);

        if (!conflictsAt(w.id, netKey, orientation, baseCoord, spanMin, spanMax, fullTrackGap)) continue;

        const dirOrder: number[] = (() => {
          if (interiorObstacles.length === 0) return [1, -1];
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

        const snappedBase = snapLane(baseCoord);
        const candCoords: number[] = [];
        for (let step = 1; step <= 18; step++) {
          for (const dir of dirOrder) {
            candCoords.push(snappedBase + dir * step * laneSpacing);
            if (Math.abs(snappedBase - baseCoord) > 0.5) {
              candCoords.push(baseCoord + dir * step * laneSpacing);
            }
          }
        }

        for (const minGap of [fullTrackGap, laneSpacing * 0.65]) {
          let moved = false;
          for (const candidateCoord of candCoords) {
            if (conflictsAt(w.id, netKey, orientation, candidateCoord, spanMin, spanMax, minGap)) continue;
            const testPts = isHoriz
              ? [prev, { x: a.x, y: candidateCoord }, { x: b.x, y: candidateCoord }, next]
              : [prev, { x: candidateCoord, y: a.y }, { x: candidateCoord, y: b.y }, next];
            if (!isStrictlyOrthogonal(testPts)) continue;
            if (polylineHitsAnyObstacle(testPts, strictObs)) continue;
            if (polylineHitsAnyObstacle(testPts, nonEndObs)) continue;
            const trialPoly = working.map((pt, idx) => {
              if (idx === i || idx === i + 1) {
                return isHoriz ? { x: pt.x, y: candidateCoord } : { x: candidateCoord, y: pt.y };
              }
              return { ...pt };
            });
            if (!polyExitsOk(simplifyWireVertices(trialPoly))) continue;
            if (isHoriz) {
              working[i].y = candidateCoord;
              working[i + 1].y = candidateCoord;
            } else {
              working[i].x = candidateCoord;
              working[i + 1].x = candidateCoord;
            }
            moved = true;
            break;
          }
          if (moved) break;
        }
      }
    }

    const finalPoly = simplifyWireVertices(working);
    result[w.id] = finalPoly;
    recordPolylineTracks(w.id, netKey, finalPoly);
  }

  return result;
}

/**
 * Computes obstacle-free outer routes for an entire set of wires and separates
 * overlapping parallel track segments into distinct spaced channels (`laneSpacing` px apart).
 * Returns bendPoints per wire ID.
 */
export function routeWiresWithChannelSpacing(
  wires: readonly RoutableWireInput[],
  obstacles: readonly Rect2D[],
  clearance: number = 14,
  laneSpacing: number = 20,
  avoidPins: readonly Point2D[] = [],
  pinKeepouts: readonly PinKeepoutInfo[] = [],
  headerKeepouts: readonly Rect2D[] = []
): Record<string, Point2D[]> {
  const fullPolys = computeNonOverlappingWirePolylines(
    wires,
    obstacles,
    clearance,
    laneSpacing,
    avoidPins,
    pinKeepouts,
    headerKeepouts
  );
  const result: Record<string, Point2D[]> = {};
  for (const w of wires) {
    const poly = fullPolys[w.id] || [];
    result[w.id] = poly.length > 2 ? poly.slice(1, -1) : [];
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
 * Simplifies redundant overlapping or back-tracking orthogonal bus segments on a polyline.
 */
export function simplifyOverlappingBusSegments(points: readonly Point2D[]): Point2D[] {
  const clean = simplifyWireVertices(points);
  if (clean.length <= 3) return clean;
  const out: Point2D[] = [clean[0]];
  for (let i = 1; i < clean.length; i++) {
    const curr = clean[i];
    if (out.length >= 2) {
      const prev = out[out.length - 1];
      const prev2 = out[out.length - 2];
      // Fold exact U-turn backtracking on the same horizontal/vertical rail
      const sameLineX = Math.abs(prev2.x - prev.x) < 0.25 && Math.abs(prev.x - curr.x) < 0.25;
      const sameLineY = Math.abs(prev2.y - prev.y) < 0.25 && Math.abs(prev.y - curr.y) < 0.25;
      if (sameLineX || sameLineY) {
        out[out.length - 1] = curr;
        continue;
      }
    }
    out.push(curr);
  }
  return simplifyWireVertices(out);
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

export interface IcTopHeaderInput {
  id: string;
  centerX: number;
  baseY: number;
  reference: string;
  partNumber?: string;
  shortTitle?: string;
}

export interface IcTopHeaderPlacement {
  x: number;
  y: number;
  stacked: boolean;
}

/**
 * Resolves non-overlapping placements for multi-pin IC / gate top headers.
 * When horizontal single-line headers would collide with neighboring ICs, automatically
 * switches colliding headers to compact 2-line stacks (`U2 · 7474` over `D Flip-Flop`)
 * and lifts any remaining bounding-box overlaps vertically so labels never touch.
 */
export function layoutIcTopHeaders(
  items: readonly IcTopHeaderInput[]
): Record<string, IcTopHeaderPlacement> {
  const result: Record<string, IcTopHeaderPlacement> = {};
  if (items.length === 0) return result;

  const charW = 6.8;
  const padX = 12;

  const metrics = items.map((item) => {
    const topLine = [item.reference, item.partNumber].filter(Boolean).join(' · ');
    const singleLine = [item.reference, item.partNumber, item.shortTitle].filter(Boolean).join(' · ');
    const bottomLine = item.shortTitle || '';
    const canStack = Boolean(topLine && bottomLine);
    const singleWidth = Math.max(28, singleLine.length * charW + padX);
    const stackedWidth = canStack
      ? Math.max(28, Math.max(topLine.length, bottomLine.length) * charW + padX)
      : singleWidth;
    return {
      ...item,
      canStack,
      singleWidth,
      stackedWidth,
      stacked: false,
      y: item.baseY,
    };
  });

  // Pass 1: compact horizontal collisions into tidy 2-line stacked headers
  for (let i = 0; i < metrics.length; i++) {
    for (let j = i + 1; j < metrics.length; j++) {
      const a = metrics[i];
      const b = metrics[j];
      if (Math.abs(a.baseY - b.baseY) > 18) continue;
      const halfSpan = (a.singleWidth + b.singleWidth) / 2 + 8;
      if (Math.abs(a.centerX - b.centerX) < halfSpan) {
        if (a.canStack) a.stacked = true;
        if (b.canStack) b.stacked = true;
      }
    }
  }

  // Pass 2: resolve any remaining 2D bounding-box intersections by lifting cleanly upward
  const placedBoxes: Rect2D[] = [];
  const order = [...metrics].sort((a, b) => a.centerX - b.centerX || b.baseY - a.baseY);

  for (const m of order) {
    const w = m.stacked ? m.stackedWidth : m.singleWidth;
    const h = m.stacked ? 26 : 13;
    let y = m.baseY;
    for (let guard = 0; guard < 12; guard++) {
      const box: Rect2D = {
        x: m.centerX - w / 2 - 4,
        y: y - h,
        width: w + 8,
        height: h + 4,
      };
      const overlaps = placedBoxes.some(
        (pb) =>
          box.x < pb.x + pb.width &&
          box.x + box.width > pb.x &&
          box.y < pb.y + pb.height &&
          box.y + box.height > pb.y
      );
      if (!overlaps) {
        placedBoxes.push(box);
        break;
      }
      y -= m.stacked ? 28 : 16;
    }
    m.y = y;
  }

  for (const m of metrics) {
    result[m.id] = { x: m.centerX, y: m.y, stacked: m.stacked };
  }
  return result;
}


