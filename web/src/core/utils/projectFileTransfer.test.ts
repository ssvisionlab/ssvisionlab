import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  WORKSPACE_BUNDLE_KIND,
  isDuplicateProjectName,
  makeUniqueProjectName,
  normalizeProjectName,
  parseWorkspaceLocalBundle,
  sanitizeProjectFilename,
  serializeWorkspaceLocalBundle,
} from './projectFileTransfer';

const sampleCircuitJson = JSON.stringify({
  version: '1.0.0',
  timestamp: 1700000000000,
  metadata: {
    name: 'Blinky Test',
    description: 'LED test',
    version: '1.0.0',
    timestamp: 1700000000000,
  },
  camera: { zoom: 1, offset: { x: 0, y: 0 } },
  components: [
    {
      id: 'c1',
      definitionId: 'resistor',
      name: 'R1',
      transform: { position: { x: 100, y: 120 }, rotation: 0, scale: { x: 1, y: 1 } },
      properties: {},
      metadata: {},
    },
  ],
  wires: [],
  selection: { selectedComponentIds: [] },
});

describe('projectFileTransfer', () => {
  it('sanitizes download filenames with default and custom extensions', () => {
    assert.equal(sanitizeProjectFilename('My Uno Lab #1'), 'my-uno-lab-1.ssvision.json');
    assert.equal(sanitizeProjectFilename('   ', 'json'), 'project.json');
    assert.equal(sanitizeProjectFilename('Counter Top', '.ssvision.json'), 'counter-top.ssvision.json');
  });

  it('round-trips a Microcontroller bundle preserving firmware and circuit', () => {
    const raw = serializeWorkspaceLocalBundle({
      workspaceType: 'microcontroller',
      name: 'Arduino Relay Control',
      description: 'Controls relay on D7',
      circuitJson: sampleCircuitJson,
      embeddedProject: {
        id: 'mcu_uno',
        name: 'Arduino Relay Control',
        deviceId: 'avr_atmega328p',
        files: {
          'src/main.c': { path: 'src/main.c', name: 'main.c', content: 'int main(){}' },
          'include/main.h': { path: 'include/main.h', name: 'main.h', content: '#pragma once' },
        },
      },
    });

    const parsed = parseWorkspaceLocalBundle(raw);
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.workspaceType, 'microcontroller');
      assert.equal(parsed.name, 'Arduino Relay Control');
      assert.equal(parsed.circuit.components.length, 1);
      assert.equal(parsed.firmwareFileCount, 2);
      assert.equal((parsed.embeddedProject as any).deviceId, 'avr_atmega328p');
    }
    const rawObj = JSON.parse(raw);
    assert.equal(rawObj.kind, WORKSPACE_BUNDLE_KIND);
  });

  it('parses legacy bare ProjectData JSON cleanly', () => {
    const parsed = parseWorkspaceLocalBundle(sampleCircuitJson);
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.workspaceType, 'circuit');
      assert.equal(parsed.name, 'Blinky Test');
      assert.equal(parsed.circuit.components.length, 1);
      assert.equal(parsed.embeddedProject, null);
    }
  });

  it('rejects FPGA HDL bundles cleanly with a helpful error message', () => {
    const fpgaJson = JSON.stringify({
      schemaVersion: 1,
      project: {
        id: 'fpga_1',
        name: 'Basys3 Counter',
        files: {
          'hdl/top.v': { name: 'top.v', path: 'hdl/top.v', content: 'module top(); endmodule' },
        },
      },
    });
    const parsed = parseWorkspaceLocalBundle(fpgaJson);
    assert.equal(parsed.ok, false);
    if (!parsed.ok) {
      assert.match(parsed.error, /FPGA Workbench/i);
    }
  });

  it('normalizes, detects duplicates, and generates unique project names', () => {
    assert.equal(normalizeProjectName('  My   Counter  '), 'my counter');
    assert.equal(isDuplicateProjectName('counter', ['Counter', 'LED Blink']), true);
    assert.equal(isDuplicateProjectName('  counter ', ['Counter'], 'Counter'), false);
    assert.equal(isDuplicateProjectName('UART TX', ['Counter', 'LED Blink']), false);
    assert.equal(makeUniqueProjectName('Counter', ['Counter']), 'Counter (2)');
    assert.equal(makeUniqueProjectName('Counter', ['counter', 'Counter (2)']), 'Counter (3)');
    assert.equal(makeUniqueProjectName('SPI Lab', ['Counter']), 'SPI Lab');
  });
});
