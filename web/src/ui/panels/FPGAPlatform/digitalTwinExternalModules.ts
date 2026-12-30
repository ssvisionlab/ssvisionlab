import type { ExternalPinSpec } from '../../components/boardPinCatalog';
import { computePinVoltage } from '../../components/boardPinCatalog';
import {
  buildSvgPathWithJumps,
  getRoutedWirePoints,
  routeWiresWithChannelSpacing,
  type Rect2D,
} from '../../../editor/workspace/schematicAnnotations';

export type TwinExternalModuleType =
  | 'relay_spdt'
  | 'dc_motor'
  | 'servo_motor'
  | 'npn_switch'
  | 'dc_supply'
  | 'gnd_rail'
  | 'junction'
  | 'led'
  | 'lamp'
  | 'push_button'
  | 'slide_switch'
  | 'potentiometer'
  | 'ultrasonic'
  | 'dht11'
  | 'buzzer'
  | 'volt_probe'
  | 'resistor'
  | 'capacitor';

export type TwinModuleCategory =
  | 'Relays & Drivers'
  | 'Power & Rails'
  | 'Inputs & Sensors'
  | 'Outputs & Loads'
  | 'Passives & Probes';

export type TwinLedColor = 'green' | 'red' | 'amber' | 'blue';

export interface TwinExternalPinDef {
  id: string;
  label: string;
  dx: number;
  dy: number;
  role: 'power' | 'ground' | 'input' | 'output' | 'passive' | 'contact';
}

export interface TwinExternalModule {
  id: string;
  type: TwinExternalModuleType;
  label: string;
  /** Center position in bench SVG coordinates */
  x: number;
  y: number;
  /** Input / actuator state */
  pressed?: boolean;
  on?: boolean;
  potPercent?: number; // 0..100 for potentiometer
  resistanceOhm?: number; // for resistor module
  ledColor?: TwinLedColor;
  supplyVolts?: number; // 3.3 | 5 | 9 | 12 for dc_supply
  coilVolts?: number; // 3.3 | 5 | 12 for relay_spdt
  distanceCm?: number; // 2..400 for ultrasonic
  tempC?: number; // 0..60 for dht11
  humidityPct?: number; // 10..95 for dht11
  capacitanceUf?: number; // uF for capacitor
  ratedVolts?: number; // rated nominal voltage for dc_motor / lamp
  testAngleDeg?: number | null; // manual calibration angle (0..180) for servo_motor
  buzzerHz?: number; // audible frequency for piezo buzzer
}

export type WireEndpoint =
  | { kind: 'board_pin'; boardId: string; pinName: string }
  | { kind: 'module_pin'; moduleId: string; pinId: string };

export interface TwinExternalWire {
  id: string;
  from?: WireEndpoint;
  to?: WireEndpoint;
  /** Legacy fields kept optional for backward-compatible serialization & tests */
  boardId?: string;
  pinName?: string;
  moduleId?: string;
  color: string;
  bendPoints?: Array<{ x: number; y: number }>;
}

export interface TwinModuleTemplate {
  type: TwinExternalModuleType;
  category: TwinModuleCategory;
  name: string;
  shortLabel: string;
  direction: 'input' | 'output' | 'passive';
  defaultLabelPrefix: string;
  description: string;
}

export const TWIN_MODULE_CATEGORIES: readonly TwinModuleCategory[] = [
  'Relays & Drivers',
  'Power & Rails',
  'Inputs & Sensors',
  'Outputs & Loads',
  'Passives & Probes',
];

export const TWIN_MODULE_TEMPLATES: readonly TwinModuleTemplate[] = [
  {
    type: 'relay_spdt',
    category: 'Relays & Drivers',
    name: '1-Ch Relay SPDT',
    shortLabel: 'RLY',
    direction: 'passive',
    defaultLabelPrefix: 'K',
    description: 'Electromechanical relay (VCC/IN/GND coil switches COM between NC & NO)',
  },
  {
    type: 'dc_motor',
    category: 'Relays & Drivers',
    name: 'DC Motor',
    shortLabel: 'MTR',
    direction: 'output',
    defaultLabelPrefix: 'M',
    description: 'Brushed DC motor with live RPM & direction response',
  },
  {
    type: 'servo_motor',
    category: 'Relays & Drivers',
    name: 'Servo SG90',
    shortLabel: 'SRV',
    direction: 'output',
    defaultLabelPrefix: 'SV',
    description: 'Positional hobby servo (0–180° angle from PWM/signal level)',
  },
  {
    type: 'npn_switch',
    category: 'Relays & Drivers',
    name: 'NPN Transistor',
    shortLabel: 'NPN',
    direction: 'passive',
    defaultLabelPrefix: 'Q',
    description: 'NPN BJT low-side driver (Base >= 0.7V conducts Collector to Emitter)',
  },
  {
    type: 'dc_supply',
    category: 'Power & Rails',
    name: 'DC Power Supply',
    shortLabel: 'PWR',
    direction: 'input',
    defaultLabelPrefix: 'V',
    description: 'Bench DC battery / supply (3.3V, 5V, 9V, or 12V with 1-tap switch)',
  },
  {
    type: 'gnd_rail',
    category: 'Power & Rails',
    name: 'Ground (0V)',
    shortLabel: 'GND',
    direction: 'passive',
    defaultLabelPrefix: 'GND',
    description: 'Reference 0V ground return node',
  },
  {
    type: 'junction',
    category: 'Power & Rails',
    name: 'Wire Junction',
    shortLabel: 'NOD',
    direction: 'passive',
    defaultLabelPrefix: 'J',
    description: 'Multi-way tie node for splitting and branching wires cleanly',
  },
  {
    type: 'push_button',
    category: 'Inputs & Sensors',
    name: 'Push Button',
    shortLabel: 'BTN',
    direction: 'input',
    defaultLabelPrefix: 'BTN',
    description: 'Momentary tactile switch (bridges A–B while held)',
  },
  {
    type: 'slide_switch',
    category: 'Inputs & Sensors',
    name: 'Slide Switch',
    shortLabel: 'SW',
    direction: 'input',
    defaultLabelPrefix: 'SW',
    description: '1-tap latching SPST switch (bridges A–B when ON)',
  },
  {
    type: 'potentiometer',
    category: 'Inputs & Sensors',
    name: 'Potentiometer',
    shortLabel: 'POT',
    direction: 'input',
    defaultLabelPrefix: 'RV',
    description: 'Rotary voltage divider (0–100% wiper level on OUT)',
  },
  {
    type: 'ultrasonic',
    category: 'Inputs & Sensors',
    name: 'Ultrasonic Sensor',
    shortLabel: 'SON',
    direction: 'input',
    defaultLabelPrefix: 'US',
    description: 'HC-SR04 ultrasonic ranger (outputs ECHO level from distance cm)',
  },
  {
    type: 'dht11',
    category: 'Inputs & Sensors',
    name: 'Temp Sensor',
    shortLabel: 'TMP',
    direction: 'input',
    defaultLabelPrefix: 'TH',
    description: 'DHT11 ambient temperature sensor (°C telemetry)',
  },
  {
    type: 'led',
    category: 'Outputs & Loads',
    name: 'External LED',
    shortLabel: 'LED',
    direction: 'output',
    defaultLabelPrefix: 'LED',
    description: 'Light-emitting diode with forward voltage & brightness response',
  },
  {
    type: 'lamp',
    category: 'Outputs & Loads',
    name: 'Indicator Lamp',
    shortLabel: 'LMP',
    direction: 'output',
    defaultLabelPrefix: 'LP',
    description: 'High-power filament indicator lamp (ideal for 5V/12V relay loads)',
  },
  {
    type: 'buzzer',
    category: 'Outputs & Loads',
    name: 'Piezo Buzzer',
    shortLabel: 'BUZ',
    direction: 'output',
    defaultLabelPrefix: 'BZ',
    description: 'Audible transducer indicator (active above 1.6V)',
  },
  {
    type: 'resistor',
    category: 'Passives & Probes',
    name: 'Load Resistor',
    shortLabel: 'RES',
    direction: 'passive',
    defaultLabelPrefix: 'R',
    description: 'Current-limiting resistor measuring live current (mA) & power (mW)',
  },
  {
    type: 'capacitor',
    category: 'Passives & Probes',
    name: 'Capacitor',
    shortLabel: 'CAP',
    direction: 'passive',
    defaultLabelPrefix: 'C',
    description: 'Decoupling / filter capacitor displaying live voltage across plates',
  },
  {
    type: 'volt_probe',
    category: 'Passives & Probes',
    name: 'Voltage Probe',
    shortLabel: 'VMT',
    direction: 'output',
    defaultLabelPrefix: 'VM',
    description: 'Live digital multimeter voltage readout',
  },
];

export const TWIN_LED_HEX: Record<TwinLedColor, { on: string; glow: string; off: string }> = {
  green: { on: '#4ade80', glow: '#22c55e', off: '#12291c' },
  red: { on: '#f87171', glow: '#ef4444', off: '#2d1215' },
  amber: { on: '#fbbf24', glow: '#f59e0b', off: '#2c1d0b' },
  blue: { on: '#38bdf8', glow: '#0ea5e9', off: '#0c2338' },
};

const RESISTOR_DIGIT_COLORS = [
  '#1e293b', // 0 Black
  '#92400e', // 1 Brown
  '#dc2626', // 2 Red
  '#f97316', // 3 Orange
  '#eab308', // 4 Yellow
  '#22c55e', // 5 Green
  '#3b82f6', // 6 Blue
  '#a855f7', // 7 Violet
  '#64748b', // 8 Grey
  '#f8fafc', // 9 White
];

export function formatTwinResistance(resistanceOhm = 220): string {
  const safe = Math.max(1, Math.round(resistanceOhm));
  if (safe >= 1000000) return `${Number((safe / 1000000).toFixed(2))}MΩ`;
  if (safe >= 1000) return `${Number((safe / 1000).toFixed(2))}kΩ`;
  return `${safe}Ω`;
}

export function getTwinResistorBands(resistanceOhm = 220): {
  band1: string;
  band2: string;
  band3: string;
  band4: string;
  label: string;
} {
  const safe = Math.max(1, resistanceOhm);
  const exp = Math.floor(Math.log10(safe));
  let digits = Math.round(safe / Math.pow(10, exp - 1));
  let multiplier = exp - 1;
  if (digits >= 100) {
    digits = 10;
    multiplier++;
  } else if (digits < 10) {
    digits *= 10;
    multiplier--;
  }
  const d1 = Math.floor(digits / 10);
  const d2 = digits % 10;
  const band1 = RESISTOR_DIGIT_COLORS[d1] || '#1e293b';
  const band2 = RESISTOR_DIGIT_COLORS[d2] || '#1e293b';
  let band3 = '#1e293b';
  if (multiplier === -1) band3 = '#eab308';
  else if (multiplier === -2) band3 = '#94a3b8';
  else if (multiplier >= 0 && multiplier <= 9) band3 = RESISTOR_DIGIT_COLORS[multiplier];
  return {
    band1,
    band2,
    band3,
    band4: '#eab308', // 5% Gold
    label: formatTwinResistance(safe),
  };
}

export function formatTwinCapacitance(capacitanceUf = 100): string {
  const safe = Math.max(0.001, capacitanceUf);
  if (safe < 1) {
    const nf = Math.round(safe * 1000);
    return `${nf}nF`;
  }
  if (safe >= 1000) {
    return `${Number((safe / 1000).toFixed(2))}mF`;
  }
  return `${Number(safe.toFixed(1))}µF`;
}

export function getModulePinDefs(type: TwinExternalModuleType): readonly TwinExternalPinDef[] {
  switch (type) {
    case 'relay_spdt':
      return [
        { id: 'VCC', label: 'VCC', dx: -64, dy: -22, role: 'power' },
        { id: 'IN', label: 'IN', dx: -64, dy: 0, role: 'input' },
        { id: 'GND', label: 'GND', dx: -64, dy: 22, role: 'ground' },
        { id: 'NO', label: 'NO', dx: 64, dy: -22, role: 'contact' },
        { id: 'COM', label: 'COM', dx: 64, dy: 0, role: 'contact' },
        { id: 'NC', label: 'NC', dx: 64, dy: 22, role: 'contact' },
      ];
    case 'dc_motor':
      return [
        { id: '+', label: '+', dx: -52, dy: 0, role: 'input' },
        { id: '-', label: '-', dx: 52, dy: 0, role: 'ground' },
      ];
    case 'servo_motor':
      return [
        { id: 'PWM', label: 'PWM', dx: -54, dy: -16, role: 'input' },
        { id: 'VCC', label: 'VCC', dx: -54, dy: 0, role: 'power' },
        { id: 'GND', label: 'GND', dx: -54, dy: 16, role: 'ground' },
      ];
    case 'npn_switch':
      return [
        { id: 'B', label: 'B', dx: -52, dy: 0, role: 'input' },
        { id: 'C', label: 'C', dx: 52, dy: -16, role: 'contact' },
        { id: 'E', label: 'E', dx: 52, dy: 16, role: 'contact' },
      ];
    case 'dc_supply':
      return [
        { id: '+', label: '+', dx: 52, dy: -14, role: 'power' },
        { id: '-', label: '-', dx: 52, dy: 14, role: 'ground' },
      ];
    case 'gnd_rail':
      return [{ id: 'GND', label: 'GND', dx: 0, dy: -26, role: 'ground' }];
    case 'junction':
      return [{ id: 'NODE', label: 'NODE', dx: 0, dy: 0, role: 'passive' }];
    case 'led':
      return [
        { id: 'A', label: 'A+', dx: -48, dy: 0, role: 'input' },
        { id: 'K', label: 'K-', dx: 48, dy: 0, role: 'ground' },
      ];
    case 'lamp':
    case 'buzzer':
    case 'capacitor':
      return [
        { id: '+', label: '+', dx: -48, dy: 0, role: 'input' },
        { id: '-', label: '-', dx: 48, dy: 0, role: 'ground' },
      ];
    case 'push_button':
    case 'slide_switch':
      return [
        { id: 'A', label: 'A', dx: -48, dy: 0, role: 'passive' },
        { id: 'B', label: 'B', dx: 48, dy: 0, role: 'passive' },
      ];
    case 'potentiometer':
      return [
        { id: 'VCC', label: 'VCC', dx: -52, dy: -16, role: 'power' },
        { id: 'OUT', label: 'OUT', dx: 52, dy: 0, role: 'output' },
        { id: 'GND', label: 'GND', dx: -52, dy: 16, role: 'ground' },
      ];
    case 'ultrasonic':
      return [
        { id: 'VCC', label: 'VCC', dx: -56, dy: -21, role: 'power' },
        { id: 'TRIG', label: 'TRIG', dx: -56, dy: -7, role: 'input' },
        { id: 'ECHO', label: 'ECHO', dx: -56, dy: 7, role: 'output' },
        { id: 'GND', label: 'GND', dx: -56, dy: 21, role: 'ground' },
      ];
    case 'dht11':
      return [
        { id: 'VCC', label: 'VCC', dx: -52, dy: -16, role: 'power' },
        { id: 'DATA', label: 'DATA', dx: -52, dy: 0, role: 'output' },
        { id: 'GND', label: 'GND', dx: -52, dy: 16, role: 'ground' },
      ];
    case 'resistor':
      return [
        { id: 'P1', label: '1', dx: -48, dy: 0, role: 'passive' },
        { id: 'P2', label: '2', dx: 48, dy: 0, role: 'passive' },
      ];
    case 'volt_probe':
      return [
        { id: 'V+', label: 'V+', dx: -48, dy: 0, role: 'input' },
        { id: 'GND', label: 'GND', dx: 48, dy: 0, role: 'ground' },
      ];
  }
}

export function getModuleBoxHalfSize(type: TwinExternalModuleType): { halfW: number; halfH: number } {
  switch (type) {
    case 'relay_spdt':
      return { halfW: 64, halfH: 40 };
    case 'ultrasonic':
      return { halfW: 56, halfH: 36 };
    case 'dc_motor':
    case 'servo_motor':
    case 'npn_switch':
    case 'dc_supply':
    case 'potentiometer':
    case 'dht11':
      return { halfW: 52, halfH: 32 };
    case 'gnd_rail':
      return { halfW: 32, halfH: 26 };
    case 'junction':
      return { halfW: 16, halfH: 16 };
    default:
      return { halfW: 48, halfH: 30 };
  }
}

export function getModulePinCoords(
  mod: TwinExternalModule,
  pinId?: string
): { x: number; y: number } {
  const defs = getModulePinDefs(mod.type);
  const target = (pinId ? defs.find((p) => p.id === pinId) : defs[0]) || defs[0];
  return { x: mod.x + target.dx, y: mod.y + target.dy };
}

export function normalizeWireEndpoints(
  wire: TwinExternalWire,
  modules: readonly TwinExternalModule[] = [],
  defaultBoardId = 'b1'
): { from: WireEndpoint; to: WireEndpoint } | null {
  if (wire.from && wire.to) {
    return { from: wire.from, to: wire.to };
  }
  if (wire.pinName && wire.moduleId) {
    const mod = modules.find((m) => m.id === wire.moduleId);
    const defaultPinId = mod ? getModulePinDefs(mod.type)[0].id : 'P1';
    return {
      from: { kind: 'board_pin', boardId: wire.boardId || defaultBoardId, pinName: wire.pinName },
      to: { kind: 'module_pin', moduleId: wire.moduleId, pinId: defaultPinId },
    };
  }
  return null;
}

export function splitTwinExternalWireAtJunction(
  wire: TwinExternalWire,
  endpoints: { from: WireEndpoint; to: WireEndpoint },
  junctionModuleId: string,
  branchFrom: WireEndpoint,
  beforeBends: Array<{ x: number; y: number }>,
  afterBends: Array<{ x: number; y: number }>,
  ids: { first: string; second: string; branch: string }
): { first: TwinExternalWire; second: TwinExternalWire; branch: TwinExternalWire } {
  const junctionEndpoint: WireEndpoint = {
    kind: 'module_pin',
    moduleId: junctionModuleId,
    pinId: 'NODE',
  };
  const color = wire.color;

  return {
    first: {
      id: ids.first,
      from: endpoints.from,
      to: junctionEndpoint,
      color,
      bendPoints: beforeBends.map((point) => ({ ...point })),
    },
    second: {
      id: ids.second,
      from: junctionEndpoint,
      to: endpoints.to,
      color,
      bendPoints: afterBends.map((point) => ({ ...point })),
    },
    branch: {
      id: ids.branch,
      from: branchFrom,
      to: junctionEndpoint,
      color,
      bendPoints: [],
    },
  };
}

export function wireTouchesModule(wire: TwinExternalWire, moduleId: string): boolean {
  if (wire.moduleId === moduleId) return true;
  if (wire.from?.kind === 'module_pin' && wire.from.moduleId === moduleId) return true;
  if (wire.to?.kind === 'module_pin' && wire.to.moduleId === moduleId) return true;
  return false;
}

export function wireTouchesBoard(wire: TwinExternalWire, boardId: string, defaultBoardId?: string): boolean {
  if (wire.from?.kind === 'board_pin' && wire.from.boardId === boardId) return true;
  if (wire.to?.kind === 'board_pin' && wire.to.boardId === boardId) return true;
  if (!wire.from && !wire.to && (wire.boardId || defaultBoardId) === boardId) return true;
  return false;
}

export function isSameEndpoint(a: WireEndpoint, b: WireEndpoint): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'board_pin' && b.kind === 'board_pin') {
    return a.boardId === b.boardId && a.pinName === b.pinName;
  }
  if (a.kind === 'module_pin' && b.kind === 'module_pin') {
    return a.moduleId === b.moduleId && a.pinId === b.pinId;
  }
  return false;
}

export function computeOrthogonalWirePoints(
  start: { x: number; y: number },
  end: { x: number; y: number },
  obstacles: ReadonlyArray<{ x: number; y: number; width: number; height: number }> = [],
  bendPoints: ReadonlyArray<{ x: number; y: number }> = []
): Array<{ x: number; y: number }> {
  return getRoutedWirePoints(start, end, bendPoints, obstacles, 16);
}

export function orthogonalPointsToSvgPath(
  pts: ReadonlyArray<{ x: number; y: number }>,
  otherPolylines?: ReadonlyArray<ReadonlyArray<{ x: number; y: number }>>,
  jumpRadius: number = 6
): string {
  if (pts.length === 0) return '';
  if (otherPolylines && otherPolylines.length > 0) {
    return buildSvgPathWithJumps(pts, otherPolylines, jumpRadius);
  }
  return pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
}

export interface PinWireOverrideResult {
  drivenHigh: boolean;
  drivenPwmPercent?: number;
  hasActiveDriver: boolean;
  conflict: boolean;
}

/**
 * Computes electrical drive applied TO a board pin from any external input modules
 * wired to it (push buttons, slide switches, potentiometers, DC supplies, ultrasonic/dht11).
 */
export function computeExternalPinDrive(
  pinName: string,
  modules: readonly TwinExternalModule[],
  wires: readonly TwinExternalWire[],
  powerOn: boolean,
  boardId?: string
): PinWireOverrideResult {
  if (!powerOn) {
    return { drivenHigh: false, hasActiveDriver: false, conflict: false };
  }

  const connectedModuleIds: Array<{ moduleId: string; pinId: string }> = [];
  for (const w of wires) {
    const norm = normalizeWireEndpoints(w, modules, boardId || 'b1');
    if (!norm) continue;
    if (
      norm.from.kind === 'board_pin' &&
      norm.from.pinName === pinName &&
      (!boardId || norm.from.boardId === boardId) &&
      norm.to.kind === 'module_pin'
    ) {
      connectedModuleIds.push({ moduleId: norm.to.moduleId, pinId: norm.to.pinId });
    } else if (
      norm.to.kind === 'board_pin' &&
      norm.to.pinName === pinName &&
      (!boardId || norm.to.boardId === boardId) &&
      norm.from.kind === 'module_pin'
    ) {
      connectedModuleIds.push({ moduleId: norm.from.moduleId, pinId: norm.from.pinId });
    }
  }

  if (connectedModuleIds.length === 0) {
    return { drivenHigh: false, hasActiveDriver: false, conflict: false };
  }

  let drivenHigh = false;
  let hasInputDriver = false;
  let maxPotPercent: number | undefined;
  let seesHigh = false;
  let seesLow = false;

  for (const link of connectedModuleIds) {
    const mod = modules.find((m) => m.id === link.moduleId);
    if (!mod) continue;
    if (mod.type === 'push_button') {
      hasInputDriver = true;
      if (mod.pressed) {
        drivenHigh = true;
        seesHigh = true;
      } else {
        seesLow = true;
      }
    } else if (mod.type === 'slide_switch') {
      hasInputDriver = true;
      if (mod.on) {
        drivenHigh = true;
        seesHigh = true;
      } else {
        seesLow = true;
      }
    } else if (mod.type === 'potentiometer') {
      hasInputDriver = true;
      const pct = Math.max(0, Math.min(100, mod.potPercent ?? 50));
      maxPotPercent = maxPotPercent === undefined ? pct : Math.max(maxPotPercent, pct);
      if (pct > 0) drivenHigh = true;
    } else if (mod.type === 'ultrasonic' && link.pinId === 'ECHO') {
      hasInputDriver = true;
      const cm = Math.max(2, Math.min(400, mod.distanceCm ?? 45));
      const pct = Math.round(Math.max(5, Math.min(95, (cm / 200) * 100)));
      maxPotPercent = maxPotPercent === undefined ? pct : Math.max(maxPotPercent, pct);
      drivenHigh = true;
    } else if (mod.type === 'dht11' && link.pinId === 'DATA') {
      hasInputDriver = true;
      drivenHigh = true;
    }
  }

  return {
    drivenHigh,
    drivenPwmPercent: maxPotPercent,
    hasActiveDriver: hasInputDriver,
    conflict: seesHigh && seesLow,
  };
}

export interface ModuleElectricalReading {
  connectedPin: string | null;
  connectedBoardId: string | null;
  volts: number;
  currentMa: number;
  powerMw: number;
  high: boolean;
  brightness: number; // 0..1
  overVoltage: boolean;
  statusTag: string;
  energized?: boolean;
  rpm?: number;
  spinDirection?: 'CW' | 'CCW';
  servoAngleDeg?: number;
  toneHz?: number;
  pinVoltages?: Record<string, number>;
}

export interface DigitalTwinIssue {
  id: string;
  severity: 'error' | 'warning';
  code: string;
  message: string;
  targetId?: string;
}

export interface SolvedDigitalTwinCircuit {
  pinVoltages: Record<string, number>; // `${moduleId}::${pinId}` and `${boardId}::${pinName}`
  moduleReadings: Record<string, ModuleElectricalReading>;
  wireTelemetry: Record<string, { volts: number; active: boolean; currentMa: number; fault?: string }>;
  issues: DigitalTwinIssue[];
}

function makeBoardPinNodeKey(boardId: string, pinName: string): string {
  return `B::${boardId}::${pinName}`;
}

function makeModulePinNodeKey(moduleId: string, pinId: string): string {
  return `M::${moduleId}::${pinId}`;
}

export interface SolveDigitalTwinOptions {
  /** Returns nominal logic rail voltage (e.g. 3.3 or 5.0) for a given board instanceId. */
  getBoardLogicVolts?: (boardId?: string) => number;
}

const BOARD_POWER_PIN_NAMES = new Set([
  '5V', '3V3', 'VBUS', 'VSYS', 'VCC', 'VDD', 'VDD2', 'IOREF', 'AREF', 'VBAT', 'VIN', 'PWR_SW', '3.3V',
]);

function isBoardPowerRailPin(pinName: string): boolean {
  const up = pinName.toUpperCase();
  return BOARD_POWER_PIN_NAMES.has(up) || up.startsWith('GND') || up.startsWith('VSS');
}

function isBoardGroundPin(pinName: string): boolean {
  const up = pinName.toUpperCase();
  return up.startsWith('GND') || up.startsWith('VSS');
}

/**
 * Full multi-terminal real-world electrical circuit solver supporting:
 * - Equipotential nets (wires, closed switches/buttons, relays, saturated NPNs)
 * - Resistive voltage dividers, voltage drops, current limiting, and 1/4W power limits
 * - Direct supply-to-GND shorts (without false positives through resistors)
 * - Supply/bus voltage contention (e.g. 5V shorted directly to 3.3V)
 * - Logic-level GPIO over-voltage checks (e.g. 5V/9V/12V applied to 3.3V MCU/FPGA pin)
 * - Multi-board / external supply missing common ground warnings
 * - Component-level checks: LED Vf/If/over-current/reverse-breakdown/missing-resistor,
 *   capacitor reverse polarity & OV, relay coil UV/OV, motor stall/OV/GPIO-OC,
 *   servo VCC/PWM limits, NPN base resistor check, lamp/buzzer/sensor ratings.
 */
export function solveDigitalTwinCircuit(
  modules: readonly TwinExternalModule[],
  wires: readonly TwinExternalWire[],
  getBoardPinInfo: (pinName: string, boardId?: string) => { high: boolean; volts: number; pwm?: number },
  getBoardPowerOn: (boardId?: string) => boolean = () => true,
  defaultBoardId = 'b1',
  options?: SolveDigitalTwinOptions
): SolvedDigitalTwinCircuit {
  const nodeVoltages: Record<string, number> = {};
  const fixedGroundNodes = new Set<string>();
  const fixedSupplyNodes = new Map<string, number>();

  const getBoardLogicV = (boardId?: string): number => {
    if (options?.getBoardLogicVolts) return options.getBoardLogicVolts(boardId);
    return 3.3;
  };

  // 1. Seed fixed potential nodes from dc supplies and ground rails
  for (const mod of modules) {
    if (mod.type === 'gnd_rail') {
      const k = makeModulePinNodeKey(mod.id, 'GND');
      nodeVoltages[k] = 0;
      fixedGroundNodes.add(k);
    } else if (mod.type === 'dc_supply') {
      const kNeg = makeModulePinNodeKey(mod.id, '-');
      const kPos = makeModulePinNodeKey(mod.id, '+');
      const v = mod.on === false ? 0 : (mod.supplyVolts ?? 5);
      nodeVoltages[kNeg] = 0;
      fixedGroundNodes.add(kNeg);
      if (v > 0) {
        nodeVoltages[kPos] = v;
        fixedSupplyNodes.set(kPos, v);
      } else {
        nodeVoltages[kPos] = 0;
      }
    }
  }

  const normalizedWires: Array<{
    wire: TwinExternalWire;
    fromKey: string;
    toKey: string;
    from: WireEndpoint;
    to: WireEndpoint;
  }> = [];

  for (const w of wires) {
    const norm = normalizeWireEndpoints(w, modules, defaultBoardId);
    if (!norm) continue;
    const fromKey =
      norm.from.kind === 'board_pin'
        ? makeBoardPinNodeKey(norm.from.boardId, norm.from.pinName)
        : makeModulePinNodeKey(norm.from.moduleId, norm.from.pinId);
    const toKey =
      norm.to.kind === 'board_pin'
        ? makeBoardPinNodeKey(norm.to.boardId, norm.to.pinName)
        : makeModulePinNodeKey(norm.to.moduleId, norm.to.pinId);
    normalizedWires.push({ wire: w, fromKey, toKey, from: norm.from, to: norm.to });

    for (const ep of [norm.from, norm.to]) {
      if (ep.kind === 'board_pin') {
        const key = makeBoardPinNodeKey(ep.boardId, ep.pinName);
        if (!(key in nodeVoltages)) {
          const bOn = getBoardPowerOn(ep.boardId);
          const info = bOn ? getBoardPinInfo(ep.pinName, ep.boardId) : { high: false, volts: 0 };
          nodeVoltages[key] = info.volts;
          if (isBoardGroundPin(ep.pinName)) {
            nodeVoltages[key] = 0;
            fixedGroundNodes.add(key);
          } else if (info.volts > 0.1) {
            fixedSupplyNodes.set(key, info.volts);
          }
        }
      }
    }
  }

  const relayEnergizedMap = new Map<string, boolean>();
  const issues: DigitalTwinIssue[] = [];
  const seenIssueIds = new Set<string>();
  const pushIssue = (issue: DigitalTwinIssue) => {
    if (!seenIssueIds.has(issue.id)) {
      seenIssueIds.add(issue.id);
      issues.push(issue);
    }
  };

  // Track which nodes sit on a faulted net so wire telemetry can highlight them directly
  const shortNodes = new Set<string>();
  const conflictNodes = new Set<string>();
  const gpioOvNodes = new Set<string>();
  // Track equivalent series resistance feeding a node through resistor(s)
  const nodeSeriesResistance = new Map<string, number>();

  const buildConductorAdjacency = (): Map<string, string[]> => {
    const edges: Array<[string, string]> = [];
    for (const nw of normalizedWires) {
      edges.push([nw.fromKey, nw.toKey]);
    }
    for (const mod of modules) {
      if (mod.type === 'slide_switch' && mod.on) {
        edges.push([makeModulePinNodeKey(mod.id, 'A'), makeModulePinNodeKey(mod.id, 'B')]);
      } else if (mod.type === 'push_button' && mod.pressed) {
        edges.push([makeModulePinNodeKey(mod.id, 'A'), makeModulePinNodeKey(mod.id, 'B')]);
      } else if (mod.type === 'relay_spdt') {
        const isEnergized = relayEnergizedMap.get(mod.id) ?? Boolean(mod.on);
        if (isEnergized) {
          edges.push([makeModulePinNodeKey(mod.id, 'COM'), makeModulePinNodeKey(mod.id, 'NO')]);
        } else {
          edges.push([makeModulePinNodeKey(mod.id, 'COM'), makeModulePinNodeKey(mod.id, 'NC')]);
        }
      } else if (mod.type === 'npn_switch') {
        const vb = nodeVoltages[makeModulePinNodeKey(mod.id, 'B')] ?? 0;
        const ve = nodeVoltages[makeModulePinNodeKey(mod.id, 'E')] ?? 0;
        if (vb - ve >= 0.7 || mod.on) {
          edges.push([makeModulePinNodeKey(mod.id, 'C'), makeModulePinNodeKey(mod.id, 'E')]);
        }
      }
    }
    const adj = new Map<string, string[]>();
    for (const [a, b] of edges) {
      if (!adj.has(a)) adj.set(a, []);
      if (!adj.has(b)) adj.set(b, []);
      adj.get(a)!.push(b);
      adj.get(b)!.push(a);
    }
    return adj;
  };

  // Multi-pass relaxation for equipotential nets + resistive dividers + relays
  let finalComponents: string[][] = [];
  let nodeToCompIdx = new Map<string, number>();

  const propagateStep = (isFinalPass: boolean) => {
    for (const g of fixedGroundNodes) nodeVoltages[g] = 0;
    for (const [sKey, sV] of fixedSupplyNodes.entries()) nodeVoltages[sKey] = sV;

    const adj = buildConductorAdjacency();
    const visited = new Set<string>();
    const allNodes = new Set<string>([...Object.keys(nodeVoltages), ...adj.keys()]);
    const components: string[][] = [];
    const compMap = new Map<string, number>();
    const compFixedV = new Map<number, number>(); // component index -> fixed voltage (supply or 0V GND)
    const compHasGround = new Set<number>();

    for (const start of allNodes) {
      if (visited.has(start)) continue;
      const comp: string[] = [];
      const queue = [start];
      visited.add(start);
      while (queue.length > 0) {
        const cur = queue.shift()!;
        comp.push(cur);
        for (const nxt of adj.get(cur) || []) {
          if (!visited.has(nxt)) {
            visited.add(nxt);
            queue.push(nxt);
          }
        }
      }

      const compIdx = components.length;
      components.push(comp);
      for (const n of comp) compMap.set(n, compIdx);

      let hasGround = false;
      let maxSupplyV = 0;
      let minSupplyV = Infinity;
      let maxSeedV = 0;
      const distinctSupplies: number[] = [];

      for (const n of comp) {
        if (fixedGroundNodes.has(n)) hasGround = true;
        if (fixedSupplyNodes.has(n)) {
          const sv = fixedSupplyNodes.get(n)!;
          maxSupplyV = Math.max(maxSupplyV, sv);
          minSupplyV = Math.min(minSupplyV, sv);
          if (!distinctSupplies.some((v) => Math.abs(v - sv) <= 0.35)) {
            distinctSupplies.push(sv);
          }
        }
        maxSeedV = Math.max(maxSeedV, nodeVoltages[n] ?? 0);
      }

      if (hasGround) compHasGround.add(compIdx);

      if (hasGround && maxSupplyV > 0.5) {
        if (isFinalPass) {
          for (const n of comp) shortNodes.add(n);
          pushIssue({
            id: `short_${comp.slice().sort().join('_')}`,
            severity: 'error',
            code: 'SHORT',
            message: `Direct ${maxSupplyV.toFixed(1)}V to GND short circuit detected (no load or resistor in path).`,
          });
        }
      } else if (distinctSupplies.length >= 2 && maxSupplyV - minSupplyV > 0.35) {
        if (isFinalPass) {
          for (const n of comp) conflictNodes.add(n);
          pushIssue({
            id: `conflict_${comp.slice().sort().join('_')}`,
            severity: 'error',
            code: 'CONFLICT',
            message: `Voltage bus conflict: ${minSupplyV.toFixed(1)}V and ${maxSupplyV.toFixed(1)}V supplies are wired directly together.`,
          });
        }
      }

      const isDriven = hasGround || maxSupplyV > 0;
      const netV = hasGround && maxSupplyV === 0 ? 0 : Math.max(maxSupplyV, maxSeedV);
      if (isDriven) {
        compFixedV.set(compIdx, netV);
      }
      for (const n of comp) {
        if (!fixedGroundNodes.has(n)) {
          nodeVoltages[n] = netV;
        }
      }
    }

    // Resistive divider & series-resistor propagation between equipotential components
    const resistors = modules.filter((m) => m.type === 'resistor');
    if (resistors.length > 0) {
      nodeSeriesResistance.clear();
      const compResEdges = new Map<number, Array<{ toComp: number; ohm: number }>>();
      for (const rMod of resistors) {
        const c1 = compMap.get(makeModulePinNodeKey(rMod.id, 'P1'));
        const c2 = compMap.get(makeModulePinNodeKey(rMod.id, 'P2'));
        if (c1 === undefined || c2 === undefined || c1 === c2) continue;
        const ohm = Math.max(1, rMod.resistanceOhm ?? 220);
        if (!compResEdges.has(c1)) compResEdges.set(c1, []);
        if (!compResEdges.has(c2)) compResEdges.set(c2, []);
        compResEdges.get(c1)!.push({ toComp: c2, ohm });
        compResEdges.get(c2)!.push({ toComp: c1, ohm });
      }

      // Compute nodal potentials for floating components connected via resistors (real voltage dividers!)
      const compV = new Map<number, number>();
      for (let ci = 0; ci < components.length; ci++) {
        if (compFixedV.has(ci)) {
          compV.set(ci, compFixedV.get(ci)!);
        } else {
          const sample = components[ci][0];
          compV.set(ci, nodeVoltages[sample] ?? 0);
        }
      }

      for (let iter = 0; iter < 12; iter++) {
        for (let ci = 0; ci < components.length; ci++) {
          if (compFixedV.has(ci)) continue;
          const neighbors = compResEdges.get(ci);
          if (!neighbors || neighbors.length === 0) continue;
          let sumVG = 0;
          let sumG = 0;
          for (const edge of neighbors) {
            const g = 1 / edge.ohm;
            sumVG += (compV.get(edge.toComp) ?? 0) * g;
            sumG += g;
          }
          if (sumG > 0) {
            compV.set(ci, sumVG / sumG);
          }
        }
      }

      // Apply solved resistor-network voltages & record series resistance on floating downstream nets
      for (let ci = 0; ci < components.length; ci++) {
        const neighbors = compResEdges.get(ci);
        if (neighbors && neighbors.length > 0 && !compFixedV.has(ci)) {
          const vSolved = Number((compV.get(ci) ?? 0).toFixed(2));
          let minPathOhm = Infinity;
          for (const e of neighbors) {
            if (compFixedV.has(e.toComp) && (compFixedV.get(e.toComp) ?? 0) > 0.1) {
              minPathOhm = Math.min(minPathOhm, e.ohm);
            } else {
              minPathOhm = Math.min(minPathOhm, e.ohm);
            }
          }
          for (const n of components[ci]) {
            nodeVoltages[n] = vSolved;
            if (Number.isFinite(minPathOhm)) {
              nodeSeriesResistance.set(n, minPathOhm);
            }
          }
        } else if (neighbors && neighbors.length > 0) {
          // Also track resistance attached to load pins even if load side shares a ground reference check
          const minOhm = Math.min(...neighbors.map((e) => e.ohm));
          for (const n of components[ci]) {
            if (!fixedGroundNodes.has(n) && !fixedSupplyNodes.has(n)) {
              nodeSeriesResistance.set(n, minOhm);
            }
          }
        }
      }
    }

    // Potentiometer / Sensor / Relay updates
    // Physical rule: NO active device or divider outputs a valid voltage unless both VCC and GND are wired!
    for (const mod of modules) {
      const hasModPinWire = (pid: string): boolean => {
        const pk = makeModulePinNodeKey(mod.id, pid);
        return normalizedWires.some((w) => w.fromKey === pk || w.toKey === pk);
      };
      const isModPinGndRef = (pid: string): boolean => {
        const ci = compMap.get(makeModulePinNodeKey(mod.id, pid));
        return ci !== undefined && (components[ci] || []).some((node) => fixedGroundNodes.has(node));
      };

      if (mod.type === 'potentiometer') {
        const outKey = makeModulePinNodeKey(mod.id, 'OUT');
        const vccWired = hasModPinWire('VCC');
        const gndWired = hasModPinWire('GND') && isModPinGndRef('GND');
        const vVcc = vccWired ? (nodeVoltages[makeModulePinNodeKey(mod.id, 'VCC')] ?? 0) : 0;
        const vGnd = gndWired ? (nodeVoltages[makeModulePinNodeKey(mod.id, 'GND')] ?? 0) : 0;
        if (vccWired && gndWired && vVcc > vGnd + 0.1) {
          const pct = Math.max(0, Math.min(100, mod.potPercent ?? 50)) / 100;
          nodeVoltages[outKey] = Number((vGnd + pct * (vVcc - vGnd)).toFixed(2));
          fixedSupplyNodes.set(outKey, nodeVoltages[outKey]);
        } else {
          nodeVoltages[outKey] = 0;
          fixedSupplyNodes.delete(outKey);
        }
      } else if (mod.type === 'ultrasonic') {
        const echoKey = makeModulePinNodeKey(mod.id, 'ECHO');
        const vccWired = hasModPinWire('VCC');
        const gndWired = hasModPinWire('GND') && isModPinGndRef('GND');
        const vVcc = vccWired ? (nodeVoltages[makeModulePinNodeKey(mod.id, 'VCC')] ?? 0) : 0;
        const vGnd = gndWired ? (nodeVoltages[makeModulePinNodeKey(mod.id, 'GND')] ?? 0) : 0;
        if (vccWired && gndWired && vVcc >= 2.7 && vGnd <= 0.8) {
          const cm = Math.max(2, Math.min(400, mod.distanceCm ?? 45));
          const echoV = Number((Math.min(5, Math.max(0.2, (cm / 150) * 3.3))).toFixed(2));
          nodeVoltages[echoKey] = echoV;
          fixedSupplyNodes.set(echoKey, echoV);
        } else {
          nodeVoltages[echoKey] = 0;
          fixedSupplyNodes.delete(echoKey);
        }
      } else if (mod.type === 'dht11') {
        const dataKey = makeModulePinNodeKey(mod.id, 'DATA');
        const vccWired = hasModPinWire('VCC');
        const gndWired = hasModPinWire('GND') && isModPinGndRef('GND');
        const vVcc = vccWired ? (nodeVoltages[makeModulePinNodeKey(mod.id, 'VCC')] ?? 0) : 0;
        const vGnd = gndWired ? (nodeVoltages[makeModulePinNodeKey(mod.id, 'GND')] ?? 0) : 0;
        if (vccWired && gndWired && vVcc >= 2.7 && vGnd <= 0.8) {
          nodeVoltages[dataKey] = 3.3;
          fixedSupplyNodes.set(dataKey, 3.3);
        } else {
          nodeVoltages[dataKey] = 0;
          fixedSupplyNodes.delete(dataKey);
        }
      } else if (mod.type === 'relay_spdt') {
        const coilTarget = mod.coilVolts ?? 5;
        const vIn = nodeVoltages[makeModulePinNodeKey(mod.id, 'IN')] ?? 0;
        const vVcc = nodeVoltages[makeModulePinNodeKey(mod.id, 'VCC')] ?? 0;
        const vGnd = nodeVoltages[makeModulePinNodeKey(mod.id, 'GND')] ?? 0;
        const vccKey = makeModulePinNodeKey(mod.id, 'VCC');
        const gndKey = makeModulePinNodeKey(mod.id, 'GND');
        const hasVccWire = normalizedWires.some(
          (w) =>
            w.fromKey === vccKey ||
            w.toKey === vccKey
        );
        const hasGndWire = normalizedWires.some(
          (w) =>
            w.fromKey === gndKey ||
            w.toKey === gndKey
        );
        const gndComponentIndex = compMap.get(gndKey);
        const gndReferenced =
          gndComponentIndex !== undefined &&
          (components[gndComponentIndex] || []).some((node) => fixedGroundNodes.has(node));
        const vccValid = hasVccWire && vVcc >= coilTarget * 0.55;
        const gndValid = hasGndWire && gndReferenced && vGnd <= 0.8;
        const coilPowerValid = vccValid && gndValid;
        const coilTriggered = vIn >= 1.6 && coilPowerValid;
        relayEnergizedMap.set(
          mod.id,
          coilPowerValid && (Boolean(mod.on) || coilTriggered)
        );
        if (vIn >= 1.6 && !coilPowerValid) {
          pushIssue({
            id: `relay_coil_return_${mod.id}`,
            severity: 'warning',
            code: 'RELAY_COIL_OPEN',
            targetId: mod.id,
            message: `${mod.label} coil needs powered VCC and a wired GND return; it remains de-energized.`,
          });
        }
      }
    }

    if (isFinalPass) {
      finalComponents = components;
      nodeToCompIdx = compMap;
    }
  };

  for (let pass = 0; pass < 4; pass++) {
    propagateStep(pass === 3);
  }

  // Board GPIO over-voltage protection check (e.g. 5V/9V/12V wired into a 3.3V GPIO pin)
  const checkedBoardPins = new Set<string>();
  const connectedBoardIds = new Set<string>();
  for (const nw of normalizedWires) {
    for (const ep of [nw.from, nw.to]) {
      if (ep.kind !== 'board_pin') continue;
      connectedBoardIds.add(ep.boardId);
      const bKey = makeBoardPinNodeKey(ep.boardId, ep.pinName);
      if (checkedBoardPins.has(bKey)) continue;
      checkedBoardPins.add(bKey);
      if (isBoardPowerRailPin(ep.pinName)) continue;

      const logicV = getBoardLogicV(ep.boardId);
      const maxSafeV = logicV <= 3.6 ? 3.85 : 5.8;
      const vActual = nodeVoltages[bKey] ?? 0;
      const hasSeriesR = nodeSeriesResistance.has(bKey);
      if (vActual > maxSafeV && !hasSeriesR) {
        gpioOvNodes.add(bKey);
        pushIssue({
          id: `gpio_ov_${ep.boardId}_${ep.pinName}`,
          severity: 'error',
          code: 'GPIO_OV',
          targetId: ep.boardId,
          message: `${ep.boardId}.${ep.pinName} sees ${vActual.toFixed(1)}V (exceeds ${logicV.toFixed(1)}V logic limit — use a level shifter or voltage divider).`,
        });
      }
    }
  }

  // Multi-board missing common ground check
  if (connectedBoardIds.size >= 2) {
    const gndComps = new Map<string, number>();
    for (const nw of normalizedWires) {
      for (const ep of [nw.from, nw.to]) {
        if (ep.kind === 'board_pin' && isBoardGroundPin(ep.pinName)) {
          const idx = nodeToCompIdx.get(makeBoardPinNodeKey(ep.boardId, ep.pinName));
          if (idx !== undefined) gndComps.set(ep.boardId, idx);
        }
      }
    }
    const boardArr = Array.from(connectedBoardIds);
    const hasCrossBoardWire = normalizedWires.some(
      (nw) =>
        nw.from.kind === 'board_pin' &&
        nw.to.kind === 'board_pin' &&
        nw.from.boardId !== nw.to.boardId &&
        !(isBoardGroundPin(nw.from.pinName) && isBoardGroundPin(nw.to.pinName))
    );
    if (hasCrossBoardWire) {
      const compSet = new Set(Array.from(gndComps.values()));
      if (gndComps.size < boardArr.length || compSet.size > 1) {
        pushIssue({
          id: 'no_common_gnd_boards',
          severity: 'warning',
          code: 'COMMON_GND',
          message: 'Connected boards do not share a wired GND reference. Tie their GND pins together for reliable voltage levels.',
        });
      }
    }
  }

  // Build final module readings with full real-world safety diagnostics
  const moduleReadings: Record<string, ModuleElectricalReading> = {};
  for (const mod of modules) {
    const modPins = getModulePinDefs(mod.type);
    const pinVoltages: Record<string, number> = {};
    for (const p of modPins) {
      pinVoltages[p.id] = Number((nodeVoltages[makeModulePinNodeKey(mod.id, p.id)] ?? 0).toFixed(2));
    }

    const wiredToMod = normalizedWires.filter(
      (nw) =>
        (nw.from.kind === 'module_pin' && nw.from.moduleId === mod.id) ||
        (nw.to.kind === 'module_pin' && nw.to.moduleId === mod.id)
    );
    const firstBoardWire = wiredToMod.find((nw) => nw.from.kind === 'board_pin' || nw.to.kind === 'board_pin');
    const boardEp =
      firstBoardWire?.from.kind === 'board_pin'
        ? firstBoardWire.from
        : firstBoardWire?.to.kind === 'board_pin'
          ? firstBoardWire.to
          : null;
    const connectedPin = boardEp?.pinName ?? (wiredToMod.length > 0 ? 'NET' : null);
    const connectedBoardId = boardEp?.boardId ?? null;

    const isPinWired = (pid: string) =>
      wiredToMod.some(
        (nw) => nw.fromKey === makeModulePinNodeKey(mod.id, pid) || nw.toKey === makeModulePinNodeKey(mod.id, pid)
      );

    const isPinGroundReferenced = (pid: string) => {
      const compIdx = nodeToCompIdx.get(makeModulePinNodeKey(mod.id, pid));
      return (
        compIdx !== undefined &&
        (finalComponents[compIdx] || []).some((node) => fixedGroundNodes.has(node))
      );
    };

    const hasDirectGpioConnection = (pid: string): { boardId: string; pinName: string } | null => {
      const k = makeModulePinNodeKey(mod.id, pid);
      const compIdx = nodeToCompIdx.get(k);
      if (compIdx === undefined) return null;
      for (const node of finalComponents[compIdx] || []) {
        if (node.startsWith('B::')) {
          const parts = node.split('::');
          const bId = parts[1];
          const pName = parts.slice(2).join('::');
          if (!isBoardPowerRailPin(pName)) return { boardId: bId, pinName: pName };
        }
      }
      return null;
    };

    const getAttachedResistorOhm = (pid: string): number | undefined => {
      return nodeSeriesResistance.get(makeModulePinNodeKey(mod.id, pid));
    };

    if (mod.type === 'relay_spdt') {
      const energized = relayEnergizedMap.get(mod.id) ?? false;
      const coilTarget = mod.coilVolts ?? 5;
      const vVcc = pinVoltages.VCC ?? 0;
      const vCom = pinVoltages.COM ?? 0;
      const vActiveOut = energized ? pinVoltages.NO ?? 0 : pinVoltages.NC ?? 0;
      const volts = Math.max(vCom, vActiveOut, pinVoltages.IN ?? 0);
      const currentMa = energized ? 72.0 : 0;
      const overVoltage = vVcc > coilTarget + 2;
      const underVoltage = isPinWired('VCC') && vVcc > 0.5 && vVcc < coilTarget * 0.7;

      if (overVoltage) {
        pushIssue({
          id: `ov_${mod.id}`,
          severity: 'error',
          code: 'OV',
          targetId: mod.id,
          message: `${mod.label} coil supply (${vVcc.toFixed(1)}V) exceeds ${coilTarget}V rating.`,
        });
      } else if (underVoltage) {
        pushIssue({
          id: `uv_${mod.id}`,
          severity: 'warning',
          code: 'UV',
          targetId: mod.id,
          message: `${mod.label} coil supply (${vVcc.toFixed(1)}V) is below ${coilTarget}V rating; relay may chatter or fail to latch.`,
        });
      }
      if (energized && isPinWired('IN') && hasDirectGpioConnection('IN') && !isPinWired('VCC')) {
        pushIssue({
          id: `gpio_oc_${mod.id}`,
          severity: 'warning',
          code: 'GPIO_OC',
          targetId: mod.id,
          message: `${mod.label} coil should be powered from VCC via a driver/transistor, not sourced directly from a GPIO pin.`,
        });
      }

      moduleReadings[mod.id] = {
        connectedPin,
        connectedBoardId,
        volts,
        currentMa,
        powerMw: Number((volts * currentMa).toFixed(1)),
        high: energized,
        energized,
        brightness: energized ? 1 : 0,
        overVoltage,
        statusTag:
          wiredToMod.length === 0 && !mod.on
            ? 'OPEN'
            : overVoltage
              ? 'OV!'
              : energized
                ? 'COM→NO'
                : 'COM→NC',
        pinVoltages,
      };
      continue;
    }

    if (mod.type === 'dc_supply') {
      const on = mod.on !== false;
      const volts = on ? mod.supplyVolts ?? 5 : 0;
      const isShorted = shortNodes.has(makeModulePinNodeKey(mod.id, '+'));
      moduleReadings[mod.id] = {
        connectedPin,
        connectedBoardId,
        volts,
        currentMa: isShorted ? 2000 : on && wiredToMod.length > 0 ? 45 : 0,
        powerMw: isShorted ? Number((volts * 2000).toFixed(1)) : 0,
        high: on,
        brightness: on ? 1 : 0,
        overVoltage: isShorted,
        statusTag: isShorted ? 'SHORT!' : on ? `${volts}V ON` : 'OFF',
        pinVoltages,
      };
      continue;
    }

    if (mod.type === 'gnd_rail') {
      moduleReadings[mod.id] = {
        connectedPin,
        connectedBoardId,
        volts: 0,
        currentMa: 0,
        powerMw: 0,
        high: false,
        brightness: 0,
        overVoltage: false,
        statusTag: '0.0V GND',
        pinVoltages,
      };
      continue;
    }

    if (mod.type === 'junction') {
      const v = pinVoltages.NODE ?? 0;
      moduleReadings[mod.id] = {
        connectedPin,
        connectedBoardId,
        volts: v,
        currentMa: 0,
        powerMw: 0,
        high: v > 0.8,
        brightness: v > 0.8 ? 1 : 0,
        overVoltage: false,
        statusTag: `${v.toFixed(1)}V`,
        pinVoltages,
      };
      continue;
    }

    if (mod.type === 'led') {
      const vf = mod.ledColor === 'blue' ? 2.4 : 1.8;
      const va = pinVoltages.A ?? 0;
      const hasClosedReturn =
        isPinWired('A') &&
        isPinWired('K') &&
        (isPinGroundReferenced('A') || isPinGroundReferenced('K'));
      const vk = hasClosedReturn ? (pinVoltages.K ?? 0) : va;
      const vDiff = hasClosedReturn ? va - vk : 0;
      const conducting = hasClosedReturn && vDiff >= vf;
      const extR = getAttachedResistorOhm('A') ?? getAttachedResistorOhm('K');
      const seriesR = extR ?? 220;
      const currentMa = conducting ? Math.max(0, ((vDiff - vf) / seriesR) * 1000) : 0;
      const powerMw = Math.max(0, vDiff) * currentMa;
      const overVoltage = hasClosedReturn && vDiff > 5.5;
      const overCurrent = conducting && currentMa > 25;
      const reverseBreakdown = hasClosedReturn && vDiff <= -5.0;
      const reverseBias = hasClosedReturn && vDiff <= -1.5;

      if (!hasClosedReturn && wiredToMod.length > 0 && va > 0.5) {
        pushIssue({
          id: `led_return_${mod.id}`,
          severity: 'warning',
          code: 'OPEN_RETURN',
          targetId: mod.id,
          message: `${mod.label} has no complete ground return. Connect its cathode (K / −) to GND or the supply negative.`,
        });
      }

      if (overVoltage) {
        pushIssue({
          id: `ov_${mod.id}`,
          severity: 'warning',
          code: 'OV',
          targetId: mod.id,
          message: `${mod.label} exceeds 5.5V (${vDiff.toFixed(1)}V). Add a series resistor.`,
        });
      } else if (overCurrent) {
        pushIssue({
          id: `oc_${mod.id}`,
          severity: 'warning',
          code: 'OC',
          targetId: mod.id,
          message: `${mod.label} current is ${currentMa.toFixed(1)}mA (> 20–25mA rating). Increase series resistance.`,
        });
      }
      if (conducting && !extR && vDiff >= 3.0) {
        pushIssue({
          id: `no_r_${mod.id}`,
          severity: 'warning',
          code: 'NO_RES',
          targetId: mod.id,
          message: `${mod.label} has no series resistor in path. Add 220Ω–330Ω to protect the LED and GPIO pin.`,
        });
      }
      if (reverseBreakdown) {
        pushIssue({
          id: `rev_brk_${mod.id}`,
          severity: 'error',
          code: 'REV_BRK',
          targetId: mod.id,
          message: `${mod.label} reverse breakdown (${vDiff.toFixed(1)}V exceeds −5V max reverse rating).`,
        });
      } else if (reverseBias) {
        pushIssue({
          id: `rev_${mod.id}`,
          severity: 'warning',
          code: 'REV',
          targetId: mod.id,
          message: `${mod.label} is reverse-biased (${vDiff.toFixed(1)}V). Swap A and K.`,
        });
      }

      moduleReadings[mod.id] = {
        connectedPin,
        connectedBoardId,
        volts: Math.max(0, Number(vDiff.toFixed(2))),
        currentMa: Number(currentMa.toFixed(1)),
        powerMw: Number(powerMw.toFixed(1)),
        high: conducting,
        brightness: conducting ? Math.min(1, Math.max(0.2, (vDiff - vf) / 1.5)) : 0,
        overVoltage: overVoltage || reverseBreakdown,
        statusTag: !connectedPin
          ? 'OPEN'
          : overVoltage
            ? 'OV!'
            : reverseBreakdown
              ? 'BRK!'
              : reverseBias
                ? 'REV'
                : overCurrent
                  ? 'OC!'
                  : conducting
                    ? 'ON'
                    : 'OFF',
        pinVoltages,
      };
      continue;
    }

    if (mod.type === 'lamp') {
      const vp = pinVoltages['+'] ?? 0;
      const hasClosedReturn =
        isPinWired('+') &&
        isPinWired('-') &&
        (isPinGroundReferenced('+') || isPinGroundReferenced('-'));
      const vn = pinVoltages['-'] ?? 0;
      const vDiff = hasClosedReturn ? Math.abs(vp - vn) : 0;
      const rated = Math.max(3, mod.ratedVolts ?? 12);
      const lit = hasClosedReturn && vDiff >= Math.max(1.5, rated * 0.25);
      const overVoltage = hasClosedReturn && vDiff > rated * 1.35;
      const underVoltage = hasClosedReturn && vDiff > 0.5 && !lit;
      const currentMa = lit ? Number(((vDiff / (rated * 3.75)) * 1000).toFixed(1)) : 0;

      if (!hasClosedReturn && wiredToMod.length > 0 && vp > 0.5) {
        pushIssue({
          id: `lamp_return_${mod.id}`,
          severity: 'warning',
          code: 'OPEN_RETURN',
          targetId: mod.id,
          message: `${mod.label} has no complete ground return. Connect its − terminal to GND or the supply negative.`,
        });
      }

      if (overVoltage) {
        pushIssue({
          id: `ov_${mod.id}`,
          severity: 'error',
          code: 'OV',
          targetId: mod.id,
          message: `${mod.label} receiving ${vDiff.toFixed(1)}V (exceeds ${rated}V rated lamp voltage — filament risk!).`,
        });
      } else if (underVoltage) {
        pushIssue({
          id: `uv_${mod.id}`,
          severity: 'warning',
          code: 'UV',
          targetId: mod.id,
          message: `${mod.label} receiving ${vDiff.toFixed(1)}V (below minimum turn-on for a ${rated}V lamp).`,
        });
      }

      moduleReadings[mod.id] = {
        connectedPin,
        connectedBoardId,
        volts: Number(vDiff.toFixed(2)),
        currentMa,
        powerMw: Number((vDiff * currentMa).toFixed(1)),
        high: lit,
        brightness: lit ? Math.min(1, vDiff / rated) : 0,
        overVoltage,
        statusTag:
          wiredToMod.length === 0 ? 'OPEN' : overVoltage ? 'OV!' : lit ? `${vDiff.toFixed(1)}V ON` : 'OFF',
        pinVoltages,
      };
      continue;
    }

    if (mod.type === 'dc_motor') {
      const vp = pinVoltages['+'] ?? 0;
      const hasClosedReturn =
        isPinWired('+') &&
        isPinWired('-') &&
        (isPinGroundReferenced('+') || isPinGroundReferenced('-'));
      const vn = pinVoltages['-'] ?? 0;
      const vDiff = hasClosedReturn ? vp - vn : 0;
      const absV = Math.abs(vDiff);
      const rated = Math.max(3, mod.ratedVolts ?? 12);
      const spinning = absV >= 1.2;
      const overVoltage = absV > rated * 1.35;
      const stalled = hasClosedReturn && absV > 0.4 && absV < 1.2;
      const spinDirection: 'CW' | 'CCW' = vDiff >= 0 ? 'CW' : 'CCW';
      const rpm = spinning ? Math.round(absV * 950 * (12 / rated)) : 0;
      const currentMa = spinning ? Number((80 + absV * 28).toFixed(1)) : stalled ? 120 : 0;

      if (!hasClosedReturn && wiredToMod.length > 0) {
        pushIssue({
          id: `motor_return_${mod.id}`,
          severity: 'warning',
          code: 'MOTOR_RETURN',
          targetId: mod.id,
          message: `${mod.label} has no complete ground return. Connect its − terminal to GND or the supply negative.`,
        });
      }

      if (overVoltage) {
        pushIssue({
          id: `ov_${mod.id}`,
          severity: 'error',
          code: 'OV',
          targetId: mod.id,
          message: `${mod.label} receiving ${absV.toFixed(1)}V (exceeds ${rated}V rated motor voltage!).`,
        });
      } else if (stalled) {
        pushIssue({
          id: `stall_${mod.id}`,
          severity: 'warning',
          code: 'STALL',
          targetId: mod.id,
          message: `${mod.label} voltage (${absV.toFixed(1)}V) is too low to start spinning; motor may stall and draw high current.`,
        });
      }
      if (spinning && (hasDirectGpioConnection('+') || hasDirectGpioConnection('-'))) {
        pushIssue({
          id: `gpio_oc_${mod.id}`,
          severity: 'warning',
          code: 'GPIO_OC',
          targetId: mod.id,
          message: `${mod.label} draws ~${Math.round(currentMa)}mA — drive it with a relay, MOSFET, or NPN transistor instead of a GPIO pin.`,
        });
      }

      moduleReadings[mod.id] = {
        connectedPin,
        connectedBoardId,
        volts: Number(absV.toFixed(2)),
        currentMa,
        powerMw: Number((absV * currentMa).toFixed(1)),
        high: spinning,
        rpm,
        spinDirection,
        brightness: spinning ? Math.min(1, absV / rated) : 0,
        overVoltage,
        statusTag:
          !hasClosedReturn
            ? 'OPEN'
            : overVoltage
              ? 'OV!'
              : stalled
                ? 'STALL'
                : spinning
                  ? `${rpm} RPM ${spinDirection}`
                  : 'STOP',
        pinVoltages,
      };
      continue;
    }

    if (mod.type === 'servo_motor') {
      const vPwm = pinVoltages.PWM ?? 0;
      const vVcc = pinVoltages.VCC ?? 0;
      const vGnd = pinVoltages.GND ?? 0;
      const hasPowerAndReturn =
        isPinWired('VCC') &&
        vVcc >= 3.0 &&
        isPinWired('GND') &&
        isPinGroundReferenced('GND') &&
        vGnd <= 0.8;
      const pwmDriven = hasPowerAndReturn && vPwm > 0.2;
      const hasManualOverride = typeof mod.testAngleDeg === 'number' && Number.isFinite(mod.testAngleDeg);
      const angle = pwmDriven
        ? Math.round(Math.max(0, Math.min(180, (vPwm / 3.3) * 180)))
        : hasManualOverride
          ? Math.round(Math.max(0, Math.min(180, mod.testAngleDeg!)))
          : 90;
      const active = pwmDriven || hasManualOverride;
      const overVoltage = vVcc > 6.5 || vPwm > 5.5;
      const underVoltage = isPinWired('VCC') && vVcc > 0.5 && vVcc < 4.2;

      if (!hasPowerAndReturn && vPwm > 0.2 && !hasManualOverride) {
        pushIssue({
          id: `servo_return_${mod.id}`,
          severity: 'warning',
          code: 'OPEN_RETURN',
          targetId: mod.id,
          message: `${mod.label} needs powered VCC (>=3V) and a wired GND return to move from PWM.`,
        });
      }

      if (vVcc > 6.5) {
        pushIssue({
          id: `ov_${mod.id}`,
          severity: 'error',
          code: 'OV',
          targetId: mod.id,
          message: `${mod.label} VCC (${vVcc.toFixed(1)}V) exceeds 6.0V servo limit!`,
        });
      } else if (underVoltage) {
        pushIssue({
          id: `uv_${mod.id}`,
          severity: 'warning',
          code: 'UV',
          targetId: mod.id,
          message: `${mod.label} VCC (${vVcc.toFixed(1)}V) is below 4.5V; servo may jitter or brown out.`,
        });
      }
      if (vPwm > 5.5) {
        pushIssue({
          id: `pwm_ov_${mod.id}`,
          severity: 'error',
          code: 'OV',
          targetId: mod.id,
          message: `${mod.label} PWM signal (${vPwm.toFixed(1)}V) exceeds 5V logic maximum.`,
        });
      }

      moduleReadings[mod.id] = {
        connectedPin,
        connectedBoardId,
        volts: vPwm,
        currentMa: pwmDriven ? 120 : hasManualOverride ? 65 : 12,
        powerMw: Number(((pwmDriven ? vPwm : 5) * (pwmDriven ? 120 : 12)).toFixed(1)),
        high: active,
        servoAngleDeg: angle,
        brightness: active ? 1 : 0,
        overVoltage,
        statusTag:
          wiredToMod.length === 0 && !hasManualOverride
            ? 'OPEN'
            : overVoltage
              ? 'OV!'
              : `${angle}°`,
        pinVoltages,
      };
      continue;
    }

    if (mod.type === 'buzzer') {
      const vp = pinVoltages['+'] ?? 0;
      const hasClosedReturn =
        isPinWired('+') &&
        isPinWired('-') &&
        (isPinGroundReferenced('+') || isPinGroundReferenced('-'));
      const vn = pinVoltages['-'] ?? 0;
      const vSigned = hasClosedReturn ? vp - vn : 0;
      const vDiff = Math.abs(vSigned);
      const active = (hasClosedReturn && vDiff >= 1.6) || Boolean(mod.on);
      const toneHz = Math.round(Math.max(200, Math.min(5000, mod.buzzerHz ?? 2400)));
      const effectiveV = hasClosedReturn && vDiff >= 1.6 ? vDiff : mod.on ? 3.3 : 0;
      const currentMa = active ? Number(((effectiveV / 150) * 1000).toFixed(1)) : 0;
      const overVoltage = hasClosedReturn && vDiff > 9;
      const reverseBias = hasClosedReturn && vSigned < -1.5;

      if (!hasClosedReturn && wiredToMod.length > 0 && vp > 0.5 && !mod.on) {
        pushIssue({
          id: `buzzer_return_${mod.id}`,
          severity: 'warning',
          code: 'OPEN_RETURN',
          targetId: mod.id,
          message: `${mod.label} has no complete ground return. Connect its − terminal to GND or the supply negative.`,
        });
      }

      if (overVoltage) {
        pushIssue({
          id: `ov_${mod.id}`,
          severity: 'warning',
          code: 'OV',
          targetId: mod.id,
          message: `${mod.label} voltage (${vDiff.toFixed(1)}V) exceeds typical 9V buzzer rating.`,
        });
      }
      if (reverseBias) {
        pushIssue({
          id: `rev_${mod.id}`,
          severity: 'warning',
          code: 'REV',
          targetId: mod.id,
          message: `${mod.label} appears reverse-biased (${vSigned.toFixed(1)}V). Check + and − polarity.`,
        });
      }

      moduleReadings[mod.id] = {
        connectedPin,
        connectedBoardId,
        volts: Number(effectiveV.toFixed(2)),
        currentMa,
        powerMw: Number((effectiveV * currentMa).toFixed(1)),
        high: active,
        toneHz,
        brightness: active ? 1 : 0,
        overVoltage,
        statusTag:
          wiredToMod.length === 0 && !mod.on
            ? 'OPEN'
            : overVoltage
              ? 'OV!'
              : reverseBias
                ? 'REV'
                : active
                  ? `${toneHz}Hz`
                  : 'IDLE',
        pinVoltages,
      };
      continue;
    }

    if (mod.type === 'npn_switch') {
      const vbe = (pinVoltages.B ?? 0) - (pinVoltages.E ?? 0);
      const conducting = vbe >= 0.7 || Boolean(mod.on);
      const baseRes = getAttachedResistorOhm('B');
      if (vbe >= 2.5 && !baseRes && isPinWired('B')) {
        pushIssue({
          id: `no_br_${mod.id}`,
          severity: 'warning',
          code: 'NO_BASE_R',
          targetId: mod.id,
          message: `${mod.label} base is driven at ${vbe.toFixed(1)}V without a base resistor. Add 1kΩ–10kΩ in series.`,
        });
      }
      if (vbe <= -5.0) {
        pushIssue({
          id: `rev_brk_${mod.id}`,
          severity: 'error',
          code: 'REV_BRK',
          targetId: mod.id,
          message: `${mod.label} Vbe (${vbe.toFixed(1)}V) exceeds −5V reverse emitter-base breakdown.`,
        });
      }
      moduleReadings[mod.id] = {
        connectedPin,
        connectedBoardId,
        volts: pinVoltages.B ?? 0,
        currentMa: conducting ? 12 : 0,
        powerMw: 0,
        high: conducting,
        brightness: conducting ? 1 : 0,
        overVoltage: vbe <= -5.0,
        statusTag: wiredToMod.length === 0 && !mod.on ? 'OPEN' : conducting ? 'ON' : 'CUTOFF',
        pinVoltages,
      };
      continue;
    }

    if (mod.type === 'resistor') {
      const r = Math.max(1, mod.resistanceOhm ?? 220);
      const v1 = pinVoltages.P1 ?? 0;
      const v2 = pinVoltages.P2 ?? 0;
      const bothWired = isPinWired('P1') && isPinWired('P2');
      let vDrop = bothWired ? Math.abs(v1 - v2) : 0;
      let currentMa = Number(((vDrop / r) * 1000).toFixed(1));

      // KVL series-load check: if this resistor feeds a conducting LED on either leg,
      // compute the true series current & drop across R so V_R + V_LED = V_supply.
      if (bothWired && vDrop < 0.05) {
        const c1 = nodeToCompIdx.get(makeModulePinNodeKey(mod.id, 'P1'));
        const c2 = nodeToCompIdx.get(makeModulePinNodeKey(mod.id, 'P2'));
        for (const ledMod of modules) {
          if (ledMod.type !== 'led') continue;
          const ledA = nodeToCompIdx.get(makeModulePinNodeKey(ledMod.id, 'A'));
          const ledK = nodeToCompIdx.get(makeModulePinNodeKey(ledMod.id, 'K'));
          const connectedInSeries =
            (ledA !== undefined && (ledA === c1 || ledA === c2)) ||
            (ledK !== undefined && (ledK === c1 || ledK === c2));
          if (!connectedInSeries) continue;
          const va = pinVoltages.P1 !== undefined ? Math.max(v1, v2) : 0;
          const vk = nodeVoltages[makeModulePinNodeKey(ledMod.id, 'K')] ?? 0;
          const vf = ledMod.ledColor === 'blue' ? 2.4 : 1.8;
          const ledAComp = ledA !== undefined ? finalComponents[ledA] || [] : [];
          const ledKComp = ledK !== undefined ? finalComponents[ledK] || [] : [];
          const hasReturn =
            ledAComp.some((n) => fixedGroundNodes.has(n)) ||
            ledKComp.some((n) => fixedGroundNodes.has(n));
          if (hasReturn && va - vk >= vf) {
            const vTotalDrop = va - vk - vf;
            vDrop = vTotalDrop;
            currentMa = Number(((vTotalDrop / r) * 1000).toFixed(1));
            break;
          }
        }
      }

      const powerMw = Number((((vDrop * vDrop) / r) * 1000).toFixed(1));
      const overPower = powerMw > 250;
      const thermalFail = powerMw > 1000;

      if (thermalFail) {
        pushIssue({
          id: `therm_${mod.id}`,
          severity: 'error',
          code: 'THERMAL',
          targetId: mod.id,
          message: `${mod.label} (${formatTwinResistance(r)}) dissipates ${powerMw.toFixed(0)}mW — exceeds 1W!`,
        });
      } else if (overPower) {
        pushIssue({
          id: `pwr_${mod.id}`,
          severity: 'warning',
          code: 'OVER_PWR',
          targetId: mod.id,
          message: `${mod.label} (${formatTwinResistance(r)}) dissipates ${powerMw.toFixed(0)}mW (> 250mW 1/4W rating).`,
        });
      }

      moduleReadings[mod.id] = {
        connectedPin,
        connectedBoardId,
        volts: Number(vDrop.toFixed(2)),
        currentMa,
        powerMw,
        high: vDrop > 0.1,
        brightness: Math.min(1, powerMw / 250),
        overVoltage: overPower,
        statusTag:
          wiredToMod.length === 0
            ? formatTwinResistance(r)
            : thermalFail
              ? 'BURN!'
              : overPower
                ? 'HOT'
                : `${currentMa.toFixed(1)}mA`,
        pinVoltages,
      };
      continue;
    }

    if (mod.type === 'capacitor') {
      const vp = pinVoltages['+'] ?? 0;
      const bothWired = isPinWired('+') && isPinWired('-');
      const vn = pinVoltages['-'] ?? 0;
      const vSigned = bothWired ? Number((vp - vn).toFixed(2)) : 0;
      const vAbs = Math.abs(vSigned);
      const uf = mod.capacitanceUf ?? 100;
      const overVoltage = vAbs > 16;
      const reversePol = vSigned < -0.8;

      if (overVoltage) {
        pushIssue({
          id: `ov_${mod.id}`,
          severity: 'error',
          code: 'OV',
          targetId: mod.id,
          message: `${mod.label} voltage (${vAbs.toFixed(1)}V) exceeds 16V capacitor rating!`,
        });
      }
      if (reversePol) {
        pushIssue({
          id: `rev_${mod.id}`,
          severity: 'error',
          code: 'REV_POL',
          targetId: mod.id,
          message: `${mod.label} is reverse-polarized (${vSigned.toFixed(1)}V). Electrolytic capacitors require + higher than −.`,
        });
      }

      moduleReadings[mod.id] = {
        connectedPin,
        connectedBoardId,
        volts: vSigned,
        currentMa: 0,
        powerMw: 0,
        high: vAbs > 0.5,
        brightness: Math.min(1, vAbs / 5),
        overVoltage: overVoltage || reversePol,
        statusTag:
          wiredToMod.length === 0
            ? formatTwinCapacitance(uf)
            : overVoltage
              ? 'OV!'
              : reversePol
                ? 'REV!'
                : `${vSigned.toFixed(1)}V · ${formatTwinCapacitance(uf)}`,
        pinVoltages,
      };
      continue;
    }

    if (mod.type === 'push_button') {
      const pressed = Boolean(mod.pressed);
      const v = Math.max(pinVoltages.A ?? 0, pinVoltages.B ?? 0);
      moduleReadings[mod.id] = {
        connectedPin,
        connectedBoardId,
        volts: v,
        currentMa: pressed && wiredToMod.length > 0 ? 1.5 : 0,
        powerMw: 0,
        high: pressed,
        brightness: pressed ? 1 : 0,
        overVoltage: false,
        statusTag: wiredToMod.length === 0 ? 'OPEN' : pressed ? 'ON' : 'OFF',
        pinVoltages,
      };
      continue;
    }

    if (mod.type === 'slide_switch') {
      const on = Boolean(mod.on);
      const v = Math.max(pinVoltages.A ?? 0, pinVoltages.B ?? 0);
      moduleReadings[mod.id] = {
        connectedPin,
        connectedBoardId,
        volts: v,
        currentMa: on && wiredToMod.length > 0 ? 1.2 : 0,
        powerMw: 0,
        high: on,
        brightness: on ? 1 : 0,
        overVoltage: false,
        statusTag: wiredToMod.length === 0 ? 'OPEN' : on ? 'ON' : 'OFF',
        pinVoltages,
      };
      continue;
    }

    if (mod.type === 'potentiometer') {
      const pct = Math.max(0, Math.min(100, mod.potPercent ?? 50));
      const vOut = pinVoltages.OUT ?? 0;
      const vVcc = pinVoltages.VCC ?? 0;
      const overVoltage = vVcc > 12;
      if (overVoltage) {
        pushIssue({
          id: `ov_${mod.id}`,
          severity: 'warning',
          code: 'OV',
          targetId: mod.id,
          message: `${mod.label} VCC (${vVcc.toFixed(1)}V) exceeds 12V potentiometer supply limit.`,
        });
      }
      moduleReadings[mod.id] = {
        connectedPin,
        connectedBoardId,
        volts: vOut,
        currentMa: wiredToMod.length > 0 ? 0.3 : 0,
        powerMw: 0,
        high: pct > 0,
        brightness: pct / 100,
        overVoltage,
        statusTag: overVoltage ? 'OV!' : `${pct}%`,
        pinVoltages,
      };
      continue;
    }

    if (mod.type === 'ultrasonic') {
      const cm = Math.max(2, Math.min(400, mod.distanceCm ?? 45));
      const vVcc = pinVoltages.VCC ?? 0;
      const vGnd = pinVoltages.GND ?? 0;
      const powered =
        isPinWired('VCC') &&
        vVcc >= 2.7 &&
        isPinWired('GND') &&
        isPinGroundReferenced('GND') &&
        vGnd <= 0.8;
      const overVoltage = vVcc > 5.8;
      const underVoltage = isPinWired('VCC') && vVcc > 0.5 && vVcc < 4.5;
      if (!powered && wiredToMod.length > 0 && isPinWired('TRIG')) {
        pushIssue({
          id: `us_return_${mod.id}`,
          severity: 'warning',
          code: 'OPEN_RETURN',
          targetId: mod.id,
          message: `${mod.label} needs powered VCC and a wired GND return to range.`,
        });
      }
      if (overVoltage) {
        pushIssue({
          id: `ov_${mod.id}`,
          severity: 'error',
          code: 'OV',
          targetId: mod.id,
          message: `${mod.label} VCC (${vVcc.toFixed(1)}V) exceeds 5.5V HC-SR04 limit.`,
        });
      } else if (underVoltage) {
        pushIssue({
          id: `uv_${mod.id}`,
          severity: 'warning',
          code: 'UV',
          targetId: mod.id,
          message: `${mod.label} VCC (${vVcc.toFixed(1)}V) is below 5V; HC-SR04 requires 5V for accurate ranging.`,
        });
      }
      moduleReadings[mod.id] = {
        connectedPin,
        connectedBoardId,
        volts: powered ? (pinVoltages.ECHO ?? 0) : 0,
        currentMa: powered ? 15 : 0,
        powerMw: powered ? Number((vVcc * 15).toFixed(1)) : 0,
        high: powered,
        brightness: powered ? 0.7 : 0,
        overVoltage,
        statusTag: !powered ? 'OPEN' : overVoltage ? 'OV!' : `${cm}cm`,
        pinVoltages,
      };
      continue;
    }

    if (mod.type === 'dht11') {
      const temp = Math.max(0, Math.min(60, mod.tempC ?? 25));
      const humidity = Math.max(10, Math.min(95, mod.humidityPct ?? 52));
      const vVcc = pinVoltages.VCC ?? 0;
      const vGnd = pinVoltages.GND ?? 0;
      const powered =
        isPinWired('VCC') &&
        vVcc >= 2.7 &&
        isPinWired('GND') &&
        isPinGroundReferenced('GND') &&
        vGnd <= 0.8;
      const overVoltage = vVcc > 5.8;
      const underVoltage = isPinWired('VCC') && vVcc > 0.5 && vVcc < 3.0;
      if (!powered && wiredToMod.length > 0 && isPinWired('DATA')) {
        pushIssue({
          id: `dht_return_${mod.id}`,
          severity: 'warning',
          code: 'OPEN_RETURN',
          targetId: mod.id,
          message: `${mod.label} needs powered VCC and a wired GND return to output DATA.`,
        });
      }
      if (overVoltage) {
        pushIssue({
          id: `ov_${mod.id}`,
          severity: 'error',
          code: 'OV',
          targetId: mod.id,
          message: `${mod.label} VCC (${vVcc.toFixed(1)}V) exceeds 5.5V DHT11 maximum.`,
        });
      } else if (underVoltage) {
        pushIssue({
          id: `uv_${mod.id}`,
          severity: 'warning',
          code: 'UV',
          targetId: mod.id,
          message: `${mod.label} VCC (${vVcc.toFixed(1)}V) is below 3.0V DHT11 minimum.`,
        });
      }
      moduleReadings[mod.id] = {
        connectedPin,
        connectedBoardId,
        volts: powered ? (pinVoltages.DATA ?? 0) : 0,
        currentMa: powered ? 2.5 : 0,
        powerMw: powered ? Number((vVcc * 2.5).toFixed(1)) : 0,
        high: powered,
        brightness: powered ? 0.7 : 0,
        overVoltage,
        statusTag: !powered ? 'OPEN' : overVoltage ? 'OV!' : `${temp}°C · ${humidity}%`,
        pinVoltages,
      };
      continue;
    }

    // volt_probe (requires both V+ and GND leads connected for a real differential reading)
    const probeClosed = isPinWired('V+') && isPinWired('GND');
    const vp = pinVoltages['V+'] ?? 0;
    const vg = pinVoltages.GND ?? 0;
    const vRead = probeClosed ? Number((vp - vg).toFixed(2)) : 0;
    moduleReadings[mod.id] = {
      connectedPin,
      connectedBoardId,
      volts: vRead,
      currentMa: 0,
      powerMw: 0,
      high: Math.abs(vRead) > 0.5,
      brightness: Math.abs(vRead) > 0.5 ? 1 : 0,
      overVoltage: false,
      statusTag: wiredToMod.length === 0 ? 'OPEN' : `${vRead.toFixed(2)}V`,
      pinVoltages,
    };
  }

  const wireTelemetry: Record<string, { volts: number; active: boolean; currentMa: number; fault?: string }> = {};
  for (const nw of normalizedWires) {
    const vA = nodeVoltages[nw.fromKey] ?? 0;
    const vB = nodeVoltages[nw.toKey] ?? 0;
    const volts = Number(Math.max(vA, vB).toFixed(2));
    const fault =
      shortNodes.has(nw.fromKey) || shortNodes.has(nw.toKey)
        ? 'SHORT'
        : conflictNodes.has(nw.fromKey) || conflictNodes.has(nw.toKey)
          ? 'CONFLICT'
          : gpioOvNodes.has(nw.fromKey) || gpioOvNodes.has(nw.toKey)
            ? 'GPIO_OV'
            : undefined;
    wireTelemetry[nw.wire.id] = {
      volts,
      active: volts > 0.5,
      currentMa: fault === 'SHORT' ? 2000 : volts > 0.5 ? 12 : 0,
      fault,
    };
  }

  return {
    pinVoltages: nodeVoltages,
    moduleReadings,
    wireTelemetry,
    issues,
  };
}

/**
 * Evaluates live electrical telemetry for a single placed external module.
 */
export function evaluateExternalModule(
  mod: TwinExternalModule,
  wires: readonly TwinExternalWire[],
  powerOn: boolean,
  getPinInfo: (pinName: string, boardId?: string) => { high: boolean; volts: number; pwm?: number }
): ModuleElectricalReading {
  const solved = solveDigitalTwinCircuit(
    [mod],
    wires,
    getPinInfo,
    () => powerOn,
    wires.find((w) => wireTouchesModule(w, mod.id))?.boardId || 'b1'
  );
  return (
    solved.moduleReadings[mod.id] || {
      connectedPin: null,
      connectedBoardId: null,
      volts: 0,
      currentMa: 0,
      powerMw: 0,
      high: false,
      brightness: 0,
      overVoltage: false,
      statusTag: 'OPEN',
    }
  );
}

/**
 * Picks clean non-overlapping coordinates around the board perimeter for newly placed modules.
 */
export function computeNextModulePlacement(
  existingModules: readonly TwinExternalModule[],
  boardDims: { width: number; height: number },
  preferredPinAnchorPct?: { xPct: number; yPct: number } | null,
  newModuleType: TwinExternalModuleType = 'led',
  extraBoardObstacles: readonly Rect2D[] = []
): { x: number; y: number } {
  const newHalf = getModuleBoxHalfSize(newModuleType);
  const pad = 24;

  const overlapsAny = (cx: number, cy: number): boolean => {
    const aL = cx - newHalf.halfW - pad;
    const aR = cx + newHalf.halfW + pad;
    const aT = cy - newHalf.halfH - pad;
    const aB = cy + newHalf.halfH + pad;

    for (const m of existingModules) {
      const hs = getModuleBoxHalfSize(m.type);
      if (aL < m.x + hs.halfW && aR > m.x - hs.halfW && aT < m.y + hs.halfH && aB > m.y - hs.halfH) {
        return true;
      }
    }
    for (const ob of extraBoardObstacles) {
      if (aL < ob.x + ob.width && aR > ob.x && aT < ob.y + ob.height && aB > ob.y) {
        return true;
      }
    }
    return false;
  };

  const slots: Array<{ x: number; y: number }> = [
    { x: -135, y: 120 },
    { x: -135, y: 240 },
    { x: -135, y: 360 },
    { x: boardDims.width + 135, y: 120 },
    { x: boardDims.width + 135, y: 240 },
    { x: boardDims.width + 135, y: 360 },
    { x: boardDims.width * 0.25, y: -102 },
    { x: boardDims.width * 0.5, y: -102 },
    { x: boardDims.width * 0.75, y: -102 },
    { x: boardDims.width * 0.25, y: boardDims.height + 102 },
    { x: boardDims.width * 0.5, y: boardDims.height + 102 },
    { x: boardDims.width * 0.75, y: boardDims.height + 102 },
  ];

  if (preferredPinAnchorPct) {
    const px = (preferredPinAnchorPct.xPct / 100) * boardDims.width;
    const py = (preferredPinAnchorPct.yPct / 100) * boardDims.height;
    slots.sort((a, b) => Math.hypot(a.x - px, a.y - py) - Math.hypot(b.x - px, b.y - py));
  }

  for (const slot of slots) {
    if (!overlapsAny(slot.x, slot.y)) return slot;
  }

  // Guaranteed non-overlapping outer ring expansion
  for (let ring = 1; ring <= 12; ring++) {
    const colOffset = 135 + ring * 165;
    for (let row = 0; row < 6; row++) {
      const y = 90 + row * 120;
      const leftX = -colOffset;
      if (!overlapsAny(leftX, y)) return { x: leftX, y };
      const rightX = boardDims.width + colOffset;
      if (!overlapsAny(rightX, y)) return { x: rightX, y };
    }
  }

  const idx = existingModules.length;
  return {
    x: idx % 2 === 0 ? -135 - Math.floor(idx / 4) * 165 : boardDims.width + 135 + Math.floor(idx / 4) * 165,
    y: 90 + (idx % 4) * 120,
  };
}

/**
 * Helper used alongside computePinVoltage when external input modules drive a board pin.
 */
export function resolveCombinedPinVoltage(
  powerOn: boolean,
  spec: ExternalPinSpec,
  boardDigitalHigh: boolean,
  boardPwmDuty: number | undefined,
  externalDrive: PinWireOverrideResult
): { high: boolean; volts: number; pwm?: number; tag: string } {
  if (!powerOn && spec.id !== 'PWR_SW') {
    return { high: false, volts: 0, tag: 'OFF' };
  }
  if (spec.kind === 'ground') {
    return { high: false, volts: 0, tag: 'GND' };
  }
  if (spec.kind === 'power') {
    return { high: true, volts: spec.railVolts, tag: 'PWR' };
  }

  const effPwm = externalDrive.drivenPwmPercent ?? boardPwmDuty;
  const effHigh = externalDrive.hasActiveDriver
    ? externalDrive.drivenHigh || boardDigitalHigh
    : boardDigitalHigh;
  const volts = computePinVoltage(powerOn, spec, effHigh, effPwm);
  const tag = effPwm !== undefined ? `PWM ${effPwm}%` : volts > 0.1 ? 'HIGH' : 'LOW';
  return { high: volts > 0.1, volts, pwm: effPwm, tag };
}

export interface AutoLayoutBoardInput {
  instanceId: string;
  boardKey: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Computes obstacle-free, parallel-channel-spaced orthogonal bend points for every Digital Twin wire.
 */
export function routeAllDigitalTwinWires(
  wires: readonly TwinExternalWire[],
  modules: readonly TwinExternalModule[],
  boards: readonly AutoLayoutBoardInput[],
  resolveBoardPinCoords: (boardId: string, pinName: string, boardOverride?: AutoLayoutBoardInput) => { x: number; y: number },
  defaultBoardId = 'b1'
): TwinExternalWire[] {
  const obstacles: Rect2D[] = [
    ...boards.map((b) => ({ x: b.x, y: b.y, width: b.width, height: b.height })),
    ...modules
      .filter((m) => m.type !== 'junction')
      .map((m) => {
        const hs = getModuleBoxHalfSize(m.type);
        return { x: m.x - hs.halfW, y: m.y - hs.halfH, width: hs.halfW * 2, height: hs.halfH * 2 };
      }),
  ];

  const boardById = new Map(boards.map((b) => [b.instanceId, b]));
  const modById = new Map(modules.map((m) => [m.id, m]));

  const resolveEndpoint = (ep: WireEndpoint): { x: number; y: number } | null => {
    if (ep.kind === 'board_pin') {
      return resolveBoardPinCoords(ep.boardId, ep.pinName, boardById.get(ep.boardId));
    }
    const mod = modById.get(ep.moduleId);
    if (!mod) return null;
    return getModulePinCoords(mod, ep.pinId);
  };

  const routable = wires
    .map((w) => {
      const norm = normalizeWireEndpoints(w, modules, defaultBoardId);
      if (!norm) return null;
      const start = resolveEndpoint(norm.from);
      const end = resolveEndpoint(norm.to);
      if (!start || !end) return null;
      return { wire: w, start, end };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const bendMap = routeWiresWithChannelSpacing(
    routable.map((r) => ({ id: r.wire.id, start: r.start, end: r.end })),
    obstacles,
    18,
    10
  );

  return wires.map((w) => ({
    ...w,
    bendPoints: bendMap[w.id] ?? [],
  }));
}

/**
 * Organizes boards side-by-side with clear wiring corridors and arranges external modules
 * cleanly around their connected board edges with zero overlapping bounding boxes.
 */
export function computeDigitalTwinAutoLayout(
  boards: readonly AutoLayoutBoardInput[],
  modules: readonly TwinExternalModule[],
  wires: readonly TwinExternalWire[],
  getBoardPinAnchorPct: (boardId: string, pinName: string) => { xPct: number; yPct: number } | null,
  resolveBoardPinCoords: (boardId: string, pinName: string, boardOverride?: AutoLayoutBoardInput) => { x: number; y: number }
): {
  boards: Array<{ instanceId: string; x: number; y: number }>;
  modules: TwinExternalModule[];
  wires: TwinExternalWire[];
} {
  type Side = 'left' | 'right' | 'top' | 'bottom';
  const fallbackBoardMeta = boards[0];

  // 1. Partition modules by target board + side ('left' | 'right' | 'top' | 'bottom')
  const buckets = new Map<string, Array<{ mod: TwinExternalModule; yHint: number; xHint: number }>>();
  const metaBoardMap = new Map(boards.map((b) => [b.instanceId, b]));

  for (const mod of modules) {
    let targetBoard: AutoLayoutBoardInput | undefined = fallbackBoardMeta;
    let sumX = 0;
    let sumY = 0;
    let pinCount = 0;

    for (const w of wires) {
      const norm = normalizeWireEndpoints(w, modules, fallbackBoardMeta?.instanceId || 'b1');
      if (!norm) continue;
      let bp: { boardId: string; pinName: string } | null = null;
      if (norm.from.kind === 'board_pin' && norm.to.kind === 'module_pin' && norm.to.moduleId === mod.id) {
        bp = norm.from;
      } else if (norm.to.kind === 'board_pin' && norm.from.kind === 'module_pin' && norm.from.moduleId === mod.id) {
        bp = norm.to;
      }
      if (!bp) continue;
      const b = metaBoardMap.get(bp.boardId);
      if (b) targetBoard = b;
      const anchor = getBoardPinAnchorPct(bp.boardId, bp.pinName);
      if (anchor) {
        sumX += anchor.xPct;
        sumY += anchor.yPct;
        pinCount++;
      }
    }

    const avgXPct =
      pinCount > 0
        ? sumX / pinCount
        : mod.type === 'dc_supply' ||
            mod.type === 'push_button' ||
            mod.type === 'slide_switch' ||
            mod.type === 'potentiometer' ||
            mod.type === 'ultrasonic' ||
            mod.type === 'dht11'
          ? 20
          : 80;
    const avgYPct = pinCount > 0 ? sumY / pinCount : 50;

    let side: Side = 'right';
    if (pinCount > 0 && avgYPct <= 16 && avgXPct > 24 && avgXPct < 76) {
      side = 'top';
    } else if (pinCount > 0 && avgYPct >= 86 && avgXPct > 24 && avgXPct < 76) {
      side = 'bottom';
    } else if (avgXPct <= 50) {
      side = 'left';
    } else {
      side = 'right';
    }

    const key = `${targetBoard?.instanceId || 'none'}::${side}`;
    const list = buckets.get(key) || [];
    list.push({ mod, yHint: avgYPct, xHint: avgXPct });
    buckets.set(key, list);
  }

  // 2. Compute non-overlapping horizontal board placement with aisles wide enough for left/right module columns
  const colGap = 160;
  const rowGap = 98;
  const sideCols = (bId: string, side: 'left' | 'right', bHeight: number): number => {
    const count = (buckets.get(`${bId}::${side}`) || []).length;
    if (count === 0) return 0;
    const perCol = Math.max(4, Math.ceil((bHeight + 120) / rowGap));
    return Math.ceil(count / perCol);
  };

  let cursorX = 180;
  const boardPositions = boards.map((b, idx) => {
    if (idx === 0) {
      const leftCols = sideCols(b.instanceId, 'left', b.height);
      cursorX = Math.max(120, 80 + leftCols * colGap);
    } else {
      const prev = boards[idx - 1];
      const prevRightCols = Math.max(1, sideCols(prev.instanceId, 'right', prev.height));
      const currLeftCols = sideCols(b.instanceId, 'left', b.height);
      const aisle = Math.max(520, prevRightCols * colGap + currLeftCols * colGap + 220);
      cursorX += prev.width + aisle;
    }
    return { instanceId: b.instanceId, x: Math.round(cursorX), y: 90 };
  });

  const updatedBoards: AutoLayoutBoardInput[] = boards.map((b, idx) => ({
    ...b,
    x: boardPositions[idx].x,
    y: boardPositions[idx].y,
  }));
  const updatedBoardMap = new Map(updatedBoards.map((b) => [b.instanceId, b]));
  const fallbackBoard = updatedBoards[0];

  // 3. Place each module aligned close to its connected pin coordinate, pushing only when spacing requires
  const placedModulesMap = new Map<string, TwinExternalModule>();

  for (const [key, items] of buckets.entries()) {
    const [bId, side] = key.split('::') as [string, Side];
    const b = updatedBoardMap.get(bId) || {
      instanceId: 'none',
      boardKey: 'none',
      x: 120,
      y: 90,
      width: 240,
      height: 440,
    };

    if (side === 'left' || side === 'right') {
      items.sort((a, z) => a.yHint - z.yHint || a.mod.label.localeCompare(z.mod.label));
      const maxPerCol = Math.max(4, Math.ceil((b.height + 120) / rowGap));
      const colBottoms = new Map<number, number>();

      items.forEach((entry, idx) => {
        const colIdx = Math.floor(idx / maxPerCol);
        const desiredY = b.y + Math.max(24, Math.min(b.height - 20, (entry.yHint / 100) * b.height));
        const prevY = colBottoms.get(colIdx);
        const y = Math.round(prevY === undefined ? desiredY : Math.max(desiredY, prevY + rowGap));
        colBottoms.set(colIdx, y);

        const x =
          side === 'left'
            ? b.x - 144 - colIdx * colGap
            : b.x + b.width + 144 + colIdx * colGap;
        placedModulesMap.set(entry.mod.id, { ...entry.mod, x: Math.round(x), y });
      });
    } else {
      items.sort((a, z) => a.xHint - z.xHint || a.mod.label.localeCompare(z.mod.label));
      const maxPerRow = Math.max(3, Math.ceil(b.width / colGap));
      const rowRightEdges = new Map<number, number>();

      items.forEach((entry, idx) => {
        const rowIdx = Math.floor(idx / maxPerRow);
        const desiredX = b.x + Math.max(40, Math.min(b.width - 40, (entry.xHint / 100) * b.width));
        const prevX = rowRightEdges.get(rowIdx);
        const x = Math.round(prevX === undefined ? desiredX : Math.max(desiredX, prevX + colGap));
        rowRightEdges.set(rowIdx, x);

        const y =
          side === 'top'
            ? b.y - 98 - rowIdx * rowGap
            : b.y + b.height + 98 + rowIdx * rowGap;
        placedModulesMap.set(entry.mod.id, { ...entry.mod, x, y: Math.round(y) });
      });
    }
  }

  const nextModules = modules.map((m) => placedModulesMap.get(m.id) || m);
  const nextWires = routeAllDigitalTwinWires(
    wires,
    nextModules,
    updatedBoards,
    resolveBoardPinCoords,
    fallbackBoard?.instanceId || 'b1'
  );

  return {
    boards: boardPositions,
    modules: nextModules,
    wires: nextWires,
  };
}
