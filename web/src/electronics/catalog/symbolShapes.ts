import type {
  CatalogSchematicMeta,
  CatalogSchematicPort,
  DynamicSchematicPinDef,
  DynamicSchematicResult,
} from './catalogMetadata';

const S = 2.0;
const FG = '#CBD5E1';
const FILL = '#0B1120';
const ACCENT = '#38BDF8';
const AMBER = '#FBBF24';
const EMERALD = '#34D399';
const MUTED = '#94A3B8';

function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Strips potentially unsafe tags, event handlers, and script URLs from DB-provided SVG markup.
 */
export function sanitizeCustomSvgMarkup(rawSvg: string): string {
  if (!rawSvg || typeof rawSvg !== 'string') return '';
  return rawSvg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript\s*:/gi, '');
}

function sortPortsBySide(ports: readonly CatalogSchematicPort[]) {
  const bySide: Record<'left' | 'right' | 'top' | 'bottom', CatalogSchematicPort[]> = {
    left: [],
    right: [],
    top: [],
    bottom: [],
  };
  ports.forEach((p, idx) => {
    const side =
      p.side === 'right' || p.side === 'top' || p.side === 'bottom' ? p.side : 'left';
    bySide[side].push({
      ...p,
      side,
      order: typeof p.order === 'number' && Number.isFinite(p.order) ? p.order : idx,
    });
  });
  (['left', 'right', 'top', 'bottom'] as const).forEach((s) => {
    bySide[s].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  });
  return bySide;
}

function portToPinDef(
  p: CatalogSchematicPort,
  x: number,
  y: number,
  angle: number
): DynamicSchematicPinDef {
  return {
    id: p.id,
    name: p.name,
    side: p.side,
    role: p.role,
    type: p.type || 'passive',
    electricalType: p.type || 'passive',
    direction: p.direction,
    position: { x, y },
    angle,
  };
}

function computeTwoTerminalPins(
  ports: readonly CatalogSchematicPort[],
  orientation: 'horizontal' | 'vertical'
): DynamicSchematicPinDef[] {
  const p0 = ports[0] || { id: '1', name: '1', side: orientation === 'horizontal' ? 'left' : 'top', order: 0 };
  const p1 = ports[1] || { id: '2', name: '2', side: orientation === 'horizontal' ? 'right' : 'bottom', order: 1 };
  if (orientation === 'horizontal') {
    return [
      portToPinDef({ ...p0, side: 'left' }, -40, 0, 180),
      portToPinDef({ ...p1, side: 'right' }, 40, 0, 0),
    ];
  }
  return [
    portToPinDef({ ...p0, side: 'top' }, 0, -40, 270),
    portToPinDef({ ...p1, side: 'bottom' }, 0, 40, 90),
  ];
}

function findPort(
  ports: readonly CatalogSchematicPort[],
  candidates: readonly string[],
  fallbackIdx: number,
  fallbackSide: 'left' | 'right' | 'top' | 'bottom'
): CatalogSchematicPort {
  const lowerSet = new Set(candidates.map((c) => c.toLowerCase()));
  const found = ports.find(
    (p) => lowerSet.has(p.id.toLowerCase()) || lowerSet.has(p.name.toLowerCase())
  );
  if (found) return found;
  return (
    ports[fallbackIdx] || {
      id: candidates[0] || `P${fallbackIdx + 1}`,
      name: candidates[0] || `P${fallbackIdx + 1}`,
      side: fallbackSide,
      order: fallbackIdx,
    }
  );
}

/**
 * Resolves the generic SVG shape renderer key for a DB-driven component symbol.
 * Uses `schematic.shape` first; when DB specifies generic `"symbol"`, maps to a
 * matching generic shape glyph for rendering only (never for palette registration).
 */
export function resolveGenericSymbolShape(
  shape: string | undefined,
  id: string
): string {
  const s = String(shape || '').trim().toLowerCase();
  if (s && s !== 'symbol') return s;
  const lower = String(id || '').trim().toLowerCase();
  if (lower.includes('potentiometer') || lower === 'pot') return 'potentiometer';
  if (lower.includes('resistor')) return 'resistor';
  if (lower.includes('capacitor')) return 'capacitor';
  if (lower.includes('inductor')) return 'inductor';
  if (lower.includes('fuse')) return 'fuse';
  if (lower.includes('zener')) return 'zener_diode';
  if (lower === 'led' || lower.endsWith('_led')) return 'led';
  if (lower.includes('diode')) return 'diode';
  if (lower.includes('mosfet_p') || lower.includes('p_mosfet') || lower === 'pmos') return 'mosfet_p';
  if (lower.includes('mosfet_n') || lower.includes('n_mosfet') || lower === 'nmos') return 'mosfet_n';
  if (lower.includes('bjt_pnp') || lower.includes('pnp_transistor') || lower === 'pnp') return 'bjt_pnp';
  if (lower.includes('bjt_npn') || lower.includes('npn_transistor') || lower === 'npn') return 'bjt_npn';
  if (lower.includes('spst_switch') || lower === 'switch' || lower === 'push_button') return 'spst_switch';
  if (lower.includes('function_generator')) return 'function_generator';
  if (lower.includes('digital_clock')) return 'digital_clock';
  if (lower.includes('oscillator') || lower === 'xo4' || lower === 'crystal') return 'xo4';
  if (lower.includes('dc_current') || lower.includes('ac_current')) return 'dc_current';
  if (lower.includes('dc_voltage') || lower.includes('ac_voltage') || lower === 'battery') return 'dc_voltage';
  if (lower === 'ground' || lower === 'gnd') return 'ground';
  return 'generic_symbol';
}

function wrapIcon(body: string, displayName: string, viewBox = '-42 -28 84 56'): string {
  const tinted = body.replaceAll(FG, ACCENT);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="48" height="36">${tinted}<title>${escapeXml(displayName)}</title></svg>`;
}

/**
 * Renders optional DB-provided custom `schematic.svgPath` inside a clean SVG frame
 * while mapping connection terminals strictly from the DB record's `ports[]`.
 */
export function buildCustomSvgPathSchematic(
  schematic: CatalogSchematicMeta,
  displayName: string
): DynamicSchematicResult {
  const raw = sanitizeCustomSvgMarkup(String(schematic.svgPath || '').trim());
  const bySide = sortPortsBySide(schematic.ports);
  const pins: DynamicSchematicPinDef[] = [];

  const spreadCoords = (count: number) => {
    if (count <= 1) return [0];
    const step = 20;
    const start = -((count - 1) * step) / 2;
    return Array.from({ length: count }, (_, i) => Math.round(start + i * step));
  };

  const leftYs = spreadCoords(bySide.left.length);
  bySide.left.forEach((p, i) => pins.push(portToPinDef(p, -40, leftYs[i], 180)));

  const rightYs = spreadCoords(bySide.right.length);
  bySide.right.forEach((p, i) => pins.push(portToPinDef(p, 40, rightYs[i], 0)));

  const topXs = spreadCoords(bySide.top.length);
  bySide.top.forEach((p, i) => pins.push(portToPinDef(p, topXs[i], -40, 270)));

  const bottomXs = spreadCoords(bySide.bottom.length);
  bySide.bottom.forEach((p, i) => pins.push(portToPinDef(p, bottomXs[i], 40, 90)));

  const isFullSvg = raw.toLowerCase().startsWith('<svg');
  const innerMarkup = isFullSvg
    ? raw.replace(/^<svg[^>]*>/i, '').replace(/<\/svg>\s*$/i, '')
    : `<path d="${escapeXml(raw)}" fill="none" stroke="${FG}" stroke-width="${S}" stroke-linecap="round" stroke-linejoin="round"/>`;

  const viewBoxMatch = isFullSvg ? raw.match(/viewBox\s*=\s*["']([^"']+)["']/i) : null;
  const viewBox = viewBoxMatch?.[1] || '-44 -44 88 88';
  const vbParts = viewBox.split(/[\s,]+/).map(Number);
  const vx = Number.isFinite(vbParts[0]) ? vbParts[0] : -44;
  const vy = Number.isFinite(vbParts[1]) ? vbParts[1] : -44;
  const vw = Number.isFinite(vbParts[2]) && vbParts[2] > 0 ? vbParts[2] : 88;
  const vh = Number.isFinite(vbParts[3]) && vbParts[3] > 0 ? vbParts[3] : 88;

  const componentSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${vw}" height="${vh}" overflow="visible">${innerMarkup}</svg>`;
  const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="48" height="36">${innerMarkup.replaceAll(FG, ACCENT)}<title>${escapeXml(displayName)}</title></svg>`;

  return {
    componentSvg,
    iconSvg,
    pins,
    visibleBounds: { x: vx, y: vy, width: vw, height: vh },
    normalizedBounds: { x: vx, y: vy, width: vw, height: vh },
  };
}

/**
 * Generic metadata-driven schematic renderer for DB primitives (`resistor`, `capacitor`,
 * `inductor`, `fuse`, `potentiometer`, `diode`, `zener_diode`, `led`, `bjt_npn`, `bjt_pnp`,
 * `mosfet_n`, `mosfet_p`, `spst_switch`, `dc_voltage`, `dc_current`, `function_generator`,
 * `digital_clock`, `ground`, `xo4`, and any custom DB primitive via `schematic.svgPath` or
 * generic fallback box).
 */
export function buildGenericSymbolSchematic(
  schematic: CatalogSchematicMeta,
  displayName: string,
  id: string
): DynamicSchematicResult {
  if (schematic.svgPath && schematic.svgPath.trim()) {
    return buildCustomSvgPathSchematic(schematic, displayName);
  }

  const shape = resolveGenericSymbolShape(schematic.shape, id);
  const ports = schematic.ports || [];

  switch (shape) {
    case 'resistor': {
      const body =
        `<line x1="-40" y1="0" x2="-21" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<polyline points="-21,0 -17.5,-8 -10.5,8 -3.5,-8 3.5,8 10.5,-8 17.5,8 21,0" fill="none" stroke="${FG}" stroke-width="${S}" stroke-linecap="round" stroke-linejoin="round"/>` +
        `<line x1="21" y1="0" x2="40" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>`;
      return {
        componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-42 -16 84 32" width="84" height="32" overflow="visible">${body}</svg>`,
        iconSvg: wrapIcon(body, displayName, '-40 -18 80 36'),
        pins: computeTwoTerminalPins(ports, 'horizontal'),
        visibleBounds: { x: -40, y: -12, width: 80, height: 24 },
        normalizedBounds: { x: -42, y: -16, width: 84, height: 32 },
      };
    }

    case 'potentiometer': {
      const body =
        `<line x1="-40" y1="0" x2="-21" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<polyline points="-21,0 -17.5,-8 -10.5,8 -3.5,-8 3.5,8 10.5,-8 17.5,8 21,0" fill="none" stroke="${FG}" stroke-width="${S}" stroke-linecap="round" stroke-linejoin="round"/>` +
        `<line x1="21" y1="0" x2="40" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<line x1="0" y1="-40" x2="0" y2="-11" stroke="${ACCENT}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<polygon points="-4,-15 4,-15 0,-8" fill="${ACCENT}"/>`;
      const p1 = findPort(ports, ['1', 'A', 'LEFT'], 0, 'left');
      const p2 = findPort(ports, ['2', 'B', 'RIGHT'], 2, 'right');
      const pw = findPort(ports, ['W', 'WIPER', 'MID'], 1, 'top');
      return {
        componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-42 -42 84 62" width="84" height="62" overflow="visible">${body}</svg>`,
        iconSvg: wrapIcon(body, displayName, '-40 -36 80 54'),
        pins: [
          portToPinDef({ ...p1, side: 'left' }, -40, 0, 180),
          portToPinDef({ ...pw, side: 'top' }, 0, -40, 270),
          portToPinDef({ ...p2, side: 'right' }, 40, 0, 0),
        ],
        visibleBounds: { x: -40, y: -40, width: 80, height: 54 },
        normalizedBounds: { x: -42, y: -42, width: 84, height: 62 },
      };
    }

    case 'capacitor': {
      const body =
        `<line x1="-40" y1="0" x2="-5" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<line x1="-5" y1="-14" x2="-5" y2="14" stroke="${FG}" stroke-width="${S + 0.4}" stroke-linecap="round"/>` +
        `<line x1="5" y1="-14" x2="5" y2="14" stroke="${FG}" stroke-width="${S + 0.4}" stroke-linecap="round"/>` +
        `<line x1="5" y1="0" x2="40" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>`;
      return {
        componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-42 -20 84 40" width="84" height="40" overflow="visible">${body}</svg>`,
        iconSvg: wrapIcon(body, displayName, '-36 -20 72 40'),
        pins: computeTwoTerminalPins(ports, 'horizontal'),
        visibleBounds: { x: -40, y: -16, width: 80, height: 32 },
        normalizedBounds: { x: -42, y: -20, width: 84, height: 40 },
      };
    }

    case 'inductor': {
      const body =
        `<line x1="-40" y1="0" x2="-24" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<path d="M -24 0 A 6 6 0 0 1 -12 0 A 6 6 0 0 1 0 0 A 6 6 0 0 1 12 0 A 6 6 0 0 1 24 0" fill="none" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<line x1="24" y1="0" x2="40" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>`;
      return {
        componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-42 -16 84 32" width="84" height="32" overflow="visible">${body}</svg>`,
        iconSvg: wrapIcon(body, displayName, '-40 -16 80 32'),
        pins: computeTwoTerminalPins(ports, 'horizontal'),
        visibleBounds: { x: -40, y: -10, width: 80, height: 20 },
        normalizedBounds: { x: -42, y: -16, width: 84, height: 32 },
      };
    }

    case 'fuse': {
      const body =
        `<line x1="-40" y1="0" x2="-16" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<path d="M -16 0 Q -8 -10 0 0 Q 8 10 16 0" fill="none" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<circle cx="-16" cy="0" r="2.6" fill="${FILL}" stroke="${FG}" stroke-width="1.6"/>` +
        `<circle cx="16" cy="0" r="2.6" fill="${FILL}" stroke="${FG}" stroke-width="1.6"/>` +
        `<line x1="16" y1="0" x2="40" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>`;
      return {
        componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-42 -16 84 32" width="84" height="32" overflow="visible">${body}</svg>`,
        iconSvg: wrapIcon(body, displayName, '-38 -16 76 32'),
        pins: computeTwoTerminalPins(ports, 'horizontal'),
        visibleBounds: { x: -40, y: -10, width: 80, height: 20 },
        normalizedBounds: { x: -42, y: -16, width: 84, height: 32 },
      };
    }

    case 'diode':
    case 'zener_diode':
    case 'led': {
      const isZener = shape === 'zener_diode';
      const isLed = shape === 'led';
      const cathode = isZener
        ? `<polyline points="5,-12 9,-9 9,9 13,12" fill="none" stroke="${FG}" stroke-width="${S + 0.3}" stroke-linecap="round" stroke-linejoin="round"/>`
        : `<line x1="9" y1="-10" x2="9" y2="10" stroke="${FG}" stroke-width="${S + 0.3}" stroke-linecap="round"/>`;
      const arrows = isLed
        ? `<line x1="2" y1="-14" x2="9" y2="-21" stroke="${EMERALD}" stroke-width="1.5" stroke-linecap="round"/>` +
          `<polyline points="5,-21 9,-21 9,-17" fill="none" stroke="${EMERALD}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>` +
          `<line x1="9" y1="-10" x2="16" y2="-17" stroke="${EMERALD}" stroke-width="1.5" stroke-linecap="round"/>` +
          `<polyline points="12,-17 16,-17 16,-13" fill="none" stroke="${EMERALD}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>`
        : '';
      const body =
        `<line x1="-40" y1="0" x2="-9" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<polygon points="-9,-10 9,0 -9,10" fill="${FILL}" stroke="${FG}" stroke-width="${S}" stroke-linejoin="round"/>` +
        cathode +
        arrows +
        `<line x1="9" y1="0" x2="40" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>`;
      const pA = findPort(ports, ['A', 'ANODE', '1', '+'], 0, 'left');
      const pK = findPort(ports, ['K', 'CATHODE', '2', '-'], 1, 'right');
      return {
        componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-42 -26 84 44" width="84" height="44" overflow="visible">${body}</svg>`,
        iconSvg: wrapIcon(body, displayName, '-34 -24 68 42'),
        pins: [
          portToPinDef({ ...pA, side: 'left' }, -40, 0, 180),
          portToPinDef({ ...pK, side: 'right' }, 40, 0, 0),
        ],
        visibleBounds: { x: -40, y: isLed ? -22 : -14, width: 80, height: isLed ? 36 : 28 },
        normalizedBounds: { x: -42, y: -26, width: 84, height: 44 },
      };
    }

    case 'mosfet_p':
    case 'mosfet_n': {
      const isPmos = shape === 'mosfet_p';
      const body =
        `<line x1="-20" y1="0" x2="-6" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<line x1="-6" y1="-10" x2="-6" y2="10" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<line x1="-1" y1="-11" x2="-1" y2="-5" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<line x1="-1" y1="-3" x2="-1" y2="3" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<line x1="-1" y1="5" x2="-1" y2="11" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<polyline points="-1,-8 12,-8 12,-20 20,-20" fill="none" stroke="${FG}" stroke-width="${S}" stroke-linecap="round" stroke-linejoin="round"/>` +
        `<polyline points="-1,8 12,8 12,20 20,20" fill="none" stroke="${FG}" stroke-width="${S}" stroke-linecap="round" stroke-linejoin="round"/>` +
        `<line x1="-1" y1="0" x2="12" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<line x1="12" y1="0" x2="12" y2="${isPmos ? -8 : 8}" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        (isPmos
          ? `<polygon points="7,0 2,-3 2,3" fill="${FG}"/>`
          : `<polygon points="-1,0 4,-3 4,3" fill="${FG}"/>`);
      const pG = findPort(ports, ['G', 'GATE', '2'], 0, 'left');
      const pTop = isPmos
        ? findPort(ports, ['S', 'SOURCE', '3'], 1, 'top')
        : findPort(ports, ['D', 'DRAIN', '1'], 1, 'top');
      const pBot = isPmos
        ? findPort(ports, ['D', 'DRAIN', '1'], 2, 'bottom')
        : findPort(ports, ['S', 'SOURCE', '3'], 2, 'bottom');
      return {
        componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-26 -26 52 52" width="52" height="52" overflow="visible">${body}</svg>`,
        iconSvg: wrapIcon(body, displayName, '-24 -24 48 48'),
        pins: [
          portToPinDef({ ...pG, side: 'left' }, -20, 0, 180),
          portToPinDef({ ...pTop, side: 'top' }, 20, -20, 270),
          portToPinDef({ ...pBot, side: 'bottom' }, 20, 20, 90),
        ],
        visibleBounds: { x: -20, y: -20, width: 40, height: 40 },
        normalizedBounds: { x: -26, y: -26, width: 52, height: 52 },
      };
    }

    case 'bjt_npn':
    case 'bjt_pnp': {
      const isPnp = shape === 'bjt_pnp';
      const body =
        `<line x1="-20" y1="0" x2="-4" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<line x1="-4" y1="-11" x2="-4" y2="11" stroke="${FG}" stroke-width="${S + 0.4}" stroke-linecap="round"/>` +
        `<polyline points="-4,-4 10,-14 20,-14 20,-20" fill="none" stroke="${FG}" stroke-width="${S}" stroke-linecap="round" stroke-linejoin="round"/>` +
        `<polyline points="-4,4 10,14 20,14 20,20" fill="none" stroke="${FG}" stroke-width="${S}" stroke-linecap="round" stroke-linejoin="round"/>` +
        (isPnp
          ? `<polygon points="-2.5,5 4.5,6.5 1.5,12" fill="${FG}"/>`
          : `<polygon points="9.5,13.5 3.5,13 6.5,7.5" fill="${FG}"/>`);
      const pB = findPort(ports, ['B', 'BASE', '2'], 0, 'left');
      const pC = findPort(ports, ['C', 'COLLECTOR', '1'], 1, 'top');
      const pE = findPort(ports, ['E', 'EMITTER', '3'], 2, 'bottom');
      return {
        componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-26 -26 52 52" width="52" height="52" overflow="visible">${body}</svg>`,
        iconSvg: wrapIcon(body, displayName, '-24 -24 48 48'),
        pins: [
          portToPinDef({ ...pB, side: 'left' }, -20, 0, 180),
          portToPinDef({ ...pC, side: 'top' }, 20, -20, 270),
          portToPinDef({ ...pE, side: 'bottom' }, 20, 20, 90),
        ],
        visibleBounds: { x: -20, y: -20, width: 40, height: 40 },
        normalizedBounds: { x: -26, y: -26, width: 52, height: 52 },
      };
    }

    case 'spst_switch': {
      const body =
        `<line x1="-40" y1="0" x2="-14" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<line x1="14" y1="0" x2="40" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<path class="switch-lever" d="M -14 0 L 11 -13" fill="none" stroke="${ACCENT}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<circle cx="-14" cy="0" r="3.4" fill="${FILL}" stroke="${FG}" stroke-width="1.6"/>` +
        `<circle cx="14" cy="0" r="3.4" fill="${FILL}" stroke="${FG}" stroke-width="1.6"/>`;
      return {
        componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-42 -20 84 36" width="84" height="36" overflow="visible">${body}</svg>`,
        iconSvg: wrapIcon(body, displayName, '-38 -20 76 36'),
        pins: computeTwoTerminalPins(ports, 'horizontal'),
        visibleBounds: { x: -40, y: -15, width: 80, height: 26 },
        normalizedBounds: { x: -42, y: -20, width: 84, height: 36 },
      };
    }

    case 'dc_voltage':
    case 'dc_current':
    case 'function_generator': {
      const glyph =
        shape === 'dc_voltage'
          ? `<text x="0" y="-7" text-anchor="middle" dominant-baseline="central" font-size="11" font-weight="700" font-family="ui-monospace, monospace" fill="${EMERALD}">+</text>` +
            `<text x="0" y="8" text-anchor="middle" dominant-baseline="central" font-size="12" font-weight="700" font-family="ui-monospace, monospace" fill="${MUTED}">−</text>`
          : shape === 'dc_current'
            ? `<line x1="0" y1="9" x2="0" y2="-6" stroke="${ACCENT}" stroke-width="2.0" stroke-linecap="round"/>` +
              `<polygon points="-4.5,-3 4.5,-3 0,-11" fill="${ACCENT}"/>`
            : `<path d="M -10 0 C -7 -9, -2 -9, 0 0 C 2 9, 7 9, 10 0" fill="none" stroke="${AMBER}" stroke-width="1.9" stroke-linecap="round"/>`;
      const body =
        `<line x1="0" y1="-40" x2="0" y2="-18" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<line x1="0" y1="18" x2="0" y2="40" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<circle cx="0" cy="0" r="18" fill="${FILL}" stroke="${shape === 'function_generator' ? ACCENT : FG}" stroke-width="${S}"/>` +
        glyph;
      const pPos = findPort(ports, ['POS', '+', '1', 'OUT'], 0, 'top');
      const pNeg = findPort(ports, ['NEG', '-', '2', 'COM', 'GND'], 1, 'bottom');
      return {
        componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-26 -42 52 84" width="52" height="84" overflow="visible">${body}</svg>`,
        iconSvg: wrapIcon(body, displayName, '-28 -36 56 72'),
        pins: [
          portToPinDef({ ...pPos, side: 'top' }, 0, -40, 270),
          portToPinDef({ ...pNeg, side: 'bottom' }, 0, 40, 90),
        ],
        visibleBounds: { x: -20, y: -40, width: 40, height: 80 },
        normalizedBounds: { x: -26, y: -42, width: 52, height: 84 },
      };
    }

    case 'digital_clock': {
      const body =
        `<rect x="-22" y="-16" width="44" height="32" rx="4" fill="${FILL}" stroke="${FG}" stroke-width="${S}"/>` +
        `<path d="M -14 5 L -9 5 L -9 -5 L -2 -5 L -2 5 L 5 5 L 5 -5 L 11 -5 L 11 5" fill="none" stroke="${ACCENT}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>` +
        `<line x1="22" y1="0" x2="40" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<line x1="0" y1="16" x2="0" y2="40" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>`;
      const pOut = findPort(ports, ['OUT', 'CLK', '1'], 0, 'right');
      const pGnd = ports.find((p) => ['gnd', 'com', 'vss', 'neg'].includes(p.name.toLowerCase()));
      const pins: DynamicSchematicPinDef[] = [portToPinDef({ ...pOut, side: 'right' }, 40, 0, 0)];
      if (pGnd) {
        pins.push(portToPinDef({ ...pGnd, side: 'bottom' }, 0, 40, 90));
      }
      return {
        componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-28 -22 72 66" width="72" height="66" overflow="visible">${body}</svg>`,
        iconSvg: wrapIcon(body, displayName, '-30 -24 68 56'),
        pins,
        visibleBounds: { x: -24, y: -18, width: 64, height: 58 },
        normalizedBounds: { x: -28, y: -22, width: 72, height: 66 },
      };
    }

    case 'xo4': {
      const body =
        `<rect x="-26" y="-18" width="52" height="36" rx="4" fill="#1E293B" stroke="${FG}" stroke-width="${S}"/>` +
        `<rect x="-18" y="-11" width="36" height="22" rx="2" fill="#0F172A" stroke="#64748B" stroke-width="1"/>` +
        `<text x="0" y="1" text-anchor="middle" dominant-baseline="central" font-size="8" font-weight="700" font-family="ui-monospace, monospace" fill="${ACCENT}">XO-4</text>` +
        `<line x1="-40" y1="-10" x2="-26" y2="-10" stroke="${FG}" stroke-width="${S}"/>` +
        `<line x1="-40" y1="10" x2="-26" y2="10" stroke="${FG}" stroke-width="${S}"/>` +
        `<line x1="26" y1="-10" x2="40" y2="-10" stroke="${FG}" stroke-width="${S}"/>` +
        `<line x1="26" y1="10" x2="40" y2="10" stroke="${FG}" stroke-width="${S}"/>`;
      const bySide = sortPortsBySide(ports);
      const pins: DynamicSchematicPinDef[] = [
        portToPinDef(bySide.left[0] || { id: 'VCC', name: 'VCC', side: 'left', order: 0 }, -40, -10, 180),
        portToPinDef(bySide.left[1] || { id: 'OE', name: 'OE', side: 'left', order: 1 }, -40, 10, 180),
        portToPinDef(bySide.right[0] || { id: 'OUT', name: 'OUT', side: 'right', order: 0 }, 40, -10, 0),
        portToPinDef(bySide.right[1] || { id: 'GND', name: 'GND', side: 'right', order: 1 }, 40, 10, 0),
      ];
      return {
        componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-44 -24 88 48" width="88" height="48" overflow="visible">${body}</svg>`,
        iconSvg: wrapIcon(body, displayName, '-42 -24 84 48'),
        pins,
        visibleBounds: { x: -40, y: -20, width: 80, height: 40 },
        normalizedBounds: { x: -44, y: -24, width: 88, height: 48 },
      };
    }

    case 'ground': {
      const body =
        `<line x1="0" y1="-16" x2="0" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<line x1="-12" y1="0" x2="12" y2="0" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<line x1="-8" y1="5" x2="8" y2="5" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>` +
        `<line x1="-4" y1="10" x2="4" y2="10" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>`;
      const p1 = ports[0] || { id: '1', name: '1', side: 'top' as const, order: 0 };
      return {
        componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-18 -20 36 36" width="36" height="36" overflow="visible">${body}</svg>`,
        iconSvg: wrapIcon(body, displayName, '-20 -20 40 38'),
        pins: [portToPinDef({ ...p1, side: 'top' }, 0, -16, 270)],
        visibleBounds: { x: -14, y: -16, width: 28, height: 28 },
        normalizedBounds: { x: -18, y: -20, width: 36, height: 36 },
      };
    }

    default: {
      // Generic symbol renderer for any brand-new DB primitive with no specialized shape glyph
      const bySide = sortPortsBySide(ports);
      const pins: DynamicSchematicPinDef[] = [];
      const leads: string[] = [];
      const spread = (count: number) => {
        if (count <= 1) return [0];
        const step = 20;
        const start = -((count - 1) * step) / 2;
        return Array.from({ length: count }, (_, i) => Math.round(start + i * step));
      };

      const ly = spread(bySide.left.length);
      bySide.left.forEach((p, i) => {
        leads.push(`<line x1="-40" y1="${ly[i]}" x2="-24" y2="${ly[i]}" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>`);
        pins.push(portToPinDef(p, -40, ly[i], 180));
      });
      const ry = spread(bySide.right.length);
      bySide.right.forEach((p, i) => {
        leads.push(`<line x1="24" y1="${ry[i]}" x2="40" y2="${ry[i]}" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>`);
        pins.push(portToPinDef(p, 40, ry[i], 0));
      });
      const tx = spread(bySide.top.length);
      bySide.top.forEach((p, i) => {
        leads.push(`<line x1="${tx[i]}" y1="-40" x2="${tx[i]}" y2="-18" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>`);
        pins.push(portToPinDef(p, tx[i], -40, 270));
      });
      const bx = spread(bySide.bottom.length);
      bySide.bottom.forEach((p, i) => {
        leads.push(`<line x1="${bx[i]}" y1="18" x2="${bx[i]}" y2="40" stroke="${FG}" stroke-width="${S}" stroke-linecap="round"/>`);
        pins.push(portToPinDef(p, bx[i], 40, 90));
      });

      const shortLabel = displayName.slice(0, 6).toUpperCase();
      const body =
        leads.join('') +
        `<rect x="-24" y="-18" width="48" height="36" rx="4" fill="${FILL}" stroke="${FG}" stroke-width="${S}"/>` +
        `<text x="0" y="1" text-anchor="middle" dominant-baseline="central" font-size="8" font-weight="700" font-family="ui-monospace, monospace" fill="${ACCENT}">${escapeXml(shortLabel)}</text>`;
      return {
        componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-44 -44 88 88" width="88" height="88" overflow="visible">${body}</svg>`,
        iconSvg: wrapIcon(body, displayName, '-42 -30 84 60'),
        pins,
        visibleBounds: { x: -40, y: -40, width: 80, height: 80 },
        normalizedBounds: { x: -44, y: -44, width: 88, height: 88 },
      };
    }
  }
}
