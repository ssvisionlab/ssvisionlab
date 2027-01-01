import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLabTestBenchRequest,
  canTraceLabDut,
  getLabDutGroup,
  getLabFaultOptions,
  isLabDigitalDut,
  type LabDut,
} from './labTestBenchBuilder';

const settings = {
  properties: {},
  fault: 'none' as const,
  mode: 'psu' as const,
  dmmMode: 'vdc' as const,
  redPin: 'A',
  blackPin: 'B',
  supplyVoltage: 5,
  seriesResistance: 100,
};

describe('buildLabTestBenchRequest', () => {
  it('builds a wire DUT fixture with ground and the existing simulator payload shape', () => {
    const dut: LabDut = {
      id: 'wire',
      displayName: 'Wire',
      category: 'wire',
      ports: [{ id: 'A', name: 'A' }, { id: 'B', name: 'B' }],
      defaultParams: { awg: 22, material: 'copper', lengthMeters: 1 },
    };
    const result = buildLabTestBenchRequest(dut, { ...settings, fault: 'corroded' });
    assert.equal(result.components[0].definitionId, 'wire');
    assert.equal(result.components[0].properties.fault, 'corroded');
    assert.ok(result.components.some((component) => component.definitionId === 'ground'));
    assert.ok(result.wires.some((wire) => wire.from === 'DUT' || wire.to === 'DUT'));
    assert.ok(result.wires.some((wire) => wire.id === 'LAB_W_DUT_RETURN' && wire.from === 'DUT' && wire.fromPin === 'B'));
  });

  it('preserves a BJT fault and transistor pin names in the test fixture', () => {
    const dut: LabDut = {
      id: 'bjt_npn',
      displayName: 'NPN transistor',
      category: 'semiconductor',
      ports: [{ id: 'B', name: 'B' }, { id: 'C', name: 'C' }, { id: 'E', name: 'E' }],
      defaultParams: { beta: 100 },
    };
    const result = buildLabTestBenchRequest(dut, { ...settings, fault: 'ce_short', redPin: 'C', blackPin: 'E' });
    assert.equal(result.components[0].properties.fault, 'ce_short');
    assert.deepEqual(result.components[0].pins.map((pin) => pin.name), ['B', 'C', 'E']);
  });

  it('builds a standard IC fixture with power, ground, and input-driver components', () => {
    const dut: LabDut = {
      id: 'sn74hc08',
      displayName: 'Quad AND',
      category: 'logic IC',
      ports: [
        { id: 'VCC', name: 'VCC' }, { id: 'GND', name: 'GND' },
        { id: '1A', name: '1A', direction: 'IN' }, { id: '1B', name: '1B', direction: 'IN' },
        { id: '1Y', name: '1Y', direction: 'OUT' },
      ],
      defaultParams: {},
    };
    const result = buildLabTestBenchRequest(dut, {
      ...settings,
      digitalInputs: { '1A': 1, '1B': 0 },
    });
    assert.ok(result.wires.some((wire) => wire.to === 'DUT' && wire.toPin === 'VCC'));
    assert.ok(result.wires.some((wire) => (wire.to === 'DUT' && wire.toPin === 'GND') || (wire.from === 'DUT' && wire.fromPin === 'GND')));
    assert.ok(result.components.some((component) => component.id === 'IN_1A'));
  });

  it('preserves custom IC internals and binds each declared port to its socket node', () => {
    const dut: LabDut = {
      id: 'maker_adder',
      displayName: 'Custom adder',
      category: 'custom',
      isCustom: true,
      ports: [{ id: 'A', name: 'A' }, { id: 'SUM', name: 'SUM' }],
      defaultParams: {},
      internal: { components: [{ id: 'G1' }], wires: [] },
    };
    const result = buildLabTestBenchRequest(dut, settings);
    assert.equal(result.components[0].type, 'custom_ic');
    assert.deepEqual(result.components[0].portBindings, { A: 'DUT.A', SUM: 'DUT.SUM' });
    assert.deepEqual(result.components[0].internal, dut.internal);
  });

  it('classifies analog regulators and signal generators without exposing digital test controls', () => {
    const regulator: LabDut = {
      id: 'lm7805',
      displayName: 'LM7805 Regulator',
      category: 'analog IC',
      ports: [{ id: 'IN', name: 'IN' }, { id: 'GND', name: 'GND' }, { id: 'OUT', name: 'OUT' }],
      defaultParams: {},
    };
    const generator: LabDut = {
      id: 'function_generator',
      displayName: 'Function Generator',
      category: 'sources',
      ports: [{ id: 'OUT', name: 'OUT' }, { id: 'GND', name: 'GND' }],
      defaultParams: {},
    };

    assert.equal(getLabDutGroup(regulator), 'Standard ICs');
    assert.equal(isLabDigitalDut(regulator), false);
    assert.equal(canTraceLabDut(regulator), false);
    assert.equal(getLabDutGroup(generator), 'Sources');
    assert.equal(isLabDigitalDut(generator), false);
    assert.equal(buildLabTestBenchRequest(generator, settings).components.some((item) => item.id === 'PSU'), false);
  });

  it('limits I-V tracing to compatible two-terminal DUT families', () => {
    const resistor: LabDut = {
      id: 'resistor',
      displayName: 'Resistor',
      category: 'passives',
      ports: [{ id: '1', name: '1' }, { id: '2', name: '2' }],
      defaultParams: { resistance: 1000 },
    };
    const gate: LabDut = {
      id: 'sn74hc08',
      displayName: 'Quad AND',
      category: 'logic IC',
      ports: [{ id: 'A', name: 'A' }, { id: 'Y', name: 'Y' }],
      defaultParams: {},
    };

    assert.equal(canTraceLabDut(resistor), true);
    assert.equal(canTraceLabDut(gate), false);
    assert.equal(isLabDigitalDut(gate), true);
  });

  it('uses a current-sense wire without adding current limiting when the PSU limit is zero', () => {
    const request = buildLabTestBenchRequest({
      id: 'resistor',
      displayName: 'Resistor',
      category: 'passives',
      ports: [{ id: '1', name: '1' }, { id: '2', name: '2' }],
      defaultParams: { resistance: 1000 },
    }, { ...settings, dmmMode: 'a', seriesResistance: 0 });

    assert.equal(request.probes.dmm.wireId, 'LAB_W_PSU_DUT');
  });

  it('offers fault modes supported by the selected device family only', () => {
    const bjt: LabDut = {
      id: 'bjt_npn',
      displayName: 'NPN transistor',
      category: 'semiconductor',
      ports: [{ id: 'B', name: 'B' }, { id: 'C', name: 'C' }, { id: 'E', name: 'E' }],
      defaultParams: {},
    };
    const faults = getLabFaultOptions(bjt).map((fault) => fault.value);
    assert.deepEqual(faults, ['none', 'open', 'be_open', 'be_short', 'bc_short', 'ce_short']);
  });
});
