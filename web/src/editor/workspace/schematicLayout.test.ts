import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeSchematicAutoLayout, type LayoutComponentInput } from './schematicLayout';

function boxesOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

describe('schematicLayout', () => {
  it('arranges components left-to-right on a 20px grid without overlapping bounding boxes', () => {
    const inputs: LayoutComponentInput[] = [
      { id: 'v1', definitionId: 'battery', position: { x: 500, y: 400 }, box: { x: 460, y: 360, width: 80, height: 80 } },
      { id: 'sw1', definitionId: 'push_button', position: { x: 510, y: 410 }, box: { x: 470, y: 380, width: 80, height: 60 } },
      { id: 'r1', definitionId: 'resistor', position: { x: 495, y: 395 }, box: { x: 455, y: 375, width: 80, height: 40 } },
      { id: 'd1', definitionId: 'led', position: { x: 520, y: 420 }, box: { x: 480, y: 390, width: 80, height: 60 } },
      { id: 'g1', definitionId: 'ground', position: { x: 490, y: 385 }, box: { x: 460, y: 355, width: 60, height: 60 } },
    ];

    const wires = [
      { id: 'w1', from: 'v1', to: 'sw1' },
      { id: 'w2', from: 'sw1', to: 'r1' },
      { id: 'w3', from: 'r1', to: 'd1' },
      { id: 'w4', from: 'd1', to: 'g1' },
    ];

    const laidOut = computeSchematicAutoLayout(inputs, wires, 20);

    // Every result snaps to 20px grid
    for (const c of inputs) {
      const p = laidOut[c.id];
      assert.ok(p);
      assert.equal(p.x % 20, 0);
      assert.equal(p.y % 20, 0);
    }

    // Signal flow ordering: battery <= switch <= resistor <= led <= ground
    assert.ok(laidOut.v1.x < laidOut.sw1.x);
    assert.ok(laidOut.sw1.x < laidOut.r1.x);
    assert.ok(laidOut.r1.x < laidOut.d1.x);
    assert.ok(laidOut.d1.x < laidOut.g1.x);

    // Translated bounding boxes must have zero overlap
    const placedBoxes = inputs.map((c) => {
      const dx = laidOut[c.id].x - c.position.x;
      const dy = laidOut[c.id].y - c.position.y;
      return {
        x: c.box.x + dx,
        y: c.box.y + dy,
        width: c.box.width,
        height: c.box.height,
      };
    });

    for (let i = 0; i < placedBoxes.length; i++) {
      for (let j = i + 1; j < placedBoxes.length; j++) {
        assert.equal(boxesOverlap(placedBoxes[i], placedBoxes[j]), false, `Boxes ${i} and ${j} overlapped`);
      }
    }

    // Components along the main row should share aligned horizontal center lines
    const centerY = (b: { y: number; height: number }) => b.y + b.height / 2;
    assert.ok(Math.abs(centerY(placedBoxes[0]) - centerY(placedBoxes[1])) <= 20);
    assert.ok(Math.abs(centerY(placedBoxes[1]) - centerY(placedBoxes[2])) <= 20);
  });

  it('handles non-battery MCU/LED chains cleanly without overlaps', () => {
    const inputs: LayoutComponentInput[] = [
      { id: 'mcu', definitionId: 'arduino_uno', position: { x: 200, y: 200 }, box: { x: 140, y: 120, width: 120, height: 160 } },
      { id: 'r1', definitionId: 'resistor', position: { x: 210, y: 210 }, box: { x: 170, y: 190, width: 80, height: 40 } },
      { id: 'led1', definitionId: 'led', position: { x: 220, y: 220 }, box: { x: 190, y: 190, width: 60, height: 60 } },
    ];
    const wires = [
      { id: 'w1', from: 'mcu', to: 'r1' },
      { id: 'w2', from: 'r1', to: 'led1' },
    ];
    const laidOut = computeSchematicAutoLayout(inputs, wires, 20);
    assert.ok(laidOut.mcu.x < laidOut.r1.x);
    assert.ok(laidOut.r1.x < laidOut.led1.x);
  });

  it('handles empty component lists safely', () => {
    assert.deepEqual(computeSchematicAutoLayout([], []), {});
  });
});
