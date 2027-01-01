import test from 'node:test';
import assert from 'node:assert/strict';
import { ComponentRegistry } from '../electronics/component/ComponentRegistry';
import { AssetLoader } from '../core/services/AssetLoader';
import { PinManager } from '../electronics/component/PinManager';
import { ComponentManager } from '../electronics/component/ComponentManager';
import { ComponentRenderer } from '../core/services/render/ComponentRenderer';
import { Workspace } from '../editor/workspace/Workspace';
import { ProjectSerializer } from '../editor/workspace/ProjectSerializer';
import { getSyncMeta, listCatalogShells } from './localVault';
import {
  getCatalogState,
  loadCatalogWithCache,
  resetCatalogStateForTests,
  retryLoadCatalog,
} from './catalogClient';

const SAMPLE_CATALOG_RESPONSE = [
  {
    id: 'ic_74hc74_dff',
    displayName: 'Dual D Flip-Flop',
    category: 'Sequential',
    renderType: 'ic_box',
    version: 3,
    icPartNumber: '74HC74',
    description: 'Positive-edge-triggered D flip-flop with preset/clear',
    params: { propagationDelayNs: 14, icPartNumber: '74HC74' },
    ports: [
      { id: 'D', name: 'D', side: 'left', direction: 'IN', type: 'input', order: 0 },
      { id: 'CLK', name: 'CLK', side: 'left', direction: 'IN', type: 'input', order: 1 },
      { id: 'Q', name: 'Q', side: 'right', direction: 'OUT', type: 'output', order: 0 },
      { id: '~Q', name: '~Q', side: 'right', direction: 'OUT', type: 'output', order: 1 },
    ],
  },
  {
    id: 'ic_lm358_opamp',
    displayName: 'Dual Op-Amp',
    category: 'Analog ICs',
    renderType: 'ic_box',
    version: 1,
    params: { gainBandwidthMHz: 1.0 },
    ports: [
      { id: 'IN+', name: 'IN+', side: 'left', direction: 'IN', type: 'input', order: 0 },
      { id: 'IN-', name: 'IN-', side: 'left', direction: 'IN', type: 'input', order: 1 },
      { id: 'OUT', name: 'OUT', side: 'right', direction: 'OUT', type: 'output', order: 0 },
    ],
  },
];

function makeMockResponse(body: any, init: { status?: number; etag?: string | null } = {}): Response {
  const status = init.status ?? 200;
  const headers = new Headers();
  if (init.etag) {
    headers.set('etag', init.etag);
  }
  if (status === 304) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...Object.fromEntries(headers.entries()),
      'content-type': 'application/json',
    },
  });
}

test('catalogClient fetches /api/catalog, stores strictly shell metadata + ETag, and handles 304', async () => {
  const registry = new ComponentRegistry();
  await resetCatalogStateForTests(registry);

  const seenHeaders: Array<Record<string, string>> = [];
  const fetcher: typeof fetch = async (_input, init) => {
    const hdrs = new Headers(init?.headers);
    seenHeaders.push(Object.fromEntries(hdrs.entries()));
    if (seenHeaders.length === 1) {
      return makeMockResponse({ items: SAMPLE_CATALOG_RESPONSE }, { status: 200, etag: '"cat-v1"' });
    }
    return makeMockResponse(null, { status: 304, etag: '"cat-v1"' });
  };

  const state1 = await loadCatalogWithCache(registry, { fetcher, apiBaseUrl: 'https://api.example.test' });
  assert.equal(state1.status, 'ready');
  assert.equal(state1.count, 2);
  assert.equal(state1.fromCache, false);
  assert.equal(state1.offline, false);
  assert.equal(state1.etag, '"cat-v1"');

  // Verify registry received dynamic ic_box definitions
  const dffDef = registry.getComponent('ic_74hc74_dff') as any;
  assert.ok(dffDef);
  assert.equal(dffDef.metadata.renderType, 'ic_box');
  assert.equal(dffDef.pins.length, 4);
  assert.ok(dffDef.componentSvg.includes('<svg'));

  // Verify IndexedDB cache stores ONLY lightweight shell fields
  const cachedShells = await listCatalogShells();
  assert.equal(cachedShells.length, 2);
  assert.deepEqual(Object.keys(cachedShells[0]).sort(), ['category', 'displayName', 'id', 'ports', 'renderType']);
  assert.equal((cachedShells[0] as any).version, undefined);
  assert.equal((cachedShells[0] as any).params, undefined);
  assert.equal((cachedShells[0] as any).description, undefined);
  assert.equal(await getSyncMeta('catalog_etag'), '"cat-v1"');

  // Second boot sends If-None-Match and accepts 304 Not Modified
  const registry2 = new ComponentRegistry();
  const state2 = await loadCatalogWithCache(registry2, { fetcher, apiBaseUrl: 'https://api.example.test' });
  assert.equal(seenHeaders[1]['if-none-match'], '"cat-v1"');
  assert.equal(state2.status, 'ready');
  assert.equal(state2.fromCache, true);
  assert.equal(state2.count, 2);
  assert.ok(registry2.getComponent('ic_74hc74_dff'));
  assert.ok(registry2.getComponent('ic_lm358_opamp'));

  await resetCatalogStateForTests(registry);
});

test('catalogClient enters offline state with zero fallback ICs on empty cache and recovers on retry', async () => {
  const registry = new ComponentRegistry();
  await resetCatalogStateForTests(registry);

  let shouldFail = true;
  const fetcher: typeof fetch = async () => {
    if (shouldFail) {
      throw new Error('Network unreachable');
    }
    return makeMockResponse(SAMPLE_CATALOG_RESPONSE, { status: 200, etag: '"cat-v2"' });
  };

  const offlineState = await loadCatalogWithCache(registry, { fetcher, apiBaseUrl: '' });
  assert.equal(offlineState.status, 'offline');
  assert.equal(offlineState.offline, true);
  assert.equal(offlineState.count, 0);
  assert.equal(registry.getAllComponents().length, 0);
  assert.equal(getCatalogState().status, 'offline');

  shouldFail = false;
  const recovered = await retryLoadCatalog(registry, { fetcher, apiBaseUrl: '' });
  assert.equal(recovered.status, 'ready');
  assert.equal(recovered.offline, false);
  assert.equal(recovered.count, 2);
  assert.ok(registry.getComponent('ic_74hc74_dff'));

  await resetCatalogStateForTests(registry);
});

test('catalogClient serves cached shells offline when backend is unreachable on subsequent boot', async () => {
  const registry = new ComponentRegistry();
  await resetCatalogStateForTests(registry);

  await loadCatalogWithCache(registry, {
    fetcher: async () => makeMockResponse(SAMPLE_CATALOG_RESPONSE, { status: 200, etag: '"cat-v3"' }),
    apiBaseUrl: '',
  });

  const registryOffline = new ComponentRegistry();
  const stateOffline = await loadCatalogWithCache(registryOffline, {
    fetcher: async () => makeMockResponse({ error: 'down' }, { status: 503 }),
    apiBaseUrl: '',
  });

  assert.equal(stateOffline.status, 'ready');
  assert.equal(stateOffline.fromCache, true);
  assert.equal(stateOffline.offline, true);
  assert.equal(stateOffline.count, 2);
  assert.ok(registryOffline.getComponent('ic_74hc74_dff'));

  await resetCatalogStateForTests(registry);
});

test('ProjectSerializer stores catalog ICs strictly as compact type: "ic" JSON and restores offline', async () => {
  const registry = new ComponentRegistry();
  await resetCatalogStateForTests(registry);

  await loadCatalogWithCache(registry, {
    fetcher: async () => makeMockResponse(SAMPLE_CATALOG_RESPONSE, { status: 200 }),
    apiBaseUrl: '',
  });

  const compMgr = new ComponentManager(registry, new AssetLoader(), new PinManager());
  const ws = new Workspace(compMgr, new ComponentRenderer());

  await compMgr.createComponent(
    'U1',
    'ic_74hc74_dff',
    { position: { x: 200, y: 120 }, rotation: 0, scale: { x: 1, y: 1 } }
  );

  const json = ProjectSerializer.serialize(ws, 'Catalog IC Circuit');
  const parsed = JSON.parse(json);
  assert.equal(parsed.components.length, 1);

  const serializedIc = parsed.components[0];
  assert.deepEqual(Object.keys(serializedIc).sort(), [
    'displayName',
    'icId',
    'id',
    'params',
    'ports',
    'transform',
    'type',
    'version',
  ]);
  assert.equal(serializedIc.type, 'ic');
  assert.equal(serializedIc.icId, 'ic_74hc74_dff');
  assert.equal(serializedIc.version, 3);
  assert.equal(serializedIc.displayName, 'Dual D Flip-Flop');
  assert.equal(serializedIc.ports.length, 4);
  assert.equal(serializedIc.params.propagationDelayNs, 14);
  assert.equal(serializedIc.definitionId, undefined);
  assert.equal(serializedIc.pins, undefined);
  assert.equal(serializedIc.metadata, undefined);

  // Restore into a fresh empty registry (simulating offline load from circuit JSON alone)
  const freshRegistry = new ComponentRegistry();
  const freshMgr = new ComponentManager(freshRegistry, new AssetLoader(), new PinManager());
  const freshWs = new Workspace(freshMgr, new ComponentRenderer());

  await ProjectSerializer.deserialize(freshWs, json);
  const restored = freshMgr.getComponent('U1');
  assert.ok(restored);
  assert.equal(restored!.definitionId, 'ic_74hc74_dff');
  assert.equal(restored!.pins.length, 4);
  assert.equal(restored!.properties.propagationDelayNs, 14);
  assert.equal((restored!.metadata as any).renderType, 'ic_box');

  await resetCatalogStateForTests(registry);
});

test('catalogClient parses officialICs envelope, attaches Bearer token, and retries 401 with refreshed token', async () => {
  const registry = new ComponentRegistry();
  await resetCatalogStateForTests(registry);

  const seenAuths: string[] = [];
  let tokenCount = 0;
  const fetcher: typeof fetch = async (_input, init) => {
    const hdrs = new Headers(init?.headers);
    const authHeader = hdrs.get('authorization') || '';
    seenAuths.push(authHeader);
    if (seenAuths.length === 1) {
      return makeMockResponse({ error: 'Firebase authentication required' }, { status: 401 });
    }
    return makeMockResponse(
      {
        catalogVersion: 'v-official',
        primitives: [{ id: 'resistor', displayName: 'Resistor', category: 'passive', renderType: 'symbol', ports: [] }],
        officialICs: [
          {
            id: 'd_latch',
            dbId: 'db-uuid-d-latch',
            displayName: 'D Latch',
            category: 'sequential',
            renderType: 'ic_box',
            defaultParams: { propagationDelayNs: 10 },
            inspectable: true,
            visibility: 'public_open',
            verified: true,
            ports: [
              { name: 'D', direction: 'in', side: 'left', order: 0 },
              { name: 'EN', direction: 'in', side: 'left', order: 1, clock: true },
              { name: 'Q', direction: 'out', side: 'right', order: 0 },
              { name: 'Q_bar', direction: 'out', side: 'right', order: 1, inverted: true },
            ],
          },
          {
            id: 'half_adder',
            dbId: 'db-uuid-half-adder',
            displayName: 'Half Adder',
            category: 'digital',
            renderType: 'ic_box',
            defaultParams: {},
            inspectable: true,
            visibility: 'public_open',
            verified: true,
            ports: [
              { name: 'A', direction: 'in', side: 'left', order: 0 },
              { name: 'B', direction: 'in', side: 'left', order: 1 },
              { name: 'S', direction: 'out', side: 'right', order: 0 },
              { name: 'C', direction: 'out', side: 'right', order: 1 },
            ],
          },
        ],
      },
      { status: 200, etag: '"v-official"' }
    );
  };

  const state = await loadCatalogWithCache(registry, {
    fetcher,
    apiBaseUrl: 'https://api.example.test',
    getAuthToken: async () => `tok-${++tokenCount}`,
  });

  assert.deepEqual(seenAuths, ['Bearer tok-1', 'Bearer tok-2']);
  assert.equal(state.status, 'ready');
  assert.equal(state.count, 3);

  const resistor = registry.getComponent('resistor') as any;
  assert.ok(resistor);
  assert.equal(resistor.metadata.catalogSource, 'primitive');
  assert.equal(resistor.metadata.catalogIc, false);

  const dLatch = registry.getComponent('d_latch') as any;
  assert.ok(dLatch);
  assert.equal(dLatch.metadata.dbId, 'db-uuid-d-latch');
  assert.equal(dLatch.metadata.customIcId, 'db-uuid-d-latch');
  assert.equal(dLatch.metadata.inspectable, true);
  assert.equal(dLatch.metadata.visibility, 'public_open');
  assert.equal(dLatch.metadata.defaultParams.propagationDelayNs, 10);

  const halfAdder = registry.getComponent('half_adder') as any;
  assert.ok(halfAdder);
  assert.equal(halfAdder.categoryId, 'digital');
  assert.equal(registry.getCategory('digital')?.displayName, 'Digital ICs');

  const compMgr = new ComponentManager(registry, new AssetLoader(), new PinManager());
  const placed = await compMgr.createComponent('U_DL', 'd_latch', {
    position: { x: 100, y: 100 },
    rotation: 0,
    scale: { x: 1, y: 1 },
  });
  assert.equal(placed.properties.propagationDelayNs, 10);
  assert.equal(placed.properties.dbId, undefined);
  assert.equal(placed.properties.inspectable, undefined);
  assert.equal(placed.properties.verified, undefined);
  assert.equal(placed.properties.visibility, undefined);
  assert.equal(placed.properties.customIcId, undefined);
  assert.equal(placed.properties.customIcVisibility, undefined);

  await resetCatalogStateForTests(registry);
});
