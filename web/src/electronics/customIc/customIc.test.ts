import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CustomIcDefinition,
  buildCustomIcReference,
  buildCustomIcUnifiedDefinition,
  buildPortSymbolSvg,
  canForkCustomIc,
  canPeekCustomIc,
  isCustomIcComponent,
  isPublicCustomIcVisibility,
  normalizeCustomIcVisibility,
} from './customIcSchema';
import { ComponentRegistry } from '../component/ComponentRegistry';
import {
  XRAY_MAX_ZOOM,
  XRAY_MIN_ZOOM,
  computeXRayCameraViewBox,
  formatXRayBreadcrumbLabel,
  importCustomIcJson,
  normalizeInternalCircuit,
  normalizeInternalComponentType,
  publishExistingCustomIc,
} from './customIcService';

function makeSampleIc(visibility: 'private' | 'public_locked' | 'public_open'): CustomIcDefinition {
  return {
    id: 'custom_ic_adder',
    version: 2,
    displayName: 'Half Adder',
    category: 'Custom ICs',
    description: 'Adds two 1-bit inputs',
    author: 'Alice',
    authorId: 'user_alice',
    visibility,
    verified: true,
    starsCount: 7,
    isStarred: false,
    ports: [
      { id: 'p1', name: 'A', direction: 'IN', side: 'left', order: 0 },
      { id: 'p2', name: 'B', direction: 'IN', side: 'left', order: 1 },
      { id: 'p3', name: 'SUM', direction: 'OUT', side: 'right', order: 0 },
      { id: 'p4', name: 'CARRY', direction: 'OUT', side: 'right', order: 1 },
    ],
    internal: {
      components: [
        {
          id: 'g1',
          definitionId: 'xor_gate',
          name: 'U1',
          transform: { position: { x: 0, y: 0 }, rotation: 0, scale: { x: 1, y: 1 } },
          properties: {},
          metadata: {},
        },
      ],
      wires: [],
    },
    createdAt: '2026-12-30T00:00:00.000Z',
    updatedAt: '2026-12-30T00:00:00.000Z',
  };
}

test('normalizeCustomIcVisibility handles legacy public and v2 visibilities cleanly', () => {
  assert.equal(normalizeCustomIcVisibility('private'), 'private');
  assert.equal(normalizeCustomIcVisibility('public'), 'public_open');
  assert.equal(normalizeCustomIcVisibility('public_open'), 'public_open');
  assert.equal(normalizeCustomIcVisibility('public_locked'), 'public_locked');
  assert.equal(isPublicCustomIcVisibility('private'), false);
  assert.equal(isPublicCustomIcVisibility('public_locked'), true);
  assert.equal(isPublicCustomIcVisibility('public_open'), true);
});

test('public_locked disables Peek and Fork for non-owners while allowing owner access', () => {
  const locked = makeSampleIc('public_locked');
  assert.equal(canPeekCustomIc(locked, 'user_bob', 'Bob'), false);
  assert.equal(canForkCustomIc(locked, 'user_bob', 'Bob'), false);

  assert.equal(canPeekCustomIc(locked, 'user_alice', 'Alice'), true);
  assert.equal(canForkCustomIc(locked, 'user_alice', 'Alice'), true);

  const open = makeSampleIc('public_open');
  assert.equal(canPeekCustomIc(open, 'user_bob', 'Bob'), true);
  assert.equal(canForkCustomIc(open, 'user_bob', 'Bob'), true);
});

test('buildCustomIcReference produces lightweight placed ref without inline internal circuit', () => {
  const open = makeSampleIc('public_open');
  const ref = buildCustomIcReference(open);

  assert.equal(ref.type, 'custom_ic');
  assert.equal(ref.icId, 'custom_ic_adder');
  assert.equal(ref.version, 2);
  assert.equal(ref.displayName, 'Half Adder');
  assert.equal(ref.visibility, 'public_open');
  assert.equal(ref.ports.length, 4);
  assert.equal('internal' in (ref as any), false);
  assert.equal(isCustomIcComponent({ definitionId: 'custom_ic_adder', metadata: { customIcRef: ref } }), true);
});

test('buildCustomIcUnifiedDefinition supports public stub without inline internal circuit', () => {
  const stub = makeSampleIc('public_locked');
  delete stub.internal;
  const def = buildCustomIcUnifiedDefinition(stub);
  assert.equal(def.metadata.customIcVisibility, 'public_locked');
  assert.equal(def.metadata.customIcRef.type, 'custom_ic');
  assert.equal(def.metadata.customIcSnapshot, undefined);
  assert.equal(def.pins.length, 4);
});

test('importCustomIcJson validates ports, registers into ComponentRegistry, and publishExistingCustomIc updates visibility', async () => {
  const reg = new ComponentRegistry();
  const sample = makeSampleIc('private');
  const res = await importCustomIcJson(JSON.stringify(sample), reg, 'private');
  assert.equal(res.imported.length, 1);
  const importedIc = res.imported[0];
  assert.equal(importedIc.visibility, 'private');
  assert.ok(reg.getComponent(importedIc.id));

  const pub = await publishExistingCustomIc(importedIc, 'public_open', reg);
  assert.equal(pub.ic.visibility, 'public_open');
  assert.equal(reg.getComponent(pub.ic.id)?.metadata?.customIcVisibility, 'public_open');

  await assert.rejects(() => importCustomIcJson('{"displayName":"Bad"}', reg, 'private'));
});

test('normalizeInternalCircuit normalizes types case-insensitively and auto-layouts missing or collapsed coordinates', () => {
  assert.equal(normalizeInternalComponentType({ type: 'XOR' }), 'xor');
  assert.equal(normalizeInternalComponentType({ type: 'xor_gate' }), 'xor');
  assert.equal(normalizeInternalComponentType({ type: 'AND' }), 'and');
  assert.equal(normalizeInternalComponentType({ type: 'and_gate' }), 'and');
  assert.equal(normalizeInternalComponentType({ type: 'PORT' }), 'port');
  assert.equal(normalizeInternalComponentType({ definitionId: 'Resistor' }), 'resistor');

  // Top-level { x, y } and { position: { x, y } } are preserved when non-collapsed
  const explicit = normalizeInternalCircuit({
    components: [
      { id: 'inA', type: 'port', x: -180, y: -40, properties: { name: 'A', direction: 'IN' } },
      { id: 'g1', type: 'XOR', position: { x: 0, y: 0 } },
      { id: 'outS', type: 'PORT', position: { x: 180, y: 0 }, properties: { name: 'SUM', direction: 'OUT' } },
    ],
    wires: [
      { id: 'w1', fromComponentId: 'inA', toComponentId: 'g1' },
      { id: 'w2', from: 'g1', to: 'outS' },
    ],
  });
  assert.equal(explicit.components[0].transform.position.x, -180);
  assert.equal(explicit.components[1].definitionId, 'xor');
  assert.equal(explicit.components[2].definitionId, 'port');
  assert.equal(explicit.wires[0].from, 'inA');
  assert.equal(explicit.wires[0].to, 'g1');

  // All (0,0) or missing coordinates fall back cleanly to left-to-right columns
  const collapsed = normalizeInternalCircuit({
    components: [
      { id: 'pA', type: 'port', x: 0, y: 0, properties: { name: 'A', direction: 'IN', side: 'left' } },
      { id: 'pB', type: 'port', x: 0, y: 0, properties: { name: 'B', direction: 'IN', side: 'left' } },
      { id: 'gXor', type: 'xor_gate', x: 0, y: 0 },
      { id: 'pSum', type: 'port', x: 0, y: 0, properties: { name: 'SUM', direction: 'OUT', side: 'right' } },
    ],
    wires: [
      { id: 'w1', from: 'pA', to: 'gXor' },
      { id: 'w2', from: 'pB', to: 'gXor' },
      { id: 'w3', from: 'gXor', to: 'pSum' },
    ],
  });
  const byId = new Map(collapsed.components.map((c) => [c.id, c.transform.position]));
  assert.ok(byId.get('pA')!.x < byId.get('gXor')!.x, 'Input port A should sit left of XOR gate');
  assert.ok(byId.get('gXor')!.x < byId.get('pSum')!.x, 'XOR gate should sit left of output port SUM');
  assert.notEqual(byId.get('pA')!.y, byId.get('pB')!.y, 'Input ports must not overlap at same Y');
});

test('X-Ray auto-fit camera clamps zoom to [0.4, 1.4] with 60px padding and formats clean breadcrumbs', () => {
  const smallSubcircuit = computeXRayCameraViewBox(
    { minX: -80, minY: -40, maxX: 80, maxY: 40 },
    { width: 840, height: 520 }
  );
  assert.equal(smallSubcircuit.zoom, XRAY_MAX_ZOOM);
  assert.ok(smallSubcircuit.width > 160 + 120);

  const hugeSubcircuit = computeXRayCameraViewBox(
    { minX: -2000, minY: -1200, maxX: 2000, maxY: 1200 },
    { width: 840, height: 520 }
  );
  assert.equal(hugeSubcircuit.zoom, XRAY_MIN_ZOOM);

  assert.equal(formatXRayBreadcrumbLabel('Half Adder', 'U3'), 'U3 · Half Adder');
  assert.equal(formatXRayBreadcrumbLabel('Half Adder', undefined), 'Half Adder');
  assert.equal(formatXRayBreadcrumbLabel('U3 · Half Adder', 'U3'), 'U3 · Half Adder');
});

test('Unified 2-pin public_locked Custom IC routes to closed ic_box renderer and Port chevron uses id=port-label', () => {
  const twoPinLocked: CustomIcDefinition = {
    id: 'protected-logic-core-demo',
    version: 1,
    displayName: '',
    category: 'Custom',
    description: 'Demo locked chip',
    author: 'SSVISIONLAB Official',
    visibility: 'public_locked',
    verified: true,
    ports: [
      { id: 'in1', name: 'IN', direction: 'IN', side: 'left', order: 0 },
      { id: 'out1', name: 'OUT', direction: 'OUT', side: 'right', order: 0 },
    ],
    createdAt: '2026-12-30T00:00:00.000Z',
    updatedAt: '2026-12-30T00:00:00.000Z',
  };
  const def = buildCustomIcUnifiedDefinition(twoPinLocked);
  assert.equal(def.displayName, 'Protected Logic Core Demo');
  assert.equal(def.metadata.renderType, 'ic_box');
  assert.equal(def.metadata.customIcVisibility, 'public_locked');
  assert.match(def.componentSvg, /<rect\b[^>]*stroke="currentColor"/);
  assert.match(buildPortSymbolSvg(), /id="port-label"/);
});

test('formatXRayBreadcrumbLabel rejects raw UUIDs and auto-layout spaces 2-to-4 Decoder columns cleanly', () => {
  const uuid = 'b3d9f1a0-4e2c-4a1d-9f33-8e7b6c5d4e3f';
  assert.equal(formatXRayBreadcrumbLabel('2-to-4 Decoder', 'U2', uuid), 'U2 · 2-to-4 Decoder');
  assert.equal(formatXRayBreadcrumbLabel(uuid, 'U2', 'custom_ic_decoder'), 'U2 · Decoder');
  assert.equal(formatXRayBreadcrumbLabel(uuid, uuid, uuid), 'Custom IC');

  const decoder = normalizeInternalCircuit({
    components: [
      { id: 'inA0', type: 'PORT', x: 0, y: 0, properties: { name: 'A0', direction: 'IN', side: 'left' } },
      { id: 'inA1', type: 'PORT', x: 0, y: 0, properties: { name: 'A1', direction: 'IN', side: 'left' } },
      { id: 'not0', type: 'NOT', x: 0, y: 0 },
      { id: 'not1', type: 'NOT', x: 0, y: 0 },
      { id: 'and0', type: 'AND', x: 0, y: 0 },
      { id: 'outY0', type: 'PORT', x: 0, y: 0, properties: { name: 'Y0', direction: 'OUT', side: 'right' } },
    ],
    wires: [
      { id: 'w1', from: 'inA0', to: 'not0' },
      { id: 'w2', from: 'inA1', to: 'not1' },
      { id: 'w3', from: 'not0', to: 'and0' },
      { id: 'w4', from: 'not1', to: 'and0' },
      { id: 'w5', from: 'and0', to: 'outY0' },
    ],
  });
  const byId = new Map(decoder.components.map((c) => [c.id, c.transform.position]));
  const gap = byId.get('and0')!.x - byId.get('not0')!.x;
  assert.ok(gap >= 200, `Expected >=200px column center gap for 4 parallel bus tracks, got ${gap}`);
});
