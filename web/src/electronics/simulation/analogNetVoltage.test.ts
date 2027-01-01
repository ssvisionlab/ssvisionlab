import assert from 'node:assert/strict';
import test from 'node:test';
import { readAnalogNetVoltage } from './analogNetVoltage';

test('reads an analog voltage from a driven pin on a net', () => {
  assert.equal(
    readAnalogNetVoltage(
      [{ componentId: 'resistor_1', pinName: '1' }],
      {
        'resistor_1.1': {
          nodeKey: 'resistor_1.1',
          voltageV: 3.333333,
          currentA: 0,
          digitalState: 'LOW',
        },
      }
    ),
    '3.333 V'
  );
});

test('shows no analog voltage when the net has no measured pin', () => {
  assert.equal(readAnalogNetVoltage([], {}), '—');
  assert.equal(readAnalogNetVoltage([{ componentId: 'R1', pinName: '1' }], null), '—');
});
