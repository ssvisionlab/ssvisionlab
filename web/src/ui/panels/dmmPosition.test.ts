import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { clampDmmPosition } from './dmmPosition';

describe('clampDmmPosition', () => {
  it('keeps the instrument below the toolbar and inside the viewport', () => {
    assert.deepEqual(
      clampDmmPosition(-100, -100, 258, 450, 1440, 900, 56),
      { x: 12, y: 68 }
    );
    assert.deepEqual(
      clampDmmPosition(2000, 2000, 258, 450, 1440, 900, 56),
      { x: 1170, y: 438 }
    );
  });

  it('keeps a minimum safe position when the panel exceeds the viewport', () => {
    assert.deepEqual(
      clampDmmPosition(-100, -100, 258, 700, 240, 500, 56),
      { x: 0, y: 68 }
    );
  });
});
