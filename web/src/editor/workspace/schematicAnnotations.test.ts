import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildComponentLabelMap,
  buildRoutedWirePath,
  buildSvgPathWithJumps,
  computeMovedCornerBendPoints,
  computeMovedSegmentBendPoints,
  getReferencePrefix,
  getRoutedWirePoints,
  projectPointToPolyline,
  resolveComponentValue,
  routeWiresWithChannelSpacing,
  segmentIntersectsRect,
  splitWireBendPointsAtPoint,
} from './schematicAnnotations';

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
});


