import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildCanonicalNetlist, suggestTheveninPortNode } from './canonicalNetlistBuilder';

describe('canonical Function Generator netlist support', () => {
  it('stamps Vpp amplitude as a source from OUT to GND even when supply pins exist', () => {
    const components = [
      {
        id: 'fg1',
        name: 'X1',
        definitionId: 'function_generator',
        properties: {
          waveform: 'sine',
          amplitudeVpp: 5,
          frequency: 1,
          frequencyUnit: 'kHz',
        },
        pins: ['POS', 'NEG', 'OUT', 'GND'].map((name) => ({ id: name, name })),
      },
      {
        id: 'r1',
        name: 'R1',
        definitionId: 'resistor',
        properties: { resistance: '1k' },
        pins: [{ id: '1', name: '1' }, { id: '2', name: '2' }],
      },
      {
        id: 'g1',
        name: 'GND',
        definitionId: 'ground',
        properties: {},
        pins: [{ id: 'GND', name: 'GND' }],
      },
    ];
    const wires = [
      { id: 'w1', from: 'fg1', fromPin: 'OUT', to: 'r1', toPin: '1' },
      { id: 'w2', from: 'r1', fromPin: '2', to: 'g1', toPin: 'GND' },
      { id: 'w3', from: 'fg1', fromPin: 'GND', to: 'g1', toPin: 'GND' },
    ];
    const netlist = buildCanonicalNetlist({
      componentManager: { getAllComponents: () => components },
      wireManager: { getWires: () => wires },
    } as any);

    const source = netlist.components.find((component) => component.id === 'fg1');
    const resistor = netlist.components.find((component) => component.id === 'r1');
    assert.ok(source);
    assert.ok(resistor);
    assert.equal(source.type, 'V');
    assert.equal(source.value, 2.5);
    assert.equal(source.n1, resistor.n1);
    assert.equal(source.n2, '0');
  });

  it('suggests a non-source load node for Thevenin analysis when available', () => {
    assert.equal(
      suggestTheveninPortNode({
        components: [
          { id: 'v1', name: 'V1', type: 'V', n1: 'N001', n2: '0', value: 10 },
          { id: 'r1', name: 'R1', type: 'R', n1: 'N001', n2: 'N002', value: 1000 },
          { id: 'r2', name: 'R2', type: 'R', n1: 'N002', n2: '0', value: 1000 },
        ],
        wires: [],
        warnings: [],
      }),
      'N002'
    );
  });
});
