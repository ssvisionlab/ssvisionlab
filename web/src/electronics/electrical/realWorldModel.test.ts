import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildPhysicalDipLayout,
  classifyPhysicalKind,
  computeInductanceFromGeometry,
  computeTurnsFromInductance,
  decodeResistorBands,
  encodeCeramicEiaCode,
  encodeResistorBands,
  getInductorLoopCount,
  getPhysicalPackageForComponent,
  getResistorPowerSize,
  matchLedSpec,
  parseCapacitanceF,
  parseInductanceH,
  parseResistanceOhms,
  OSCILLATOR_XO4_PHYSICAL_PINS,
  resolveIcPartSpec,
  resolveLogicGateUnitSpec,
  SEVEN_SEGMENT_PHYSICAL_PINS,
  usesPhysicalDipLayout,
} from './realWorldModel';
import {
  isInteractiveControlDefinitionId,
  isSwitchClosed,
  isSwitchDefinitionId,
  getRealWorldSpec,
  normalizeDutyCyclePercent,
  toggleInteractiveComponent,
} from './realWorldSpecs';
import { buildLabPrimitiveDefinitions } from '../primitives/labPrimitives';
import {
  getComponentWorkspaceBounds,
  getPinPosition,
  syncWorkspacePinsForViewMode,
} from '../component/ComponentTransform';
import { computeNonOverlappingWirePolylines } from '../../editor/workspace/schematicAnnotations';
import {
  buildPhysicalComponentSvg,
  canRenderPhysicalOverride,
  resolveSevenSegmentStates,
} from '../../core/services/render/physicalComponentSvg';
import { StandardsManager } from '../../core/standards/StandardsManager';

describe('bench source output controls', () => {
  it('turns off the DC source and function-generator output without changing their source family', () => {
    const dc = getRealWorldSpec({
      definitionId: 'dc_voltage',
      properties: { voltage: 5, outputEnabled: false },
    });
    assert.equal(dc.family, 'source_dc');
    assert.equal(dc.nominalVoltageV, 0);
    assert.ok((dc.internalResistanceOhm ?? 0) > 1e8);

    const generator = getRealWorldSpec({
      definitionId: 'function_generator',
      properties: { amplitudeVpp: 5, dcOffsetV: 1, outputEnabled: false },
    });
    assert.equal(generator.family, 'source_ac');
    assert.equal(generator.amplitudeV, 0);
    assert.equal(generator.dcOffsetV, 0);
    assert.ok((generator.internalResistanceOhm ?? 0) > 1e8);
  });
});

describe('timer supply ratings', () => {
  it('uses the NE555 operating supply range instead of generic 5V logic limits', () => {
    const spec = getRealWorldSpec({ definitionId: 'ne555' });
    assert.equal(spec.family, 'digital');
    assert.equal(spec.vccMinV, 4.5);
    assert.equal(spec.vccMaxV, 16);
  });
});

describe('resistor series expansion', () => {
  it('normalizes generated values without floating-point artifacts', () => {
    const values = StandardsManager.getInstance().getExpandedDecadicValues('E12');
    assert.ok(values.some((entry) => entry.value === '220'));
    assert.ok(values.some((entry) => entry.value === '820'));
    assert.ok(values.every((entry) => !String(entry.value).includes('000000000000')));
  });
});

describe('realWorldModel — Resistor Color Code Engine', () => {
  it('encodes 2.2k 5% as 4-band Red · Red · Red · Gold', () => {
    const enc = encodeResistorBands('2.2k', '5%', '0.25W');
    assert.equal(enc.bandCount, 4);
    assert.deepEqual(enc.bandNames, ['red', 'red', 'red', 'gold']);
    assert.equal(enc.legend, 'Red · Red · Red · Gold');
    assert.equal(enc.bodyHex, '#D9C39E');
  });

  describe('duty-cycle normalization', () => {
    it('accepts fractional and percentage duty-cycle inputs consistently', () => {
      assert.equal(normalizeDutyCyclePercent(0.5), 50);
      assert.equal(normalizeDutyCyclePercent(50), 50);
    });
  });

  it('encodes 2.2k 1% as 5-band Red · Red · Black · Brown · Brown', () => {
    const enc = encodeResistorBands('2.2k', '1%', '0.25W');
    assert.equal(enc.bandCount, 5);
    assert.deepEqual(enc.bandNames, ['red', 'red', 'black', 'brown', 'brown']);
    assert.equal(enc.legend, 'Red · Red · Black · Brown · Brown');
    assert.equal(enc.bodyHex, '#3B82A6');
  });

  it('round-trips reverse band decoding cleanly', () => {
    const dec4 = decodeResistorBands(['brown', 'black', 'orange', 'gold']);
    assert.equal(dec4.ohms, 10000);
    assert.equal(dec4.tolerancePct, 5);
    assert.equal(dec4.formatted, '10k');

    const dec5 = decodeResistorBands(['red', 'red', 'black', 'brown', 'brown']);
    assert.equal(dec5.ohms, 2200);
    assert.equal(dec5.tolerancePct, 1);
    assert.equal(dec5.formatted, '2.2k');
  });

  it('parses R-notation and scales body size metadata by power rating', () => {
    assert.equal(parseResistanceOhms('4R7'), 4.7);
    assert.equal(parseResistanceOhms('2K2'), 2200);
    const q = getResistorPowerSize('0.25W');
    const two = getResistorPowerSize('2W');
    assert.ok(two.bodyLengthMm > q.bodyLengthMm);
    assert.ok(two.svgWidthPx > q.svgWidthPx);
  });
});

describe('realWorldModel — Inductor Winding & Core Engine', () => {
  it('computes L and turns N bidirectionally across air, ferrite, and iron cores', () => {
    for (const coreType of ['air', 'ferrite', 'iron'] as const) {
      const L = computeInductanceFromGeometry({
        coreType,
        turns: 25,
        coilLengthMm: 15,
        coilRadiusMm: 4,
      });
      const recoveredN = computeTurnsFromInductance({
        inductanceH: L,
        coreType,
        coilLengthMm: 15,
        coilRadiusMm: 4,
      });
      assert.equal(recoveredN, 25);
    }

    const lAir = computeInductanceFromGeometry({ coreType: 'air', turns: 20, coilLengthMm: 15, coilRadiusMm: 4 });
    const lFerrite = computeInductanceFromGeometry({ coreType: 'ferrite', turns: 20, coilLengthMm: 15, coilRadiusMm: 4 });
    const lIron = computeInductanceFromGeometry({ coreType: 'iron', turns: 20, coilLengthMm: 15, coilRadiusMm: 4 });
    assert.ok(Math.abs(lFerrite / lAir - 1000) < 1e-6);
    assert.ok(Math.abs(lIron / lAir - 2000) < 1e-6);
  });

  it('scales inductor loop count between 3 and 6', () => {
    assert.equal(getInductorLoopCount(parseInductanceH('100nH')), 3);
    assert.equal(getInductorLoopCount(parseInductanceH('10mH')), 6);
  });
});

describe('realWorldModel — Capacitor EIA Marking Engine', () => {
  it('computes accurate 3-digit EIA codes and sub-10pF R-notation', () => {
    assert.equal(encodeCeramicEiaCode(parseCapacitanceF('100nF')), '104');
    assert.equal(encodeCeramicEiaCode(parseCapacitanceF('4.7nF')), '472');
    assert.equal(encodeCeramicEiaCode(parseCapacitanceF('10pF')), '100');
    assert.equal(encodeCeramicEiaCode(parseCapacitanceF('4.7pF')), '4R7');
    assert.equal(encodeCeramicEiaCode(parseCapacitanceF('1uF')), '105');
  });
});

describe('realWorldModel — LED Presets & Package Pinouts', () => {
  it('maps LED colors to realistic Vf and wavelength', () => {
    assert.equal(matchLedSpec('Red').forwardVoltageV, 1.9);
    assert.equal(matchLedSpec('Green').forwardVoltageV, 3.0);
    assert.equal(matchLedSpec('Blue').forwardVoltageV, 3.2);
    assert.equal(matchLedSpec('White').forwardVoltageV, 3.3);
    assert.equal(matchLedSpec('Red').wavelengthNm, 625);
    assert.equal(matchLedSpec('White').wavelengthNm, null);
  });

  it('maps standard physical packages TO-92, TO-220, DIP-8', () => {
    assert.equal(getPhysicalPackageForComponent('npn_transistor', 'active', 3)?.id, 'TO-92');
    assert.equal(getPhysicalPackageForComponent('n_channel_mosfet', 'active', 3)?.id, 'TO-220');
    assert.equal(getPhysicalPackageForComponent('catalog_chip_8', 'analog', 8)?.id, 'DIP-8');
    assert.equal(classifyPhysicalKind('resistor', 'passive', 2), 'resistor');
    assert.equal(classifyPhysicalKind('ground', 'power', 1), 'ground');
  });
});

describe('physicalComponentSvg — Shared Pin Coordinate Rendering', () => {
  it('renders valid physical SVGs for resistor, inductor, capacitor, LED, and IC', () => {
    const resistor: any = {
      id: 'R1',
      definitionId: 'resistor',
      name: 'Resistor',
      definition: { categoryId: 'passive', pins: [{ name: 'A', position: { x: -40, y: 0 } }, { name: 'B', position: { x: 40, y: 0 } }] },
      assetReference: { pins: [{ name: 'A', position: { x: -40, y: 0 } }, { name: 'B', position: { x: 40, y: 0 } }] },
      pins: [{ name: 'A' }, { name: 'B' }],
      properties: { resistance: '2.2k', tolerance: '5%', powerRating: '0.25W' },
    };
    assert.equal(canRenderPhysicalOverride(resistor), true);
    const rSvg = buildPhysicalComponentSvg(resistor);
    assert.ok(rSvg && rSvg.includes('data-render-mode="physical"') && rSvg.includes('#DC2626'));

    const cap: any = {
      ...resistor,
      id: 'C1',
      definitionId: 'capacitor',
      properties: { capacitance: '100nF', capType: 'ceramic' },
    };
    const cSvg = buildPhysicalComponentSvg(cap);
    assert.ok(cSvg && cSvg.includes('>104<'));

    const ind: any = {
      ...resistor,
      id: 'L1',
      definitionId: 'inductor',
      properties: { inductance: '100uH', coreType: 'ferrite', turns: 12 },
    };
    const lSvg = buildPhysicalComponentSvg(ind);
    assert.ok(lSvg && lSvg.includes('12T'));

    const gnd: any = {
      id: 'G1',
      definitionId: 'ground',
      definition: { categoryId: 'power', pins: [{ name: 'GND', position: { x: 0, y: -10 } }] },
      pins: [{ name: 'GND' }],
      properties: {},
    };
    assert.equal(canRenderPhysicalOverride(gnd), false);
    assert.equal(buildPhysicalComponentSvg(gnd), null);
  });

  it('keeps the LM7805 TO-220 output pin distinct from ground in Physical mode', () => {
    const regulator: any = {
      id: 'U1',
      definitionId: 'lm7805',
      name: 'LM7805',
      transform: { position: { x: 0, y: 0 }, rotation: 0, scale: { x: 1, y: 1 } },
      definition: {
        categoryId: 'active',
        metadata: {
          physical: {
            package: 'TO-220',
            pinMap: [
              { pin: 1, label: 'IN' },
              { pin: 2, label: 'GND/ADJ' },
              { pin: 3, label: 'GND/ADJ' },
            ],
          },
        },
        pins: [{ name: 'IN' }, { name: 'GND' }, { name: 'OUT' }],
      },
      pins: [{ name: 'IN' }, { name: 'GND' }, { name: 'OUT' }],
      properties: { icPartNumber: 'LM7805' },
    };
    const svg = buildPhysicalComponentSvg(regulator) || '';
    assert.ok(svg.includes('>OUT</text>'));
    assert.equal(svg.includes('>GND/ADJ</text>'), false);

    const inPin = getPinPosition(regulator, 'IN', 'physical');
    const groundPin = getPinPosition(regulator, 'GND', 'physical');
    const outPin = getPinPosition(regulator, 'OUT', 'physical');
    assert.equal(groundPin.x - inPin.x, 16);
    assert.equal(outPin.x - groundPin.x, 16);
    assert.equal(inPin.y, groundPin.y);
    assert.equal(groundPin.y, outPin.y);
  });

  it('resolves standard 74xx logic gate part numbers, supports icPartNumber overrides, and stamps Physical DIP bodies with 9px pin labels', () => {
    const nand = resolveIcPartSpec('nand');
    assert.ok(nand);
    assert.equal(nand.partNumber, '7400');
    assert.ok(nand.variants.some((v) => v.partNumber === '7401'));

    const nand7401 = resolveIcPartSpec('nand', { icPartNumber: '7401' });
    assert.equal(nand7401?.partNumber, '7401');

    assert.equal(resolveIcPartSpec('nor')?.partNumber, '7402');
    assert.equal(resolveIcPartSpec('not')?.partNumber, '7404');
    assert.equal(resolveIcPartSpec('and')?.partNumber, '7408');
    assert.equal(resolveIcPartSpec('or')?.partNumber, '7432');
    assert.equal(resolveIcPartSpec('xor')?.partNumber, '7486');
    assert.equal(resolveIcPartSpec('catalog_ic_741', { icPartNumber: 'LM741' })?.partNumber, 'LM741');

    assert.equal(classifyPhysicalKind('catalog_analog_ic', 'analogics', 5), 'ic');
    assert.equal(classifyPhysicalKind('dac', 'mixedsignal', 6), 'ic');
    assert.equal(classifyPhysicalKind('and', '', 3), 'ic');
    assert.equal(getPhysicalPackageForComponent('nand', 'logic', 3)?.label, 'DIP-14');

    const dynamicIc: any = {
      id: 'U1',
      definitionId: 'custom_ic_half_adder',
      name: 'Half Adder',
      definition: {
        categoryId: 'custom',
        displayName: 'Half Adder',
        pins: [
          { id: 'A', name: 'A', side: 'left', position: { x: -40, y: -10 } },
          { id: 'B', name: 'B', side: 'left', position: { x: -40, y: 10 } },
          { id: 'Sum', name: 'Sum', side: 'right', position: { x: 40, y: -10 } },
          { id: 'Cout', name: 'Cout', side: 'right', position: { x: 40, y: 10 } },
        ],
      },
      pins: [{ name: 'A' }, { name: 'B' }, { name: 'Sum' }, { name: 'Cout' }],
      properties: {},
    };
    const customSvg = buildPhysicalComponentSvg(dynamicIc);
    assert.ok(customSvg && customSvg.includes('font-size="9"') && customSvg.includes('fill="#94A3B8"'));
    assert.ok(customSvg && customSvg.includes('>A<') && customSvg.includes('>B<') && customSvg.includes('>Sum<') && customSvg.includes('>Cout<'));
    // Custom ICs now render as true DIP-8 packages with Pin-1 notch, dot, NC legs, and crisp 'DIP-8' silkscreen
    assert.equal(customSvg.includes('A 9 9 0 0 0'), true);
    assert.equal(customSvg.includes('<circle'), true);
    assert.equal(customSvg.includes('>DIP-8<'), true);
    assert.equal(customSvg.includes('>NC<'), true);

    // True full-package silicon ICs retain the DIP Pin-1 notch & dot
    const silicon555: any = {
      id: 'U4',
      definitionId: 'timer_555',
      name: '555 Timer',
      metadata: { renderType: 'ic_box' },
      definition: {
        categoryId: 'analog',
        displayName: '555 Timer',
        metadata: { renderType: 'ic_box' },
        pins: [
          { id: 'GND', name: 'GND', side: 'bottom', position: { x: 0, y: 40 } },
          { id: 'TRIG', name: 'TRIG', side: 'left', position: { x: -40, y: -10 } },
          { id: 'OUT', name: 'OUT', side: 'right', position: { x: 40, y: 0 } },
          { id: 'RST_n', name: 'RST_n', side: 'top', position: { x: -10, y: -40 } },
          { id: 'VCC', name: 'VCC', side: 'top', position: { x: 10, y: -40 } },
        ],
      },
      pins: [{ name: 'GND' }, { name: 'TRIG' }, { name: 'OUT' }, { name: 'RST_n' }, { name: 'VCC' }],
      properties: { icPartNumber: 'NE555' },
    };
    const siliconSvg = buildPhysicalComponentSvg(silicon555);
    assert.ok(siliconSvg && siliconSvg.includes('A 9 9 0 0 0') && siliconSvg.includes('<circle'));
    assert.ok(siliconSvg.includes('>NE555<'));
  });

  it('renders single logic gates as clean gate symbols (no fake DIP box) with real DIP-14 pin numbers per unit', () => {
    const xorUnitA = resolveLogicGateUnitSpec('xor');
    assert.ok(xorUnitA);
    assert.equal(xorUnitA.partNumber, '7486');
    assert.equal(xorUnitA.unitLetter, 'A');
    assert.equal(xorUnitA.unitNumber, 1);
    assert.equal(xorUnitA.unitCount, 4);
    assert.deepEqual(xorUnitA.pinMap, { A: 1, B: 2, Y: 3 });

    const xorUnitC = resolveLogicGateUnitSpec('xor', { icGateUnit: 'C' });
    assert.ok(xorUnitC);
    assert.equal(xorUnitC.unitNumber, 3);
    assert.deepEqual(xorUnitC.pinMap, { A: 9, B: 10, Y: 8 });

    const hexNotUnitB = resolveLogicGateUnitSpec('not', { icGateUnit: 'B' });
    assert.ok(hexNotUnitB);
    assert.equal(hexNotUnitB.unitCount, 6);
    assert.deepEqual(hexNotUnitB.pinMap, { A: 3, Y: 4 });

    for (const [defId] of [
      ['and', '7408'],
      ['nand', '7400'],
      ['or', '7432'],
      ['nor', '7402'],
      ['xor', '7486'],
      ['xnor', '74266'],
      ['not', '7404'],
      ['buffer', '7407'],
      ['tri_state_buffer', '74125'],
    ] as const) {
      const gateComp: any = {
        id: `G_${defId}`,
        definitionId: defId,
        name: defId.toUpperCase(),
        definition: {
          categoryId: 'logic',
          displayName: defId.toUpperCase(),
          componentSvg: '<svg viewBox="-40 -20 80 40" width="80" height="40"></svg>',
          pins:
            defId === 'not' || defId === 'buffer'
              ? [
                  { name: 'A', side: 'left', position: { x: -40, y: 0 } },
                  { name: 'Y', side: 'right', position: { x: 40, y: 0 } },
                ]
              : defId === 'tri_state_buffer'
                ? [
                    { name: 'A', side: 'left', position: { x: -40, y: 0 } },
                    { name: 'OE', side: 'bottom', position: { x: 0, y: 20 } },
                    { name: 'Y', side: 'right', position: { x: 40, y: 0 } },
                  ]
                : [
                    { name: 'A', side: 'left', position: { x: -40, y: -10 } },
                    { name: 'B', side: 'left', position: { x: -40, y: 10 } },
                    { name: 'Y', side: 'right', position: { x: 40, y: 0 } },
                  ],
        },
        pins: [{ name: 'A' }, { name: 'Y' }],
        properties: defId === 'xor' ? { icGateUnit: 'B' } : {},
      };
      assert.equal(canRenderPhysicalOverride(gateComp), true);
      const svg = buildPhysicalComponentSvg(gateComp);
      assert.ok(svg, `Expected physical SVG for ${defId}`);
      // Must NOT render a fake 2/3-pin dark DIP rectangle
      assert.equal(svg.includes('fill="#111827"'), false, `Unexpected fake DIP body for ${defId}`);
      assert.ok(svg.includes('viewBox="-40 -20 80 40"'));
      // Pure single logic gates must NOT stamp DIP pin numbers onto the symbol
      assert.equal(svg.includes('>1<'), false, `Unexpected DIP pin number 1 on single gate ${defId}`);
      assert.equal(svg.includes('>2<'), false, `Unexpected DIP pin number 2 on single gate ${defId}`);
      assert.equal(svg.includes('>4<'), false, `Unexpected DIP pin number 4 on single gate ${defId}`);
    }

    // Full multi-gate DIP-14 IC packages expose all 14 pins counter-clockwise
    const sn74hc08: any = {
      id: 'U1',
      definitionId: 'sn74hc08',
      name: 'SN74HC08',
      metadata: { catalogIc: true, renderType: 'ic_box' },
      definition: { categoryId: 'ics', displayName: 'SN74HC08', pins: [] },
      pins: [],
      properties: {},
    };
    assert.equal(usesPhysicalDipLayout(sn74hc08), true);
    const dip08 = buildPhysicalDipLayout(sn74hc08);
    assert.equal(dip08.dipPinCount, 14);
    assert.equal(dip08.packageCode, 'DIP-14');
    assert.deepEqual(
      dip08.slots.map((s) => `${s.pinNumber}:${s.signalLabel}`),
      [
        '1:1A', '2:1B', '3:1Y', '4:2A', '5:2B', '6:2Y', '7:GND',
        '8:3Y', '9:3A', '10:3B', '11:4Y', '12:4A', '13:4B', '14:VCC',
      ]
    );

    const sn74hc02: any = {
      id: 'U2',
      definitionId: 'sn74hc02',
      name: 'SN74HC02',
      metadata: { catalogIc: true, renderType: 'ic_box' },
      definition: { categoryId: 'ics', displayName: 'SN74HC02', pins: [] },
      pins: [],
      properties: {},
    };
    const dip02 = buildPhysicalDipLayout(sn74hc02);
    assert.equal(dip02.slots[0].signalLabel, '1Y');
    assert.equal(dip02.slots[1].signalLabel, '1A');
    assert.equal(dip02.slots[2].signalLabel, '1B');
    assert.equal(dip02.slots[6].signalLabel, 'GND');
    assert.equal(dip02.slots[13].signalLabel, 'VCC');

    const sn74hc04: any = {
      id: 'U3',
      definitionId: 'sn74hc04',
      name: 'SN74HC04',
      metadata: { catalogIc: true, renderType: 'ic_box' },
      definition: { categoryId: 'ics', displayName: 'SN74HC04', pins: [] },
      pins: [],
      properties: {},
    };
    const dip04 = buildPhysicalDipLayout(sn74hc04);
    assert.equal(dip04.slots[0].signalLabel, '1A');
    assert.equal(dip04.slots[1].signalLabel, '1Y');
    assert.equal(dip04.slots[12].signalLabel, '6A');
    assert.equal(dip04.slots[13].signalLabel, 'VCC');
  });

  it('gives logic gates at least 16px straight output lead before unconnected terminal circle', () => {
    const logicDir = path.resolve(process.cwd(), 'component-library/logic');
    for (const gateName of ['and', 'nand', 'or', 'nor', 'xor', 'xnor', 'not', 'buffer', 'tri_state_buffer']) {
      const pins = JSON.parse(fs.readFileSync(path.join(logicDir, gateName, 'pins.json'), 'utf8'));
      const outPin = pins.find((p: any) => p.id === 'Y');
      assert.equal(outPin?.position?.x, 40, `Expected ${gateName} output pin at x=40`);

      const svg = fs.readFileSync(path.join(logicDir, gateName, 'component.svg'), 'utf8');
      assert.ok(svg.includes('viewBox="-40 -20 80 40"'), `Expected 80x40 viewBox for ${gateName}`);
      const outLeadMatch = svg.match(/<line\s+x1="([^"]+)"\s+y1="0"\s+x2="40"\s+y2="0"/);
      assert.ok(outLeadMatch, `Expected straight output lead ending at x=40 for ${gateName}`);
      const leadStartX = parseFloat(outLeadMatch[1]);
      const straightWireBeforeTerminal = 40 - 3.5 - leadStartX;
      assert.ok(
        straightWireBeforeTerminal >= 16,
        `Expected >=16px straight output lead before pin circle for ${gateName}, got ${straightWireBeforeTerminal}px`
      );
    }
  });

  it('builds true counter-clockwise DIP pinouts for official ICs and even-DIP packing for custom ICs', () => {
    const timer555: any = {
      id: 'U5',
      definitionId: 'timer_555',
      name: '555 Timer',
      metadata: { renderType: 'ic_box' },
      definition: {
        categoryId: 'mixedSignal',
        displayName: '555 Timer',
        metadata: { renderType: 'ic_box' },
        pins: [
          { name: 'GND', side: 'bottom', position: { x: 0, y: 40 } },
          { name: 'TRIG', side: 'left', position: { x: -40, y: -10 } },
          { name: 'OUT', side: 'right', position: { x: 40, y: 0 } },
          { name: 'RST_n', side: 'top', position: { x: -10, y: -40 } },
          { name: 'CV', side: 'bottom', position: { x: 20, y: 40 } },
          { name: 'THRS', side: 'left', position: { x: -40, y: 10 } },
          { name: 'DISCH', side: 'right', position: { x: 40, y: -20 } },
          { name: 'VCC', side: 'top', position: { x: 10, y: -40 } },
        ],
      },
      pins: [
        { name: 'GND' }, { name: 'TRIG' }, { name: 'OUT' }, { name: 'RST_n' },
        { name: 'CV' }, { name: 'THRS' }, { name: 'DISCH' }, { name: 'VCC' },
      ],
      properties: {},
    };
    const dip555 = buildPhysicalDipLayout(timer555);
    assert.equal(dip555.dipPinCount, 8);
    assert.equal(dip555.silkscreenCode, 'NE555');
    assert.deepEqual(
      dip555.slots.map((s) => `${s.pinNumber}:${s.signalLabel}:${s.side}`),
      [
        '1:GND:left',
        '2:TRIG:left',
        '3:OUT:left',
        '4:RST_n:left',
        '5:CV:right',
        '6:THRS:right',
        '7:DISCH:right',
        '8:VCC:right',
      ]
    );
    // All DIP leads strictly exit left or right (zero top/bottom legs)
    assert.ok(dip555.slots.every((s) => s.leadStart.x === dip555.leftEdge - 20 || s.leadStart.x === dip555.rightEdge + 20));

    // BCD Counter -> 74HC160 (DIP-16) with unused legs labeled NC
    const bcdCounter: any = {
      id: 'U6',
      definitionId: 'bcd_counter',
      definition: {
        categoryId: 'sequential',
        displayName: 'BCD Counter',
        pins: [
          { name: 'CLR_n', side: 'bottom', position: { x: 0, y: 60 } },
          { name: 'CLK', side: 'left', position: { x: -60, y: 20 } },
          { name: 'EN', side: 'left', position: { x: -60, y: -20 } },
          { name: 'Q0', side: 'right', position: { x: 60, y: -20 } },
          { name: 'Q1', side: 'right', position: { x: 60, y: 0 } },
          { name: 'Q2', side: 'right', position: { x: 60, y: 20 } },
          { name: 'Q3', side: 'right', position: { x: 60, y: 40 } },
          { name: 'RCO', side: 'top', position: { x: 0, y: -60 } },
        ],
      },
      pins: [
        { name: 'CLR_n' }, { name: 'CLK' }, { name: 'EN' },
        { name: 'Q0' }, { name: 'Q1' }, { name: 'Q2' }, { name: 'Q3' }, { name: 'RCO' },
      ],
      properties: {},
    };
    const dip160 = buildPhysicalDipLayout(bcdCounter);
    assert.equal(dip160.dipPinCount, 16);
    assert.equal(dip160.silkscreenCode, '74HC160');
    assert.equal(dip160.slots[0].signalLabel, 'CLR_n');
    assert.equal(dip160.slots[1].signalLabel, 'CLK');
    assert.equal(dip160.slots[2].signalLabel, 'NC');
    assert.equal(dip160.slots[6].signalLabel, 'EN');
    assert.equal(dip160.slots[7].signalLabel, 'GND');
    assert.equal(dip160.slots[13].signalLabel, 'Q0');
    assert.equal(dip160.slots[14].signalLabel, 'RCO');
    assert.equal(dip160.slots[15].signalLabel, 'VCC');
    assert.equal(dip160.slots[2].interactive, false);
    assert.equal(dip160.slots[1].interactive, true);

    // Universal Shift Register -> 74HC194 (DIP-16)
    const usr194: any = {
      id: 'U7',
      definitionId: 'universal_shift_register',
      definition: {
        categoryId: 'sequential',
        displayName: 'Universal Shift Register',
        pins: ['CLR_n', 'SR', 'D0', 'D1', 'D2', 'D3', 'SL', 'S0', 'S1', 'CLK', 'Q0', 'Q1', 'Q2', 'Q3'].map((n) => ({ name: n })),
      },
      pins: ['CLR_n', 'SR', 'D0', 'D1', 'D2', 'D3', 'SL', 'S0', 'S1', 'CLK', 'Q0', 'Q1', 'Q2', 'Q3'].map((name) => ({ name })),
      properties: {},
    };
    const dip194 = buildPhysicalDipLayout(usr194);
    assert.equal(dip194.dipPinCount, 16);
    assert.equal(dip194.silkscreenCode, '74HC194');
    assert.equal(dip194.slots[10].signalLabel, 'CLK'); // pin 11
    assert.equal(dip194.slots[14].signalLabel, 'Q0'); // pin 15

    // 4-Bit Register -> 74HC173 (DIP-16), 8-Bit Register -> 74HC273 (DIP-20), Shift Register -> 74HC164 (DIP-14)
    assert.equal(buildPhysicalDipLayout({ id: 'U8', definitionId: 'register_4bit', pins: [{ name: 'D0' }, { name: 'Q0' }, { name: 'CLK' }] }).silkscreenCode, '74HC173');
    assert.equal(buildPhysicalDipLayout({ id: 'U9', definitionId: 'register_8bit', pins: [{ name: 'D0' }, { name: 'Q0' }, { name: 'CLK' }, { name: 'CLR_n' }] }).dipPinCount, 20);
    assert.equal(buildPhysicalDipLayout({ id: 'U10', definitionId: 'shift_register', pins: [{ name: 'SI' }, { name: 'CLK' }, { name: 'Q0' }] }).dipPinCount, 14);

    // Custom / Community ICs: pack into DIP-8 without truncated display names inside body
    const decoder2to4: any = {
      id: 'U2',
      definitionId: 'custom_ic_2to4_decoder',
      metadata: { renderType: 'ic_box', isCustomIc: true },
      definition: {
        categoryId: 'custom',
        displayName: '2-to-4 Decoder',
        pins: [
          { name: 'A0', direction: 'in', side: 'left', position: { x: -40, y: -10 } },
          { name: 'A1', direction: 'in', side: 'left', position: { x: -40, y: 10 } },
          { name: 'Y0', direction: 'out', side: 'right', position: { x: 40, y: -30 } },
          { name: 'Y1', direction: 'out', side: 'right', position: { x: 40, y: -10 } },
          { name: 'Y2', direction: 'out', side: 'right', position: { x: 40, y: 10 } },
          { name: 'Y3', direction: 'out', side: 'right', position: { x: 40, y: 30 } },
        ],
      },
      pins: ['A0', 'A1', 'Y0', 'Y1', 'Y2', 'Y3'].map((name) => ({ name })),
      properties: {},
    };
    const decLayout = buildPhysicalDipLayout(decoder2to4);
    assert.equal(decLayout.dipPinCount, 8);
    assert.equal(decLayout.silkscreenCode, 'DIP-8');
    assert.deepEqual(
      decLayout.slots.map((s) => `${s.pinNumber}:${s.signalLabel}:${s.interactive}`),
      [
        '1:A0:true',
        '2:A1:true',
        '3:NC:false',
        '4:NC:false',
        '5:Y3:true',
        '6:Y2:true',
        '7:Y1:true',
        '8:Y0:true',
      ]
    );
    const decSvg = buildPhysicalComponentSvg(decoder2to4) || '';
    assert.ok(decSvg.includes('>DIP-8<'));
    assert.equal(decSvg.includes('2-to-4 Decod'), false);
    assert.equal(decSvg.includes('Protected Lo'), false);
    assert.equal(usesPhysicalDipLayout({ id: 'U_FPGA', definitionId: 'basys3_fpga', pins: [{ name: 'A' }, { name: 'B' }, { name: 'C' }] }), false);
  });

  it('re-routes wires cleanly to new DIP pin coordinates when toggling viewMode without breaking nets', () => {
    const comp555: any = {
      id: 'U1',
      definitionId: 'timer_555',
      name: '555 Timer',
      transform: { position: { x: 200, y: 200 }, rotation: 0, scale: { x: 1, y: 1 } },
      normalizedBounds: { x: -64, y: -64, width: 128, height: 128 },
      visibleBounds: { x: -40, y: -40, width: 80, height: 80 },
      definition: {
        categoryId: 'mixedSignal',
        displayName: '555 Timer',
        pins: [
          { id: 'GND', name: 'GND', side: 'bottom', position: { x: 0, y: 60 } },
          { id: 'TRIG', name: 'TRIG', side: 'left', position: { x: -60, y: -20 } },
          { id: 'OUT', name: 'OUT', side: 'right', position: { x: 60, y: 0 } },
          { id: 'RST_n', name: 'RST_n', side: 'top', position: { x: -20, y: -60 } },
          { id: 'VCC', name: 'VCC', side: 'top', position: { x: 20, y: -60 } },
        ],
      },
      pins: ['GND', 'TRIG', 'OUT', 'RST_n', 'VCC'].map((name) => ({
        id: `U1_${name}`,
        name,
        definition: { name, position: { x: 0, y: 0 } },
      })),
      properties: {},
    };
    const vccPort: any = {
      id: 'P1',
      definitionId: 'port',
      transform: { position: { x: 380, y: 120 }, rotation: 0, scale: { x: 1, y: 1 } },
      normalizedBounds: { x: -20, y: -20, width: 40, height: 40 },
      visibleBounds: { x: -20, y: -10, width: 40, height: 20 },
      definition: { categoryId: 'sources', pins: [{ name: '1', position: { x: 20, y: 0 } }] },
      pins: [{ id: 'P1_1', name: '1', definition: { name: '1', position: { x: 400, y: 120 } } }],
      properties: {},
    };

    const wires: any[] = [
      { id: 'w_vcc', from: 'P1', fromPin: '1', to: 'U1', toPin: 'VCC', bendPoints: [{ x: 220, y: 120 }] },
    ];

    const schemVcc = getPinPosition(comp555, 'VCC', 'schematic');
    const physVcc = getPinPosition(comp555, 'VCC', 'physical');
    // Schematic VCC is at top edge (x=220, y=140); Physical VCC is Pin 8 on right side!
    assert.deepEqual(schemVcc, { x: 220, y: 140 });
    assert.ok(physVcc.x > comp555.transform.position.x + 60);

    syncWorkspacePinsForViewMode([comp555, vccPort], wires, 'physical');
    assert.equal(wires[0].from, 'P1');
    assert.equal(wires[0].to, 'U1');
    assert.equal(wires[0].toPin, 'VCC');
    assert.deepEqual(wires[0].bendPoints, []);
    assert.deepEqual(comp555.pins.find((p: any) => p.name === 'VCC')?.definition?.position, physVcc);

    const obstacles = [
      getComponentWorkspaceBounds(comp555, true, 'physical'),
      getComponentWorkspaceBounds(vccPort, true, 'physical'),
    ];
    const routed = computeNonOverlappingWirePolylines(
      [
        {
          id: 'w_vcc',
          start: getPinPosition(vccPort, '1', 'physical'),
          end: getPinPosition(comp555, 'VCC', 'physical'),
          bendPoints: wires[0].bendPoints,
        },
      ],
      obstacles
    );
    const poly = routed.w_vcc;
    assert.ok(poly && poly.length >= 2);
    assert.deepEqual(poly[poly.length - 1], physVcc);
  });

  it('distinguishes DIP VCC/GND power pins from NC pins with rail tinting and hidden power dots', () => {
    const bcdCounter: any = {
      id: 'U6',
      definitionId: 'bcd_counter',
      definition: {
        categoryId: 'sequential',
        displayName: 'BCD Counter',
        pins: [
          { name: 'CLR_n', side: 'bottom', position: { x: 0, y: 60 } },
          { name: 'CLK', side: 'left', position: { x: -60, y: 20 } },
          { name: 'EN', side: 'left', position: { x: -60, y: -20 } },
          { name: 'Q0', side: 'right', position: { x: 60, y: -20 } },
        ],
      },
      pins: [{ name: 'CLR_n' }, { name: 'CLK' }, { name: 'EN' }, { name: 'Q0' }],
      properties: {},
    };
    const svg = buildPhysicalComponentSvg(bcdCounter);
    assert.ok(svg);
    // Hidden auto-connected power rails carry tint colors and explicit power-rail dots
    assert.ok(svg.includes('data-power-rail="vcc"'));
    assert.ok(svg.includes('data-power-rail="gnd"'));
    assert.ok(svg.includes('fill="#F87171"'));
    assert.ok(svg.includes('fill="#94A3B8"'));
    // NC remains dimmed in #475569
    assert.ok(svg.includes('fill="#475569" opacity="1">NC</text>'));

    // Interactive wired VCC/GND pins on 555 Timer keep rail tinting without hidden power-rail dots
    const timer555: any = {
      id: 'U1',
      definitionId: '555_timer',
      definition: {
        categoryId: 'analog',
        displayName: '555 Timer',
        pins: ['GND', 'TRIG', 'OUT', 'RST', 'CV', 'THRS', 'DISCH', 'VCC'].map((name) => ({ name })),
      },
      pins: ['GND', 'TRIG', 'OUT', 'RST', 'CV', 'THRS', 'DISCH', 'VCC'].map((name) => ({ name })),
      properties: {},
    };
    const svg555 = buildPhysicalComponentSvg(timer555);
    assert.ok(svg555);
    assert.ok(!svg555.includes('data-power-rail='));
    assert.ok(svg555.includes('fill="#F87171" opacity="1">VCC</text>'));
    assert.ok(svg555.includes('fill="#94A3B8" opacity="1">GND</text>'));
  });

  it('offsets TO-92 B/C/E pin labels at least 10px clear of terminal circles (r=3.5px)', () => {
    const pins = [
      { name: 'B', position: { x: -20, y: 0 } },
      { name: 'C', position: { x: 20, y: -20 } },
      { name: 'E', position: { x: 20, y: 20 } },
    ];
    const npn: any = {
      id: 'Q1',
      definitionId: 'npn_transistor',
      definition: { categoryId: 'transistors', displayName: 'NPN Transistor', pins },
      pins: pins.map((p) => ({ name: p.name })),
      properties: {},
    };
    const svg = buildPhysicalComponentSvg(npn);
    assert.ok(svg);
    const svgStr: string = svg;

    for (const p of pins) {
      const re = new RegExp(`<text x="([^"]+)" y="([^"]+)"[^>]*>${p.name}</text>`);
      const match: RegExpMatchArray | null = svgStr.match(re);
      assert.ok(match, `Missing label for pin ${p.name}`);
      const lx = Number(match[1]);
      const ly = Number(match[2]);
      const distFromPinCenter = Math.hypot(lx - p.position.x, ly - p.position.y);
      const edgeClearance = distFromPinCenter - 3.5; // pinCircleRadiusPx = 3.5
      assert.ok(
        edgeClearance >= 10,
        `Pin ${p.name} label clearance (${edgeClearance.toFixed(1)}px) must be >= 10px`
      );
    }
  });

  it('exposes 5 wireable terminals on LM741 schematic and authentic counter-clockwise DIP-8 physical pinout', () => {
    const defs = buildLabPrimitiveDefinitions();
    const opAmpDef = defs.find((d) => d.id === 'op_amp');
    assert.ok(opAmpDef);
    assert.deepEqual(
      opAmpDef.pins.map((p: any) => p.name),
      ['IN+', 'IN-', 'OUT', 'V+', 'V-']
    );
    const vPosPin = opAmpDef.pins.find((p: any) => p.name === 'V+');
    const vNegPin = opAmpDef.pins.find((p: any) => p.name === 'V-');
    assert.deepEqual(vPosPin?.position, { x: 0, y: -40 });
    assert.deepEqual(vNegPin?.position, { x: 0, y: 40 });

    const lm741: any = {
      id: 'U1',
      definitionId: 'op_amp',
      name: 'LM741',
      definition: opAmpDef,
      pins: opAmpDef.pins.map((p: any) => ({ name: p.name })),
      properties: { icPartNumber: 'LM741' },
    };
    const dip = buildPhysicalDipLayout(lm741);
    assert.equal(dip.dipPinCount, 8);
    assert.equal(dip.silkscreenCode, 'LM741');
    assert.deepEqual(
      dip.slots.map((s) => `${s.pinNumber}:${s.signalLabel}:${s.side}:${s.interactive ? 'active' : 'nc'}`),
      [
        '1:OS1:left:nc',
        '2:IN-:left:active',
        '3:IN+:left:active',
        '4:V-:left:active',
        '5:OS2:right:nc',
        '6:OUT:right:active',
        '7:V+:right:active',
        '8:NC:right:nc',
      ]
    );

    const svg = buildPhysicalComponentSvg(lm741);
    assert.ok(svg);
    assert.ok(svg.includes('fill="#475569" opacity="1">OS1</text>'));
    assert.ok(svg.includes('fill="#475569" opacity="1">OS2</text>'));
    assert.ok(svg.includes('fill="#475569" opacity="1">NC</text>'));
    assert.ok(svg.includes('fill="#94A3B8" opacity="1">V-</text>'));
    assert.ok(svg.includes('fill="#F87171" opacity="1">V+</text>'));
    // Active wired V+/V- pins must NOT carry hidden auto-rail dots
    assert.equal(svg.includes('data-power-rail='), false);
  });

  it('renders 10-pin 7-segment display cleanly and binds segment glow & fault badge to internal LED_* currents', () => {
    const defs = buildLabPrimitiveDefinitions();
    const sevenDef = defs.find((d) => d.id === 'seven_segment');
    assert.ok(sevenDef);
    assert.deepEqual(
      sevenDef.pins.map((p: any) => p.name),
      ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'DP', 'COM']
    );

    const display: any = {
      id: 'DISP1',
      definitionId: 'seven_segment',
      definition: sevenDef,
      pins: sevenDef.pins.map((p: any) => ({ name: p.name })),
      properties: { commonMode: 'cathode', segmentColor: '#F87171' },
    };

    const resolved = resolveSevenSegmentStates(display, {
      componentMetrics: {
        DISP1__LED_A: { currentMa: 15 },
        DISP1__LED_B: { currentMa: 0.2 }, // below 0.5mA threshold -> off
        DISP1__LED_C: { currentMa: 28 }, // > 23mA -> overcurrent fault
        DISP1__LED_DP: { currentMa: 10 },
      },
    });
    assert.equal(resolved.segments.a.on, true);
    assert.ok(resolved.segments.a.brightness > 0.7);
    assert.equal(resolved.segments.b.on, false);
    assert.equal(resolved.segments.b.brightness, 0);
    assert.equal(resolved.segments.c.fault, true);
    assert.equal(resolved.segments.dp.on, true);
    assert.equal(resolved.hasOvercurrentFault, true);

    assert.deepEqual(
      SEVEN_SEGMENT_PHYSICAL_PINS.map((p) => `${p.pinNumber}:${p.signal}`),
      ['1:e', '2:d', '3:COM', '4:c', '5:dp', '6:b', '7:a', '8:COM', '9:f', '10:g']
    );
    // Ensure >= 25px spacing between adjacent pins on the same row
    for (const side of ['top', 'bottom'] as const) {
      const xs = SEVEN_SEGMENT_PHYSICAL_PINS.filter((p) => p.side === side)
        .map((p) => p.x)
        .sort((a, b) => a - b);
      for (let i = 1; i < xs.length; i++) {
        assert.ok(xs[i] - xs[i - 1] >= 25, `Expected >=25px spacing on ${side} row`);
      }
    }

    const physSvg = buildPhysicalComponentSvg(display, {
      simSummary: {
        componentMetrics: {
          DISP1__LED_A: { currentMa: 15 },
          DISP1__LED_C: { currentMa: 28 },
        },
      },
    });
    assert.ok(physSvg);
    assert.ok(physSvg.includes('data-seg-fault="true"'));
    for (const p of SEVEN_SEGMENT_PHYSICAL_PINS) {
      assert.ok(physSvg.includes(`>${p.pinNumber}</text>`), `Missing pin number ${p.pinNumber}`);
      assert.ok(physSvg.includes(`>${p.signal}</text>`), `Missing signal label ${p.signal}`);
    }
  });

  it('renders Oscillator Module (Y1) as metallic 4-pin XO-4 can instead of DIP-4', () => {
    const oscComp: any = {
      id: 'Y1',
      definitionId: 'oscillator',
      name: 'Oscillator Module',
      transform: { position: { x: 200, y: 160 }, rotation: 0, scale: { x: 1, y: 1 } },
      definition: {
        id: 'oscillator',
        categoryId: 'analog',
        componentSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-25 -25 50 50" width="50" height="50"></svg>',
        pins: [
          { id: 'oe', name: 'OE', position: { x: -20, y: 0 } },
          { id: 'gnd', name: 'GND', position: { x: 0, y: 20 } },
          { id: 'out', name: 'OUT', position: { x: 20, y: 0 } },
          { id: 'vcc', name: 'VCC', position: { x: 0, y: -20 } },
        ],
        metadata: {
          physical: {
            package: 'DIP-4',
            pinMap: [
              { pin: 1, label: 'OE', portId: 'oe', role: 'input' },
              { pin: 2, label: 'GND', portId: 'gnd', role: 'ground' },
              { pin: 3, label: 'OUT', portId: 'out', role: 'output' },
              { pin: 4, label: 'VCC', portId: 'vcc', role: 'power' },
            ],
          },
        },
      },
      pins: [
        { id: 'oe', name: 'OE' },
        { id: 'gnd', name: 'GND' },
        { id: 'out', name: 'OUT' },
        { id: 'vcc', name: 'VCC' },
      ],
      properties: { frequency: 10_000_000 },
    };

    assert.equal(classifyPhysicalKind('oscillator', 'analog', 4, oscComp.definition.metadata.physical), 'oscillator');
    assert.equal(classifyPhysicalKind('oscillator', 'analog', 4, null), 'oscillator');
    assert.equal(getPhysicalPackageForComponent('oscillator', 'analog', 4, oscComp.definition.metadata.physical)?.label, 'XO-4');
    assert.equal(getPhysicalPackageForComponent('oscillator', 'analog', 4, null)?.label, 'XO-4');
    assert.equal(getPhysicalPackageForComponent('generic_4pin', 'analog', 4, null)?.label, 'DIP-8');
    assert.equal(usesPhysicalDipLayout(oscComp), false);
    assert.equal(canRenderPhysicalOverride(oscComp), true);

    const svg = buildPhysicalComponentSvg(oscComp);
    assert.ok(svg);
    assert.ok(svg.includes('data-package="XO-4"'));
    assert.ok(svg.includes('data-pin1-dot="true"'));
    assert.ok(!svg.includes('DIP-4'));
    assert.ok(svg.includes('>10MHz</text>'));
    for (const p of OSCILLATOR_XO4_PHYSICAL_PINS) {
      assert.ok(svg.includes(`>${p.pinNumber}</text>`), `Missing XO-4 pin number ${p.pinNumber}`);
      assert.ok(svg.includes(`>${p.signal}</text>`), `Missing XO-4 signal label ${p.signal}`);
    }

    const oePos = getPinPosition(oscComp, 'OE', 'physical');
    const gndPos = getPinPosition(oscComp, 'GND', 'physical');
    const outPos = getPinPosition(oscComp, 'OUT', 'physical');
    const vccPos = getPinPosition(oscComp, 'VCC', 'physical');
    // Pin 1 OE: Bottom-Left; Pin 2 GND: Bottom-Right; Pin 3 OUT: Top-Right; Pin 4 VCC: Top-Left
    assert.ok(oePos.x < gndPos.x && oePos.y === gndPos.y);
    assert.ok(vccPos.x < outPos.x && vccPos.y === outPos.y);
    assert.ok(oePos.y > vccPos.y && gndPos.y > outPos.y);
    assert.ok(oePos.x === vccPos.x && gndPos.x === outPos.x);
  });

  it('toggles SPST switches, push buttons, logic toggles, and SPDT switches cleanly in simulation mode', () => {
    assert.equal(isInteractiveControlDefinitionId('spst_switch'), true);
    assert.equal(isInteractiveControlDefinitionId('push_button'), true);
    assert.equal(isInteractiveControlDefinitionId('logic_toggle'), true);
    assert.equal(isInteractiveControlDefinitionId('spdt_switch'), true);
    assert.equal(isInteractiveControlDefinitionId('resistor'), false);

    // Keep 2-pin MNA switch classification strictly for 2-pin switches
    assert.equal(isSwitchDefinitionId('spst_switch'), true);
    assert.equal(isSwitchDefinitionId('push_button'), true);
    assert.equal(isSwitchDefinitionId('logic_toggle'), false);
    assert.equal(isSwitchDefinitionId('spdt_switch'), false);

    const spst: any = { definitionId: 'spst_switch', properties: { closed: false, state: 'open' } };
    assert.equal(isSwitchClosed({ ...spst, properties: { closed: false, state: 'closed' } }), false);
    assert.equal(toggleInteractiveComponent(spst), true);
    assert.equal(isSwitchClosed(spst), true);
    assert.equal(spst.properties.state, 'closed');
    assert.equal(toggleInteractiveComponent(spst), false);
    assert.equal(isSwitchClosed(spst), false);
    assert.equal(spst.properties.state, 'open');

    const btn: any = { definitionId: 'push_button', properties: {} };
    assert.equal(toggleInteractiveComponent(btn), true);
    assert.equal(isSwitchClosed(btn), true);

    const toggle: any = { definitionId: 'logic_toggle', properties: { logicState: 0 } };
    assert.equal(toggleInteractiveComponent(toggle), 1);
    assert.equal(toggle.properties.logicState, 1);
    assert.equal(toggleInteractiveComponent(toggle), 0);
    assert.equal(toggle.properties.logicState, 0);

    const spdt: any = { definitionId: 'spdt_switch', properties: { activeThrow: 'A' } };
    assert.equal(toggleInteractiveComponent(spdt), 'B');
    assert.equal(spdt.properties.activeThrow, 'B');
    assert.equal(toggleInteractiveComponent(spdt), 'A');
    assert.equal(spdt.properties.activeThrow, 'A');
  });
});








