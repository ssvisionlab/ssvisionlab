import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  TWIN_BOARD_CATALOG,
  computeBenchBounds,
  createBoardInstance,
  createInitialBenchBoards,
  makePinStateKey,
  resolveCatalogEntry,
} from './digitalTwinBoardBench';

describe('digitalTwinBoardBench', () => {
  it('supports starting blank or seeding a selected Digital Twin board', () => {
    const blankExplicit = createInitialBenchBoards('esp32_wroom', true);
    assert.equal(blankExplicit.length, 0);

    const blankProject = createInitialBenchBoards('custom_blank', false);
    assert.equal(blankProject.length, 0);

    const seeded = createInitialBenchBoards('esp32_wroom', false);
    assert.equal(seeded.length, 1);
    assert.equal(seeded[0].instanceId, 'b1');
    assert.equal(seeded[0].boardKey, 'esp32_wroom');
  });

  it('places multiple different Digital Twin boards without overlapping', () => {
    const first = createBoardInstance('avr_atmega328p', []);
    const second = createBoardInstance('esp32_wroom', [first]);
    const third = createBoardInstance('basys3', [first, second]);

    assert.notEqual(first.instanceId, second.instanceId);
    assert.notEqual(second.instanceId, third.instanceId);
    assert.ok(second.x >= 640 + 72);
    assert.ok(third.x !== first.x || third.y !== first.y);

    const bounds = computeBenchBounds([first, second, third]);
    assert.ok(bounds.width > 900);
    assert.ok(bounds.height >= 460);
  });

  it('exposes all supported MCU and FPGA boards in TWIN_BOARD_CATALOG and namespaces pin state keys', () => {
    assert.ok(TWIN_BOARD_CATALOG.length >= 9);
    assert.equal(resolveCatalogEntry('stm32f4_discovery').family, 'stm32');
    assert.equal(resolveCatalogEntry('rp2040_pico').family, 'rp2040');
    assert.equal(resolveCatalogEntry('basys3').isFpga, true);
    assert.notEqual(makePinStateKey('b1', 'D13'), makePinStateKey('b2', 'D13'));
  });
});
