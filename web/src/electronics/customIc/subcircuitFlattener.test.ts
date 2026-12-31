import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CustomIcDefinition,
  MAX_SUBCIRCUIT_DEPTH,
  buildCustomIcUnifiedDefinition,
  validateCustomIcPorts,
} from './customIcSchema';
import { flattenSubcircuits, verifyCustomIcSubcircuit } from './subcircuitFlattener';
import { SCHEMATIC_THEME } from '../../editor/workspace/schematicTheme';
import type {
  SerializedComponentData,
  SerializedWireData,
} from '../../editor/workspace/ProjectSerializer';

const T = { position: { x: 0, y: 0 }, rotation: 0, scale: { x: 1, y: 1 } };

function makeComp(
  id: string,
  definitionId: string,
  properties: Record<string, any> = {},
  metadata: Record<string, any> = {}
): SerializedComponentData {
  return { id, name: id, definitionId, transform: T, properties, metadata };
}

function makeWire(
  id: string,
  from: string,
  fromPin: string,
  to: string,
  toPin: string
): SerializedWireData {
  return { id, from, fromPin, to, toPin, color: '#34D399' };
}

function makeVoltageDividerIc(id = 'custom_ic_vdiv', version = 1): CustomIcDefinition {
  return {
    id,
    version,
    displayName: 'Voltage Divider',
    category: 'Custom ICs',
    description: '2-resistor divider',
    author: 'Tester',
    visibility: 'private',
    verified: true,
    createdAt: '2026-12-30T00:00:00.000Z',
    updatedAt: '2026-12-30T00:00:00.000Z',
    ports: [
      { id: 'p_in', name: 'VIN', direction: 'IN', side: 'left', order: 0 },
      { id: 'p_out', name: 'VOUT', direction: 'OUT', side: 'right', order: 0 },
      { id: 'p_gnd', name: 'GND', direction: 'BIDIR', side: 'bottom', order: 0 },
    ],
    internal: {
      components: [
        makeComp('port_vin', 'port', { name: 'VIN', direction: 'IN', side: 'left' }),
        makeComp('port_vout', 'port', { name: 'VOUT', direction: 'OUT', side: 'right' }),
        makeComp('port_gnd', 'port', { name: 'GND', direction: 'BIDIR', side: 'bottom' }),
        makeComp('r1', 'resistor', { resistance: 10000 }),
        makeComp('r2', 'resistor', { resistance: 10000 }),
      ],
      wires: [
        makeWire('w1', 'port_vin', 'P1', 'r1', '1'),
        makeWire('w2', 'r1', '2', 'r2', '1'),
        makeWire('w3', 'r1', '2', 'port_vout', 'P1'),
        makeWire('w4', 'r2', '2', 'port_gnd', 'P1'),
      ],
    },
  };
}

function makeWrapperIc(id: string, childId: string): CustomIcDefinition {
  return {
    id,
    version: 1,
    displayName: id,
    category: 'Custom ICs',
    description: `Wraps ${childId}`,
    author: 'Tester',
    visibility: 'private',
    verified: false,
    createdAt: '2026-12-30T00:00:00.000Z',
    updatedAt: '2026-12-30T00:00:00.000Z',
    ports: [
      { id: 'in', name: 'IN', direction: 'IN', side: 'left', order: 0 },
      { id: 'out', name: 'OUT', direction: 'OUT', side: 'right', order: 0 },
    ],
    internal: {
      components: [
        makeComp('pin_in', 'port', { name: 'IN', direction: 'IN', side: 'left' }),
        makeComp('pin_out', 'port', { name: 'OUT', direction: 'OUT', side: 'right' }),
        makeComp('child', childId, {}, { isCustomIc: true, customIcId: childId }),
      ],
      wires: [
        makeWire('wi', 'pin_in', 'P1', 'child', 'IN'),
        makeWire('wo', 'child', 'OUT', 'pin_out', 'P1'),
      ],
    },
  };
}

test('validateCustomIcPorts enforces non-empty, unique, valid pin names', () => {
  assert.equal(validateCustomIcPorts([]).valid, false);
  assert.equal(
    validateCustomIcPorts([
      { id: '1', name: 'IN1', direction: 'IN', side: 'left', order: 0 },
      { id: '2', name: 'OUT1', direction: 'OUT', side: 'right', order: 0 },
    ]).valid,
    true
  );
  assert.equal(
    validateCustomIcPorts([
      { id: '1', name: 'CLK', direction: 'IN', side: 'left', order: 0 },
      { id: '2', name: 'clk', direction: 'OUT', side: 'right', order: 0 },
    ]).valid,
    false
  );
  assert.equal(
    validateCustomIcPorts([
      { id: '1', name: '1BAD', direction: 'IN', side: 'left', order: 0 },
    ]).valid,
    false
  );
});

test('flattenSubcircuits expands a single-level custom IC and reconnects external wires', () => {
  const vdiv = makeVoltageDividerIc();
  const res = flattenSubcircuits(
    [
      makeComp('V1', 'dc_voltage', { voltage: 5 }),
      makeComp('GND1', 'ground'),
      makeComp('U1', vdiv.id, {}, { isCustomIc: true, customIcId: vdiv.id, customIcSnapshot: vdiv }),
    ],
    [
      makeWire('w_in', 'V1', '+', 'U1', 'VIN'),
      makeWire('w_gnd', 'U1', 'GND', 'GND1', 'GND'),
    ]
  );

  assert.deepEqual(res.errors, []);
  const ids = res.components.map((c) => c.id);
  assert.ok(ids.includes('V1'));
  assert.ok(ids.includes('GND1'));
  assert.ok(ids.includes('U1__r1'));
  assert.ok(ids.includes('U1__r2'));
  assert.ok(!ids.includes('U1'));
  assert.ok(
    res.wires.some(
      (w) =>
        (w.from === 'V1' && w.to === 'U1__r1' && w.toPin === '1') ||
        (w.to === 'V1' && w.from === 'U1__r1' && w.fromPin === '1')
    )
  );
});

test('flattenSubcircuits supports nesting up to MAX_SUBCIRCUIT_DEPTH (5) and rejects depth 6', () => {
  assert.equal(MAX_SUBCIRCUIT_DEPTH, 5);
  const defs = new Map<string, CustomIcDefinition>();

  const leaf: CustomIcDefinition = {
    id: 'ic_leaf',
    version: 1,
    displayName: 'Leaf',
    category: 'Custom ICs',
    description: '',
    author: 'Tester',
    visibility: 'private',
    verified: true,
    createdAt: '2026-12-30T00:00:00.000Z',
    updatedAt: '2026-12-30T00:00:00.000Z',
    ports: [
      { id: 'in', name: 'IN', direction: 'IN', side: 'left', order: 0 },
      { id: 'out', name: 'OUT', direction: 'OUT', side: 'right', order: 0 },
    ],
    internal: {
      components: [
        makeComp('pin_in', 'port', { name: 'IN', direction: 'IN', side: 'left' }),
        makeComp('pin_out', 'port', { name: 'OUT', direction: 'OUT', side: 'right' }),
        makeComp('r_leaf', 'resistor', { resistance: 1000 }),
      ],
      wires: [
        makeWire('wl1', 'pin_in', 'P1', 'r_leaf', '1'),
        makeWire('wl2', 'r_leaf', '2', 'pin_out', 'P1'),
      ],
    },
  };
  defs.set(leaf.id, leaf);

  // Build chain ic_1 -> ic_2 -> ic_3 -> ic_4 -> ic_leaf (depth 5 total)
  defs.set('ic_4', makeWrapperIc('ic_4', 'ic_leaf'));
  defs.set('ic_3', makeWrapperIc('ic_3', 'ic_4'));
  defs.set('ic_2', makeWrapperIc('ic_2', 'ic_3'));
  defs.set('ic_1', makeWrapperIc('ic_1', 'ic_2'));
  defs.set('ic_0', makeWrapperIc('ic_0', 'ic_1')); // 6 levels deep

  const ok = flattenSubcircuits(
    [
      makeComp('V1', 'dc_voltage'),
      makeComp('U1', 'ic_1', {}, { isCustomIc: true, customIcId: 'ic_1' }),
    ],
    [makeWire('w1', 'V1', '+', 'U1', 'IN')],
    (id) => defs.get(id)
  );
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.maxDepthReached, 5);
  assert.ok(ok.components.some((c) => c.id.endsWith('__r_leaf')));

  const tooDeep = flattenSubcircuits(
    [makeComp('U0', 'ic_0', {}, { isCustomIc: true, customIcId: 'ic_0' })],
    [],
    (id) => defs.get(id)
  );
  assert.ok(tooDeep.errors.some((e) => e.toLowerCase().includes('depth')));
});

test('flattenSubcircuits detects direct and indirect cycles', () => {
  const selfCycle = makeWrapperIc('ic_self', 'ic_self');
  const direct = verifyCustomIcSubcircuit(selfCycle, (id) => (id === 'ic_self' ? selfCycle : null));
  assert.equal(direct.verified, false);
  assert.ok(direct.errors.some((e) => /circular|cycle/i.test(e)));

  const icA = makeWrapperIc('ic_a', 'ic_b');
  const icB = makeWrapperIc('ic_b', 'ic_a');
  const defs = new Map<string, CustomIcDefinition>([
    ['ic_a', icA],
    ['ic_b', icB],
  ]);
  const indirect = verifyCustomIcSubcircuit(icA, (id) => defs.get(id) || null);
  assert.equal(indirect.verified, false);
  assert.ok(indirect.errors.some((e) => /circular|cycle/i.test(e)));
});

test('buildCustomIcUnifiedDefinition enforces schematicTheme constants and no scale()', () => {
  const vdiv = makeVoltageDividerIc();
  const def = buildCustomIcUnifiedDefinition(vdiv);
  const svg: string = def.componentSvg || def.svg || '';
  assert.equal(def.displayName, 'Voltage Divider');
  assert.equal(def.categoryId, 'custom_ics');
  assert.equal(def.metadata.customIcVersion, 1);
  assert.ok(svg.includes(`stroke-width="${SCHEMATIC_THEME.stroke.symbolWidthPx}"`));
  assert.ok(svg.includes(`font-size="${SCHEMATIC_THEME.ic.pinLabelFontSizePx}"`));
  assert.ok(!svg.includes('scale('));
});

test('pinned customIcSnapshot isolates placed instances from later author edits', () => {
  const v1 = makeVoltageDividerIc('custom_ic_shared', 1);
  const v2 = makeVoltageDividerIc('custom_ic_shared', 2);
  v2.internal!.components = v2.internal!.components.map((c) =>
    c.id === 'r1' ? { ...c, properties: { resistance: 47000 } } : c
  );

  const res = flattenSubcircuits(
    [
      makeComp(
        'U_pinned',
        'custom_ic_shared',
        {},
        {
          isCustomIc: true,
          customIcId: 'custom_ic_shared',
          customIcVersion: 1,
          customIcSnapshot: v1,
        }
      ),
    ],
    [],
    () => v2
  );

  assert.deepEqual(res.errors, []);
  const r1 = res.components.find((c) => c.id === 'U_pinned__r1');
  assert.equal(r1?.properties?.resistance, 10000);
});
