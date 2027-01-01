import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  computeXRayDepthLayerLabel,
  expandXRayCircuitAtDepth,
  resolveMosfetPinLocalPosition,
} from './xrayExpansion';
import { isInspectableXRayComponent } from './customIcService';

test('resolveMosfetPinLocalPosition places S on top and D on bottom for PMOS while keeping NMOS D top / S bottom', () => {
  for (const pmosId of ['p_mosfet_enh', 'p_mosfet_dep', 'pmos', 'mosfet_p']) {
    assert.deepEqual(resolveMosfetPinLocalPosition(pmosId, 'S'), { x: 20, y: -20 });
    assert.deepEqual(resolveMosfetPinLocalPosition(pmosId, 'SOURCE'), { x: 20, y: -20 });
    assert.deepEqual(resolveMosfetPinLocalPosition(pmosId, '3'), { x: 20, y: -20 });
    assert.deepEqual(resolveMosfetPinLocalPosition(pmosId, 'D'), { x: 20, y: 20 });
    assert.deepEqual(resolveMosfetPinLocalPosition(pmosId, 'DRAIN'), { x: 20, y: 20 });
    assert.deepEqual(resolveMosfetPinLocalPosition(pmosId, '1'), { x: 20, y: 20 });
    assert.deepEqual(resolveMosfetPinLocalPosition(pmosId, 'G'), { x: -20, y: 0 });
  }

  for (const nmosId of ['n_mosfet_enh', 'n_mosfet_dep', 'nmos', 'mosfet_n']) {
    assert.deepEqual(resolveMosfetPinLocalPosition(nmosId, 'D'), { x: 20, y: -20 });
    assert.deepEqual(resolveMosfetPinLocalPosition(nmosId, '1'), { x: 20, y: -20 });
    assert.deepEqual(resolveMosfetPinLocalPosition(nmosId, 'S'), { x: 20, y: 20 });
    assert.deepEqual(resolveMosfetPinLocalPosition(nmosId, '3'), { x: 20, y: 20 });
    assert.deepEqual(resolveMosfetPinLocalPosition(nmosId, 'G'), { x: -20, y: 0 });
  }
});

test('component-library PMOS pins.json and SVGs place Source on top, Drain on bottom, and bulk tie upward', () => {
  for (const dir of ['p_mosfet_enh', 'p_mosfet_dep']) {
    const base = path.resolve('component-library/transistors', dir);
    const pins = JSON.parse(fs.readFileSync(path.join(base, 'pins.json'), 'utf8'));
    const pinS = pins.find((p: any) => p.id === 'S');
    const pinD = pins.find((p: any) => p.id === 'D');
    assert.equal(pinS.side, 'top');
    assert.deepEqual(pinS.position, { x: 10, y: -20 });
    assert.deepEqual(pinS.direction, [0, -1]);
    assert.equal(pinD.side, 'bottom');
    assert.deepEqual(pinD.position, { x: 10, y: 20 });
    assert.deepEqual(pinD.direction, [0, 1]);

    for (const relSvg of [
      'component.svg',
      'representations/educational.svg',
      'representations/professional.svg',
    ]) {
      const svg = fs.readFileSync(path.join(base, relSvg), 'utf8');
      assert.ok(svg.includes('x1="4" y1="0" x2="4" y2="-7"'), `${dir}/${relSvg} bulk tie must go up to Source`);
    }

    const eduSvg = fs.readFileSync(path.join(base, 'representations/educational.svg'), 'utf8');
    assert.ok(eduSvg.includes('y="-12" font-family="system-ui, sans-serif" font-size="4" fill="#0288d1" font-weight="bold">S</text>'));
    assert.ok(eduSvg.includes('y="15" font-family="system-ui, sans-serif" font-size="4" fill="#0288d1" font-weight="bold">D</text>'));

    const iconSvg = fs.readFileSync(path.join(base, 'icon.svg'), 'utf8');
    assert.ok(iconSvg.includes('x1="15" y1="12" x2="15" y2="7"'));
  }
});

test('expandXRayCircuitAtDepth expands all 6 NOT gates in SN74HC04 simultaneously in-place to 12 wired MOSFETs', () => {
  const notDef: any = {
    id: 'not',
    displayName: 'NOT Gate',
    version: 1,
    visibility: 'public_open',
    ports: [
      { id: 'A', name: 'A', direction: 'IN' },
      { id: 'Y', name: 'Y', direction: 'OUT' },
      { id: 'VDD', name: 'VDD', direction: 'IN' },
      { id: 'VSS', name: 'VSS', direction: 'IN' },
    ],
    internal: {
      components: [
        { id: 'pa', definitionId: 'port', properties: { name: 'A', direction: 'IN' }, transform: { position: { x: -100, y: 0 }, rotation: 0 } },
        { id: 'py', definitionId: 'port', properties: { name: 'Y', direction: 'OUT' }, transform: { position: { x: 100, y: 0 }, rotation: 0 } },
        { id: 'pvdd', definitionId: 'port', properties: { name: 'VDD', direction: 'IN' }, transform: { position: { x: 0, y: -120 }, rotation: 0 } },
        { id: 'pvss', definitionId: 'port', properties: { name: 'VSS', direction: 'IN' }, transform: { position: { x: 0, y: 120 }, rotation: 0 } },
        { id: 'mp', definitionId: 'p_mosfet_enh', transform: { position: { x: 0, y: -40 }, rotation: 0 } },
        { id: 'mn', definitionId: 'n_mosfet_enh', transform: { position: { x: 0, y: 40 }, rotation: 0 } },
      ],
      wires: [
        { id: 'w_ga', from: 'pa', fromPin: '1', to: 'mp', toPin: 'G' },
        { id: 'w_gb', from: 'pa', fromPin: '1', to: 'mn', toPin: 'G' },
        { id: 'w_vdd', from: 'pvdd', fromPin: '1', to: 'mp', toPin: 'S' },
        { id: 'w_mid', from: 'mp', fromPin: 'D', to: 'mn', toPin: 'D' },
        { id: 'w_out', from: 'mp', fromPin: 'D', to: 'py', toPin: '1' },
        { id: 'w_vss', from: 'mn', fromPin: 'S', to: 'pvss', toPin: '1' },
      ],
    },
  };

  const gates = Array.from({ length: 6 }, (_, i) => ({
    id: `g${i + 1}`,
    definitionId: 'not',
    name: `NOT ${i + 1}`,
    transform: { position: { x: 0, y: i * 80 }, rotation: 0 },
  }));
  const ports = [
    { id: 'vcc', definitionId: 'port', properties: { name: 'VCC' }, transform: { position: { x: 0, y: -100 }, rotation: 0 } },
    { id: 'gnd', definitionId: 'port', properties: { name: 'GND' }, transform: { position: { x: 0, y: 500 }, rotation: 0 } },
    ...gates.flatMap((_, i) => [
      { id: `in${i + 1}`, definitionId: 'port', properties: { name: `${i + 1}A` }, transform: { position: { x: -160, y: i * 80 }, rotation: 0 } },
      { id: `out${i + 1}`, definitionId: 'port', properties: { name: `${i + 1}Y` }, transform: { position: { x: 160, y: i * 80 }, rotation: 0 } },
    ]),
  ];
  const rootWires = gates.flatMap((g, i) => [
    { id: `wa${i + 1}`, from: `in${i + 1}`, fromPin: '1', to: g.id, toPin: 'A' },
    { id: `wy${i + 1}`, from: g.id, fromPin: 'Y', to: `out${i + 1}`, toPin: '1' },
    { id: `wv${i + 1}`, from: 'vcc', fromPin: '1', to: g.id, toPin: 'VCC' },
    { id: `wg${i + 1}`, from: g.id, fromPin: 'GND', to: 'gnd', toPin: '1' },
  ]);

  const resolveDef = (defId: string) => (defId.toLowerCase() === 'not' ? notDef : null);
  const isExpandable = (c: any) => isInspectableXRayComponent(c);

  const depth1 = expandXRayCircuitAtDepth([...ports, ...gates], rootWires, resolveDef, {
    maxDepth: 1,
    isExpandable,
  });
  assert.equal(computeXRayDepthLayerLabel(depth1.components, 1, isExpandable), 'Gates');

  const depth2 = expandXRayCircuitAtDepth([...ports, ...gates], rootWires, resolveDef, {
    maxDepth: 2,
    isExpandable,
  });
  const mosfets = depth2.components.filter(
    (c) => c.definitionId === 'p_mosfet_enh' || c.definitionId === 'n_mosfet_enh'
  );
  assert.equal(mosfets.length, 12);
  assert.equal(depth2.expandedParentIds.size, 6);
  assert.equal(computeXRayDepthLayerLabel(depth2.components, 2, isExpandable), 'Transistors');

  // Verify VCC alias -> VDD wired to every PMOS.S and GND alias -> VSS wired to every NMOS.S
  const vccWires = depth2.wires.filter((w) => w.from === 'vcc');
  const gndWires = depth2.wires.filter((w) => w.to === 'gnd');
  assert.equal(vccWires.length, 6);
  assert.equal(gndWires.length, 6);
  assert.ok(vccWires.every((w) => w.toPin === 'S' && w.to.endsWith('__mp')));
  assert.ok(gndWires.every((w) => w.fromPin === 'S' && w.from.endsWith('__mn')));

  // Verify 1A..6Y are all connected and parent labels are preserved
  for (let i = 1; i <= 6; i++) {
    assert.ok(depth2.wires.some((w) => w.from === `in${i}` && w.to.startsWith(`g${i}__`)));
    assert.ok(depth2.wires.some((w) => w.to === `out${i}` && w.from.startsWith(`g${i}__`)));
    assert.ok(depth2.parentLabelById.has(`g${i}`));
  }

  // Verify expanded gate groups are vertically separated (no stacked origin pile-up)
  const g1Pmos = depth2.components.find((c) => c.id === 'g1__mp');
  const g2Pmos = depth2.components.find((c) => c.id === 'g2__mp');
  assert.ok(Math.abs(g2Pmos.transform.position.y - g1Pmos.transform.position.y) >= 160);
});

test('CustomIcXRayModal removes single-child double-click drill-down and wires shared expandAllAtNextDepth handler', () => {
  const modalPath = path.resolve('src/ui/dialogs/CustomIcXRayModal.tsx');
  const src = fs.readFileSync(modalPath, 'utf8');
  assert.equal(src.includes('triggerDrillDownOnce'), false);
  assert.equal(src.includes('lastClickRef'), false);
  assert.equal(src.includes('Double-click to peek'), false);
  assert.equal(src.includes('Double-click to expand all'), true);
  assert.ok(src.includes('expandAllAtNextDepth()'));
  assert.ok(src.includes('resolveMosfetPinLocalPosition'));
  assert.ok(src.includes('computeXRayDepthLayerLabel'));
});
