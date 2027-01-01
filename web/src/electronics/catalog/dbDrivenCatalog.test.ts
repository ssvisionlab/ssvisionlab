import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ComponentRegistry } from '../component/ComponentRegistry';
import { loadCatalogWithCache, resetCatalogStateForTests } from '../../storage/catalogClient';
import { buildPaletteSectionsFromComponents } from '../../ui/components/library/useComponentLibrary';
import { derivePropertySchemasFromDefinition, getComponentPropertySchemas } from '../../core/properties/ComponentPropertyMetadata';
import { buildDynamicSchematic } from './catalogMetadata';

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('DB-driven catalog hydrates renamed primitives, custom categories, single gates, and official ICs', async () => {
  const registry = new ComponentRegistry();
  await resetCatalogStateForTests(registry);

  const fetcher: typeof fetch = async () =>
    makeJsonResponse({
      catalogVersion: 'v-db-test',
      primitives: [
        {
          id: 'resistor_carbon',
          displayName: 'Carbon Film Resistor',
          category: 'passive',
          sortOrder: 20,
          renderType: 'symbol',
          schematic: { shape: 'resistor', ports: [{ id: '1', name: '1', side: 'left', order: 0 }, { id: '2', name: '2', side: 'right', order: 1 }] },
          physical: { package: 'AXIAL-0.4', pinCount: 2 },
          defaultParams: { resistance: '4.7k', powerRatingW: 0.25 },
        },
        {
          id: 'custom_rf_coil',
          displayName: 'RF Balun Coil',
          category: 'rf_modules',
          sortOrder: 5,
          renderType: 'symbol',
          schematic: {
            shape: 'symbol',
            svgPath: 'M -40 0 L -15 0 A 8 8 0 0 1 0 0 A 8 8 0 0 1 15 0 L 40 0',
            ports: [{ id: 'A', name: 'A', side: 'left', order: 0 }, { id: 'B', name: 'B', side: 'right', order: 1 }],
          },
          defaultParams: { inductance: '470nH' },
        },
        {
          id: 'pmos_test',
          displayName: 'PMOS Switch',
          category: 'semiconductor',
          sortOrder: 1,
          renderType: 'symbol',
          schematic: {
            shape: 'mosfet_p',
            ports: [
              { id: 'G', name: 'G', side: 'left', order: 0 },
              { id: 'S', name: 'S', side: 'top', order: 0 },
              { id: 'D', name: 'D', side: 'bottom', order: 0 },
            ],
          },
          defaultParams: { vth: -1.8, rdsOn: 0.4 },
        },
        {
          id: 'nmos_test',
          displayName: 'NMOS Switch',
          category: 'semiconductor',
          sortOrder: 2,
          renderType: 'symbol',
          schematic: {
            shape: 'mosfet_n',
            ports: [
              { id: 'G', name: 'G', side: 'left', order: 0 },
              { id: 'D', name: 'D', side: 'top', order: 0 },
              { id: 'S', name: 'S', side: 'bottom', order: 0 },
            ],
          },
          defaultParams: { vth: 1.8, rdsOn: 0.2 },
        },
      ],
      officialICs: [
        {
          id: 'tristate_buffer',
          displayName: 'Tri-State Buffer',
          category: 'digital',
          sortOrder: 1,
          schematic: {
            shape: 'gate',
            gateType: 'tristate_buffer',
            ports: [
              { id: 'A', name: 'A', side: 'left', order: 0, role: 'input' },
              { id: 'EN', name: 'EN', side: 'bottom', order: 0, role: 'input' },
              { id: 'Y', name: 'Y', side: 'right', order: 0, role: 'output' },
            ],
          },
        },
        {
          id: 'acme_synth_ic',
          displayName: 'ACME Synth IC',
          category: 'analog',
          sortOrder: 10,
          schematic: {
            shape: 'ic_box',
            ports: [
              { id: 'IN', name: 'IN', side: 'left', order: 0, role: 'input' },
              { id: 'OUT', name: 'OUT', side: 'right', order: 0, role: 'output' },
            ],
          },
          physical: { package: 'DIP-8', partNumber: 'ACME-8' },
          paramSchema: [
            { key: 'gainDb', label: 'Gain (dB)', type: 'number', default: 12, min: 0, max: 40, step: 1, unit: 'dB' },
            { key: 'mode', label: 'Mode', type: 'enum', default: 'low_noise', options: ['low_noise', 'high_speed'] },
          ],
          defaultParams: { gainDb: 12, mode: 'low_noise' },
        },
      ],
    });

  const state = await loadCatalogWithCache(registry, { fetcher, apiBaseUrl: 'https://api.example.test' });
  assert.equal(state.status, 'ready');
  assert.equal(state.count, 6);

  // Verify grouping strictly from DB metadata
  const { categories, groupedComponents } = buildPaletteSectionsFromComponents(registry.getAllComponents());
  const catIds = categories.map((c) => c.id);
  assert.ok(catIds.includes('passives'));
  assert.ok(catIds.includes('semiconductors'));
  assert.ok(catIds.includes('rf_modules'));
  assert.ok(catIds.includes('logic'));
  assert.ok(catIds.includes('ics'));

  assert.deepEqual(groupedComponents.passives.map((c) => c.displayName), ['Carbon Film Resistor']);
  assert.deepEqual(groupedComponents.rf_modules.map((c) => c.displayName), ['RF Balun Coil']);
  assert.deepEqual(groupedComponents.logic.map((c) => c.id), ['tristate_buffer']);
  assert.deepEqual(groupedComponents.ics.map((c) => c.id), ['acme_synth_ic']);
  assert.deepEqual(groupedComponents.semiconductors.map((c) => c.id), ['pmos_test', 'nmos_test']);

  // Verify PMOS S-on-top / D-on-bottom and NMOS D-on-top / S-on-bottom
  const pmosDef = registry.getComponent('pmos_test') as any;
  assert.equal(pmosDef.pins.find((p: any) => p.id === 'S')?.position.y, -20);
  assert.equal(pmosDef.pins.find((p: any) => p.id === 'D')?.position.y, 20);

  const nmosDef = registry.getComponent('nmos_test') as any;
  assert.equal(nmosDef.pins.find((p: any) => p.id === 'D')?.position.y, -20);
  assert.equal(nmosDef.pins.find((p: any) => p.id === 'S')?.position.y, 20);

  // Verify custom svgPath rendering & XSS sanitization
  const rfDef = registry.getComponent('custom_rf_coil') as any;
  assert.ok(rfDef.componentSvg.includes('A 8 8 0 0 1 0 0'));

  const sanitized = buildDynamicSchematic(
    {
      shape: 'symbol',
      svgPath: '<svg viewBox="-20 -20 40 40"><script>alert(1)</script><circle cx="0" cy="0" r="10" onload="alert(2)"/></svg>',
      ports: [{ id: '1', name: '1', side: 'left', order: 0 }],
    },
    'Safe Coil',
    'safe_coil'
  );
  assert.ok(!sanitized.componentSvg.toLowerCase().includes('<script'));
  assert.ok(!sanitized.componentSvg.toLowerCase().includes('onload='));
  assert.ok(sanitized.componentSvg.includes('<circle'));

  // Verify DB paramSchema and defaultParams drive Inspector schemas
  const acmeDef = registry.getComponent('acme_synth_ic') as any;
  const acmeSchemas = getComponentPropertySchemas(acmeDef.id, acmeDef);
  assert.equal(acmeSchemas.length, 2);
  assert.equal(acmeSchemas[0].displayName, 'Gain (dB)');
  assert.equal(acmeSchemas[0].unit, 'dB');
  assert.equal(acmeSchemas[1].type, 'enum');

  const resDef = registry.getComponent('resistor_carbon') as any;
  const resSchemas = derivePropertySchemasFromDefinition(resDef);
  assert.deepEqual(resSchemas.map((s) => s.key), ['resistance', 'powerRatingW']);
  assert.equal(resSchemas[0].unit, 'Ω');
  assert.equal(resSchemas[1].unit, 'W');

  await resetCatalogStateForTests(registry);
});

test('offline empty-cache catalog stays empty with zero hardcoded fallback components', async () => {
  const registry = new ComponentRegistry();
  await resetCatalogStateForTests(registry);

  const fetcher: typeof fetch = async () => {
    throw new Error('Network unreachable');
  };
  const state = await loadCatalogWithCache(registry, { fetcher, apiBaseUrl: 'https://api.example.test' });
  assert.equal(state.status, 'offline');
  assert.equal(state.count, 0);
  assert.equal(state.offline, true);
  assert.equal(registry.getAllComponents().length, 0);
});

test('ICs palette strictly excludes MODULE packages, internal_block items, missing partNumber, and custom ICs', async () => {
  const registry = new ComponentRegistry();
  await resetCatalogStateForTests(registry);

  const fetcher: typeof fetch = async () =>
    makeJsonResponse({
      catalogVersion: 'v-strict-ic-filter',
      officialICs: [
        {
          id: 'sn74hc08',
          displayName: 'Quad 2-Input AND',
          category: 'logic_ic',
          physical: { package: 'DIP-14', partNumber: 'SN74HC08' },
          schematic: { shape: 'ic_box', ports: [{ id: '1A', name: '1A', side: 'left', order: 0 }] },
        },
        {
          id: 'module_block',
          displayName: 'Half Adder Module',
          category: 'digital',
          physical: { package: 'MODULE', partNumber: 'MOD-HA' },
          schematic: { shape: 'ic_box', ports: [{ id: 'A', name: 'A', side: 'left', order: 0 }] },
        },
        {
          id: 'internal_helper',
          displayName: 'Internal Mux Block',
          category: 'internal_block',
          physical: { package: 'DIP-8', partNumber: 'INT-8' },
          schematic: { shape: 'ic_box', ports: [{ id: 'A', name: 'A', side: 'left', order: 0 }] },
        },
        {
          id: 'no_part_number_ic',
          displayName: 'Unnamed DIP-8',
          category: 'analog',
          physical: { package: 'DIP-8' },
          schematic: { shape: 'ic_box', ports: [{ id: 'IN', name: 'IN', side: 'left', order: 0 }] },
        },
        {
          id: 'no_package_ic',
          displayName: 'No Package Chip',
          category: 'digital',
          partNumber: 'XX9999',
          schematic: { shape: 'ic_box', ports: [{ id: 'IN', name: 'IN', side: 'left', order: 0 }] },
        },
      ],
    });

  await loadCatalogWithCache(registry, { fetcher, apiBaseUrl: 'https://api.example.test' });
  // Register a user-created custom IC that should stay in MY ICS only
  registry.registerCategory({ id: 'custom_ics', displayName: 'Custom ICs' });
  registry.registerComponent({
    id: 'user_custom_ic_1',
    displayName: 'My Custom Latch',
    categoryId: 'custom_ics',
    description: '',
    svgPath: '',
    icon: 'Cpu',
    simulationClass: class {},
    tags: ['custom'],
    metadata: { isCustomIc: true, physical: { package: 'DIP-8', partNumber: 'CUST-1' } },
    pins: [],
  } as any);

  const { groupedComponents } = buildPaletteSectionsFromComponents(registry.getAllComponents());
  assert.deepEqual(groupedComponents.ics.map((c) => c.id), ['sn74hc08']);
  assert.equal(groupedComponents.internal_block, undefined);

  await resetCatalogStateForTests(registry);
});

test('blue part-number badge appears ONLY on official standard ICs with exact DB partNumber', async () => {
  const { resolveCardPartBadge } = await import('../../ui/components/library/ComponentCard');
  const registry = new ComponentRegistry();
  await resetCatalogStateForTests(registry);

  const fetcher: typeof fetch = async () =>
    makeJsonResponse({
      catalogVersion: 'v-badges',
      officialICs: [
        { id: 'lm358', displayName: 'LM358 Dual Op-Amp', category: 'analog', partNumber: 'LM358', physical: { package: 'DIP-8' }, schematic: { shape: 'ic_box', ports: [] } },
        { id: 'lm393', displayName: 'LM393 Dual Comparator', category: 'analog', partNumber: 'LM393', physical: { package: 'DIP-8' }, schematic: { shape: 'ic_box', ports: [] } },
        { id: 'lm741_opamp', displayName: 'LM741 Op-Amp', category: 'analog', partNumber: 'LM741', physical: { package: 'DIP-8' }, schematic: { shape: 'opamp_triangle', ports: [] } },
        { id: 'tl072', displayName: 'TL072 Dual Op-Amp', category: 'analog', partNumber: 'TL072', physical: { package: 'DIP-8' }, schematic: { shape: 'ic_box', ports: [] } },
        { id: 'ne555', displayName: 'NE555 Timer', category: 'analog', partNumber: 'NE555', physical: { package: 'DIP-8' }, schematic: { shape: 'ic_box', ports: [] } },
        { id: 'sn74hc08', displayName: 'Quad AND', category: 'logic_ic', partNumber: 'SN74HC08', physical: { package: 'DIP-14' }, schematic: { shape: 'ic_box', ports: [] } },
        { id: 'lm7805', displayName: '5V Regulator', category: 'power', partNumber: 'LM7805', physical: { package: 'TO-220' }, schematic: { shape: 'ic_box', ports: [] } },
        { id: 'seven_segment_cc', displayName: '7-Segment CC', category: 'display', partNumber: '5161AS', physical: { package: 'DIP-10-7SEG' }, schematic: { shape: 'seven_segment', ports: [] } },
        { id: 'mod_ic', displayName: 'Module Block', category: 'digital', partNumber: 'MOD-1', physical: { package: 'MODULE' }, schematic: { shape: 'ic_box', ports: [] } },
        { id: 'blank_pn', displayName: 'No Part Number Op-Amp', category: 'analog', partNumber: '   ', physical: { package: 'DIP-8' }, schematic: { shape: 'ic_box', ports: [] } },
        { id: 'non_official_flag', displayName: 'Flagged Non-Official', category: 'analog', isOfficial: false, partNumber: 'FAKE1', physical: { package: 'DIP-8' }, schematic: { shape: 'ic_box', ports: [] } },
      ],
    });

  await loadCatalogWithCache(registry, { fetcher, apiBaseUrl: 'https://api.example.test' });

  // Exact official DB part numbers
  const expectedOfficial: Record<string, string> = {
    lm358: 'LM358',
    lm393: 'LM393',
    lm741_opamp: 'LM741',
    tl072: 'TL072',
    ne555: 'NE555',
    sn74hc08: 'SN74HC08',
    lm7805: 'LM7805',
    seven_segment_cc: '5161AS',
  };
  for (const [id, pn] of Object.entries(expectedOfficial)) {
    const def = registry.getComponent(id);
    assert.ok(def, `missing ${id}`);
    assert.deepEqual(resolveCardPartBadge(def), { kind: 'official', label: pn });
  }

  // MODULE, empty partNumber, and explicit isOfficial: false never get a blue badge
  assert.equal(resolveCardPartBadge(registry.getComponent('mod_ic')!), null);
  assert.equal(resolveCardPartBadge(registry.getComponent('blank_pn')!), null);
  assert.equal(resolveCardPartBadge(registry.getComponent('non_official_flag')!), null);

  // Local custom IC with typed partNumber gets LOCAL (never official blue)
  const localCustom: any = {
    id: 'my_opamp',
    displayName: 'My Dual Op-Amp',
    categoryId: 'custom_ics',
    metadata: {
      isCustomIc: true,
      customIcVisibility: 'private',
      icPartNumber: 'LM358',
      physical: { package: 'DIP-8', partNumber: 'LM358' },
    },
    pins: [],
    tags: [],
  };
  assert.deepEqual(resolveCardPartBadge(localCustom), { kind: 'local', label: 'LOCAL' });

  // User-published community IC with typed partNumber gets non-blue community badge
  const communityCustom: any = {
    id: 'user_opamp',
    displayName: 'Alice Op-Amp',
    categoryId: 'custom_ics',
    metadata: {
      isCustomIc: true,
      customIcAuthorId: 'user-alice-123',
      customIcAuthor: 'alice',
      customIcVisibility: 'public_open',
      icPartNumber: 'LM741',
      physical: { package: 'DIP-8', partNumber: 'LM741' },
    },
    pins: [],
    tags: [],
  };
  assert.deepEqual(resolveCardPartBadge(communityCustom), { kind: 'community', label: '@alice' });

  await resetCatalogStateForTests(registry);
});
