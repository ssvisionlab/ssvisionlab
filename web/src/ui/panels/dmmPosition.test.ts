import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { clampDmmPosition } from './dmmPosition';
import { formatMas830lDisplay, MAS830L_STOPS } from './Mas830lFaceplate';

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

  describe('MAS830L overrange display', () => {
    it('shows OL without a stale range unit for open resistance measurements', () => {
      const stop = MAS830L_STOPS.find((item) => item.id === 'ohm_20k');
      assert.ok(stop);
      assert.deepEqual(formatMas830lDisplay(stop, null, true, null, true), {
        text: 'OL',
        negative: false,
        unit: '',
        hv: false,
        overRange: true,
      });
      assert.deepEqual(formatMas830lDisplay(stop, 1e9, true, null, true), {
        text: 'OL',
        negative: false,
        unit: '',
        hv: false,
        overRange: true,
      });
    });
  });

  it('keeps a minimum safe position when the panel exceeds the viewport', () => {
    assert.deepEqual(
      clampDmmPosition(-100, -100, 258, 700, 240, 500, 56),
      { x: 0, y: 68 }
    );
  });
});
