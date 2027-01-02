import { fetchCatalogExtrasShared, type CatalogIcExtraMeta } from '../storage/catalogClient';
import { listCustomIcs } from '../electronics/customIc/customIcService';
import type { CustomIcDefinition } from '../electronics/customIc/customIcSchema';
import { filterDuplicateCustomLabDuts, type LabDut } from './labTestBenchBuilder';

export const WIRE_DUT: LabDut = {
  id: 'wire',
  displayName: 'Wire (AWG / Material)',
  category: 'wire',
  description: 'Conductor test lead with adjustable alloy, gauge, and length.',
  ports: [{ id: 'A', name: 'A' }, { id: 'B', name: 'B' }],
  defaultParams: { material: 'copper', awg: 22, lengthMeters: 1 },
  paramSchema: {
    awg: { type: 'number', min: 10, max: 36 },
    lengthMeters: { type: 'number', min: 0.01, max: 100, unit: 'm' },
  },
};

export const LAB_DUT_GROUPS = [
  'Wires',
  'Passives',
  'Sources',
  'Semiconductors',
  'Logic Gates',
  'Standard ICs',
  'My / Custom ICs',
] as const;

/**
 * Local built-in fallback catalog definitions used strictly when `/api/catalog`
 * returns HTTP 429 or is unreachable AND no cached catalog exists in memory or IndexedDB.
 */
export const FALLBACK_STANDARD_DUTS: LabDut[] = [
  // Passives
  {
    id: 'resistor',
    displayName: 'Resistor',
    category: 'passives',
    description: 'Axial carbon-film resistor.',
    ports: [{ id: '1', name: '1' }, { id: '2', name: '2' }],
    defaultParams: { resistance: 1000, powerRating: 0.25 },
    paramSchema: { resistance: { type: 'number', min: 1, max: 10000000, unit: 'Ω' } },
  },
  {
    id: 'potentiometer',
    displayName: 'Potentiometer',
    category: 'passives',
    description: '3-terminal variable resistor.',
    ports: [{ id: '1', name: '1' }, { id: 'WIPER', name: 'WIPER' }, { id: '3', name: '3' }],
    defaultParams: { resistance: 10000, position: 0.5 },
    paramSchema: {
      resistance: { type: 'number', min: 100, max: 1000000, unit: 'Ω' },
      position: { type: 'number', min: 0, max: 1 },
    },
  },
  {
    id: 'capacitor',
    displayName: 'Capacitor',
    category: 'passives',
    description: 'Polarized/film storage capacitor.',
    ports: [{ id: '1', name: '1' }, { id: '2', name: '2' }],
    defaultParams: { capacitance: 1e-6 },
    paramSchema: { capacitance: { type: 'number', min: 1e-12, max: 0.1, unit: 'F' } },
  },
  {
    id: 'inductor',
    displayName: 'Inductor',
    category: 'passives',
    description: 'Axial energy-storage coil.',
    ports: [{ id: '1', name: '1' }, { id: '2', name: '2' }],
    defaultParams: { inductance: 0.01 },
    paramSchema: { inductance: { type: 'number', min: 1e-6, max: 10, unit: 'H' } },
  },
  {
    id: 'fuse',
    displayName: 'Fuse',
    category: 'passives',
    description: 'Overcurrent protection cartridge fuse.',
    ports: [{ id: '1', name: '1' }, { id: '2', name: '2' }],
    defaultParams: { ratingA: 1.0, resistance: 0.15 },
    paramSchema: { ratingA: { type: 'number', min: 0.05, max: 20, unit: 'A' } },
  },
  // Sources
  {
    id: 'dc_voltage',
    displayName: 'DC Voltage Source',
    category: 'sources',
    description: 'Constant DC bench supply cell.',
    ports: [{ id: 'POS', name: 'POS' }, { id: 'NEG', name: 'NEG' }],
    defaultParams: { voltage: 5 },
    paramSchema: { voltage: { type: 'number', min: 0, max: 30, unit: 'V' } },
  },
  {
    id: 'function_generator',
    displayName: 'Function Generator',
    category: 'sources',
    description: 'AC waveform source.',
    ports: [{ id: 'POS', name: 'POS' }, { id: 'NEG', name: 'NEG' }],
    defaultParams: { frequency: 1000, amplitude: 5, offset: 0, waveform: 'sine' },
    paramSchema: {
      frequency: { type: 'number', min: 1, max: 1000000, unit: 'Hz' },
      amplitude: { type: 'number', min: 0.1, max: 20, unit: 'V' },
    },
  },
  {
    id: 'digital_clock',
    displayName: 'Digital Clock',
    category: 'sources',
    description: 'Square-wave logic clock source.',
    ports: [{ id: 'OUT', name: 'OUT', direction: 'output' }, { id: 'GND', name: 'GND' }],
    defaultParams: { frequency: 1000, dutyCycle: 50 },
    paramSchema: { frequency: { type: 'number', min: 1, max: 1000000, unit: 'Hz' } },
  },
  // Semiconductors
  {
    id: 'diode',
    displayName: 'Diode (1N4148)',
    category: 'semiconductors',
    description: 'Silicon switching diode.',
    ports: [{ id: 'A', name: 'A' }, { id: 'K', name: 'K' }],
    defaultParams: { forwardVoltage: 0.7 },
    paramSchema: { forwardVoltage: { type: 'number', min: 0.2, max: 1.5, unit: 'V' } },
  },
  {
    id: 'led',
    displayName: 'LED (5mm)',
    category: 'semiconductors',
    description: 'Light-emitting diode.',
    ports: [{ id: 'A', name: 'A' }, { id: 'K', name: 'K' }],
    defaultParams: { forwardVoltage: 2.0, color: 'emerald' },
    paramSchema: { forwardVoltage: { type: 'number', min: 1.5, max: 3.6, unit: 'V' } },
  },
  {
    id: 'zener_diode',
    displayName: 'Zener Diode',
    category: 'semiconductors',
    description: 'Voltage reference breakdown diode.',
    ports: [{ id: 'A', name: 'A' }, { id: 'K', name: 'K' }],
    defaultParams: { zenerVoltage: 5.1, forwardVoltage: 0.7 },
    paramSchema: { zenerVoltage: { type: 'number', min: 1.8, max: 24, unit: 'V' } },
  },
  {
    id: 'npn_transistor',
    displayName: 'NPN BJT (2N2222)',
    category: 'semiconductors',
    description: 'General-purpose NPN bipolar junction transistor.',
    ports: [{ id: 'C', name: 'C' }, { id: 'B', name: 'B' }, { id: 'E', name: 'E' }],
    defaultParams: { beta: 100 },
    paramSchema: { beta: { type: 'number', min: 20, max: 500 } },
  },
  {
    id: 'n_mosfet_enh',
    displayName: 'N-MOSFET (2N7000)',
    category: 'semiconductors',
    description: 'Enhancement-mode N-channel MOSFET.',
    ports: [{ id: 'D', name: 'D' }, { id: 'G', name: 'G' }, { id: 'S', name: 'S' }],
    defaultParams: { vth: 2.1, rdsOn: 1.8 },
    paramSchema: { vth: { type: 'number', min: 0.5, max: 5, unit: 'V' } },
  },
  // Logic Gates
  {
    id: 'and',
    displayName: 'AND Gate',
    category: 'logic',
    ports: [
      { id: 'A', name: 'A', direction: 'input' },
      { id: 'B', name: 'B', direction: 'input' },
      { id: 'Y', name: 'Y', direction: 'output' },
    ],
    defaultParams: {},
  },
  {
    id: 'or',
    displayName: 'OR Gate',
    category: 'logic',
    ports: [
      { id: 'A', name: 'A', direction: 'input' },
      { id: 'B', name: 'B', direction: 'input' },
      { id: 'Y', name: 'Y', direction: 'output' },
    ],
    defaultParams: {},
  },
  {
    id: 'not',
    displayName: 'NOT Gate (Inverter)',
    category: 'logic',
    ports: [
      { id: 'A', name: 'A', direction: 'input' },
      { id: 'Y', name: 'Y', direction: 'output' },
    ],
    defaultParams: {},
  },
  {
    id: 'nand',
    displayName: 'NAND Gate',
    category: 'logic',
    ports: [
      { id: 'A', name: 'A', direction: 'input' },
      { id: 'B', name: 'B', direction: 'input' },
      { id: 'Y', name: 'Y', direction: 'output' },
    ],
    defaultParams: {},
  },
  {
    id: 'nor',
    displayName: 'NOR Gate',
    category: 'logic',
    ports: [
      { id: 'A', name: 'A', direction: 'input' },
      { id: 'B', name: 'B', direction: 'input' },
      { id: 'Y', name: 'Y', direction: 'output' },
    ],
    defaultParams: {},
  },
  {
    id: 'xor',
    displayName: 'XOR Gate',
    category: 'logic',
    ports: [
      { id: 'A', name: 'A', direction: 'input' },
      { id: 'B', name: 'B', direction: 'input' },
      { id: 'Y', name: 'Y', direction: 'output' },
    ],
    defaultParams: {},
  },
  // Standard ICs
  {
    id: 'lm7805',
    displayName: 'LM7805 5V Regulator',
    category: 'standard_ics',
    description: 'Linear positive 5V fixed voltage regulator (TO-220).',
    renderType: 'ic_box',
    physical: { package: 'TO-220', partNumber: 'LM7805' },
    ports: [
      { id: 'IN', name: 'IN', direction: 'input' },
      { id: 'GND', name: 'GND' },
      { id: 'OUT', name: 'OUT', direction: 'output' },
    ],
    defaultParams: { vout: 5.0, icPartNumber: 'LM7805' },
  },
  {
    id: 'ne555',
    displayName: 'NE555 Timer',
    category: 'standard_ics',
    description: 'Precision monostable / astable timer IC (DIP-8).',
    renderType: 'ic_box',
    physical: { package: 'DIP-8', partNumber: 'NE555' },
    ports: [
      { id: 'GND', name: 'GND' },
      { id: 'TRIG', name: 'TRIG', direction: 'input' },
      { id: 'OUT', name: 'OUT', direction: 'output' },
      { id: 'RESET', name: 'RESET', direction: 'input' },
      { id: 'CTRL', name: 'CTRL' },
      { id: 'THRS', name: 'THRS', direction: 'input' },
      { id: 'DISCH', name: 'DISCH' },
      { id: 'VCC', name: 'VCC' },
    ],
    defaultParams: { frequency: 1000, icPartNumber: 'NE555' },
  },
  {
    id: 'lm358',
    displayName: 'LM358 Dual Op-Amp',
    category: 'standard_ics',
    description: 'General-purpose dual operational amplifier (DIP-8).',
    renderType: 'ic_box',
    physical: { package: 'DIP-8', partNumber: 'LM358' },
    ports: [
      { id: 'OUT1', name: 'OUT1', direction: 'output' },
      { id: 'IN1-', name: 'IN1-', direction: 'input' },
      { id: 'IN1+', name: 'IN1+', direction: 'input' },
      { id: 'GND', name: 'GND' },
      { id: 'IN2+', name: 'IN2+', direction: 'input' },
      { id: 'IN2-', name: 'IN2-', direction: 'input' },
      { id: 'OUT2', name: 'OUT2', direction: 'output' },
      { id: 'VCC', name: 'VCC' },
    ],
    defaultParams: { gain: 100000, icPartNumber: 'LM358' },
  },
  {
    id: 'tl072',
    displayName: 'TL072 JFET Op-Amp',
    category: 'standard_ics',
    description: 'Low-noise dual JFET-input op-amp.',
    renderType: 'ic_box',
    physical: { package: 'DIP-8', partNumber: 'TL072' },
    ports: [
      { id: 'OUT1', name: 'OUT1', direction: 'output' },
      { id: 'IN1-', name: 'IN1-', direction: 'input' },
      { id: 'IN1+', name: 'IN1+', direction: 'input' },
      { id: 'VEE', name: 'VEE' },
      { id: 'IN2+', name: 'IN2+', direction: 'input' },
      { id: 'IN2-', name: 'IN2-', direction: 'input' },
      { id: 'OUT2', name: 'OUT2', direction: 'output' },
      { id: 'VCC', name: 'VCC' },
    ],
    defaultParams: { gain: 200000, icPartNumber: 'TL072' },
  },
  {
    id: '74hc08',
    displayName: '74HC08 Quad AND',
    category: 'standard_ics',
    description: 'Quad 2-input AND gate IC (DIP-14).',
    renderType: 'ic_box',
    physical: { package: 'DIP-14', partNumber: '74HC08' },
    ports: [
      { id: '1A', name: '1A', direction: 'input' },
      { id: '1B', name: '1B', direction: 'input' },
      { id: '1Y', name: '1Y', direction: 'output' },
      { id: 'GND', name: 'GND' },
      { id: 'VCC', name: 'VCC' },
    ],
    defaultParams: { icPartNumber: '74HC08' },
  },
  {
    id: '74hc00',
    displayName: '74HC00 Quad NAND',
    category: 'standard_ics',
    description: 'Quad 2-input NAND gate IC (DIP-14).',
    renderType: 'ic_box',
    physical: { package: 'DIP-14', partNumber: '74HC00' },
    ports: [
      { id: '1A', name: '1A', direction: 'input' },
      { id: '1B', name: '1B', direction: 'input' },
      { id: '1Y', name: '1Y', direction: 'output' },
      { id: 'GND', name: 'GND' },
      { id: 'VCC', name: 'VCC' },
    ],
    defaultParams: { icPartNumber: '74HC00' },
  },
];

export function mapCatalogExtraToLabDut(item: CatalogIcExtraMeta): LabDut {
  const id = String(item.id || '').trim();
  const partNumber = item.partNumber || item.icPartNumber || item.physical?.partNumber;
  const isThreeTerminalRegulator = /(?:lm)?(?:7805|317)\b/i.test(`${id} ${partNumber || ''}`);
  return {
    id,
    displayName: item.displayName || id,
    category: item.catalogCategory || 'other',
    description: item.description,
    renderType: item.schematic?.shape,
    schematic: item.schematic as unknown as Record<string, unknown>,
    physical: {
      ...(item.physical as unknown as Record<string, unknown>),
      ...(partNumber ? { partNumber } : {}),
    },
    limits: item.limits as unknown as Record<string, unknown>,
    ports: (item.ports || []).map((port) => {
      const name = String(port.name || port.id || '');
      const isGroundAlias = isThreeTerminalRegulator && /^(?:adj_)?gnd$/i.test(name);
      return {
        id: isGroundAlias ? 'GND' : String(port.id || name),
        name: isGroundAlias ? 'GND' : name,
        direction: port.direction,
      };
    }),
    defaultParams: {
      ...(item.params && typeof item.params === 'object' ? item.params : {}),
      ...(partNumber ? { icPartNumber: partNumber } : {}),
    },
    paramSchema: item.paramSchema && !Array.isArray(item.paramSchema)
      ? item.paramSchema as LabDut['paramSchema']
      : undefined,
  };
}

export function mapCustomIcToLabDut(ic: CustomIcDefinition): LabDut {
  return {
    id: ic.id,
    displayName: ic.displayName,
    category: 'custom_ics',
    description: ic.description,
    ports: (ic.ports || []).map((port) => ({
      id: port.id || port.name,
      name: port.name,
      direction: port.direction,
    })),
    defaultParams: {},
    isCustom: true,
    internal: ic.internal,
  };
}

// Session-scoped custom IC deduplication cache
const CUSTOM_CACHE_TTL_MS = 3 * 60 * 1000;
let cachedCustomItems: CustomIcDefinition[] | null = null;
let cachedCustomTimestamp = 0;
let activeCustomLoadPromise: Promise<PromiseSettledResult<{ items: CustomIcDefinition[] }>[]> | null = null;

async function loadCustomIcsShared(forceRefresh = false): Promise<PromiseSettledResult<{ items: CustomIcDefinition[] }>[]> {
  if (!forceRefresh && cachedCustomItems && Date.now() - cachedCustomTimestamp < CUSTOM_CACHE_TTL_MS) {
    return [{ status: 'fulfilled', value: { items: cachedCustomItems } }];
  }
  if (activeCustomLoadPromise) return activeCustomLoadPromise;
  activeCustomLoadPromise = Promise.allSettled([
    listCustomIcs('mine'),
    listCustomIcs('public'),
  ]).then((results) => {
    const items = results.flatMap((r) => (r.status === 'fulfilled' ? r.value.items : []));
    cachedCustomItems = items;
    cachedCustomTimestamp = Date.now();
    return results;
  }).finally(() => {
    activeCustomLoadPromise = null;
  });
  return activeCustomLoadPromise;
}

export interface LabCatalogLoadResult {
  duts: LabDut[];
  source: 'memory' | 'indexeddb' | 'network' | 'fallback';
  rateLimited: boolean;
  warning: string;
}

/**
 * Loads `/lab` DUTs by reusing the shared in-memory / IndexedDB catalog cache,
 * deduplicating concurrent `/api/catalog` calls, and falling back to built-in
 * definitions if HTTP 429 occurs with an empty cache.
 */
export async function loadLabDutsShared(options: { forceRefresh?: boolean } = {}): Promise<LabCatalogLoadResult> {
  const [catalogResult, customResults] = await Promise.all([
    fetchCatalogExtrasShared({ forceRefresh: options.forceRefresh }),
    loadCustomIcsShared(options.forceRefresh),
  ]);

  let standard: LabDut[];
  let source: LabCatalogLoadResult['source'] = 'network';
  let warning = '';

  if (catalogResult.items.length > 0) {
    standard = catalogResult.items
      .filter((item) => Boolean(item.id))
      .map(mapCatalogExtraToLabDut);
    source = catalogResult.source === 'memory'
      ? 'memory'
      : catalogResult.source === 'indexeddb'
        ? 'indexeddb'
        : 'network';
    if (catalogResult.rateLimited) {
      warning = 'Catalog rate-limited (HTTP 429) — showing cached components.';
    } else if (catalogResult.error) {
      warning = `Catalog refresh skipped: ${catalogResult.error}`;
    }
  } else {
    standard = FALLBACK_STANDARD_DUTS;
    source = 'fallback';
    warning = catalogResult.rateLimited
      ? 'Catalog rate-limited (HTTP 429) — showing built-in fallback library.'
      : catalogResult.error
        ? `Catalog unreachable — showing built-in fallback library.`
        : '';
  }

  const standardIds = new Set(standard.map((dut) => dut.id));
  const customByIdentity = new Map<string, CustomIcDefinition>();
  const loadedCustom = customResults.flatMap((res) => (res.status === 'fulfilled' ? res.value.items : []));
  for (const ic of loadedCustom) {
    if (standardIds.has(ic.id)) continue;
    const identity = `${ic.displayName.trim().toLowerCase()}|${ic.ports.map((p) => `${p.name.trim().toLowerCase()}:${p.direction}`).sort().join(',')}|${JSON.stringify(ic.internal || {})}`;
    if (!customByIdentity.has(identity)) customByIdentity.set(identity, ic);
  }
  const custom = filterDuplicateCustomLabDuts([...customByIdentity.values()].map(mapCustomIcToLabDut), standard);

  return {
    duts: [WIRE_DUT, ...standard, ...custom],
    source,
    rateLimited: catalogResult.rateLimited,
    warning,
  };
}

export function resetLabCatalogCacheForTests(): void {
  cachedCustomItems = null;
  cachedCustomTimestamp = 0;
  activeCustomLoadPromise = null;
}
