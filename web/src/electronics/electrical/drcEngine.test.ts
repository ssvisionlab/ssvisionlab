import test from 'node:test';
import assert from 'node:assert/strict';
import { runFullDrcAudit, formatDrcReportText } from './drcEngine';

function makeSimpleCircuit() {
  const components = [
    {
      id: 'bat1',
      definitionId: 'battery',
      name: 'Battery 9V',
      transform: { position: { x: 100, y: 100 }, rotation: 0 },
      properties: { voltage: 9 },
      pins: [
        { id: 'bat1_pos', name: 'POS' },
        { id: 'bat1_neg', name: 'NEG' },
      ],
    },
    {
      id: 'res1',
      definitionId: 'resistor',
      name: 'Resistor 1k',
      transform: { position: { x: 260, y: 100 }, rotation: 0 },
      properties: { resistance: 1000, powerRatingW: 0.25 },
      pins: [
        { id: 'res1_1', name: 'P1' },
        { id: 'res1_2', name: 'P2' },
      ],
    },
    {
      id: 'gnd1',
      definitionId: 'ground',
      name: 'GND',
      transform: { position: { x: 100, y: 240 }, rotation: 0 },
      properties: {},
      pins: [{ id: 'gnd1_0', name: 'GND' }],
    },
  ];

  const wires = [
    { id: 'w1', from: 'bat1', fromPin: 'POS', to: 'res1', toPin: 'P1', awg: 22, material: 'copper' },
    { id: 'w2', from: 'res1', fromPin: 'P2', to: 'bat1', toPin: 'NEG', awg: 22, material: 'copper' },
    { id: 'w3', from: 'bat1', fromPin: 'NEG', to: 'gnd1', toPin: 'GND', awg: 22, material: 'copper' },
  ];

  return { components, wires };
}

test('runFullDrcAudit passes cleanly on properly spaced, grid-aligned safe circuit', () => {
  const { components, wires } = makeSimpleCircuit();
  const report = runFullDrcAudit(components, wires);

  assert.equal(report.passed, true);
  assert.equal(report.errorCount, 0);
  assert.ok(report.passedChecks.length >= 4);

  const text = formatDrcReportText(report, 'DividerTest');
  assert.match(text, /Status: PASSED/);
  assert.match(text, /DividerTest/);
});

test('runFullDrcAudit flags physical courtyard overlap and off-grid placement', () => {
  const { components, wires } = makeSimpleCircuit();
  components[1].transform.position = { x: 107, y: 103 };

  const report = runFullDrcAudit(components, wires);
  assert.equal(report.passed, false);
  assert.ok(report.violations.some((v) => v.ruleId === 'DRC_PART_OVERLAP' && v.severity === 'ERROR'));
  assert.ok(report.violations.some((v) => v.ruleId === 'DRC_GRID_SNAP' && v.severity === 'WARNING'));
});

test('runFullDrcAudit flags component power overload when wattage rating is exceeded', () => {
  const { components, wires } = makeSimpleCircuit();
  components[1].properties = { resistance: 10, powerRatingW: 0.25 }; // 9V^2 / 10 = 8.1W >> 0.25W

  const report = runFullDrcAudit(components, wires);
  assert.ok(report.violations.some((v) => v.ruleId === 'DRC_POWER_OVERLOAD' && v.severity === 'ERROR'));
});
