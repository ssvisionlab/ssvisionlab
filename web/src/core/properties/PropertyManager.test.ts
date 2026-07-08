import test from 'node:test';
import assert from 'node:assert/strict';
import { PropertyManager } from './PropertyManager.ts';

test('PropertyManager routes property access through a single managed store', () => {
  const manager = new PropertyManager('led_1', 'led');

  manager.set('on', true, 'test');
  manager.set('color', '#00ff00', 'test');

  assert.equal(manager.get('on'), true);
  assert.equal(manager.get('color'), '#00ff00');
  assert.equal(manager.snapshot().on, true);
  assert.equal(manager.snapshot().color, '#00ff00');
});
