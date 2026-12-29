import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BASYS3_PMOD_HEADERS,
  computePinVoltage,
  getExternalPinSpec,
} from './boardPinCatalog';

describe('boardPinCatalog', () => {
  it('defines all 4 Basys 3 Pmod headers with 12 unique pins and real Artix-7 balls', () => {
    assert.deepEqual(
      BASYS3_PMOD_HEADERS.map((h) => h.id),
      ['JA', 'JB', 'JC', 'JXADC']
    );
    for (const hdr of BASYS3_PMOD_HEADERS) {
      assert.equal(hdr.pins.length, 12);
      const ids = new Set(hdr.pins.map((p) => p.id));
      assert.equal(ids.size, 12);
      const ioPins = hdr.pins.filter((p) => p.kind === 'gpio');
      assert.equal(ioPins.length, 8);
      for (const p of ioPins) {
        assert.ok(p.ball && p.ball.length >= 2, `Missing FPGA ball on ${p.id}`);
      }
      assert.equal(hdr.pins.filter((p) => p.kind === 'ground').length, 2);
      assert.equal(hdr.pins.filter((p) => p.kind === 'power').length, 2);
    }
  });

  it('returns accurate voltage for power, ground, digital high/low, and PWM duty cycle', () => {
    const ja1 = getExternalPinSpec('fpga', 'JA1', 3.3);
    assert.equal(ja1.ball, 'J1');
    assert.equal(computePinVoltage(true, ja1, false, undefined), 0);
    assert.equal(computePinVoltage(true, ja1, true, undefined), 3.3);
    assert.equal(computePinVoltage(true, ja1, false, 50), 1.65);
    assert.equal(computePinVoltage(false, ja1, true, 75), 0);

    const gnd = getExternalPinSpec('fpga', 'JA5', 3.3);
    assert.equal(computePinVoltage(true, gnd, true, 100), 0);

    const pwr5 = getExternalPinSpec('avr', '5V', 5.0);
    assert.equal(computePinVoltage(true, pwr5, false, undefined), 5.0);
    assert.equal(computePinVoltage(false, pwr5, true, undefined), 0);
  });

  it('tags PWM and ADC capabilities accurately across MCU families', () => {
    const unoD9 = getExternalPinSpec('avr', 'D9', 5.0);
    assert.ok(unoD9.capabilities.includes('PWM'));
    assert.equal(unoD9.railVolts, 5.0);

    const unoA0 = getExternalPinSpec('avr', 'A0', 5.0);
    assert.ok(unoA0.capabilities.includes('ADC'));

    const espIO2 = getExternalPinSpec('esp32', 'IO2', 3.3);
    assert.ok(espIO2.capabilities.includes('PWM'));
    assert.ok(espIO2.capabilities.includes('ADC'));
  });
});
