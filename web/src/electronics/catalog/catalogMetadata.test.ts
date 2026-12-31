import test from 'node:test';
import assert from 'node:assert/strict';
import { ComponentRegistry } from '../component/ComponentRegistry';
import {
  buildPhysicalDipLayout,
  classifyPhysicalKind,
  getPhysicalPackageForComponent,
  usesPhysicalDipLayout,
} from '../electrical/realWorldModel';
import {
  buildPhysicalComponentSvg,
  canRenderPhysicalOverride,
} from '../../core/services/render/physicalComponentSvg';
import {
  loadCatalogWithCache,
  resetCatalogStateForTests,
} from '../../storage/catalogClient';
import { listCatalogShells } from '../../storage/localVault';
import {
  evaluateCatalogLimitsDiagnostic,
  isSevenSegmentPackageOrShape,
  resolveComponentPinRole,
} from './catalogMetadata';

function makeJsonResponse(body: unknown, etag = '"meta-v1"'): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      'content-type': 'application/json',
      etag,
    },
  });
}

test('brand-new imported DIP-8/14/16/20 ICs render purely from schematic & physical metadata', async () => {
  const registry = new ComponentRegistry();
  await resetCatalogStateForTests(registry);

  const brandNewCatalog = [
    {
      id: 'acme_synth_timer_x9',
      displayName: 'ACME Synth Timer X9',
      category: 'Mixed-Signal',
      schematic: {
        shape: 'ic_box',
        ports: [
          { id: 'TRIG', name: 'TRIG', side: 'left', order: 0, role: 'input' },
          { id: 'CLK', name: 'CLK', side: 'left', order: 1, role: 'clock' },
          { id: 'OUT', name: 'OUT', side: 'right', order: 0, role: 'output' },
          { id: 'VCC', name: 'VCC', side: 'top', order: 0, role: 'power' },
          { id: 'GND', name: 'GND', side: 'bottom', order: 0, role: 'ground' },
        ],
      },
      physical: {
        package: 'DIP-8',
        partNumber: 'AX9-TIMER',
        pinMap: [
          { pin: 1, label: 'GND', portId: 'GND', role: 'ground' },
          { pin: 2, label: 'TRIG', portId: 'TRIG', role: 'signal' },
          { pin: 3, label: 'CLK', portId: 'CLK', role: 'clock' },
          { pin: 4, label: 'NC', role: 'nc' },
          { pin: 5, label: 'AUX_NC', role: 'nc' },
          { pin: 6, label: 'OUT', portId: 'OUT', role: 'signal' },
          { pin: 7, label: 'NC', role: 'nc' },
          { pin: 8, label: 'VCC', portId: 'VCC', role: 'power' },
        ],
      },
      limits: {
        vccMin: 2.0,
        vccMax: 5.5,
        maxPinCurrentMa: 25,
      },
    },
    {
      id: 'acme_dual_amp_z1',
      displayName: 'ACME Precision Amp Z1',
      category: 'Analog ICs',
      schematic: {
        shape: 'opamp_triangle',
        ports: [
          { id: 'IN+', name: 'IN+', side: 'left', order: 0, role: 'input' },
          { id: 'IN-', name: 'IN-', side: 'left', order: 1, role: 'input' },
          { id: 'OUT', name: 'OUT', side: 'right', order: 0, role: 'output' },
          { id: 'V+', name: 'V+', side: 'top', order: 0, role: 'power' },
          { id: 'V-', name: 'V-', side: 'bottom', order: 0, role: 'ground' },
        ],
      },
      physical: {
        package: 'DIP-8',
        partNumber: 'AZ1-OP',
        pinMap: [
          { pin: 1, label: 'OS1', role: 'nc' },
          { pin: 2, label: 'IN-', portId: 'IN-', role: 'input' },
          { pin: 3, label: 'IN+', portId: 'IN+', role: 'input' },
          { pin: 4, label: 'V-', portId: 'V-', role: 'ground' },
          { pin: 5, label: 'OS2', role: 'nc' },
          { pin: 6, label: 'OUT', portId: 'OUT', role: 'output' },
          { pin: 7, label: 'V+', portId: 'V+', role: 'power' },
          { pin: 8, label: 'NC', role: 'nc' },
        ],
      },
    },
    {
      id: 'acme_matrix_seg_v2',
      displayName: 'ACME 7-Seg V2',
      category: 'Display',
      schematic: {
        shape: 'seven_segment',
        ports: [
          { id: 'a', name: 'a', side: 'left', order: 0, role: 'input' },
          { id: 'b', name: 'b', side: 'left', order: 1, role: 'input' },
          { id: 'c', name: 'c', side: 'left', order: 2, role: 'input' },
          { id: 'd', name: 'd', side: 'left', order: 3, role: 'input' },
          { id: 'e', name: 'e', side: 'right', order: 0, role: 'input' },
          { id: 'f', name: 'f', side: 'right', order: 1, role: 'input' },
          { id: 'g', name: 'g', side: 'right', order: 2, role: 'input' },
          { id: 'dp', name: 'dp', side: 'right', order: 3, role: 'input' },
          { id: 'COM', name: 'COM', side: 'bottom', order: 0, role: 'ground' },
        ],
      },
      physical: {
        package: 'DIP-10-7SEG',
        pinMap: [
          { pin: 1, label: 'e', portId: 'e', role: 'signal' },
          { pin: 2, label: 'd', portId: 'd', role: 'signal' },
          { pin: 3, label: 'COM', portId: 'COM', role: 'ground' },
          { pin: 4, label: 'c', portId: 'c', role: 'signal' },
          { pin: 5, label: 'dp', portId: 'dp', role: 'signal' },
          { pin: 6, label: 'b', portId: 'b', role: 'signal' },
          { pin: 7, label: 'a', portId: 'a', role: 'signal' },
          { pin: 8, label: 'COM', portId: 'COM', role: 'ground' },
          { pin: 9, label: 'f', portId: 'f', role: 'signal' },
          { pin: 10, label: 'g', portId: 'g', role: 'signal' },
        ],
      },
    },
    {
      id: 'acme_xor_gate_q',
      displayName: 'ACME XOR Gate',
      category: 'Logic',
      schematic: {
        shape: 'gate',
        gateType: 'xor',
        ports: [
          { id: 'A', name: 'A', side: 'left', order: 0, role: 'input' },
          { id: 'B', name: 'B', side: 'left', order: 1, role: 'input' },
          { id: 'Y', name: 'Y', side: 'right', order: 0, role: 'output' },
        ],
      },
    },
  ];

  const fetcher: typeof fetch = async () => makeJsonResponse({ items: brandNewCatalog });
  const state = await loadCatalogWithCache(registry, { fetcher, apiBaseUrl: 'https://api.example.test' });
  assert.equal(state.status, 'ready');
  assert.equal(state.count, 4);

  // Strict 5-key IndexedDB shell contract preserved
  const shells = await listCatalogShells();
  assert.equal(shells.length, 4);
  assert.deepEqual(Object.keys(shells[0]).sort(), ['category', 'displayName', 'id', 'ports', 'renderType']);

  // 1. Brand-new DIP-8 IC
  const timerDef = registry.getComponent('acme_synth_timer_x9') as any;
  assert.ok(timerDef);
  assert.equal(timerDef.metadata.physical.package, 'DIP-8');
  assert.equal(timerDef.metadata.limits.vccMax, 5.5);
  assert.ok(timerDef.componentSvg.includes('<svg'));

  const timerComp: any = {
    id: 'U1',
    definitionId: timerDef.id,
    definition: timerDef,
    metadata: timerDef.metadata,
    pins: timerDef.pins,
    properties: {},
  };
  assert.equal(usesPhysicalDipLayout(timerComp), true);
  assert.equal(canRenderPhysicalOverride(timerComp), true);
  const dipLayout = buildPhysicalDipLayout(timerComp);
  assert.equal(dipLayout.packageCode, 'DIP-8');
  assert.equal(dipLayout.silkscreenCode, 'AX9-TIMER');
  // Counter-clockwise check: pin 1..4 on left, pin 8..5 on right (top to bottom)
  assert.equal(dipLayout.slots.find((s) => s.pinNumber === 1)?.side, 'left');
  assert.equal(dipLayout.slots.find((s) => s.pinNumber === 4)?.side, 'left');
  assert.equal(dipLayout.slots.find((s) => s.pinNumber === 5)?.side, 'right');
  assert.equal(dipLayout.slots.find((s) => s.pinNumber === 8)?.side, 'right');
  assert.ok(
    dipLayout.slots.find((s) => s.pinNumber === 8)!.leadStart.y <
      dipLayout.slots.find((s) => s.pinNumber === 5)!.leadStart.y
  );
  // Roles: VCC power, GND ground, NC non-interactive
  assert.equal(dipLayout.slots.find((s) => s.pinNumber === 8)?.role, 'power');
  assert.equal(dipLayout.slots.find((s) => s.pinNumber === 1)?.role, 'ground');
  assert.equal(dipLayout.slots.find((s) => s.pinNumber === 4)?.role, 'nc');
  assert.equal(dipLayout.slots.find((s) => s.pinNumber === 4)?.interactive, false);
  assert.equal(dipLayout.slots.find((s) => s.pinNumber === 5)?.role, 'nc');
  assert.equal(dipLayout.slots.find((s) => s.pinNumber === 5)?.interactive, false);

  const physSvg = buildPhysicalComponentSvg(timerComp);
  assert.ok(physSvg);
  assert.ok(physSvg.includes('#F87171'), 'power pin should render soft red');
  assert.ok(physSvg.includes('#94A3B8'), 'ground pin should render slate');
  assert.ok(physSvg.includes('#475569'), 'nc pin should render dimmed');
  assert.ok(physSvg.includes('AX9-TIMER'), 'silkscreen should use physical.partNumber');

  // 2. Op-amp triangle schematic shape
  const opDef = registry.getComponent('acme_dual_amp_z1') as any;
  assert.ok(opDef);
  assert.ok(opDef.componentSvg.includes('<polygon'), 'opamp_triangle renders triangle polygon');
  assert.equal(opDef.pins.find((p: any) => p.name === 'V+')?.side, 'top');
  assert.equal(opDef.pins.find((p: any) => p.name === 'V-')?.side, 'bottom');

  // 3. Brand-new 7-segment display (DIP-10-7SEG)
  const segDef = registry.getComponent('acme_matrix_seg_v2') as any;
  assert.ok(segDef);
  assert.ok(segDef.componentSvg.includes('id="seg-a"'));
  assert.ok(segDef.componentSvg.includes('id="seg-fault-badge"'));
  const segComp: any = {
    id: 'DISP1',
    definitionId: segDef.id,
    definition: segDef,
    metadata: segDef.metadata,
    pins: segDef.pins,
    properties: {},
  };
  assert.equal(isSevenSegmentPackageOrShape(segComp), true);
  assert.equal(usesPhysicalDipLayout(segComp), false);
  assert.equal(canRenderPhysicalOverride(segComp), true);
  const segPhysSvg = buildPhysicalComponentSvg(segComp);
  assert.ok(segPhysSvg && segPhysSvg.includes('data-seg="a"'));

  // 4. Dynamic logic gate schematic shape
  const gateDef = registry.getComponent('acme_xor_gate_q') as any;
  assert.ok(gateDef);
  assert.ok(gateDef.componentSvg.includes('<path'), 'gate XOR renders IEEE gate path');
  assert.equal(gateDef.pins.length, 3);

  await resetCatalogStateForTests(registry);
});

test('custom physical.pinMap overrides legacy hardcoded chip pinout and supports TO-92 / TO-220 / DIP-14/16/20', () => {
  // Override ne555 with a completely custom pinout via physical.pinMap
  const custom555: any = {
    id: 'U_555',
    definitionId: 'ne555',
    definition: {
      id: 'ne555',
      categoryId: 'mixedSignal',
      pins: [
        { id: 'CUSTOM_A', name: 'CUSTOM_A', side: 'left' },
        { id: 'CUSTOM_OUT', name: 'CUSTOM_OUT', side: 'right' },
      ],
      metadata: {
        physical: {
          package: 'DIP-14',
          partNumber: 'MY555-PRO',
          pinMap: [
            { pin: 1, label: 'CUSTOM_A', portId: 'CUSTOM_A', role: 'signal' },
            { pin: 7, label: 'VSS', role: 'ground' },
            { pin: 13, label: 'CUSTOM_OUT', portId: 'CUSTOM_OUT', role: 'signal' },
            { pin: 14, label: 'VDD', role: 'power' },
          ],
        },
      },
    },
    properties: {},
  };

  const layout = buildPhysicalDipLayout(custom555);
  assert.equal(layout.packageCode, 'DIP-14');
  assert.equal(layout.silkscreenCode, 'MY555-PRO');
  assert.equal(layout.slots.find((s) => s.pinNumber === 1)?.signalLabel, 'CUSTOM_A');
  assert.equal(layout.slots.find((s) => s.pinNumber === 7)?.role, 'ground');
  assert.equal(layout.slots.find((s) => s.pinNumber === 14)?.role, 'power');
  assert.equal(layout.slots.find((s) => s.pinNumber === 2)?.role, 'nc');
  assert.equal(layout.slots.find((s) => s.pinNumber === 2)?.interactive, false);
  assert.equal(resolveComponentPinRole(custom555, 'VDD'), 'power');
  assert.equal(resolveComponentPinRole(custom555, 'VSS'), 'ground');

  // Verify TO-92, TO-220, DIP-16, DIP-20 classification from physical.package
  assert.equal(classifyPhysicalKind('arbitrary_part', '', 3, { package: 'TO-92' }), 'transistor_bjt');
  assert.equal(classifyPhysicalKind('arbitrary_fet', '', 3, { package: 'TO-220' }), 'transistor_fet');
  assert.equal(getPhysicalPackageForComponent('arbitrary_part', '', 3, { package: 'TO-92', pinMap: [{ pin: 1, label: 'E' }, { pin: 2, label: 'B' }, { pin: 3, label: 'C' }] })?.label, 'TO-92');
  assert.equal(getPhysicalPackageForComponent('arbitrary_ic', '', 16, { package: 'DIP-16' })?.label, 'DIP-16');
  assert.equal(getPhysicalPackageForComponent('arbitrary_ic', '', 20, { package: 'DIP-20' })?.label, 'DIP-20');
});

test('evaluateCatalogLimitsDiagnostic flags idle, ok, warn, and fault accurately', () => {
  const limits = { vccMin: 2.0, vccMax: 5.5, maxPinCurrentMa: 25, maxPowerMw: 500 };

  const idle = evaluateCatalogLimitsDiagnostic(limits, null, null);
  assert.equal(idle?.status, 'idle');
  assert.equal(idle?.vccRangeText, '2V – 5.5V');
  assert.equal(idle?.maxPinCurrentText, '25mA');
  assert.equal(idle?.maxPowerText, '500mW');

  const ok = evaluateCatalogLimitsDiagnostic(limits, { supplyVoltage: 5.0, currentMa: 12, powerMw: 150 }, null);
  assert.equal(ok?.status, 'ok');
  assert.equal(ok?.badgeLabel, 'IN RANGE');

  const warn = evaluateCatalogLimitsDiagnostic(limits, { supplyVoltage: 1.5, currentMa: 10 }, null);
  assert.equal(warn?.status, 'warn');
  assert.equal(warn?.badgeLabel, 'WARN');

  const faultV = evaluateCatalogLimitsDiagnostic(limits, { supplyVoltage: 9.0, currentMa: 10 }, null);
  assert.equal(faultV?.status, 'fault');
  assert.equal(faultV?.badgeLabel, 'OVER LIMIT');
  assert.ok(faultV?.detail.includes('9V'));

  const faultI = evaluateCatalogLimitsDiagnostic(limits, { supplyVoltage: 5.0, currentMa: 40 }, null);
  assert.equal(faultI?.status, 'fault');
  assert.ok(faultI?.detail.includes('40mA'));

  const faultP = evaluateCatalogLimitsDiagnostic(limits, { supplyVoltage: 5.0, currentMa: 10, powerMw: 620 }, null);
  assert.equal(faultP?.status, 'fault');
  assert.ok(faultP?.detail.includes('620mW'));
});
