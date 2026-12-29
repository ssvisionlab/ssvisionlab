import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDcOperatingPoint,
  runDcSupplySweep,
  runTransientSweep,
  runAcFrequencySweep,
  generateSpiceNetlist,
  buildAnalysisCsv,
  buildChartSvg,
} from './circuitAnalysisEngine';

function makeRcCircuit() {
  const components = [
    {
      id: 'bat1',
      definitionId: 'battery',
      name: 'Supply',
      transform: { position: { x: 100, y: 100 }, rotation: 0 },
      properties: { voltage: 5 },
      pins: [
        { id: 'bat1_pos', name: 'POS' },
        { id: 'bat1_neg', name: 'NEG' },
      ],
    },
    {
      id: 'r1',
      definitionId: 'resistor',
      name: 'Resistor 1k',
      transform: { position: { x: 220, y: 100 }, rotation: 0 },
      properties: { resistance: 1000 },
      pins: [
        { id: 'r1_1', name: 'P1' },
        { id: 'r1_2', name: 'P2' },
      ],
    },
    {
      id: 'c1',
      definitionId: 'capacitor',
      name: 'Cap 10uF',
      transform: { position: { x: 340, y: 100 }, rotation: 0 },
      properties: { capacitance: 10e-6 },
      pins: [
        { id: 'c1_1', name: 'P1' },
        { id: 'c1_2', name: 'P2' },
      ],
    },
    {
      id: 'gnd1',
      definitionId: 'ground',
      name: 'GND',
      transform: { position: { x: 100, y: 200 }, rotation: 0 },
      properties: {},
      pins: [{ id: 'gnd1_0', name: 'GND' }],
    },
  ];

  const wires = [
    { id: 'w1', from: 'bat1', fromPin: 'POS', to: 'r1', toPin: 'P1' },
    { id: 'w2', from: 'r1', fromPin: 'P2', to: 'c1', toPin: 'P1' },
    { id: 'w3', from: 'r1', fromPin: 'P2', to: 'bat1', toPin: 'NEG' },
    { id: 'w4', from: 'c1', fromPin: 'P2', to: 'bat1', toPin: 'NEG' },
    { id: 'w5', from: 'bat1', fromPin: 'NEG', to: 'gnd1', toPin: 'GND' },
  ];

  return { components, wires };
}

test('computeDcOperatingPoint & runDcSupplySweep compute monotonic Ohm-law response without mutating original source', () => {
  const { components, wires } = makeRcCircuit();
  const op = computeDcOperatingPoint(components, wires);

  assert.equal(op.loopState, 'CLOSED');
  assert.ok(op.totalCurrentMa > 4 && op.totalCurrentMa < 6);
  assert.equal(components[0].properties.voltage, 5);

  const sweep = runDcSupplySweep(components, wires, 0, 10, 11);
  assert.equal(sweep.length, 11);
  assert.equal(sweep[0].voltageV, 0);
  assert.equal(sweep[10].voltageV, 10);
  assert.ok(sweep[10].currentMa > sweep[5].currentMa);
  assert.equal(components[0].properties.voltage, 5);
});

test('runTransientSweep and runAcFrequencySweep produce bounded reactive curves & RC cutoff', () => {
  const { components, wires } = makeRcCircuit();

  const tran = runTransientSweep(components, wires, 50, 40, 'step');
  assert.equal(tran.length, 40);
  assert.equal(tran[0].sourceV, 0);
  assert.equal(tran[39].sourceV, 5);
  assert.ok(tran[39].responseV > tran[1].responseV);

  const ac = runAcFrequencySweep(components, wires, 1, 10000, 8);
  assert.ok(ac.points.length >= 20);
  assert.ok(ac.cutoffHz !== null && Math.abs(ac.cutoffHz - 15.92) < 0.2);
  assert.ok(ac.points[ac.points.length - 1].magnitudeDb < ac.points[0].magnitudeDb);
});

test('generateSpiceNetlist, buildAnalysisCsv, and buildChartSvg emit valid standards-compliant text', () => {
  const { components, wires } = makeRcCircuit();
  const netlist = generateSpiceNetlist(components, wires, 'RC Filter');

  assert.match(netlist, /^\* SSVisionLab SPICE3 \/ ngspice Netlist — RC Filter/);
  assert.match(netlist, /^V1\s+/m);
  assert.match(netlist, /^R1\s+/m);
  assert.match(netlist, /^C1\s+/m);
  assert.match(netlist, /\.end\s*$/);

  const csv = buildAnalysisCsv(['Time(ms)', 'Voltage(V)'], [[0, 0], [10, 5]]);
  assert.equal(csv, 'Time(ms),Voltage(V)\n0,0\n10,5');

  const svg = buildChartSvg({
    title: 'Test Sweep',
    xLabel: 'Voltage (V)',
    yLabel: 'Current (mA)',
    series: [{ name: 'I', color: '#22d3ee', points: [{ x: 0, y: 0 }, { x: 5, y: 5 }] }],
  });
  assert.match(svg, /<svg /);
  assert.match(svg, /<polyline /);
});
