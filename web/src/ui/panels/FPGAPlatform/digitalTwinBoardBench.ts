import { getBoardDimensions, resolveBoardFamily, type SupportedBoardFamily } from '../../components/BoardSVGs';

export interface TwinBoardCatalogEntry {
  id: string;
  deviceId?: string;
  family: SupportedBoardFamily;
  name: string;
  shortName: string;
  chip: string;
  voltage: '3.3V' | '5.0V';
  logicVolts: number;
  isFpga: boolean;
  accentHex: string;
}

export interface TwinBoardInstance {
  instanceId: string;
  boardKey: string;
  label: string;
  x: number;
  y: number;
  powerOn: boolean;
}

export const TWIN_BOARD_CATALOG: readonly TwinBoardCatalogEntry[] = [
  {
    id: 'avr_atmega328p',
    deviceId: 'avr_atmega328p',
    family: 'avr',
    name: 'Arduino Uno R3',
    shortName: 'Uno R3',
    chip: 'ATmega328P',
    voltage: '5.0V',
    logicVolts: 5.0,
    isFpga: false,
    accentHex: '#0ea5e9',
  },
  {
    id: 'esp32_wroom',
    deviceId: 'esp32_wroom',
    family: 'esp32',
    name: 'ESP32-WROOM-32E',
    shortName: 'ESP32',
    chip: 'Xtensa LX6',
    voltage: '3.3V',
    logicVolts: 3.3,
    isFpga: false,
    accentHex: '#38bdf8',
  },
  {
    id: 'stm32f4_discovery',
    deviceId: 'stm32f4_discovery',
    family: 'stm32',
    name: 'STM32F407 Discovery',
    shortName: 'STM32F4',
    chip: 'Cortex-M4F',
    voltage: '3.3V',
    logicVolts: 3.3,
    isFpga: false,
    accentHex: '#60a5fa',
  },
  {
    id: 'stm32_nucleo',
    deviceId: 'stm32f4_discovery',
    family: 'nucleo',
    name: 'STM32 Nucleo-F401',
    shortName: 'Nucleo',
    chip: 'Cortex-M4',
    voltage: '3.3V',
    logicVolts: 3.3,
    isFpga: false,
    accentHex: '#818cf8',
  },
  {
    id: 'rp2040_pico',
    deviceId: 'rp2040_pico',
    family: 'rp2040',
    name: 'Raspberry Pi Pico',
    shortName: 'Pico',
    chip: 'RP2040',
    voltage: '3.3V',
    logicVolts: 3.3,
    isFpga: false,
    accentHex: '#34d399',
  },
  {
    id: 'intel_8051',
    deviceId: 'intel_8051',
    family: '8051',
    name: 'Intel MCS-51 (80C51)',
    shortName: '8051',
    chip: '80C51 CISC',
    voltage: '5.0V',
    logicVolts: 5.0,
    isFpga: false,
    accentHex: '#fbbf24',
  },
  {
    id: 'pic16f877a',
    deviceId: 'pic16f877a',
    family: 'pic',
    name: 'Microchip PIC16F877A',
    shortName: 'PIC16F',
    chip: 'PIC RISC',
    voltage: '5.0V',
    logicVolts: 5.0,
    isFpga: false,
    accentHex: '#f87171',
  },
  {
    id: 'msp430g2553',
    deviceId: 'msp430g2553',
    family: 'msp430',
    name: 'TI MSP430G2553',
    shortName: 'MSP430',
    chip: '16-bit RISC',
    voltage: '3.3V',
    logicVolts: 3.3,
    isFpga: false,
    accentHex: '#fb7185',
  },
  {
    id: 'basys3',
    family: 'fpga',
    name: 'Digilent Basys 3',
    shortName: 'Basys 3',
    chip: 'Artix-7 FPGA',
    voltage: '3.3V',
    logicVolts: 3.3,
    isFpga: true,
    accentHex: '#6366f1',
  },
];

export function resolveCatalogEntry(boardKey: string | null | undefined): TwinBoardCatalogEntry {
  const normalized = (boardKey || '').trim().toLowerCase();
  const direct = TWIN_BOARD_CATALOG.find(
    (entry) => entry.id.toLowerCase() === normalized || entry.deviceId?.toLowerCase() === normalized
  );
  if (direct) return direct;
  const family = resolveBoardFamily(boardKey);
  return TWIN_BOARD_CATALOG.find((entry) => entry.family === family) || TWIN_BOARD_CATALOG[0];
}

export function isBlankProjectTarget(boardKey: string | null | undefined): boolean {
  const normalized = (boardKey || '').trim().toLowerCase();
  return !normalized || normalized === 'blank' || normalized === 'custom_blank';
}

export function makeBoardInstanceId(existingBoards: readonly TwinBoardInstance[]): string {
  let n = existingBoards.length + 1;
  while (existingBoards.some((b) => b.instanceId === `b${n}`)) {
    n++;
  }
  return `b${n}`;
}

export function createBoardInstance(
  boardKey: string,
  existingBoards: readonly TwinBoardInstance[] = []
): TwinBoardInstance {
  const entry = resolveCatalogEntry(boardKey);
  const dims = getBoardDimensions(entry.id);
  const pos = computeNextBoardPlacement(existingBoards, dims);
  const sameTypeCount =
    existingBoards.filter((b) => resolveCatalogEntry(b.boardKey).id === entry.id).length + 1;
  return {
    instanceId: makeBoardInstanceId(existingBoards),
    boardKey: entry.id,
    label: sameTypeCount > 1 ? `${entry.shortName} #${sameTypeCount}` : entry.shortName,
    x: pos.x,
    y: pos.y,
    powerOn: true,
  };
}

export function createInitialBenchBoards(
  boardKey: string | null | undefined,
  forceBlank = false
): TwinBoardInstance[] {
  if (forceBlank || isBlankProjectTarget(boardKey)) return [];
  return [createBoardInstance(boardKey!, [])];
}

export function computeNextBoardPlacement(
  existingBoards: readonly TwinBoardInstance[],
  nextDims: { width: number; height: number }
): { x: number; y: number } {
  if (existingBoards.length === 0) {
    return { x: 0, y: 0 };
  }

  const gap = 72;
  const rects = existingBoards.map((b) => {
    const d = getBoardDimensions(b.boardKey);
    return { x: b.x, y: b.y, width: d.width, height: d.height };
  });

  const overlaps = (cx: number, cy: number) =>
    rects.some(
      (r) =>
        cx < r.x + r.width + gap * 0.6 &&
        cx + nextDims.width + gap * 0.6 > r.x &&
        cy < r.y + r.height + gap * 0.6 &&
        cy + nextDims.height + gap * 0.6 > r.y
    );

  // Try placing to the right of existing boards first (up to a comfortable horizontal span)
  const maxRight = Math.max(...rects.map((r) => r.x + r.width));
  const topAlign = Math.min(...rects.map((r) => r.y));
  if (maxRight + gap + nextDims.width <= 1900 && !overlaps(maxRight + gap, topAlign)) {
    return { x: Math.round(maxRight + gap), y: Math.round(topAlign) };
  }

  // Otherwise start a new row cleanly below existing boards
  const minX = Math.min(...rects.map((r) => r.x));
  const maxBottom = Math.max(...rects.map((r) => r.y + r.height));
  return { x: Math.round(minX), y: Math.round(maxBottom + gap) };
}

export interface BenchBounds {
  minX: number;
  minY: number;
  width: number;
  height: number;
}

export function computeBenchBounds(
  boards: readonly TwinBoardInstance[],
  modules: readonly { x: number; y: number }[] = [],
  fallbackDims: { width: number; height: number } = { width: 640, height: 460 }
): BenchBounds {
  if (boards.length === 0 && modules.length === 0) {
    return { minX: 0, minY: 0, width: fallbackDims.width, height: fallbackDims.height };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const b of boards) {
    const d = getBoardDimensions(b.boardKey);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + d.width);
    maxY = Math.max(maxY, b.y + d.height);
  }

  for (const m of modules) {
    minX = Math.min(minX, m.x - 56);
    minY = Math.min(minY, m.y - 42);
    maxX = Math.max(maxX, m.x + 56);
    maxY = Math.max(maxY, m.y + 42);
  }

  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, width: fallbackDims.width, height: fallbackDims.height };
  }

  return {
    minX,
    minY,
    width: Math.max(320, maxX - minX),
    height: Math.max(320, maxY - minY),
  };
}

export function makePinStateKey(boardInstanceId: string, pinName: string): string {
  return `${boardInstanceId}::${pinName}`;
}

export function sanitizeSvgId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '_');
}
