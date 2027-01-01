import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildComponentLabelMap,
  buildRoutedWirePath,
  buildSvgPathWithJumps,
  computeAutoJunctionPosition,
  computeMovedCornerBendPoints,
  computeMovedSegmentBendPoints,
  computeNonOverlappingWirePolylines,
  computeWireJunctionDots,
  findMultiWireComponentPins,
  formatEngineeringSI,
  getReferencePrefix,
  getRoutedWirePoints,
  layoutIcTopHeaders,
  projectPointToPolyline,
  resolveComponentValue,
  routeWiresWithChannelSpacing,
  segmentIntersectsRect,
  splitWireBendPointsAtPoint,
} from './schematicAnnotations';
import {
  SCHEMATIC_THEME,
  buildIcThumbnailSvg,
  buildStandardIcBlockLayout,
  getIcTopHeaderY,
  getShortIcTitle,
  humanizeComponentId,
  isIcOrGateTopLabelComponent,
  isMultiPinIcDefinition,
  renderStandardIcBlockSvg,
  resolveComponentRenderScale,
} from './schematicTheme';

describe('schematicAnnotations', () => {
  it('assigns KiCad-style reference prefixes and sequential designators', () => {
    assert.equal(getReferencePrefix('resistor'), 'R');
    assert.equal(getReferencePrefix('capacitor'), 'C');
    assert.equal(getReferencePrefix('inductor'), 'L');
    assert.equal(getReferencePrefix('potentiometer'), 'RV');
    assert.equal(getReferencePrefix('zener_diode'), 'DZ');
    assert.equal(getReferencePrefix('led'), 'D');
    assert.equal(getReferencePrefix('battery'), 'V');
    assert.equal(getReferencePrefix('ground'), 'GND');
    assert.equal(getReferencePrefix('and'), 'G');
    assert.equal(getReferencePrefix('or'), 'G');
    assert.equal(getReferencePrefix('nand'), 'G');
    assert.equal(getReferencePrefix('nor'), 'G');
    assert.equal(getReferencePrefix('xor'), 'G');
    assert.equal(getReferencePrefix('xnor'), 'G');
    assert.equal(getReferencePrefix('not'), 'G');
    assert.equal(getReferencePrefix('buffer'), 'G');
    assert.equal(getReferencePrefix('sn74hc08'), 'U');
    assert.equal(getReferencePrefix('sn74hc00'), 'U');
    assert.equal(getReferencePrefix('sn74hc02'), 'U');
    assert.equal(getReferencePrefix('sn74hc04'), 'U');
    assert.equal(getReferencePrefix('sn74hc32'), 'U');
    assert.equal(getReferencePrefix('sn74hc86'), 'U');
    assert.equal(getReferencePrefix('cd4077'), 'U');

    const map = buildComponentLabelMap([
      { id: 'a', definitionId: 'resistor', properties: { resistance: '4.7k' } },
      { id: 'b', definitionId: 'resistor', properties: { resistance: '220Ω' } },
      { id: 'c', definitionId: 'capacitor', properties: { capacitance: '100nF' } },
      { id: 'd', definitionId: 'ground', properties: {} },
      { id: 'j', definitionId: 'wire_junction', properties: {} },
    ]);

    assert.deepEqual(map.get('a'), { reference: 'R1', value: '4.7kΩ' });
    assert.deepEqual(map.get('b'), { reference: 'R2', value: '220Ω' });
    assert.deepEqual(map.get('c'), { reference: 'C1', value: '100nF' });
    assert.deepEqual(map.get('d'), { reference: 'GND', value: '' });
    assert.equal(map.has('j'), false);
  });

  it('prefers explicit reference and dynamic value updates', () => {
    assert.equal(resolveComponentValue({ id: 'x', definitionId: 'battery', properties: { voltage: '5' } }), '5V');
    assert.equal(resolveComponentValue({ id: 'y', definitionId: 'resistor', properties: { value: '100kΩ' } }), '100kΩ');
    const map = buildComponentLabelMap([
      { id: 'custom', definitionId: 'resistor', properties: { reference: 'R42', resistance: '1k' } },
    ]);
    assert.deepEqual(map.get('custom'), { reference: 'R42', value: '1kΩ' });
  });

  it('routes wires around blocking component bounding boxes', () => {
    const start = { x: 0, y: 0 };
    const end = { x: 200, y: 0 };
    const blocker = { x: 80, y: -15, width: 40, height: 30 };

    assert.equal(segmentIntersectsRect(start, end, blocker), true);
    const path = buildRoutedWirePath(start, end, [], [blocker], 14);
    assert.match(path, /^M 0 0 L /);
    assert.ok(path.includes('-29') || path.includes('29'), `Expected vertical detour in path: ${path}`);
  });

  it('keeps straight horizontal connection when no obstacle sits between pins', () => {
    const path = buildRoutedWirePath({ x: 20, y: 0 }, { x: 80, y: 0 }, [], [], 14);
    assert.equal(path, 'M 20 0 L 80 0');
  });

  it('projects points onto multi-segment wires and computes moved segments & corners', () => {
    const poly = getRoutedWirePoints(
      { x: 0, y: 0 },
      { x: 100, y: 100 },
      [{ x: 100, y: 0 }]
    );
    assert.deepEqual(poly, [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ]);

    const proj = projectPointToPolyline({ x: 42, y: 5 }, poly);
    assert.equal(proj.segIndex, 0);
    assert.deepEqual(proj.point, { x: 42, y: 0 });
    assert.equal(proj.distance, 5);

    const beforeSegment = projectPointToPolyline({ x: -12, y: 4 }, [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ]);
    assert.deepEqual(beforeSegment.point, { x: 0, y: 0 });

    const afterSegment = projectPointToPolyline({ x: 112, y: -4 }, [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ]);
    assert.deepEqual(afterSegment.point, { x: 100, y: 0 });

    const movedCorner = computeMovedCornerBendPoints(poly, 1, { x: 120, y: -20 });
    assert.deepEqual(movedCorner, [{ x: 120, y: -20 }]);

    const movedSeg = computeMovedSegmentBendPoints(poly, 0, { x: 50, y: -40 });
    assert.deepEqual(movedSeg, [
      { x: 0, y: -40 },
      { x: 100, y: -40 },
    ]);

    const movedEndSeg = computeMovedSegmentBendPoints(poly, 1, { x: 140, y: 50 });
    assert.deepEqual(movedEndSeg, [
      { x: 140, y: 0 },
      { x: 140, y: 100 },
    ]);

    const threeSeg = [
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 50, y: 100 },
      { x: 100, y: 100 },
    ];
    const movedMiddle = computeMovedSegmentBendPoints(threeSeg, 1, { x: 75, y: 40 });
    assert.deepEqual(movedMiddle, [
      { x: 75, y: 0 },
      { x: 75, y: 100 },
    ]);
  });

  it('splits bend points cleanly around an inserted wire junction', () => {
    const poly = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 200, y: 100 },
    ];
    const split = splitWireBendPointsAtPoint(poly, { x: 100, y: 50 }, 1);
    assert.deepEqual(split.before, [{ x: 100, y: 0 }]);
    assert.deepEqual(split.after, [{ x: 100, y: 100 }]);
  });

  it('exits interior board pins outward and routes around multiple obstacles without interior overlap', () => {
    const board = { x: 100, y: 60, width: 220, height: 340 };
    const midPart = { x: 380, y: 140, width: 90, height: 80 };
    // Pin is slightly inside the left edge of the board, target is on the far right past the board and midPart
    const start = { x: 120, y: 180 };
    const end = { x: 540, y: 180 };
    const pts = getRoutedWirePoints(start, end, [], [board, midPart], 16);

    assert.ok(pts.length >= 4);
    assert.deepEqual(pts[0], start);
    assert.deepEqual(pts[pts.length - 1], end);

    // Every wire segment after the outward stub must not pierce the interior of board or midPart
    const insetBoard = { x: board.x + 25, y: board.y + 4, width: board.width - 50, height: board.height - 8 };
    const insetPart = { x: midPart.x + 2, y: midPart.y + 2, width: midPart.width - 4, height: midPart.height - 4 };
    for (let i = 0; i < pts.length - 1; i++) {
      assert.equal(
        segmentIntersectsRect(pts[i], pts[i + 1], insetBoard),
        false,
        `Segment ${i} should not slice through board center`
      );
      assert.equal(
        segmentIntersectsRect(pts[i], pts[i + 1], insetPart),
        false,
        `Segment ${i} should not intersect midPart`
      );
    }
  });

  it('separates parallel wire corridors using routeWiresWithChannelSpacing', () => {
    const blocker = { x: 120, y: -30, width: 80, height: 80 };
    const routed = routeWiresWithChannelSpacing(
      [
        { id: 'w1', start: { x: 0, y: 0 }, end: { x: 300, y: 0 } },
        { id: 'w2', start: { x: 0, y: 20 }, end: { x: 300, y: 20 } },
      ],
      [blocker],
      16,
      10
    );

    const p1 = getRoutedWirePoints({ x: 0, y: 0 }, { x: 300, y: 0 }, routed.w1);
    const p2 = getRoutedWirePoints({ x: 0, y: 20 }, { x: 300, y: 20 }, routed.w2);
    // Horizontal detour coordinates in the middle corridor should not coincide
    const midY1 = p1.find((_p, i) => i > 0 && i < p1.length - 1)?.y;
    const midY2 = p2.find((_p, i) => i > 0 && i < p2.length - 1)?.y;
    assert.ok(midY1 !== undefined && midY2 !== undefined);
    assert.notEqual(midY1, midY2);

    for (const poly of [p1, p2]) {
      for (let i = 0; i < poly.length - 1; i++) {
        const dx = Math.abs(poly[i].x - poly[i + 1].x);
        const dy = Math.abs(poly[i].y - poly[i + 1].y);
        assert.ok(dx < 0.5 || dy < 0.5, `Expected orthogonal segment, got ${JSON.stringify(poly[i])} -> ${JSON.stringify(poly[i + 1])}`);
      }
    }
  });

  it('re-routes automatically when stale bendPoints intersect a moved obstacle', () => {
    const movedComp = { x: 110, y: -25, width: 60, height: 50 };
    const pts = getRoutedWirePoints(
      { x: 0, y: 0 },
      { x: 280, y: 0 },
      [{ x: 140, y: 0 }],
      [movedComp],
      14
    );
    const interior = { x: movedComp.x + 2, y: movedComp.y + 2, width: movedComp.width - 4, height: movedComp.height - 4 };
    for (let i = 0; i < pts.length - 1; i++) {
      assert.equal(segmentIntersectsRect(pts[i], pts[i + 1], interior), false);
    }
  });

  it('adds upward jump arcs where horizontal wire segments cross vertical segments', () => {
    const horizLtr = [{ x: 0, y: 100 }, { x: 200, y: 100 }];
    const horizRtl = [{ x: 200, y: 100 }, { x: 0, y: 100 }];
    const vert = [{ x: 100, y: 0 }, { x: 100, y: 200 }];

    const ltrPath = buildSvgPathWithJumps(horizLtr, [vert], 5.5);
    assert.equal(ltrPath, 'M 0 100 L 94.5 100 A 5.5 5.5 0 0 1 105.5 100 L 200 100');

    const rtlPath = buildSvgPathWithJumps(horizRtl, [vert], 5.5);
    assert.equal(rtlPath, 'M 200 100 L 105.5 100 A 5.5 5.5 0 0 0 94.5 100 L 0 100');

    // Vertical wire should stay flat (single bridge per crossing)
    const vertPath = buildSvgPathWithJumps(vert, [horizLtr], 5.5);
    assert.equal(vertPath, 'M 100 0 L 100 200');

    // T-junction touching at an endpoint must not jump
    const tBranch = [{ x: 100, y: 100 }, { x: 100, y: 200 }];
    assert.equal(buildSvgPathWithJumps(horizLtr, [tBranch], 5.5), 'M 0 100 L 200 100');

    // Multiple crossings along one horizontal wire
    const vert2 = [{ x: 140, y: 0 }, { x: 140, y: 200 }];
    const multiPath = buildSvgPathWithJumps(horizLtr, [vert, vert2], 5);
    assert.equal(
      multiPath,
      'M 0 100 L 95 100 A 5 5 0 0 1 105 100 L 135 100 A 5 5 0 0 1 145 100 L 200 100'
    );
  });

  it('places junction dots strictly where 3+ wire directions meet (never on 90° bends or crossings)', () => {
    // 1. T-junction where vertical GND wire ends on horizontal bottom bus -> 1 dot
    const bus = [{ x: 0, y: 200 }, { x: 200, y: 200 }];
    const gndDrop = [{ x: 100, y: 120 }, { x: 100, y: 200 }];
    assert.deepEqual(computeWireJunctionDots([bus, gndDrop]), [{ x: 100, y: 200 }]);

    // 2. 2-segment 90° bend -> 0 dots
    const cornerA = [{ x: 0, y: 100 }, { x: 100, y: 100 }];
    const cornerB = [{ x: 100, y: 100 }, { x: 100, y: 200 }];
    assert.deepEqual(computeWireJunctionDots([cornerA, cornerB]), []);

    // 3. Unconnected crossing (no endpoint at intersection) -> 0 dots
    const horiz = [{ x: 0, y: 100 }, { x: 200, y: 100 }];
    const vert = [{ x: 100, y: 0 }, { x: 100, y: 200 }];
    assert.deepEqual(computeWireJunctionDots([horiz, vert]), []);

    // 4. 3 wires meeting at the same pin node -> 1 dot
    const r1 = [{ x: 40, y: 60 }, { x: 120, y: 60 }];
    const r2 = [{ x: 120, y: 60 }, { x: 200, y: 60 }];
    const drop = [{ x: 120, y: 60 }, { x: 120, y: 180 }];
    assert.deepEqual(computeWireJunctionDots([r1, r2, drop]), [{ x: 120, y: 60 }]);
  });

  it('resolves vertical voltage/current source prefixes and engineering values', () => {
    assert.equal(getReferencePrefix('dc_voltage'), 'V');
    assert.equal(getReferencePrefix('dc_current'), 'I');
    assert.equal(
      resolveComponentValue({ id: 'v1', definitionId: 'dc_voltage', properties: { electrical: { voltage: 12 } } }),
      '12V'
    );
    assert.equal(
      resolveComponentValue({ id: 'v2', definitionId: 'dc_voltage', properties: {} }),
      '5V'
    );
    assert.equal(
      resolveComponentValue({ id: 'i1', definitionId: 'dc_current', properties: { electrical: { current: 0.002 } } }),
      '2mA'
    );
  });

  it('detects multi-wire non-junction component pins and places auto-junctions 1 grid step outward', () => {
    const wires = [
      { id: 'w1', from: 'r1', fromPin: '2', to: 'r2', toPin: '1' },
      { id: 'w2', from: 'r1', fromPin: '2', to: 'gnd', toPin: '1' },
      { id: 'w3', from: 'j1', fromPin: '1', to: 'r2', toPin: '2' },
      { id: 'w4', from: 'j1', fromPin: '1', to: 'v1', toPin: '2' },
      { id: 'w5', from: 'j1', fromPin: '1', to: 'gnd', toPin: '1' },
    ];
    const groups = findMultiWireComponentPins(wires, (id) => id.startsWith('j'));
    assert.deepEqual(groups, [
      { componentId: 'r1', pinName: '2', wireIds: ['w1', 'w2'] },
      { componentId: 'gnd', pinName: '1', wireIds: ['w2', 'w5'] },
    ]);

    // Horizontal resistor right pin -> places junction 20px to the right (+X)
    assert.deepEqual(
      computeAutoJunctionPosition({ x: 140, y: 80 }, { x: 100, y: 80 }, { x: 240, y: 80 }, 20, []),
      { x: 160, y: 80 }
    );

    // Avoids occupied spot at (160, 80) by stepping outward to (180, 80)
    assert.deepEqual(
      computeAutoJunctionPosition({ x: 140, y: 80 }, { x: 100, y: 80 }, { x: 240, y: 80 }, 20, [{ x: 160, y: 80 }]),
      { x: 180, y: 80 }
    );

    // Ground pin above ground bars -> places junction 20px upward (-Y)
    assert.deepEqual(
      computeAutoJunctionPosition({ x: 200, y: 200 }, { x: 200, y: 220 }, { x: 200, y: 120 }, 20, []),
      { x: 200, y: 180 }
    );
  });

  it('auto-formats SI engineering units compactly on canvas', () => {
    assert.equal(formatEngineeringSI('1000Ω'), '1kΩ');
    assert.equal(formatEngineeringSI('10000Ω'), '10kΩ');
    assert.equal(formatEngineeringSI('2200 ohm'), '2.2kΩ');
    assert.equal(formatEngineeringSI('0.0001F'), '100µF');
    assert.equal(formatEngineeringSI('100uF'), '100µF');
    assert.equal(formatEngineeringSI(0.0000001, 'F'), '100nF');
    assert.equal(formatEngineeringSI(0.002, 'A'), '2mA');
    assert.equal(formatEngineeringSI('1000Hz'), '1kHz');
    assert.equal(resolveComponentValue({ id: 'r1', definitionId: 'resistor', properties: { resistance: 1000 } }), '1kΩ');
    assert.equal(resolveComponentValue({ id: 'r2', definitionId: 'resistor', properties: { resistance: 10000 } }), '10kΩ');
    assert.equal(resolveComponentValue({ id: 'c1', definitionId: 'capacitor', properties: { capacitance: 0.0001 } }), '100µF');
    assert.equal(formatEngineeringSI('LM358'), 'LM358');
  });

  it('detects mid-segment T-junction dots with slight sub-pixel offsets', () => {
    const bus = [{ x: 40, y: 60 }, { x: 240, y: 60 }];
    const dropFromTopR1 = [{ x: 140.4, y: 60.8 }, { x: 140, y: 180 }];
    const dots = computeWireJunctionDots([bus, dropFromTopR1]);
    assert.equal(dots.length, 1);
    assert.ok(Math.abs(dots[0].x - 140.4) < 1 && Math.abs(dots[0].y - 60.8) < 1);
  });

  it('computes standardized generic ic_box geometry with 20px pitch, >=100px width, CLK gap, and RST offset', () => {
    assert.equal(isMultiPinIcDefinition('catalog_ic_1', 'sequential', 11, 'ic_box'), true);
    assert.equal(isMultiPinIcDefinition('catalog_chip_2pin', 'analog', 2, 'ic_box'), true);
    assert.equal(isMultiPinIcDefinition('and', 'logic', 3), false);
    assert.equal(isIcOrGateTopLabelComponent('and', 'logic', 3), true);
    assert.equal(getShortIcTitle('Catalog Chip IC', 'catalog_chip'), 'Catalog Chip');
    assert.equal(getShortIcTitle('Dual Comparator Block', 'dual_comp'), 'Dual Comparator');

    const genericPorts = [
      { id: 'D0', name: 'D0', side: 'left', position: { x: -30, y: -25 } },
      { id: 'D1', name: 'D1', side: 'left', position: { x: -30, y: -15 } },
      { id: 'D2', name: 'D2', side: 'left', position: { x: -30, y: -5 } },
      { id: 'D3', name: 'D3', side: 'left', position: { x: -30, y: 5 } },
      { id: 'EN', name: 'EN', side: 'left', position: { x: -30, y: 15 } },
      { id: 'CLK', name: 'CLK', side: 'left', position: { x: -30, y: 25 } },
      { id: 'Q0', name: 'Q0', side: 'right', position: { x: 30, y: -25 } },
      { id: 'Q1', name: 'Q1', side: 'right', position: { x: 30, y: -15 } },
      { id: 'Q2', name: 'Q2', side: 'right', position: { x: 30, y: -5 } },
      { id: 'Q3', name: 'Q3', side: 'right', position: { x: 30, y: 5 } },
      { id: 'RST', name: 'RST', side: 'bottom', position: { x: 0, y: 45 } },
    ];
    const layout = buildStandardIcBlockLayout(genericPorts);
    assert.ok(layout.width >= 100, 'IC width must be >= 100px');
    const leftPins = layout.pins.filter((p) => p.side === 'left');
    for (let i = 1; i < leftPins.length; i++) {
      assert.equal(leftPins[i].leadEnd.y - leftPins[i - 1].leadEnd.y, 20);
    }
    const clk = layout.pins.find((p) => p.pin.name === 'CLK')!;
    assert.equal(clk.isClock, true);
    assert.equal(clk.labelPos.x - layout.leftEdge, 11); // 7px triangle + 4px gap
    const rst = layout.pins.find((p) => p.pin.name === 'RST')!;
    assert.equal(layout.bottomEdge - rst.labelPos.y, 12); // 12px upward inside bottom border
    const svg = renderStandardIcBlockSvg(layout);
    assert.ok(svg.includes('>CLK<') && svg.includes('>RST<') && svg.includes('<path d="M'));

    // 555 Timer top pins (RST_n, VCC) enforce >= 40px horizontal spacing so labels never overlap
    const timer555Layout = buildStandardIcBlockLayout([
      { id: 'TRIG', name: 'TRIG', side: 'left', position: { x: -30, y: -20 } },
      { id: 'THRES', name: 'THRES', side: 'left', position: { x: -30, y: 0 } },
      { id: 'CTRL', name: 'CTRL', side: 'left', position: { x: -30, y: 20 } },
      { id: 'OUT', name: 'OUT', side: 'right', position: { x: 30, y: -10 } },
      { id: 'DISCH', name: 'DISCH', side: 'right', position: { x: 30, y: 10 } },
      { id: 'RST_n', name: 'RST_n', side: 'top', position: { x: -10, y: -40 } },
      { id: 'VCC', name: 'VCC', side: 'top', position: { x: 10, y: -40 } },
      { id: 'GND', name: 'GND', side: 'bottom', position: { x: 0, y: 40 } },
    ]);
    const timerTopPins = timer555Layout.pins.filter((p) => p.side === 'top');
    assert.equal(timerTopPins.length, 2);
    assert.ok(timerTopPins[1].leadEnd.x - timerTopPins[0].leadEnd.x >= 40);

    // Relays (e.g. SW1 · DPDT Relay) place headers cleanly above the symbol instead of slicing across pins
    assert.equal(isIcOrGateTopLabelComponent('dpdt_relay', 'passive', 8), true);
  });

  it('humanizes raw snake_case IDs, prevents IC scale distortion, builds crisp IC thumbnails, and clears selection boxes above headers', () => {
    assert.equal(humanizeComponentId('dual_adc_module'), 'Dual ADC Module');
    assert.equal(humanizeComponentId('quad_dac_mux'), 'Quad DAC MUX');
    assert.equal(getShortIcTitle('dual_adc_module', 'dual_adc_module'), 'Dual ADC Module');

    // IC scale clamping preserves only flip sign (±1)
    assert.deepEqual(resolveComponentRenderScale('chip_a', 'sequential', 8, { x: 1.6, y: 0.7 }, 'ic_box'), { x: 1, y: 1 });
    assert.deepEqual(resolveComponentRenderScale('chip_b', 'sequential', 4, { x: -1.4, y: 1.8 }, 'ic_box'), { x: -1, y: 1 });
    assert.deepEqual(resolveComponentRenderScale('resistor', 'passives', 2, { x: 1.5, y: 1.5 }), { x: 1.5, y: 1.5 });

    // Top header sits >= 10px (14px) above the outer selection box border (and above top pins if present)
    const bodyTop = -60;
    const outerSelTop = bodyTop - SCHEMATIC_THEME.box.paddingPx; // -66
    const headerY = getIcTopHeaderY(bodyTop, -40);
    assert.ok(outerSelTop - headerY >= 10, `Expected >=10px gap above selection box, got ${outerSelTop - headerY}`);
    const headerWithTopPins = getIcTopHeaderY(-80, -100);
    assert.ok(-100 - headerWithTopPins >= 10);

    // Generic IC thumbnail includes visible non-scaling-stroke rectangle border, leads, and badge
    const thumb = buildIcThumbnailSvg(
      [
        { id: 'J', name: 'J', side: 'left', position: { x: -80, y: -20 } },
        { id: 'CLK', name: 'CLK', side: 'left', position: { x: -80, y: 0 } },
        { id: 'K', name: 'K', side: 'left', position: { x: -80, y: 20 } },
        { id: 'Q', name: 'Q', side: 'right', position: { x: 80, y: -20 } },
        { id: 'QN', name: 'Q̅', side: 'right', position: { x: 80, y: 20 } },
      ],
      'catalog_jk_chip',
      'Quad JK Timer'
    );
    assert.ok(thumb.includes('vector-effect="non-scaling-stroke"'));
    assert.ok(thumb.includes('<rect '));
    assert.ok(thumb.includes('>QJT<'));

    // 3 left pins / 2 right pins align right outputs symmetrically to top (-20) and bottom (+20)
    const jkLayout = buildStandardIcBlockLayout([
      { id: 'J', name: 'J', side: 'left', position: { x: -30, y: -10 } },
      { id: 'CLK', name: 'CLK', side: 'left', position: { x: -30, y: 0 } },
      { id: 'K', name: 'K', side: 'left', position: { x: -30, y: 10 } },
      { id: 'Q', name: 'Q', side: 'right', position: { x: 30, y: -10 } },
      { id: 'QN', name: 'Q̅', side: 'right', position: { x: 30, y: 10 } },
    ]);
    const rightY = jkLayout.pins.filter((p) => p.side === 'right').map((p) => p.leadEnd.y);
    assert.deepEqual(rightY, [-20, 20]);
    const icSvg = renderStandardIcBlockSvg(jkLayout);
    assert.ok(icSvg.includes('<rect ') && icSvg.includes('>CLK<'));
  });

  it('prevents wires from crossing sibling IC pins (Q0..Q3) even with stale bendPoints', () => {
    const icBody = { x: 0, y: -20, width: 80, height: 100 };
    const q0 = { x: 100, y: 0 };
    const q1 = { x: 100, y: 20 };
    const q2 = { x: 100, y: 40 };
    const q3 = { x: 100, y: 60 };
    const allPins = [q0, q1, q2, q3];
    const target = { x: 200, y: 120 };

    // Even with stale bendPoint dropping straight down across Q1/Q2/Q3, router must dodge all foreign pins
    const poly = getRoutedWirePoints(
      q0,
      target,
      [{ x: 100, y: 120 }],
      [icBody],
      14,
      allPins
    );

    const foreignKeepouts = [q1, q2, q3].map((p) => ({
      x: p.x - 2,
      y: p.y - 2,
      width: 4,
      height: 4,
    }));
    for (let i = 0; i < poly.length - 1; i++) {
      for (const rect of foreignKeepouts) {
        assert.equal(
          segmentIntersectsRect(poly[i], poly[i + 1], rect),
          false,
          `Segment ${JSON.stringify(poly[i])}->${JSON.stringify(poly[i + 1])} must not cross pin ${JSON.stringify(rect)}`
        );
      }
    }
  });

  it('prevents collinear segment overlap between different-net wires fanning off stacked IC pins', () => {
    const icBody = { x: 0, y: -20, width: 80, height: 100 };
    const q0 = { x: 100, y: 0 };
    const q1 = { x: 100, y: 20 };
    const q2 = { x: 100, y: 40 };
    const q3 = { x: 100, y: 60 };
    const t0 = { x: 220, y: 140 };
    const t1 = { x: 220, y: 120 };
    const t2 = { x: 220, y: 100 };
    const allPins = [q0, q1, q2, q3, t0, t1, t2];

    const polys = computeNonOverlappingWirePolylines(
      [
        { id: 'w0', netKey: 'net_q0', start: q0, end: t0 },
        { id: 'w1', netKey: 'net_q1', start: q1, end: t1 },
        { id: 'w2', netKey: 'net_q2', start: q2, end: t2 },
      ],
      [icBody],
      14,
      20,
      allPins
    );

    const wireIds = ['w0', 'w1', 'w2'];
    // 1. No wire crosses any non-endpoint pin (especially Q3!)
    const endpointsByWire: Record<string, Array<{ x: number; y: number }>> = {
      w0: [q0, t0],
      w1: [q1, t1],
      w2: [q2, t2],
    };
    for (const id of wireIds) {
      const poly = polys[id];
      const own = endpointsByWire[id];
      const foreign = allPins.filter(
        (p) => own.every((ep) => Math.hypot(ep.x - p.x, ep.y - p.y) > 2)
      );
      for (let i = 0; i < poly.length - 1; i++) {
        for (const fp of foreign) {
          assert.equal(
            segmentIntersectsRect(poly[i], poly[i + 1], { x: fp.x - 2, y: fp.y - 2, width: 4, height: 4 }),
            false,
            `${id} segment ${i} crossed foreign pin (${fp.x},${fp.y})`
          );
        }
      }
    }

    // 2. No two different-net wires share overlapping collinear horizontal/vertical segments
    for (let aIdx = 0; aIdx < wireIds.length; aIdx++) {
      for (let bIdx = aIdx + 1; bIdx < wireIds.length; bIdx++) {
        const pa = polys[wireIds[aIdx]];
        const pb = polys[wireIds[bIdx]];
        for (let i = 0; i < pa.length - 1; i++) {
          for (let j = 0; j < pb.length - 1; j++) {
            const a1 = pa[i], a2 = pa[i + 1];
            const b1 = pb[j], b2 = pb[j + 1];
            const aV = Math.abs(a1.x - a2.x) < 0.5 && Math.abs(a1.y - a2.y) > 2;
            const bV = Math.abs(b1.x - b2.x) < 0.5 && Math.abs(b1.y - b2.y) > 2;
            if (aV && bV && Math.abs(a1.x - b1.x) < 13) {
              const overlap =
                Math.min(Math.max(a1.y, a2.y), Math.max(b1.y, b2.y)) -
                Math.max(Math.min(a1.y, a2.y), Math.min(b1.y, b2.y));
              assert.ok(
                overlap <= 2,
                `${wireIds[aIdx]} and ${wireIds[bIdx]} overlap vertically (${a1.x} vs ${b1.x}, overlap=${overlap})`
              );
            }
            const aH = Math.abs(a1.y - a2.y) < 0.5 && Math.abs(a1.x - a2.x) > 2;
            const bH = Math.abs(b1.y - b2.y) < 0.5 && Math.abs(b1.x - b2.x) > 2;
            if (aH && bH && Math.abs(a1.y - b1.y) < 13) {
              const overlap =
                Math.min(Math.max(a1.x, a2.x), Math.max(b1.x, b2.x)) -
                Math.max(Math.min(a1.x, a2.x), Math.min(b1.x, b2.x));
              assert.ok(
                overlap <= 2,
                `${wireIds[aIdx]} and ${wireIds[bIdx]} overlap horizontally (${a1.y} vs ${b1.y}, overlap=${overlap})`
              );
            }
          }
        }
      }
    }
  });

  it('keeps wires off IC body borders, pin leads, and sibling pins (JK Latch + D Flip-Flop)', () => {
    const u2Body = { x: -60, y: -40, width: 120, height: 80 };
    const u3Body = { x: 40, y: 100, width: 120, height: 60 };
    const mk = (x: number, y: number, ax: number, ay: number, ox: number, oy: number) => ({
      tip: { x, y },
      anchor: { x: ax, y: ay },
      outward: { x: ox, y: oy },
    });
    const pinKeepouts = [
      // U2 JK Latch
      mk(-80, -20, -60, -20, -1, 0), // J
      mk(-80, 0, -60, 0, -1, 0),     // EN
      mk(-80, 20, -60, 20, -1, 0),   // K
      mk(80, -20, 60, -20, 1, 0),    // Q
      mk(80, 20, 60, 20, 1, 0),      // Q̅
      // U3 D Flip-Flop
      mk(20, 120, 40, 120, -1, 0),   // D
      mk(20, 140, 40, 140, -1, 0),   // CLK
      mk(180, 120, 160, 120, 1, 0),  // Q
      mk(180, 140, 160, 140, 1, 0),  // Q̅
    ];
    const farEnd = { x: 400, y: 80 };
    const avoidPins = [...pinKeepouts.map((k) => k.tip), farEnd];
    const headers = [
      { x: -64, y: -68, width: 128, height: 28 },
      { x: 36, y: 72, width: 128, height: 28 },
    ];

    const polys = computeNonOverlappingWirePolylines(
      [
        { id: 'w_j', netKey: 'n_j', start: { x: -80, y: -20 }, end: farEnd },
        { id: 'w_q', netKey: 'n_q', start: { x: 80, y: -20 }, end: { x: 20, y: 120 } },
        { id: 'w_clk', netKey: 'n_clk', start: { x: 80, y: 20 }, end: { x: 20, y: 140 } },
      ],
      [u2Body, u3Body],
      14,
      20,
      avoidPins,
      pinKeepouts,
      headers
    );

    const paddedBodies = [
      { x: u2Body.x - 4, y: u2Body.y - 4, width: u2Body.width + 8, height: u2Body.height + 8 },
      { x: u3Body.x - 4, y: u3Body.y - 4, width: u3Body.width + 8, height: u3Body.height + 8 },
    ];

    const endpoints: Record<string, Array<{ x: number; y: number }>> = {
      w_j: [{ x: -80, y: -20 }, farEnd],
      w_q: [{ x: 80, y: -20 }, { x: 20, y: 120 }],
      w_clk: [{ x: 80, y: 20 }, { x: 20, y: 140 }],
    };

    for (const [id, poly] of Object.entries(polys)) {
      const own = endpoints[id];
      // 1. No wire rides on or inside any padded IC body border
      for (let i = 0; i < poly.length - 1; i++) {
        for (const body of paddedBodies) {
          assert.equal(
            segmentIntersectsRect(poly[i], poly[i + 1], body),
            false,
            `${id} seg ${i} touched/entered IC body: ${JSON.stringify(poly[i])}->${JSON.stringify(poly[i + 1])}`
          );
        }
        // 2. No wire cuts across any foreign pin tip or metal lead segment
        for (const pk of pinKeepouts) {
          if (own.some((ep) => Math.hypot(ep.x - pk.tip.x, ep.y - pk.tip.y) <= 2)) continue;
          const leadRect = {
            x: Math.min(pk.tip.x, pk.anchor.x) - 2,
            y: Math.min(pk.tip.y, pk.anchor.y) - 2,
            width: Math.abs(pk.tip.x - pk.anchor.x) + 4,
            height: Math.abs(pk.tip.y - pk.anchor.y) + 4,
          };
          assert.equal(
            segmentIntersectsRect(poly[i], poly[i + 1], leadRect),
            false,
            `${id} seg ${i} crossed foreign pin lead ${JSON.stringify(leadRect)}`
          );
        }
      }
    }

    // 3. w_j must exit J straight left (never dropping down over EN/K)
    assert.ok(polys.w_j[1].x < polys.w_j[0].x, 'w_j must exit J outward to the left');
    // 4. w_clk must enter CLK horizontally from the left (never slicing down U3.left)
    const clkEnd = polys.w_clk[polys.w_clk.length - 1];
    const clkPrev = polys.w_clk[polys.w_clk.length - 2];
    assert.ok(clkPrev.x < clkEnd.x && clkPrev.y === clkEnd.y, 'w_clk must enter CLK horizontally from the left');
  });

  it('keeps tight diagonal IC pins off corner borders (image_450c25c1 case)', () => {
    const u2Body = { x: -60, y: -40, width: 120, height: 80 };
    const u3Body = { x: 80, y: 100, width: 120, height: 60 };
    const mk = (x: number, y: number, ax: number, ay: number, ox: number, oy: number) => ({
      tip: { x, y },
      anchor: { x: ax, y: ay },
      outward: { x: ox, y: oy },
    });
    const pinKeepouts = [
      mk(80, -20, 60, -20, 1, 0),    // U2 Q
      mk(80, 20, 60, 20, 1, 0),      // U2 Q̅
      mk(60, 120, 80, 120, -1, 0),   // U3 D
      mk(60, 140, 80, 140, -1, 0),   // U3 CLK
    ];
    const topTarget = { x: 60, y: -80 };
    const polys = computeNonOverlappingWirePolylines(
      [
        { id: 'w_clk', netKey: 'n_clk', start: { x: 80, y: 20 }, end: { x: 60, y: 140 } },
        { id: 'w_d', netKey: 'n_d', start: { x: 60, y: 120 }, end: topTarget },
      ],
      [u2Body, u3Body],
      14,
      20,
      [...pinKeepouts.map((k) => k.tip), topTarget],
      pinKeepouts
    );

    const paddedBodies = [
      { x: u2Body.x - 4, y: u2Body.y - 4, width: u2Body.width + 8, height: u2Body.height + 8 },
      { x: u3Body.x - 4, y: u3Body.y - 4, width: u3Body.width + 8, height: u3Body.height + 8 },
    ];
    for (const [id, poly] of Object.entries(polys)) {
      for (let i = 0; i < poly.length - 1; i++) {
        for (const body of paddedBodies) {
          assert.equal(
            segmentIntersectsRect(poly[i], poly[i + 1], body),
            false,
            `${id} seg ${i} hugged/entered IC border: ${JSON.stringify(poly[i])}->${JSON.stringify(poly[i + 1])}`
          );
        }
      }
    }
  });

  it('prevents adjacent IC top header labels (U2 7474 vs U3 7490) from colliding', () => {
    const layout = layoutIcTopHeaders([
      {
        id: 'u1',
        centerX: 80,
        baseY: -120,
        reference: 'U1',
        partNumber: '7475',
        shortTitle: 'D Latch',
      },
      {
        id: 'u2',
        centerX: 40,
        baseY: 20,
        reference: 'U2',
        partNumber: '7474',
        shortTitle: 'D Flip-Flop',
      },
      {
        id: 'u3',
        centerX: 185,
        baseY: 20,
        reference: 'U3',
        partNumber: '7490',
        shortTitle: 'BCD Counter',
      },
    ]);

    assert.equal(layout.u1.stacked, false);
    assert.equal(layout.u2.stacked, true);
    assert.equal(layout.u3.stacked, true);

    // Very closely placed ICs still stagger vertically if even stacked labels would touch
    const closeLayout = layoutIcTopHeaders([
      { id: 'a', centerX: 0, baseY: 0, reference: 'U1', partNumber: '7474', shortTitle: 'D Flip-Flop' },
      { id: 'b', centerX: 50, baseY: 0, reference: 'U2', partNumber: '7490', shortTitle: 'BCD Counter' },
    ]);
    assert.notEqual(closeLayout.a.y, closeLayout.b.y);
  });

  it('exits U2 Q/Q-bar outward without crowding U3 EN or dropping straight off Q-bar', () => {
    const u2Body = { x: -40, y: -30, width: 100, height: 60 };
    const u3Body = { x: 112, y: -20, width: 100, height: 100 };
    const mk = (x: number, y: number, ax: number, ay: number, ox: number, oy: number) => ({
      tip: { x, y },
      anchor: { x: ax, y: ay },
      outward: { x: ox, y: oy },
    });
    const pinKeepouts = [
      mk(-60, -10, -40, -10, -1, 0), // U2 D
      mk(-60, 10, -40, 10, -1, 0),   // U2 CLK
      mk(80, -10, 60, -10, 1, 0),    // U2 Q
      mk(80, 10, 60, 10, 1, 0),      // U2 Q̅
      mk(92, 30, 112, 30, -1, 0),    // U3 EN
      mk(92, 50, 112, 50, -1, 0),    // U3 CLK
      mk(162, 100, 162, 80, 0, 1),   // U3 RST
    ];
    // 32px gap between U2.Q/Q-bar tips (x=80) and U3.EN/CLK tips (x=112? wait: 92 + 20 = 112 body -> tip=92? No! Wait: body=112, pin=92 -> 12px? Let's test realistic 32px gap!)
    const u3BodyReal = { x: 132, y: -20, width: 100, height: 100 };
    const pinKeepoutsReal = [
      mk(-60, -10, -40, -10, -1, 0),
      mk(-60, 10, -40, 10, -1, 0),
      mk(80, -10, 60, -10, 1, 0),   // U2 Q
      mk(80, 10, 60, 10, 1, 0),     // U2 Q̅
      mk(112, 30, 132, 30, -1, 0),  // U3 EN
      mk(112, 50, 132, 50, -1, 0),  // U3 CLK
      mk(182, 100, 182, 80, 0, 1),  // U3 RST
    ];

    const polys = computeNonOverlappingWirePolylines(
      [
        { id: 'w_clk', netKey: 'n_clk', start: { x: 80, y: -10 }, end: { x: 112, y: 50 } },
        { id: 'w_rst', netKey: 'n_rst', start: { x: 80, y: 10 }, end: { x: 182, y: 100 } },
      ],
      [u2Body, u3BodyReal],
      14,
      20,
      pinKeepoutsReal.map((k) => k.tip),
      pinKeepoutsReal
    );

    const wClk = polys.w_clk;
    const wRst = polys.w_rst;
    // Both wires must exit their U2 pins horizontally outward (+X >= 6px) before turning down
    assert.ok(wClk[1].x >= wClk[0].x + 6 && wClk[1].y === wClk[0].y, `w_clk must exit Q rightward: ${JSON.stringify(wClk)}`);
    assert.ok(wRst[1].x >= wRst[0].x + 6 && wRst[1].y === wRst[0].y, `w_rst must exit Q-bar rightward: ${JSON.stringify(wRst)}`);

    // w_rst must enter U3.RST vertically upward from below RST tip
    const rstEnd = wRst[wRst.length - 1];
    const rstPrev = wRst[wRst.length - 2];
    assert.ok(rstPrev.x === rstEnd.x && rstPrev.y > rstEnd.y, `w_rst must enter RST upward: ${JSON.stringify(wRst)}`);

    // Neither wire may cross near U3.EN pin circle (112, 30) within ±5px
    const enKeepout = { x: 112 - 5, y: 30 - 5, width: 10, height: 10 };
    for (const poly of [wClk, wRst]) {
      for (let i = 0; i < poly.length - 1; i++) {
        assert.equal(segmentIntersectsRect(poly[i], poly[i + 1], enKeepout), false);
      }
    }
    void pinKeepouts;
    void u3Body;
  });

  it('assigns P prefix (P1, P2) to Port primitives with no redundant bottom value and routes all custom_ic boxes as top-label ICs', () => {
    assert.equal(getReferencePrefix('port'), 'P');
    assert.equal(resolveComponentValue({ id: 'p1', definitionId: 'port', properties: { name: 'A' } }), '');
    assert.equal(resolveComponentValue({ id: 'p2', definitionId: 'port', properties: {} }), '');

    const labelMap = buildComponentLabelMap([
      { id: 'port_1', definitionId: 'port', properties: { name: 'CLK' } },
      { id: 'port_2', definitionId: 'port', properties: { name: 'OUT' } },
      { id: 'ic_locked', definitionId: 'custom_ic_locked', properties: {} },
    ]);
    assert.deepEqual(labelMap.get('port_1'), { reference: 'P1', value: '' });
    assert.deepEqual(labelMap.get('port_2'), { reference: 'P2', value: '' });
    assert.equal(labelMap.get('ic_locked')?.reference, 'U1');

    assert.equal(isMultiPinIcDefinition('custom_ic_demo', 'custom_ics', 2), true);
    assert.equal(isMultiPinIcDefinition('protected-logic-core', 'custom', 2, 'ic_box'), true);
    assert.equal(isIcOrGateTopLabelComponent('protected-logic-core', 'custom', 2, 'ic_box'), true);
    assert.equal(getShortIcTitle(undefined, 'protected-logic-core'), 'Protected Logic Core');
    assert.equal(getShortIcTitle('protected-logic-core-demo', 'protected-logic-core-demo'), 'Protected Logic Core Demo');
  });

  it('groups 2-to-4 Decoder nets by connectivity and assigns 4 distinct 20px vertical bus tracks with strict same-net dots & jump arcs', () => {
    const decoderObstacles = [
      { x: -110, y: -112, width: 22, height: 24 }, // NOT0
      { x: -110, y: 88, width: 22, height: 24 },   // NOT1
      { x: 86, y: -162, width: 26, height: 24 },   // AND0
      { x: 86, y: -62, width: 26, height: 24 },    // AND1
      { x: 86, y: 38, width: 26, height: 24 },     // AND2
      { x: 86, y: 138, width: 26, height: 24 },    // AND3
    ];
    const mkPin = (x: number, y: number, ax: number, ay: number, ox: number, oy: number) => ({
      tip: { x, y },
      anchor: { x: ax, y: ay },
      outward: { x: ox, y: oy },
    });
    const pinKeepouts = [
      mkPin(-80, -100, -88, -100, 1, 0),
      mkPin(-80, 100, -88, 100, 1, 0),
      mkPin(-80, -20, -88, -20, 1, 0),
      mkPin(-80, 20, -88, 20, 1, 0),
      mkPin(80, -160, 90, -160, -1, 0),
      mkPin(80, -140, 90, -140, -1, 0),
      mkPin(80, -60, 90, -60, -1, 0),
      mkPin(80, -40, 90, -40, -1, 0),
      mkPin(80, 40, 90, 40, -1, 0),
      mkPin(80, 60, 90, 60, -1, 0),
      mkPin(80, 140, 90, 140, -1, 0),
      mkPin(80, 160, 90, 160, -1, 0),
    ];

    const wires = [
      // Net A0_bar
      { id: 'w_a0b_0', fromKey: 'NOT0::Y', toKey: 'AND0::A', start: { x: -80, y: -100 }, end: { x: 80, y: -160 } },
      { id: 'w_a0b_1', fromKey: 'NOT0::Y', toKey: 'AND1::A', start: { x: -80, y: -100 }, end: { x: 80, y: -60 } },
      // Net A0
      { id: 'w_a0_2', fromKey: 'PORT_A0::OUT', toKey: 'AND2::A', start: { x: -80, y: -20 }, end: { x: 80, y: 40 } },
      { id: 'w_a0_3', fromKey: 'PORT_A0::OUT', toKey: 'AND3::A', start: { x: -80, y: -20 }, end: { x: 80, y: 140 } },
      // Net A1_bar
      { id: 'w_a1b_0', fromKey: 'NOT1::Y', toKey: 'AND0::B', start: { x: -80, y: 100 }, end: { x: 80, y: -140 } },
      { id: 'w_a1b_2', fromKey: 'NOT1::Y', toKey: 'AND2::B', start: { x: -80, y: 100 }, end: { x: 80, y: 60 } },
      // Net A1
      { id: 'w_a1_1', fromKey: 'PORT_A1::OUT', toKey: 'AND1::B', start: { x: -80, y: 20 }, end: { x: 80, y: -40 } },
      { id: 'w_a1_3', fromKey: 'PORT_A1::OUT', toKey: 'AND3::B', start: { x: -80, y: 20 }, end: { x: 80, y: 160 } },
    ];

    const polys = computeNonOverlappingWirePolylines(
      wires,
      decoderObstacles,
      14,
      20,
      pinKeepouts.map((p) => p.tip),
      pinKeepouts
    );

    const netByWire: Record<string, string> = {
      w_a0b_0: 'A0_bar',
      w_a0b_1: 'A0_bar',
      w_a0_2: 'A0',
      w_a0_3: 'A0',
      w_a1b_0: 'A1_bar',
      w_a1b_2: 'A1_bar',
      w_a1_1: 'A1',
      w_a1_3: 'A1',
    };

    const verticalXByNet = new Map<string, Set<number>>();
    for (const w of wires) {
      const poly = polys[w.id];
      const net = netByWire[w.id];
      const set = verticalXByNet.get(net) || new Set<number>();
      for (let i = 0; i < poly.length - 1; i++) {
        if (Math.abs(poly[i].x - poly[i + 1].x) < 0.5 && Math.abs(poly[i].y - poly[i + 1].y) > 4) {
          set.add(Math.round(poly[i].x));
        }
      }
      verticalXByNet.set(net, set);
    }

    // All 4 nets must have distinct vertical bus tracks spaced >= 20px apart (zero overlap!)
    const netTracks = Array.from(verticalXByNet.entries()).map(([net, xs]) => {
      assert.equal(xs.size, 1, `Net ${net} should share 1 clean vertical trunk, got ${Array.from(xs).join(', ')}`);
      return Array.from(xs)[0];
    });
    const sortedTracks = [...netTracks].sort((a, b) => a - b);
    for (let i = 1; i < sortedTracks.length; i++) {
      assert.ok(
        sortedTracks[i] - sortedTracks[i - 1] >= 20,
        `Expected >= 20px separation between decoder bus tracks, got ${JSON.stringify(sortedTracks)}`
      );
    }

    // Strict same-net junction dots: detect T-junctions on bus trunks, never cross-net crossings
    const polyList = wires.map((w) => polys[w.id]);
    const netKeyList = wires.map((w) => netByWire[w.id]);
    const dots = computeWireJunctionDots(polyList, [], 2.5, netKeyList);
    assert.ok(dots.length >= 4, `Expected >= 4 same-net T-junction dots across 4 fan-out nets, got ${dots.length}`);

    // Different-net crossings receive 6px jump arcs; same-net segments never jump each other
    const crossH = [{ x: -80, y: 0 }, { x: 80, y: 0 }];
    const crossV = [{ x: 0, y: -60 }, { x: 0, y: 60 }];
    const diffNetSvg = buildSvgPathWithJumps(crossH, [crossV], 6, dots);
    assert.ok(diffNetSvg.includes('A 6 6 0 0 1'), `Expected 6px jump arc, got ${diffNetSvg}`);
    assert.deepEqual(
      computeWireJunctionDots([crossH, crossV], [], 2.5, ['net_A', 'net_B']),
      [],
      'Different-net crossing must never produce a junction dot'
    );
  });

  it('preserves user-dragged bendPoints when moving a straight wire perpendicular to pin outward directions', () => {
    const start = { x: 100, y: 100 };
    const end = { x: 220, y: 100 };
    const pinKeepouts = [
      { tip: start, anchor: { x: 80, y: 100 }, outward: { x: 1, y: 0 } },
      { tip: end, anchor: { x: 240, y: 100 }, outward: { x: -1, y: 0 } },
    ];
    const obstacles = [
      { x: 40, y: 80, width: 40, height: 40 },
      { x: 240, y: 80, width: 40, height: 40 },
    ];

    const bendPoints = computeMovedSegmentBendPoints([start, end], 0, { x: 160, y: 160 });
    assert.deepEqual(bendPoints, [
      { x: 100, y: 160 },
      { x: 220, y: 160 },
    ]);

    const routed = getRoutedWirePoints(start, end, bendPoints, obstacles, 14, [], pinKeepouts);
    assert.deepEqual(routed, [
      { x: 100, y: 100 },
      { x: 100, y: 160 },
      { x: 220, y: 160 },
      { x: 220, y: 100 },
    ]);

    const nonOverlap = computeNonOverlappingWirePolylines(
      [
        {
          id: 'w_dragged',
          netKey: 'n1',
          start,
          end,
          bendPoints,
        },
        {
          id: 'w_neighbor',
          netKey: 'n2',
          start: { x: 100, y: 164 },
          end: { x: 220, y: 164 },
          bendPoints: [],
        },
      ],
      obstacles,
      14,
      16,
      [],
      pinKeepouts
    );
    assert.deepEqual(nonOverlap.w_dragged, [
      { x: 100, y: 100 },
      { x: 100, y: 160 },
      { x: 220, y: 160 },
      { x: 220, y: 100 },
    ]);
  });

  it('preserves user-dragged corner bendPoints through routing', () => {
    const poly = [
      { x: 100, y: 100 },
      { x: 160, y: 100 },
      { x: 160, y: 200 },
      { x: 240, y: 200 },
    ];
    const bendPoints = computeMovedCornerBendPoints(poly, 1, { x: 180, y: 100 });
    const routed = getRoutedWirePoints(poly[0], poly[3], bendPoints, [], 14);
    assert.deepEqual(routed, [
      { x: 100, y: 100 },
      { x: 180, y: 100 },
      { x: 180, y: 200 },
      { x: 240, y: 200 },
    ]);
  });
});



