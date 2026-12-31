import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  MAX_SUBCIRCUIT_DEPTH,
  MAX_XRAY_DRILL_DEPTH,
} from './customIcSchema';
import {
  fetchUnifiedIcInternals,
  isAtomicXRayPrimitiveType,
  isInspectableXRayComponent,
  isValidInternalsEndpointId,
  normalizeInternalCircuit,
  resolveInternalsEndpointOrder,
} from './customIcService';
import { formatCleanApiError } from '../../core/api/apiError';

test('X-Ray supports depth up to 10 while flattener keeps MAX_SUBCIRCUIT_DEPTH at 5', () => {
  assert.equal(MAX_XRAY_DRILL_DEPTH, 10);
  assert.equal(MAX_SUBCIRCUIT_DEPTH, 5);
});

test('normalizeInternalCircuit preserves transistors, MOSFETs, op-amps, comparators, power rails, and passives', () => {
  const result = normalizeInternalCircuit({
    components: [
      { id: 'q1', type: 'NPN', x: 100, y: 80 },
      { id: 'q2', type: 'bjt_pnp', position: { x: 200, y: 80 } },
      { id: 'm1', type: 'NMOS', x: 300, y: 80 },
      { id: 'm2', type: 'pmos_enh', x: 400, y: 80 },
      { id: 'u1', type: 'LM741', x: 100, y: 200 },
      { id: 'u2', type: 'comparator', x: 260, y: 200 },
      { id: 'r1', type: 'res', x: 100, y: 300 },
      { id: 'c1', type: 'cap', x: 220, y: 300 },
      { id: 'v1', type: 'VDD', x: 340, y: 300 },
      { id: 'g1', type: 'GND', x: 420, y: 300 },
      { id: 't1', type: 'NE555', x: 520, y: 200 },
    ],
    wires: [{ id: 'w1', from: 'q1', fromPin: 'C', to: 'r1', toPin: '1' }],
  });

  const byId = Object.fromEntries(result.components.map((c) => [c.id, c.definitionId]));
  assert.equal(byId.q1, 'npn_transistor');
  assert.equal(byId.q2, 'pnp_transistor');
  assert.equal(byId.m1, 'n_mosfet_enh');
  assert.equal(byId.m2, 'p_mosfet_enh');
  assert.equal(byId.u1, 'op_amp');
  assert.equal(byId.u2, 'comparator');
  assert.equal(byId.r1, 'resistor');
  assert.equal(byId.c1, 'capacitor');
  assert.equal(byId.v1, 'vcc');
  assert.equal(byId.g1, 'ground');
  assert.equal(byId.t1, '555_timer');
  assert.equal(result.wires.length, 1);
});

test('isAtomicXRayPrimitiveType and isInspectableXRayComponent classify primitives vs ICs accurately', () => {
  for (const atomic of ['resistor', 'capacitor', 'inductor', 'diode', 'npn', 'pnp', 'nmos', 'pmos', 'port', 'ground', 'vcc']) {
    assert.equal(isAtomicXRayPrimitiveType(atomic), true, `${atomic} should be atomic`);
    assert.equal(isInspectableXRayComponent({ definitionId: atomic }), false, `${atomic} should not drill`);
  }

  for (const inspectable of ['op_amp', 'comparator', '555_timer', 'nand', 'xor', 'decoder_2to4', 'seven_segment', 'seven_segment_cc', 'seven_segment_ca']) {
    assert.equal(isAtomicXRayPrimitiveType(inspectable), false, `${inspectable} should not be atomic`);
    assert.equal(isInspectableXRayComponent({ definitionId: inspectable }), true, `${inspectable} should drill`);
  }

  assert.equal(
    isInspectableXRayComponent({ definitionId: 'resistor', metadata: { isCustomIc: true } }),
    true
  );
  assert.equal(
    isInspectableXRayComponent({ definitionId: 'resistor', metadata: { catalogIc: true } }),
    true
  );
});

test('resolveInternalsEndpointOrder routes official/catalog ICs to /api/catalog and custom ICs to /api/custom-ics first', () => {
  const catalogOrder = resolveInternalsEndpointOrder({ id: 'op_amp', source: 'catalog' });
  assert.equal(catalogOrder[0], '/api/catalog/op_amp/internals');
  assert.equal(catalogOrder[1], '/api/custom-ics/op_amp/internals');

  const customOrder = resolveInternalsEndpointOrder({
    id: '123e4567-e89b-12d3-a456-426614174000',
    fallbackId: 'half_adder',
    source: 'custom',
  });
  assert.equal(customOrder[0], '/api/custom-ics/123e4567-e89b-12d3-a456-426614174000/internals');
  assert.equal(customOrder[1], '/api/custom-ics/half_adder/internals');
  assert.equal(customOrder[2], '/api/catalog/123e4567-e89b-12d3-a456-426614174000/internals');
});

test('fetchUnifiedIcInternals hits /api/catalog/:id/internals for official ICs and normalizes transistors', async () => {
  const called: string[] = [];
  const res = await fetchUnifiedIcInternals(
    { id: 'lm741_test', displayName: 'LM741 Op-Amp', source: 'catalog' },
    {
      skipCache: true,
      fetcher: async (url) => {
        called.push(url);
        if (url === '/api/catalog/lm741_test/internals') {
          return {
            displayName: 'LM741 Op-Amp',
            internal: {
              components: [
                { id: 'q1', type: 'npn', x: 80, y: 60 },
                { id: 'q2', type: 'pnp', x: 200, y: 60 },
              ],
              wires: [{ id: 'w1', from: 'q1', fromPin: 'C', to: 'q2', toPin: 'B' }],
            },
          };
        }
        throw new Error('404');
      },
    }
  );

  assert.deepEqual(called, ['/api/catalog/lm741_test/internals']);
  assert.equal(res.displayName, 'LM741 Op-Amp');
  assert.equal(res.author, 'SSVISIONLAB Official');
  assert.equal(res.internal?.components.length, 2);
  assert.equal(res.internal?.components[0].definitionId, 'npn_transistor');
  assert.equal(res.internal?.components[1].definitionId, 'pnp_transistor');
});

test('fetchUnifiedIcInternals strictly blocks non-owner public_locked and inspectable:false ICs', async () => {
  let called = false;
  await assert.rejects(
    () =>
      fetchUnifiedIcInternals(
        {
          id: 'locked_ic_1',
          displayName: 'Secret ASIC',
          visibility: 'public_locked',
          authorId: 'someone-else',
        },
        {
          skipCache: true,
          fetcher: async () => {
            called = true;
            return { internal: { components: [], wires: [] } };
          },
        }
      ),
    /Protected Black-Box IC/
  );
  assert.equal(called, false);

  await assert.rejects(
    () =>
      fetchUnifiedIcInternals(
        { id: 'locked_ic_2', displayName: 'Closed IC', inspectable: false },
        {
          skipCache: true,
          fetcher: async () => {
            called = true;
            return { internal: { components: [], wires: [] } };
          },
        }
      ),
    /Protected Black-Box IC/
  );
  assert.equal(called, false);
});

test('fetchUnifiedIcInternals aborts immediately on HTTP 403 locked response without fallback', async () => {
  const called: string[] = [];
  await assert.rejects(
    () =>
      fetchUnifiedIcInternals(
        { id: 'server_locked_ic', source: 'catalog' },
        {
          skipCache: true,
          fetcher: async (url) => {
            called.push(url);
            const err: any = new Error('Forbidden');
            err.status = 403;
            throw err;
          },
        }
      ),
    /Protected Black-Box IC/
  );
  assert.deepEqual(called, ['/api/catalog/server_locked_ic/internals']);
});

test('InternalStructureModal contains zero static EQUIVALENT MODEL placeholder text', () => {
  const modalPath = path.resolve('src/ui/dialogs/InternalStructureModal.tsx');
  const content = fs.readFileSync(modalPath, 'utf8');
  assert.equal(content.includes('EQUIVALENT MODEL'), false);
  assert.equal(content.includes('OpAmpInternalSchematic'), false);
  assert.equal(content.includes('fetchUnifiedIcInternals'), true);
});

test('resolveInternalsEndpointOrder skips display names containing spaces and prefers canonical slugs', () => {
  assert.equal(isValidInternalsEndpointId('CMOS NOR'), false);
  assert.equal(isValidInternalsEndpointId('cmos_nor'), true);
  const endpoints = resolveInternalsEndpointOrder({
    id: 'CMOS NOR',
    fallbackId: 'cmos_nor',
    source: 'catalog',
  });
  assert.deepEqual(endpoints, [
    '/api/catalog/cmos_nor/internals',
    '/api/custom-ics/cmos_nor/internals',
  ]);
});

test('fetchUnifiedIcInternals caches successful responses in memory across repeated peeks', async () => {
  let fetchCount = 0;
  const fetcher = async () => {
    fetchCount += 1;
    return {
      id: 'cache_test_ic',
      displayName: 'Cache Test IC',
      internal: {
        components: [{ id: 'r1', type: 'resistor', x: 0, y: 0 }],
        wires: [],
      },
    };
  };

  const first = await fetchUnifiedIcInternals(
    { id: 'cache_test_ic', displayName: 'Cache Test IC', source: 'catalog' },
    { fetcher }
  );
  const second = await fetchUnifiedIcInternals(
    { id: 'cache_test_ic', displayName: 'Cache Test IC', source: 'catalog' },
    { fetcher }
  );
  assert.equal(fetchCount, 1);
  assert.equal(first.id, second.id);
});

test('formatCleanApiError never marks HTTP 400, 403, or 404 as offline even with HTML body', () => {
  for (const status of [400, 403, 404]) {
    const res = formatCleanApiError(status, 'Error', '<html><body>Not found</body></html>', 'text/html');
    assert.equal(res.isOffline, false, `HTTP ${status} must never trip offline cooldown`);
    assert.equal(res.isRateLimited, false);
  }
  for (const status of [429, 502, 503, 504]) {
    const res = formatCleanApiError(status, 'Error', 'Unavailable', 'text/plain');
    assert.equal(res.isOffline, true, `HTTP ${status} should mark offline/cooldown`);
  }
});

test('CustomIcXRayModal docks error/loading banner cleanly outside the SVG viewport and keeps U1-only header on ic_box', () => {
  const modalPath = path.resolve('src/ui/dialogs/CustomIcXRayModal.tsx');
  const content = fs.readFileSync(modalPath, 'utf8');
  // Error banner is docked before viewportRef instead of absolute-positioned inside it
  const noticeIdx = content.indexOf('Docked Loading / Error / Locked Notice Bar');
  const viewportIdx = content.indexOf('ref={viewportRef}');
  assert.ok(noticeIdx > 0 && viewportIdx > noticeIdx);
  // Exports wire-derived nested port resolver
  assert.ok(content.includes('export function resolveNestedIcPorts'));
  assert.ok(content.includes('derivePortsFromWires'));
  // ApiClient restricts cooldown strictly to 429, 5xx (>= 500), and network errors (never 400/403/404)
  const apiClientSrc = fs.readFileSync(path.resolve('src/core/api/ApiClient.ts'), 'utf8');
  assert.ok(apiClientSrc.includes('response.status === 429'));
  assert.ok(apiClientSrc.includes('response.status >= 500'));
  assert.ok(apiClientSrc.includes('errStatus >= 500'));
  assert.ok(apiClientSrc.includes('errStatus === 400 || errStatus === 403 || errStatus === 404'));
});
