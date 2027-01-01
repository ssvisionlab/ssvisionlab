import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLabDigitalSolveRequest,
  buildLabTestBenchRequest,
  canTraceLabDut,
  filterDuplicateCustomLabDuts,
  getLabDutGroup,
  getLabFaultOptions,
  isLabDigitalDut,
  waitForLabRequest,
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
  it('builds a logic-evaluator request for a single digital gate DUT', () => {
    const dut: LabDut = {
      id: 'and_gate',
      displayName: 'AND Gate',
      category: 'logic gate',
      ports: [
        { id: 'A', name: 'A', direction: 'input' },
        { id: 'B', name: 'B', direction: 'input' },
        { id: 'Y', name: 'Y', direction: 'output' },
      ],
      defaultParams: {},
    };
    const result = buildLabDigitalSolveRequest(dut, { A: 1, B: 1 });
    assert.equal(result.payload.analysis, 'logic');
    assert.deepEqual(result.payload.inputs, { A: 1, B: 1 });
    assert.equal(result.payload.gates?.[0].type, 'AND');
    assert.equal(result.outputNodes.Y, result.payload.gates?.[0].id);
  });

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

  it('keeps catalog ICs and displays out of Passives and Semiconductor groups', () => {
    for (const [id, displayName] of [
      ['tl072', 'TL072 Dual JFET Op-Amp'],
      ['uln2003a', 'ULN2003A Driver'],
      ['seven_segment_display', '7-Segment Display (CA/CC)'],
    ]) {
      assert.equal(getLabDutGroup({
        id,
        displayName,
        category: 'components',
        ports: [],
        defaultParams: {},
      }), 'Standard ICs');
    }
  });

  it('filters custom catalog entries that duplicate standard IDs or names', () => {
    const standard: LabDut[] = [{
      id: 'lm7805',
      displayName: 'LM7805 Regulator',
      category: 'power',
      ports: [],
      defaultParams: {},
    }];
    const custom: LabDut[] = [
      { ...standard[0], isCustom: true },
      { ...standard[0], id: 'custom-lm7805', displayName: 'LM7805 Regulator Custom Copy', isCustom: true },
      { ...standard[0], id: 'my_adder', displayName: 'My Adder', isCustom: true },
    ];

    assert.deepEqual(filterDuplicateCustomLabDuts(custom, standard).map((dut) => dut.id), ['my_adder']);
  });

  it('classifies known standard parts before custom entries and keeps genuine custom ICs separate', () => {
    const custom = {
      id: 'custom-tl072',
      displayName: 'TL072 Dual JFET Op-Amp',
      category: 'custom_ics',
      ports: [],
      defaultParams: {},
      isCustom: true,
    };
    assert.equal(getLabDutGroup(custom), 'Standard ICs');
    assert.equal(getLabDutGroup({ ...custom, id: 'my-latch', displayName: 'My Latch' }), 'My / Custom ICs');
  });

  it('rejects a hung solver request immediately when its run is aborted', async () => {
    const controller = new AbortController();
    const pending = waitForLabRequest(new Promise<never>(() => {}), controller.signal);
    controller.abort('Solver request timed out after 10 seconds.');

    await assert.rejects(pending, /timed out after 10 seconds/);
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
