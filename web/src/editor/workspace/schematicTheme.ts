/**
 * Centralized EDA Schematic Design System (Single Source of Truth)
 * Used across the canvas, component palette, StoryboardPlayer, and SVG study-sheet exports.
 */

export const SCHEMATIC_THEME = {
  /** Base schematic grid unit: 20px = 1G */
  grid: {
    basePx: 20,
    minParallelWireSpacingPx: 20,
  },

  /** Standardized 2-pin symbol geometry: 80px (4G) pin-to-pin span */
  twoPin: {
    pinToPinSpanPx: 80, // 4G (-40 to +40)
    bodyWidthPx: 40,
    bodyHeightPx: 24,
    leadLengthPx: 20,
    horizontalViewBox: '-40 -20 80 40',
    verticalViewBox: '-20 -40 40 80',
  },

  /** Stroke standards (round caps & joins) */
  stroke: {
    symbolWidthPx: 2.0,
    symbolSelectedWidthPx: 2.2,
    wireWidthPx: 2.0,
    wireActiveWidthPx: 2.5,
    pinCircleWidthPx: 1.5,
    lineCap: 'round' as const,
    lineJoin: 'round' as const,
  },

  /** Dots, pins, and wire crossing jump arcs */
  markers: {
    junctionDotRadiusPx: 4,
    junctionMinWireCount: 3, // NEVER render on 90-degree corners (2 wires)
    pinCircleRadiusPx: 3.5,
    pinHoverRadiusPx: 4.5,
    jumpArcRadiusPx: 6,
  },

  /** Non-colliding smart label typography & offsets */
  labels: {
    designatorFontSizePx: 12,
    designatorFontWeight: 700,
    designatorColor: '#38BDF8',
    valueFontSizePx: 11,
    valueFontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    valueColor: '#E2E8F0',
    haloColor: '#060A14',
    haloWidthPx: 3,
    horizontal: {
      designatorOffsetY: -27,
      valueOffsetY: 33,
    },
    vertical: {
      sideOffsetX: 30,
      designatorOffsetY: -8,
      valueOffsetY: 11,
    },
    ground: {
      labelOffsetY: 33,
    },
  },

  /** Consistent color tokens & interaction states (single-accent restrained EDA palette) */
  colors: {
    canvasBg: '#060A14',
    idleSymbol: '#CBD5E1',
    hoverSymbol: '#F8FAFC',
    selectedSymbol: '#FFFFFF',
    idleWire: '#34D399',
    idleWireOpacity: 0.85,
    hoverWire: '#6EE7B7',
    selectedWire: '#38BDF8',
    accent: '#38BDF8',
    activeHighlight: '#38BDF8',
    hoverStroke: '#64748B',
    hoverFill: 'rgba(148, 163, 184, 0.06)',
    selectedStroke: '#38BDF8',
    selectedBracketStroke: '#94A3B8',
    selectedFill: 'rgba(56, 189, 248, 0.08)',
    activeHighlightFill: 'rgba(56, 189, 248, 0.06)',
    thermalHot: '#FBBF24',
    thermalHotFill: 'rgba(251, 191, 36, 0.08)',
    faultRed: '#EF4444',
    faultRedFill: 'rgba(239, 68, 68, 0.08)',
    probeRed: '#EF4444',
    nodeFill: '#0C2938',
    componentFill: '#0F172A',
    componentActiveFill: '#172042',
    dimmedOpacity: 0.35,
    draggingOpacity: 0.85,
    /** Role-based auto wire colors (Design Mode) */
    wireRoles: {
      positiveSupply: '#F87171', // +, VCC, V+
      ground: '#64748B',         // -, GND, node 0 (visible cool slate)
      negativeSupply: '#60A5FA', // -V, VEE
      clock: '#FBBF24',          // CLK
      digital: '#38BDF8',        // Digital logic nets
      analog: '#34D399',         // General analog / signal nets
    },
    /** Live digital net state colors (Simulation Mode) */
    digitalWire: {
      high: '#38BDF8',
      low: '#475569',
      highZ: '#64748B',
      contention: '#EF4444',
    },
    /** Muted simulation voltage palette: -V Steel Blue -> 0V Slate -> Mid Teal -> +Vmax Red */
    heatmapLow: '#60A5FA',     // -V
    heatmapZero: '#64748B',    // 0V
    heatmapMidLow: '#14B8A6',  // +mid
    heatmapMidHigh: '#14B8A6', // +mid
    heatmapHigh: '#F87171',    // +Vmax
    /** Electron & conventional flow marker colors */
    flowElectronDot: '#E0F2FE',
    flowConventionalChevron: '#F8FAFC',
  },

  /** Selection / hover bounding box styles */
  box: {
    hoverDashArray: '4 3',
    hoverStrokeWidthPx: 1,
    hoverRadiusPx: 4,
    selectedStrokeWidthPx: 1.5,
    selectedRadiusPx: 0,
    selectedMarginPx: 8,
    selectedTickLengthPx: 4,
    selectedTickStrokeWidthPx: 1,
    selectedTickColor: '#94A3B8',
    selectedTickOpacity: 0.65,
    selectedGlowFilterId: 'selection-glow',
    cornerHandleSizePx: 4,
    paddingPx: 6,
    transitionMs: 120,
  },

  /** Real-world thermal warning threshold */
  thermal: {
    resistorLimitW: 0.25,
    tooltipText: 'Too much energy! This part would get hot in real life.',
  },

  /** Multi-Pin IC / Digital Block layout standards */
  ic: {
    pinSpacingPx: 20,              // 1G vertical/horizontal pitch between adjacent pins
    topBottomPaddingPx: 20,        // 1G inner padding above first pin & below last pin
    minWidthPx: 100,               // 5G minimum IC body width
    minLabelGapPx: 24,             // Minimum clear gap between left and right pin labels
    leadLengthPx: 20,              // 1G outward lead length to snap pins onto 20px grid
    clkTriangleWidthPx: 7,         // Width of clock edge wedge inside left border
    clkTriangleHalfHeightPx: 5,    // Half-height of clock edge wedge
    clkLabelGapPx: 4,              // 4px clear gap between CLK triangle tip and CLK label
    bottomPinLabelOffsetPx: 12,    // 12px upward inset inside bottom border (e.g., RST)
    topPinLabelOffsetPx: 12,       // 12px downward inset inside top border
    labelOffsetAboveBoxPx: 20,     // Fallback offset above IC top edge (>= 14px above +6px selection box)
    headerFontSizePx: 12,          // Uniform 12px top header font (designator + short title)
    headerOffsetAboveSelectionPx: 14, // Clear gap above outer selection/hover bounding box border
    pinLabelFontSizePx: 10,        // Crisp readable pin name size inside IC body
    pinCharWidthPx: 6.2,           // Monospace width estimate per character at 10px
    sideLabelPaddingPx: 8,         // Inner horizontal margin from box edge to pin text
    cornerRadiusPx: 4,             // Subtle rounded EDA package corners
  },
} as const;

export const TWO_PIN_STANDARD_IDS = new Set([
  'resistor',
  'capacitor',
  'inductor',
  'diode',
  'led',
  'led_analog',
  'zener_diode',
  'zener',
  'fuse',
  'battery',
  'dc_voltage',
  'ac_voltage',
  'dc_current',
  'ac_current',
  'voltage_source',
  'current_source',
]);

export function isStandardTwoPinComponent(definitionId: string): boolean {
  const id = (definitionId || '').toLowerCase();
  if (TWO_PIN_STANDARD_IDS.has(id)) return true;
  return (
    id === 'switch' ||
    id === 'spst_switch' ||
    id === 'push_button' ||
    id === 'photodiode'
  );
}

export interface SmartLabelPlacement {
  designator: { x: number; y: number; textAnchor: 'middle' | 'start' | 'end' };
  value: { x: number; y: number; textAnchor: 'middle' | 'start' | 'end' };
}

/**
 * Returns orientation-aware, non-colliding offsets for the 2-part label (Designator + Value).
 * Removes verbose names like "DC Voltage Source" from canvas display.
 */
export function getSmartLabelPlacement(
  rotationDeg = 0,
  isGround = false,
  verticalSide: 'left' | 'right' = 'right'
): SmartLabelPlacement {
  if (isGround) {
    return {
      designator: { x: 0, y: SCHEMATIC_THEME.labels.ground.labelOffsetY, textAnchor: 'middle' },
      value: { x: 0, y: SCHEMATIC_THEME.labels.ground.labelOffsetY, textAnchor: 'middle' },
    };
  }

  const norm = ((Math.round(rotationDeg) % 360) + 360) % 360;
  const isVertical = norm === 90 || norm === 270;

  if (isVertical) {
    const sign = verticalSide === 'left' ? -1 : 1;
    const x = sign * SCHEMATIC_THEME.labels.vertical.sideOffsetX;
    const anchor = verticalSide === 'left' ? 'end' : 'start';
    return {
      designator: { x, y: SCHEMATIC_THEME.labels.vertical.designatorOffsetY, textAnchor: anchor },
      value: { x, y: SCHEMATIC_THEME.labels.vertical.valueOffsetY, textAnchor: anchor },
    };
  }

  return {
    designator: { x: 0, y: SCHEMATIC_THEME.labels.horizontal.designatorOffsetY, textAnchor: 'middle' },
    value: { x: 0, y: SCHEMATIC_THEME.labels.horizontal.valueOffsetY, textAnchor: 'middle' },
  };
}

/**
 * Solid 4px junction dots appear ONLY where 3+ wires meet (never on 90° corners).
 */
export function shouldRenderJunctionDot(connectedWireCount: number): boolean {
  return connectedWireCount >= SCHEMATIC_THEME.markers.junctionMinWireCount;
}

/**
 * Hollow pin circles (r=3.5px) appear ONLY on unconnected pins or during hover/wiring.
 */
export function shouldRenderPinCircle(
  isConnected: boolean,
  isHovered: boolean,
  isWiring: boolean
): boolean {
  return !isConnected || isHovered || isWiring;
}

/**
 * Interpolates a hex color between two hex stops.
 */
function lerpHexColor(a: string, b: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const parse = (hex: string) => {
    const clean = hex.replace('#', '');
    const n = parseInt(clean, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const;
  };
  const [r1, g1, b1] = parse(a);
  const [r2, g2, b2] = parse(b);
  const r = Math.round(r1 + (r2 - r1) * clamped);
  const g = Math.round(g1 + (g2 - g1) * clamped);
  const bl = Math.round(b1 + (b2 - b1) * clamped);
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`;
}

export type WireRole =
  | 'positiveSupply'
  | 'ground'
  | 'negativeSupply'
  | 'clock'
  | 'digital'
  | 'analog';

export type WireFlowMode = 'electrons' | 'conventional';
export type WireViewMode = 'role' | 'heatmap';
export type DigitalWireState = 'HIGH' | 'LOW' | 'Z' | 'CONTENTION';

export interface WireEndpointInfo {
  definitionId: string;
  categoryId?: string;
  pinName: string;
  componentName?: string;
}

const DIGITAL_CATEGORY_IDS = new Set([
  'logic',
  'sequential',
  'arithmetic',
  'memory',
  'mcu',
  'fpga',
  'custom',
]);

/**
 * Classifies a net (array of connected component endpoints) into its semantic EDA wire role.
 * Priority: negativeSupply > clock > ground > positiveSupply > digital > analog.
 */
export function classifyNetWireRole(endpoints: readonly WireEndpointInfo[]): WireRole {
  let hasPositive = false;
  let hasGround = false;
  let hasNegativeRail = false;
  let hasClock = false;
  let hasDigital = false;

  for (const ep of endpoints) {
    const defId = (ep.definitionId || '').toLowerCase();
    const cat = (ep.categoryId || '').toLowerCase();
    const pinRaw = (ep.pinName || '').trim();
    const pin = pinRaw.toUpperCase();
    const pinClean = pin.replace(/^[~_/]+/, '');

    if (defId === 'wire_junction') continue;

    // Negative supply rail (-V, VEE, VSS_NEG, -5V, etc.)
    if (
      pin === '-V' ||
      pin === 'V-' ||
      pin === 'VEE' ||
      pin === '-VCC' ||
      pin === '-VDD' ||
      pin === 'VNEG' ||
      /^-\d+(\.\d+)?V$/.test(pin)
    ) {
      hasNegativeRail = true;
      continue;
    }

    // Clock nets (CLK, CP, CK, SCLK, CLOCK, or clock generator components)
    if (
      pinClean === 'CLK' ||
      pinClean === 'CP' ||
      pinClean === 'CK' ||
      pinClean === 'SCLK' ||
      pinClean === 'CLOCK' ||
      pinClean.startsWith('CLK') ||
      defId.includes('clock') ||
      defId.includes('oscillator')
    ) {
      hasClock = true;
      continue;
    }

    // Ground / negative return (-, GND, VSS, 0, COM, NEG, battery/dc_voltage neg pin)
    const isSource =
      defId === 'battery' ||
      defId === 'dc_voltage' ||
      defId === 'ac_voltage' ||
      defId === 'voltage_source' ||
      defId === 'dc_current' ||
      defId === 'ac_current' ||
      defId === 'current_source';
    if (
      defId === 'ground' ||
      defId === 'gnd' ||
      pin === 'GND' ||
      pin === 'GROUND' ||
      pin === 'VSS' ||
      pin === '0' ||
      pin === 'COM' ||
      pin === 'NEG' ||
      pin === 'NEGATIVE' ||
      pin === '-' ||
      (isSource && (pin === 'NEG' || pin === 'NEGATIVE' || pin === '-' || pin === '2' || pin === 'N'))
    ) {
      hasGround = true;
      continue;
    }

    // Positive supply (+, VCC, VDD, V+, +5V, +3V3, battery/dc_voltage pos pin)
    if (
      defId === 'vcc' ||
      defId === 'vdd' ||
      defId === 'power' ||
      pin === 'VCC' ||
      pin === 'VDD' ||
      pin === 'V+' ||
      pin === '+V' ||
      pin === 'VPP' ||
      pin === 'AVCC' ||
      pin === 'DVCC' ||
      pin === 'POS' ||
      pin === 'POSITIVE' ||
      pin === '+' ||
      /^\+?\d+(?:\.\d+|V\d+)V?$/.test(pin) && (pin.startsWith('+') || pin.endsWith('V')) ||
      (isSource && (pin === 'POS' || pin === 'POSITIVE' || pin === '+' || pin === '1' || pin === 'P'))
    ) {
      hasPositive = true;
      continue;
    }

    // Digital logic / IC nets
    if (
      DIGITAL_CATEGORY_IDS.has(cat) ||
      defId.includes('gate') ||
      defId.includes('flip_flop') ||
      defId.includes('latch') ||
      defId.includes('register') ||
      defId.includes('counter') ||
      defId.includes('mux') ||
      defId.includes('demux') ||
      defId.includes('decoder') ||
      defId.includes('encoder') ||
      defId.includes('adder') ||
      defId.includes('alu') ||
      defId.includes('mcu') ||
      defId.includes('fpga') ||
      defId.includes('custom_ic') ||
      defId === 'and' ||
      defId === 'or' ||
      defId === 'not' ||
      defId === 'nand' ||
      defId === 'nor' ||
      defId === 'xor' ||
      defId === 'xnor' ||
      defId === 'buffer' ||
      defId === 'tri_state_buffer'
    ) {
      hasDigital = true;
    }
  }

  if (hasNegativeRail) return 'negativeSupply';
  if (hasClock) return 'clock';
  if (hasGround) return 'ground';
  if (hasPositive) return 'positiveSupply';
  if (hasDigital) return 'digital';
  return 'analog';
}

export function getWireRoleColor(role: WireRole): string {
  return SCHEMATIC_THEME.colors.wireRoles[role];
}

export function getWireRoleLabel(role: WireRole): string {
  switch (role) {
    case 'positiveSupply': return '+VCC Supply';
    case 'ground': return 'GND / Return';
    case 'negativeSupply': return '-V Rail';
    case 'clock': return 'Clock (CLK)';
    case 'digital': return 'Digital Logic';
    default: return 'Analog / Signal';
  }
}

export function getDigitalWireStyle(state: DigitalWireState): {
  color: string;
  dashArray?: string;
  pulse: boolean;
  label: string;
} {
  switch (state) {
    case 'HIGH':
      return { color: SCHEMATIC_THEME.colors.digitalWire.high, pulse: false, label: 'HIGH (1)' };
    case 'LOW':
      return { color: SCHEMATIC_THEME.colors.digitalWire.low, pulse: false, label: 'LOW (0)' };
    case 'Z':
      return {
        color: SCHEMATIC_THEME.colors.digitalWire.highZ,
        dashArray: '4 4',
        pulse: false,
        label: 'High-Z',
      };
    case 'CONTENTION':
      return {
        color: SCHEMATIC_THEME.colors.digitalWire.contention,
        pulse: true,
        label: 'Contention',
      };
  }
}

/**
 * Maps a wire/node voltage onto the restrained bipolar EDA heatmap:
 * #60A5FA (-Vmax) -> #64748B (0V) -> #14B8A6 (+mid) -> #F87171 (+Vmax).
 */
export function getVoltageHeatmapColor(voltageV: number, maxVoltageV: number): string {
  if (!Number.isFinite(voltageV) || !Number.isFinite(maxVoltageV) || maxVoltageV <= 0.01) {
    return SCHEMATIC_THEME.colors.heatmapZero;
  }
  const norm = Math.max(-1, Math.min(1, voltageV / maxVoltageV));
  if (norm < 0) {
    return lerpHexColor(SCHEMATIC_THEME.colors.heatmapZero, SCHEMATIC_THEME.colors.heatmapLow, -norm);
  }
  if (norm <= 0.5) {
    return lerpHexColor(SCHEMATIC_THEME.colors.heatmapZero, SCHEMATIC_THEME.colors.heatmapMidLow, norm / 0.5);
  }
  return lerpHexColor(SCHEMATIC_THEME.colors.heatmapMidHigh, SCHEMATIC_THEME.colors.heatmapHigh, (norm - 0.5) / 0.5);
}

export interface WireFlowAnimationStyle {
  moving: boolean;
  reverse: boolean;
  isAc: boolean;
  mode: WireFlowMode;
  durationSec: number;
  dotCount: number;
  radiusPx: number;
  color: string;
}

/**
 * Drives electron (e⁻) vs conventional (I) animation from signed branch current `signedCurrentA`.
 * - Freezes completely when |I| < 1e-9 A.
 * - Logarithmic speed scaling (log10(|I|)) so µA, mA, and A are all visually distinct.
 * - Electrons move opposite the sign of I; conventional current matches the sign of I.
 * - AC circuits (freqHz > 0) oscillate smoothly back and forth along the wire path.
 */
export function getWireFlowAnimationStyle(
  signedCurrentA: number,
  mode: WireFlowMode = 'electrons',
  freqHz: number = 0
): WireFlowAnimationStyle {
  const absA = Math.abs(signedCurrentA);
  const color =
    mode === 'electrons'
      ? SCHEMATIC_THEME.colors.flowElectronDot
      : SCHEMATIC_THEME.colors.flowConventionalChevron;

  if (!Number.isFinite(signedCurrentA) || absA < 1e-9) {
    return {
      moving: false,
      reverse: false,
      isAc: false,
      mode,
      durationSec: 0,
      dotCount: 0,
      radiusPx: 2.2,
      color,
    };
  }

  // Logarithmic speed across 10 nA (-8) .. 10 A (+1)
  const logNorm = Math.max(0, Math.min(1, (Math.log10(absA) + 8) / 9));
  const dcDurationSec = Number((4.2 - logNorm * 3.7).toFixed(2));
  const isAc = Number.isFinite(freqHz) && freqHz > 0;
  // Keep AC oscillation visually legible (0.7s..2.0s cycle)
  const acDurationSec = isAc
    ? Number(Math.max(0.7, Math.min(2.0, 1.55 - logNorm * 0.65)).toFixed(2))
    : dcDurationSec;
  const dotCount = absA >= 0.05 ? 3 : absA >= 5e-5 ? 2 : 1;

  // Conventional follows sign of i (+: from->to, -: to->from); electrons move opposite
  const reverse = mode === 'electrons' ? signedCurrentA > 0 : signedCurrentA < 0;

  return {
    moving: true,
    reverse,
    isAc,
    mode,
    durationSec: acDurationSec,
    dotCount,
    radiusPx: 2.2,
    color,
  };
}

/**
 * Legacy helper kept for backward compatibility (maps mA to DC dot style).
 */
export function getCurrentFlowDotStyle(currentMa: number): {
  moving: boolean;
  durationSec: number;
  radiusPx: number;
  dotCount: number;
} {
  const s = getWireFlowAnimationStyle(currentMa / 1000, 'conventional', 0);
  return {
    moving: s.moving,
    durationSec: s.durationSec,
    radiusPx: s.radiusPx,
    dotCount: s.dotCount,
  };
}

/**
 * Normalizes schematic SVG markup to follow SCHEMATIC_THEME standards:
 * - Standardizes stroke-width on symbol artwork to 2.2px (preserving thick battery plate & polarity marks)
 * - Enforces round linecap & linejoin
 * - Optionally strips baked-in static terminal circles at pin coordinates so clean EDA pin rendering applies
 */
export function normalizeSymbolSvgMarkup(
  rawSvg: string,
  options: { stripTerminalCircles?: boolean; pinCoords?: Array<{ x: number; y: number }> } = {}
): string {
  if (!rawSvg || typeof rawSvg !== 'string') return rawSvg;
  let out = rawSvg
    .replace(/stroke="(?:#000000|#000|black|#111827|#111)"/gi, 'stroke="currentColor"')
    .replace(/fill="(?:#000000|#000|black)"/gi, 'fill="currentColor"')
    .replace(/stroke-width="(?:2\.4|2\.3|2\.0)"/gi, `stroke-width="${SCHEMATIC_THEME.stroke.symbolWidthPx}"`)
    .replace(/stroke-linecap="[^"]*"/gi, `stroke-linecap="${SCHEMATIC_THEME.stroke.lineCap}"`)
    .replace(/stroke-linejoin="[^"]*"/gi, `stroke-linejoin="${SCHEMATIC_THEME.stroke.lineJoin}"`);

  if (options.stripTerminalCircles) {
    const pinCoords = options.pinCoords || [];
    out = out.replace(/<circle\s+([^>]*?)\s*\/?>/gi, (full, attrs: string) => {
      const cxM = attrs.match(/cx="([^"]+)"/i);
      const cyM = attrs.match(/cy="([^"]+)"/i);
      const rM = attrs.match(/r="([^"]+)"/i);
      if (!cxM || !cyM || !rM) return full;
      const cx = parseFloat(cxM[1]);
      const cy = parseFloat(cyM[1]);
      const r = parseFloat(rM[1]);
      // Only strip small terminal rings (never main source/meter body circles with r >= 6)
      if (!Number.isFinite(r) || r > 4.2) return full;
      const matchesPin = pinCoords.some((p) => Math.hypot(p.x - cx, p.y - cy) <= 1.2);
      const isLegacyInnerPin = Math.abs(r - 2.0) < 0.05 && attrs.includes('stroke-width="0.8"');
      const isLegacyOuterPin =
        Math.abs(r - 3.5) < 0.05 &&
        (Math.abs(cx) === 20 || Math.abs(cx) === 40 || Math.abs(cy) === 20 || Math.abs(cy) === 40 || Math.abs(cy) === 10);
      if (matchesPin || isLegacyInnerPin || isLegacyOuterPin) {
        return '';
      }
      return full;
    });
  }

  return out;
}

/**
 * Inline SVG style object ensuring dark canvas-colored stroke halo behind text labels.
 */
export const SCHEMATIC_LABEL_HALO_STYLE = {
  paintOrder: 'stroke' as const,
  stroke: SCHEMATIC_THEME.labels.haloColor,
  strokeWidth: SCHEMATIC_THEME.labels.haloWidthPx,
  strokeLinejoin: 'round' as const,
};

export interface IcRawPinInput {
  id: string;
  name: string;
  side?: string;
  position?: { x: number; y: number };
  [key: string]: any;
}

export interface IcStandardPinLayout {
  pin: IcRawPinInput;
  side: 'left' | 'right' | 'top' | 'bottom';
  leadStart: { x: number; y: number };
  leadEnd: { x: number; y: number };
  labelPos: { x: number; y: number };
  labelAnchor: 'start' | 'end' | 'middle';
  isClock: boolean;
}

export interface IcBlockLayout {
  leftEdge: number;
  rightEdge: number;
  topEdge: number;
  bottomEdge: number;
  width: number;
  height: number;
  viewBoxMinX: number;
  viewBoxMinY: number;
  viewBoxWidth: number;
  viewBoxHeight: number;
  pins: IcStandardPinLayout[];
}

const CLOCK_PIN_NAMES = new Set(['clk', 'cp', 'clock', 'sclk', 'ck']);
const CLASSIC_NON_BOX_LOGIC_IDS = new Set([
  'and', 'or', 'not', 'nand', 'nor', 'xor', 'xnor', 'buffer', 'tri_state_buffer',
  'and_gate', 'or_gate', 'not_gate', 'nand_gate', 'nor_gate', 'xor_gate', 'xnor_gate',
  'buffer_gate', 'inverter', 'inv', 'buf',
  'cmos_not', 'cmos_nand', 'cmos_nor',
]);

const MULTI_GATE_DIP_RE = /(?:sn)?74(?:hc|ls)?(?:00|02|04|08|32|86|266)|cd40\d+/i;

/**
 * Returns true if the definition represents a single logic gate (AND, OR, NAND,
 * NOR, XOR, XNOR, NOT, Buffer) — explicitly excluding full multi-gate DIP-14 ICs
 * like SN74HC08, SN74HC00, SN74HC02, SN74HC04, SN74HC32, SN74HC86.
 */
export function isSingleLogicGateDefinition(
  definitionId: string,
  schematicShape?: string | null
): boolean {
  const id = String(definitionId || '').trim().toLowerCase();
  if (!id || MULTI_GATE_DIP_RE.test(id)) return false;
  if (CLASSIC_NON_BOX_LOGIC_IDS.has(id)) return true;
  if (String(schematicShape || '').trim().toLowerCase() === 'gate') return true;
  return false;
}

/**
 * Returns true if the explicit renderType specifies the generic multi-pin `ic_box` renderer.
 */
export function isIcBoxRenderType(renderType?: string | null): boolean {
  return String(renderType || '').trim().toLowerCase() === 'ic_box';
}

/**
 * Returns true for rectangular multi-pin IC blocks that should use the
 * standardized auto-sized generic `ic_box` layout (`20px` pin pitch, `2.0px` stroke,
 * header above box, drawn purely from `ports[]`).
 * Leaves basic 2-pin passives/sources, ground, basic logic gates, transistors,
 * semiconductors, transformers, relays, and FPGA board art untouched.
 */
export function isMultiPinIcDefinition(
  definitionId: string,
  categoryId: string = '',
  pinCount: number = 0,
  renderType?: string | null
): boolean {
  const id = (definitionId || '').toLowerCase();
  const cat = (categoryId || '').toLowerCase();
  if (id === 'port' || id === 'wire_junction') return false;
  // Single logic gates must ALWAYS use their IEEE gate SVG symbol, never ic_box.
  if (isSingleLogicGateDefinition(id)) return false;
  // Full multi-gate 74HC/CD40xx DIP packages must ALWAYS render as multi-pin ic_box.
  if (MULTI_GATE_DIP_RE.test(id)) return true;
  if (isIcBoxRenderType(renderType)) {
    return true;
  }
  if (cat === 'custom' || cat === 'custom_ics' || id.startsWith('custom_ic')) {
    return true;
  }
  if (pinCount < 3) return false;
  if (CLASSIC_NON_BOX_LOGIC_IDS.has(id)) return false;
  if (
    cat === 'transistors' ||
    cat === 'semiconductors' ||
    cat === 'fpga' ||
    cat === 'fpgas' ||
    cat === 'sources' ||
    cat === 'passives' ||
    cat === 'passive' ||
    cat === 'support' ||
    cat === 'instruments'
  ) {
    return false;
  }
  if (
    id.includes('transformer') ||
    id.includes('relay') ||
    id.includes('opto') ||
    id.includes('potentiometer')
  ) {
    return false;
  }
  return (
    cat === 'sequential' ||
    cat === 'arithmetic' ||
    cat === 'memory' ||
    cat === 'mcu' ||
    cat === 'mcus' ||
    cat === 'mixed_signal' ||
    cat === 'mixedsignal' ||
    cat === 'analogics' ||
    cat === 'analog_ics' ||
    cat === 'analog'
  );
}

/**
 * Returns true for any IC, logic gate, or MCU whose label should sit
 * cleanly ABOVE the top border.
 */
export function isIcOrGateTopLabelComponent(
  definitionId: string,
  categoryId: string = '',
  pinCount: number = 0,
  renderType?: string | null
): boolean {
  if (isMultiPinIcDefinition(definitionId, categoryId, pinCount, renderType)) return true;
  const id = (definitionId || '').toLowerCase();
  const cat = (categoryId || '').toLowerCase();
  if (CLASSIC_NON_BOX_LOGIC_IDS.has(id) || cat === 'logic') return true;
  if (pinCount >= 4 && !id.includes('transformer') && !id.includes('opto')) {
    return true;
  }
  return false;
}

const HUMANIZE_ACRONYMS = new Set([
  'ms', 'ic', 'bcd', 'sr', 'jk', 'led', 'pcb', 'mcu', 'fpga',
  'spst', 'spdt', 'dpdt', 'mosfet', 'jfet', 'igbt', 'scr',
  'triac', 'diac', 'vcvs', 'vccs', 'ccvs', 'cccs', 'ac', 'dc',
  'npn', 'pnp', 'mux', 'demux', 'alu', 'ram', 'rom', 'adc', 'dac',
]);

/**
 * Converts a raw snake_case or kebab-case component ID into a clean human-readable display name.
 */
export function humanizeComponentId(definitionId: string): string {
  const id = (definitionId || '')
    .trim()
    .toLowerCase()
    .replace(/^custom[_-]ic[_-]/, '');
  if (!id) return 'Component';
  return id
    .split(/[_-]+/)
    .filter(Boolean)
    .map((part) => {
      if (part === 'flip') return 'Flip';
      if (part === 'flop') return 'Flop';
      if (HUMANIZE_ACRONYMS.has(part)) return part.toUpperCase();
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join(' ')
    .replace(/\bFlip Flop\b/g, 'Flip-Flop');
}

/**
 * Computes the SVG baseline Y for a multi-pin IC top header (`U6 · DisplayName`),
 * keeping it strictly above the outer selection/hover bounding box border (and any top leads).
 */
export function getIcTopHeaderY(bodyTopY: number, topMostPinY: number = bodyTopY): number {
  const outerBoxTop = bodyTopY - Math.max(SCHEMATIC_THEME.box.paddingPx, SCHEMATIC_THEME.box.selectedMarginPx);
  return Math.min(outerBoxTop, topMostPinY) - SCHEMATIC_THEME.ic.headerOffsetAboveSelectionPx;
}

/**
 * Prevents non-unit SVG `scale()` distortion on multi-pin ICs.
 * Multi-pin ICs resize purely by width/height computed from pin counts; only flip sign (±1) is preserved.
 */
export function resolveComponentRenderScale(
  definitionId: string,
  categoryId: string = '',
  pinCount: number = 0,
  rawScale?: { x?: number; y?: number },
  renderType?: string | null
): { x: number; y: number } {
  const sx = rawScale?.x ?? 1;
  const sy = rawScale?.y ?? 1;
  if (isMultiPinIcDefinition(definitionId, categoryId, pinCount, renderType)) {
    return {
      x: sx < 0 ? -1 : 1,
      y: sy < 0 ? -1 : 1,
    };
  }
  return { x: sx, y: sy };
}

/**
 * Shortens verbose display names into crisp canvas IC titles.
 */
export function getShortIcTitle(displayName?: string, definitionId?: string): string {
  const raw = (displayName || '').trim();
  const isRawSlugId = raw.length > 0 && /^[a-z0-9]+(?:[_-][a-z0-9]+)+$/i.test(raw);
  if (raw && !isRawSlugId) {
    const shortened = raw
      .replace(/\s+(IC|Circuit|Block|Module)$/i, '')
      .trim();
    if (shortened) return shortened;
  }
  return humanizeComponentId(definitionId || raw);
}

/**
 * Computes grid-aligned, non-overlapping multi-pin IC box geometry and pin positions:
 * - 20px (1G) pin spacing + 20px top/bottom inner padding (extra room if bottom pins exist)
 * - Minimum 100px (5G) width, widened dynamically so left & right pin labels keep >= 24px gap
 * - CLK wedge inside left edge with 4px gap before the CLK label
 * - Bottom pins (e.g., RST) labeled 12px upward inside the bottom border
 */
export function buildStandardIcBlockLayout(rawPins: readonly IcRawPinInput[]): IcBlockLayout {
  const cfg = SCHEMATIC_THEME.ic;
  const grid = SCHEMATIC_THEME.grid.basePx;

  const normalizeSide = (p: IcRawPinInput): 'left' | 'right' | 'top' | 'bottom' => {
    const s = (p.side || '').toLowerCase();
    if (s === 'left' || s === 'right' || s === 'top' || s === 'bottom') return s;
    const x = p.position?.x ?? 0;
    const y = p.position?.y ?? 0;
    if (Math.abs(y) > Math.abs(x) * 1.2) return y < 0 ? 'top' : 'bottom';
    return x > 0 ? 'right' : 'left';
  };

  const sortByY = (a: IcRawPinInput, b: IcRawPinInput) => (a.position?.y ?? 0) - (b.position?.y ?? 0);
  const sortByX = (a: IcRawPinInput, b: IcRawPinInput) => (a.position?.x ?? 0) - (b.position?.x ?? 0);

  const leftPins = rawPins.filter((p) => normalizeSide(p) === 'left').sort(sortByY);
  const rightPins = rawPins.filter((p) => normalizeSide(p) === 'right').sort(sortByY);
  const topPins = rawPins.filter((p) => normalizeSide(p) === 'top').sort(sortByX);
  const bottomPins = rawPins.filter((p) => normalizeSide(p) === 'bottom').sort(sortByX);

  const isClockPin = (p: IcRawPinInput) => {
    const name = (p.name || p.id || '').toLowerCase().replace(/^~/, '');
    return CLOCK_PIN_NAMES.has(name);
  };

  const maxSideCount = Math.max(leftPins.length, rightPins.length, 1);
  const topPinY = -Math.floor((maxSideCount - 1) / 2) * cfg.pinSpacingPx;
  const lastSidePinY = topPinY + (maxSideCount - 1) * cfg.pinSpacingPx;

  const topEdge = topPinY - (topPins.length > 0 ? cfg.topBottomPaddingPx + grid : cfg.topBottomPaddingPx);
  const bottomEdge = lastSidePinY + (bottomPins.length > 0 ? cfg.topBottomPaddingPx + grid : cfg.topBottomPaddingPx);
  const height = bottomEdge - topEdge;

  const maxLeftTextW = leftPins.reduce((max, p) => {
    const extraClk = isClockPin(p) ? cfg.clkTriangleWidthPx + cfg.clkLabelGapPx : cfg.sideLabelPaddingPx;
    const textW = (p.name || p.id || '').length * cfg.pinCharWidthPx + extraClk;
    return Math.max(max, textW);
  }, 0);
  const maxRightTextW = rightPins.reduce((max, p) => {
    const textW = (p.name || p.id || '').length * cfg.pinCharWidthPx + cfg.sideLabelPaddingPx;
    return Math.max(max, textW);
  }, 0);

  const minHorizPitch = Math.max(cfg.pinSpacingPx * 2, grid * 2); // >= 40px (2G)
  const computeHorizPitch = (pins: IcRawPinInput[]): number => {
    if (pins.length <= 1) return minHorizPitch;
    let maxPairNeeded = minHorizPitch;
    for (let i = 0; i < pins.length - 1; i++) {
      const wA = String(pins[i].name || pins[i].id || '').length * cfg.pinCharWidthPx;
      const wB = String(pins[i + 1].name || pins[i + 1].id || '').length * cfg.pinCharWidthPx;
      const needed = (wA + wB) / 2 + 12;
      if (needed > maxPairNeeded) maxPairNeeded = needed;
    }
    // Keep even pin counts on even 20px multiples (40px, 80px, ...) so -(n-1)*pitch/2 lands on 20px grid
    const stepUnit = pins.length % 2 === 0 ? grid * 2 : grid;
    return Math.max(minHorizPitch, Math.ceil(maxPairNeeded / stepUnit) * stepUnit);
  };
  const computeHorizBankWidth = (pins: IcRawPinInput[], pitch: number): number => {
    if (pins.length === 0) return 0;
    if (pins.length === 1) {
      const w = String(pins[0].name || pins[0].id || '').length * cfg.pinCharWidthPx;
      return w + grid * 2;
    }
    const firstW = String(pins[0].name || pins[0].id || '').length * cfg.pinCharWidthPx;
    const lastW = String(pins[pins.length - 1].name || pins[pins.length - 1].id || '').length * cfg.pinCharWidthPx;
    const span = (pins.length - 1) * pitch;
    return Math.max(span + grid * 2, span + firstW / 2 + lastW / 2 + grid * 1.5);
  };

  const topPitch = computeHorizPitch(topPins);
  const bottomPitch = computeHorizPitch(bottomPins);
  const minForTopBottom = Math.max(
    computeHorizBankWidth(topPins, topPitch),
    computeHorizBankWidth(bottomPins, bottomPitch)
  );
  const rawWidth = Math.max(
    cfg.minWidthPx,
    maxLeftTextW + cfg.minLabelGapPx + maxRightTextW,
    minForTopBottom
  );
  // Snap width up to a multiple of 40px so both ±halfWidth and lead tips land cleanly on 20px grid
  const width = Math.ceil(rawWidth / (grid * 2)) * (grid * 2);
  const halfW = width / 2;
  const leftEdge = -halfW;
  const rightEdge = halfW;

  const laidOutPins: IcStandardPinLayout[] = [];

  // Place left pins spaced 20px apart (keeping CLK cleanly at the bottom of the left bank when fewer pins than right)
  const leftOffset = leftPins.some(isClockPin) && leftPins.length < maxSideCount ? (maxSideCount - leftPins.length) : 0;
  leftPins.forEach((pin, idx) => {
    const y = topPinY + (idx + leftOffset) * cfg.pinSpacingPx;
    const isClk = isClockPin(pin);
    laidOutPins.push({
      pin,
      side: 'left',
      leadStart: { x: leftEdge - cfg.leadLengthPx, y },
      leadEnd: { x: leftEdge, y },
      labelPos: {
        x: leftEdge + (isClk ? cfg.clkTriangleWidthPx + cfg.clkLabelGapPx : cfg.sideLabelPaddingPx),
        y,
      },
      labelAnchor: 'start',
      isClock: isClk,
    });
  });

  // Place right pins spaced 20px apart (spread 2 outputs symmetrically across top & bottom when left bank has 3 pins)
  const spreadTwoRightAcrossThree = rightPins.length === 2 && maxSideCount === 3;
  rightPins.forEach((pin, idx) => {
    const y = spreadTwoRightAcrossThree
      ? (idx === 0 ? topPinY : lastSidePinY)
      : topPinY + idx * cfg.pinSpacingPx;
    laidOutPins.push({
      pin,
      side: 'right',
      leadStart: { x: rightEdge + cfg.leadLengthPx, y },
      leadEnd: { x: rightEdge, y },
      labelPos: { x: rightEdge - cfg.sideLabelPaddingPx, y },
      labelAnchor: 'end',
      isClock: false,
    });
  });

  const placeHorizPins = (pins: IcRawPinInput[], side: 'top' | 'bottom', pitch: number) => {
    const startX = -((pins.length - 1) * pitch) / 2;
    pins.forEach((pin, idx) => {
      const x = pins.length === 1 ? 0 : startX + idx * pitch;
      if (side === 'top') {
        laidOutPins.push({
          pin,
          side: 'top',
          leadStart: { x, y: topEdge - cfg.leadLengthPx },
          leadEnd: { x, y: topEdge },
          labelPos: { x, y: topEdge + cfg.topPinLabelOffsetPx },
          labelAnchor: 'middle',
          isClock: false,
        });
      } else {
        laidOutPins.push({
          pin,
          side: 'bottom',
          leadStart: { x, y: bottomEdge + cfg.leadLengthPx },
          leadEnd: { x, y: bottomEdge },
          labelPos: { x, y: bottomEdge - cfg.bottomPinLabelOffsetPx },
          labelAnchor: 'middle',
          isClock: false,
        });
      }
    });
  };

  placeHorizPins(topPins, 'top', topPitch);
  placeHorizPins(bottomPins, 'bottom', bottomPitch);

  const pad = cfg.leadLengthPx + 4;
  return {
    leftEdge,
    rightEdge,
    topEdge,
    bottomEdge,
    width,
    height,
    viewBoxMinX: leftEdge - pad,
    viewBoxMinY: topEdge - pad,
    viewBoxWidth: width + pad * 2,
    viewBoxHeight: height + pad * 2,
    pins: laidOutPins,
  };
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates clean EDA vector SVG markup for the generic `ic_box` renderer purely from `IcBlockLayout`.
 */
export function renderStandardIcBlockSvg(layout: IcBlockLayout): string {
  const cfg = SCHEMATIC_THEME.ic;
  const sw = SCHEMATIC_THEME.stroke.symbolWidthPx;
  const fontFamily = SCHEMATIC_THEME.labels.valueFontFamily;

  const lines: string[] = [];
  // Outward 20px leads
  for (const p of layout.pins) {
    lines.push(
      `  <line x1="${p.leadStart.x}" y1="${p.leadStart.y}" x2="${p.leadEnd.x}" y2="${p.leadEnd.y}" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" />`
    );
  }
  // Package body
  lines.push(
    `  <rect x="${layout.leftEdge}" y="${layout.topEdge}" width="${layout.width}" height="${layout.height}" rx="${cfg.cornerRadiusPx}" ry="${cfg.cornerRadiusPx}" fill="${SCHEMATIC_THEME.colors.componentFill}" fill-opacity="0.92" stroke="currentColor" stroke-width="${sw}" stroke-linejoin="round" />`
  );
  // Clock triangle & pin names
  for (const p of layout.pins) {
    if (p.isClock && p.side === 'left') {
      const y = p.leadEnd.y;
      lines.push(
        `  <path d="M${layout.leftEdge},${y - cfg.clkTriangleHalfHeightPx} L${layout.leftEdge + cfg.clkTriangleWidthPx},${y} L${layout.leftEdge},${y + cfg.clkTriangleHalfHeightPx}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />`
      );
    }
    const labelText = escapeXml(String(p.pin.name || p.pin.id || ''));
    lines.push(
      `  <text x="${p.labelPos.x}" y="${p.labelPos.y}" font-family="${fontFamily}" font-size="${cfg.pinLabelFontSizePx}" font-weight="600" fill="currentColor" text-anchor="${p.labelAnchor}" dominant-baseline="central">${labelText}</text>`
    );
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${layout.viewBoxMinX} ${layout.viewBoxMinY} ${layout.viewBoxWidth} ${layout.viewBoxHeight}" width="${layout.viewBoxWidth}" height="${layout.viewBoxHeight}" fill="none">\n${lines.join('\n')}\n</svg>`;
}

/**
 * Renders any chip purely from its `ports[]` array using the generic `ic_box` renderer.
 */
export function renderGenericIcBoxSvg(ports: readonly IcRawPinInput[]): string {
  return renderStandardIcBlockSvg(buildStandardIcBlockLayout(ports));
}

/**
 * Derives a concise chip badge dynamically from an IC's display name or ID.
 */
export function getIcThumbnailBadge(definitionId: string, displayName?: string): string {
  const title = getShortIcTitle(displayName, definitionId);
  const words = title.split(/[\s_-]+/).filter(Boolean);
  if (words.length >= 2) {
    const initials = words.map((w) => w[0].toUpperCase()).join('');
    if (initials.length >= 2 && initials.length <= 4) {
      return initials;
    }
  }
  const short = title.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return short.slice(0, 4) || 'IC';
}

/**
 * Generates a crisp, un-distorted simplified IC preview SVG for left-sidebar palette cards.
 * Keeps the outer `#CBD5E1` rectangle border (`vector-effect="non-scaling-stroke"`) and leads
 * clearly visible regardless of how many pins the full schematic IC contains.
 */
export type GateKind = 'and' | 'or' | 'nand' | 'nor' | 'xor' | 'xnor' | 'not' | 'buffer';

/**
 * Single shared helper resolving any component / catalog item to its IEEE gate kind.
 * Normalizes id/slug/name (lowercase, strips `cmos_`, `cmos `, `_gate`, ` gate`).
 * Never matches multi-gate DIP packages (SN74HC00/02/04/08/32/86, CD40xx) or tri-state buffers.
 */
export function resolveGateKind(item: {
  id?: string | null;
  definitionId?: string | null;
  icId?: string | null;
  refSlug?: string | null;
  slug?: string | null;
  name?: string | null;
  displayName?: string | null;
  schematic?: { shape?: string | null; gateType?: string | null } | null;
  metadata?: { icId?: string | null; refSlug?: string | null; schematic?: { shape?: string | null; gateType?: string | null } | null } | null;
} | string | null | undefined): GateKind | null {
  if (!item) return null;
  const obj = typeof item === 'string' ? { id: item } : item;
  const candidates = [
    obj.id,
    obj.definitionId,
    obj.icId,
    obj.refSlug,
    obj.metadata?.icId,
    obj.metadata?.refSlug,
    obj.slug,
    obj.schematic?.gateType,
    obj.metadata?.schematic?.gateType,
    obj.name,
    obj.displayName,
  ]
    .map((v) => String(v || '').trim())
    .filter(Boolean);

  for (const raw of candidates) {
    const low = raw.toLowerCase();
    // Explicitly skip multi-gate DIP-14 packages and tri-state buffer
    if (MULTI_GATE_DIP_RE.test(low) || low.includes('tri_state') || low.includes('tristate') || low.includes('tri-state')) {
      return null;
    }
  }

  for (const raw of candidates) {
    const norm = raw
      .toLowerCase()
      .replace(/^cmos[_\s-]+/, '')
      .replace(/[_\s-]+gate$/, '')
      .replace(/[\s-]+/g, '_')
      .trim();
    if (norm === 'nand') return 'nand';
    if (norm === 'nor') return 'nor';
    if (norm === 'not' || norm === 'inverter' || norm === 'inv') return 'not';
    if (norm === 'and') return 'and';
    if (norm === 'or') return 'or';
    if (norm === 'xor') return 'xor';
    if (norm === 'xnor') return 'xnor';
    if (norm === 'buffer' || norm === 'buf') return 'buffer';
  }
  return null;
}

/**
 * Generates a crisp IEEE logic gate SVG thumbnail (no VDD/VSS power stubs,
 * guaranteed body stroke, inversion bubble for NAND/NOR/NOT/XNOR).
 */
export function buildGateThumbnailSvg(kind: GateKind): string {
  const s = 'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"';
  const bodyFill = `fill="${SCHEMATIC_THEME.colors.componentFill}"`;
  const parts: string[] = [];

  if (kind === 'not' || kind === 'buffer') {
    parts.push(`<line x1="6" y1="20" x2="22" y2="20" ${s} />`);
    parts.push(`<path d="M22,7 L50,20 L22,33 Z" ${bodyFill} ${s} />`);
    if (kind === 'not') {
      parts.push(`<circle cx="54.5" cy="20" r="4" ${bodyFill} ${s} />`);
      parts.push(`<line x1="58.5" y1="20" x2="74" y2="20" ${s} />`);
    } else {
      parts.push(`<line x1="50" y1="20" x2="74" y2="20" ${s} />`);
    }
  } else {
    const inverted = kind === 'nand' || kind === 'nor' || kind === 'xnor';
    parts.push(`<line x1="6" y1="13" x2="24" y2="13" ${s} />`);
    parts.push(`<line x1="6" y1="27" x2="24" y2="27" ${s} />`);
    if (kind === 'and' || kind === 'nand') {
      parts.push(`<path d="M22,7 L38,7 A13,13 0 0 1 38,33 L22,33 Z" ${bodyFill} ${s} />`);
    } else {
      if (kind === 'xor' || kind === 'xnor') {
        parts.push(`<path d="M18,7 Q25,20 18,33" fill="none" ${s} />`);
      }
      parts.push(`<path d="M23,7 Q30,20 23,33 L32,33 Q45,33 52,20 Q45,7 32,7 Z" ${bodyFill} ${s} />`);
    }
    if (inverted) {
      parts.push(`<circle cx="56" cy="20" r="4" ${bodyFill} ${s} />`);
      parts.push(`<line x1="60" y1="20" x2="74" y2="20" ${s} />`);
    } else {
      parts.push(`<line x1="52" y1="20" x2="74" y2="20" ${s} />`);
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 40" preserveAspectRatio="xMidYMid meet" fill="none">\n  ${parts.join('\n  ')}\n</svg>`;
}

const UUID_PATTERN_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REAL_PART_CODE_RE = /\b(?:SN)?(74[A-Z]*\d+|CD\d+[A-Z]*|LM\d+[A-Z]*|NE\d+|TL\d+|ULN\d+[A-Z]*|L293D?)\b/i;

/**
 * Single shared silkscreen label helper for palette thumbnails and DIP/IC bodies.
 * 1) Uses explicit non-UUID partNumber if present.
 * 2) Regex-extracts a real part code from displayName/name (e.g. "74HC151", "CD4017B", "LM358").
 * 3) Falls back to first clean word of displayName (up to 6 chars) or "IC".
 * NEVER slices item.id (UUID) for display text.
 */
export function getChipSilkscreenLabel(item: {
  partNumber?: string | null;
  displayName?: string | null;
  name?: string | null;
  metadata?: { partNumber?: string | null } | null;
}): string {
  const rawPart = String(item?.partNumber || item?.metadata?.partNumber || '').trim();
  if (rawPart && !UUID_PATTERN_RE.test(rawPart)) {
    return rawPart.replace(/^SN/i, '').toUpperCase().slice(0, 8);
  }
  const title = String(item?.displayName || item?.name || '').trim();
  if (title && !UUID_PATTERN_RE.test(title)) {
    const match = title.match(REAL_PART_CODE_RE);
    if (match && match[1]) {
      return match[1].toUpperCase().slice(0, 8);
    }
    const firstWord = title
      .replace(/[^A-Za-z0-9]+/g, ' ')
      .trim()
      .split(/\s+/)[0];
    if (firstWord && !/^[0-9a-f]{6,}$/i.test(firstWord)) {
      return firstWord.toUpperCase().slice(0, 6);
    }
  }
  return 'IC';
}

export function buildIcThumbnailSvg(
  pins: readonly IcRawPinInput[],
  _definitionId: string,
  displayName?: string,
  partNumber?: string | null
): string {
  const normSide = (p: IcRawPinInput): 'left' | 'right' | 'top' | 'bottom' => {
    const s = (p.side || '').toLowerCase();
    if (s === 'left' || s === 'right' || s === 'top' || s === 'bottom') return s;
    const x = p.position?.x ?? 0;
    const y = p.position?.y ?? 0;
    if (Math.abs(y) > Math.abs(x) * 1.2) return y < 0 ? 'top' : 'bottom';
    return x > 0 ? 'right' : 'left';
  };
  const leftCount = Math.min(Math.max(pins.filter((p) => normSide(p) === 'left').length, 0), 4);
  const rightCount = Math.min(Math.max(pins.filter((p) => normSide(p) === 'right').length, 0), 4);
  const topCount = Math.min(Math.max(pins.filter((p) => normSide(p) === 'top').length, 0), 4);
  const bottomCount = Math.min(Math.max(pins.filter((p) => normSide(p) === 'bottom').length, 0), 3);
  const hasClk = pins.some((p) => CLOCK_PIN_NAMES.has(String(p.name || p.id || '').toLowerCase().replace(/^~/, '')));

  const boxX = 18;
  const boxY = 6;
  const boxW = 44;
  const boxH = 28;
  const lines: string[] = [];

  const spread = (count: number, min: number, max: number): number[] => {
    if (count <= 0) return [];
    if (count === 1) return [(min + max) / 2];
    return Array.from({ length: count }, (_, i) => min + ((max - min) * i) / (count - 1));
  };

  for (const y of spread(leftCount || 2, boxY + 6, boxY + boxH - 6)) {
    lines.push(
      `  <line x1="6" y1="${y.toFixed(1)}" x2="${boxX}" y2="${y.toFixed(1)}" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" vector-effect="non-scaling-stroke" />`
    );
  }
  for (const y of spread(rightCount || 2, boxY + 6, boxY + boxH - 6)) {
    lines.push(
      `  <line x1="${boxX + boxW}" y1="${y.toFixed(1)}" x2="74" y2="${y.toFixed(1)}" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" vector-effect="non-scaling-stroke" />`
    );
  }
  for (const x of spread(topCount, boxX + 9, boxX + boxW - 9)) {
    lines.push(
      `  <line x1="${x.toFixed(1)}" y1="1" x2="${x.toFixed(1)}" y2="${boxY}" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" vector-effect="non-scaling-stroke" />`
    );
  }
  for (const x of spread(bottomCount, boxX + 12, boxX + boxW - 12)) {
    lines.push(
      `  <line x1="${x.toFixed(1)}" y1="${boxY + boxH}" x2="${x.toFixed(1)}" y2="39" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" vector-effect="non-scaling-stroke" />`
    );
  }

  lines.push(
    `  <rect x="${boxX}" y="${boxY}" width="${boxW}" height="${boxH}" rx="3" ry="3" fill="${SCHEMATIC_THEME.colors.componentFill}" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" vector-effect="non-scaling-stroke" />`
  );

  if (hasClk) {
    const clkY = leftCount >= 2 ? boxY + boxH - 6 : boxY + boxH / 2;
    lines.push(
      `  <path d="M${boxX},${(clkY - 3.2).toFixed(1)} L${boxX + 5},${clkY.toFixed(1)} L${boxX},${(clkY + 3.2).toFixed(1)}" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" />`
    );
  }

  const badge = escapeXml(
    getChipSilkscreenLabel({ partNumber, displayName })
  );
  const badgeFontSize = badge.length >= 6 ? 7.5 : badge.length >= 5 ? 8.5 : 9.5;
  lines.push(
    `  <text x="${boxX + boxW / 2 + (hasClk ? 1.5 : 0)}" y="${boxY + boxH / 2}" font-family="${SCHEMATIC_THEME.labels.valueFontFamily}" font-size="${badgeFontSize}" font-weight="700" fill="currentColor" text-anchor="middle" dominant-baseline="central">${badge}</text>`
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 40" preserveAspectRatio="xMidYMid meet" fill="none">\n${lines.join('\n')}\n</svg>`;
}


