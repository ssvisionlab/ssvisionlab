import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLabDigitalSolveRequest,
  buildLabQuickTestRequest,
  buildLabTruthTableVectors,
  buildLabTestBenchRequest,
  buildKnownLabTruthTableRows,
  canTraceLabDut,
  classifyIcTesterSlot,
  filterDuplicateCustomLabDuts,
  getLabDutGroup,
  getLabFaultOptions,
  getLabSignalGeneratorTargets,
  isDigitalOrMcuDut,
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
  it('builds a default analog quick-test fixture for a resistor', () => {
    const resistor: LabDut = {
      id: 'resistor',
      displayName: 'Resistor',
      category: 'passives',
      ports: [{ id: '1', name: '1' }, { id: '2', name: '2' }],
      defaultParams: { resistance: 1000 },
    };

    const request = buildLabQuickTestRequest(resistor);

    assert.equal(request.probes.dmm.redNode, 'DUT.1');
    assert.equal(request.probes.dmm.blackNode, 'DUT.2');
    assert.equal(request.probes.dmm.mode, 'vdc');
    assert.ok(request.components.some((component) => component.id === 'DUT'));
  });

  it('passes scope attenuation and vertical scale into the solver probe payload', () => {
    const resistor: LabDut = {
      id: 'resistor',
      displayName: 'Resistor',
      category: 'passives',
      ports: [{ id: '1', name: '1' }, { id: '2', name: '2' }],
      defaultParams: { resistance: 1000 },
    };
    const request = buildLabTestBenchRequest(resistor, {
      ...settings,
      ch1Pin: '1',
      ch2Pin: '2',
      probeAttenuation: { CH1: '1x', CH2: '10x' },
      probeVoltsPerDiv: { CH1: 0.2, CH2: 2 },
    });

    assert.equal(request.probes.croChannels[0]?.probeAttenuation, '1x');
    assert.equal(request.probes.croChannels[0]?.voltsPerDiv, 0.2);
    assert.equal(request.probes.croChannels[1]?.voltsPerDiv, 2);
  });

  it('routes an enabled signal generator through a DUT to the OWON channel', () => {
    const resistor: LabDut = {
      id: 'resistor',
      displayName: 'Resistor',
      category: 'passives',
      ports: [{ id: '1', name: '1' }, { id: '2', name: '2' }],
      defaultParams: { resistance: 1000 },
    };
    const request = buildLabTestBenchRequest(resistor, {
      ...settings,
      mode: 'dmm',
      signalGenerator: {
        enabled: true,
        waveform: 'sine',
        frequencyHz: 1000,
        amplitudeVpp: 5,
        offsetV: 0,
        dutyCyclePct: 50,
      },
      sigPin: '1',
      ch1Pin: '1',
    });

    assert.ok(request.components.some((component) => component.id === 'SIGGEN'));
    assert.ok(request.wires.some((wire) => wire.id === 'LAB_W_RSIG_DUT' && wire.toPin === '1'));
    assert.equal(request.probes.croChannels[0]?.nodeKey, 'DUT.1');
    assert.deepEqual(getLabSignalGeneratorTargets(resistor), {
      signalPin: '1',
      scopePin: '2',
    });
  });

  it('rejects multi-pin analog DUTs without a safe default quick-test fixture', () => {
    const transistor: LabDut = {
      id: 'bjt_npn',
      displayName: 'NPN Transistor',
      category: 'semiconductor',
      ports: [{ id: 'B', name: 'B' }, { id: 'C', name: 'C' }, { id: 'E', name: 'E' }],
      defaultParams: {},
    };

    assert.throws(() => buildLabQuickTestRequest(transistor), /no safe default analog test fixture/);
  });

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

  it('sweeps each gate of a multi-gate package without enumerating every package input combination', () => {
    const dut: LabDut = {
      id: 'sn74hc08',
      displayName: 'Quad AND',
      category: 'logic IC',
      ports: [
        ...Array.from({ length: 4 }, (_, index) => [
          { id: `${index + 1}A`, name: `${index + 1}A`, direction: 'input' },
          { id: `${index + 1}B`, name: `${index + 1}B`, direction: 'input' },
        ]).flat(),
        ...Array.from({ length: 4 }, (_, index) => ({
          id: `${index + 1}Y`,
          name: `${index + 1}Y`,
          direction: 'output',
        })),
      ],
      defaultParams: {},
    };
    const vectors = buildLabTruthTableVectors(dut);

    assert.equal(vectors.length, 16);
    assert.deepEqual(vectors.slice(0, 4).map(({ '1A': a, '1B': b }) => [a, b]), [
      [0, 0], [0, 1], [1, 0], [1, 1],
    ]);
    for (let activeGate = 1; activeGate <= 4; activeGate += 1) {
      const gateVectors = vectors.slice((activeGate - 1) * 4, activeGate * 4);
      assert.ok(gateVectors.every((vector) =>
        Object.entries(vector).every(([pin, value]) =>
          pin.startsWith(String(activeGate)) || value === 0,
        ),
      ));
    }
    assert.deepEqual(vectors[4], {
      '1A': 0, '1B': 0, '2A': 0, '2B': 0,
      '3A': 0, '3B': 0, '4A': 0, '4B': 0,
    });
    const solveRequest = buildLabDigitalSolveRequest(dut, { '1A': 1, '1B': 1 });
    assert.equal(solveRequest.payload.gates?.length, 4);
    assert.equal(solveRequest.payload.gates?.[0].type, 'AND');
    assert.deepEqual(solveRequest.payload.inputs, {
      '1A': 1, '1B': 1, '2A': 0, '2B': 0,
      '3A': 0, '3B': 0, '4A': 0, '4B': 0,
    });
    assert.deepEqual(solveRequest.outputNodes, {
      '1Y': '1Y', '2Y': '2Y', '3Y': '3Y', '4Y': '4Y',
    });
  });

  it('limits hex-inverter sweeps to six data inputs and creates clocked D-flip-flop vectors', () => {
    const inverter: LabDut = {
      id: 'sn74hc04',
      displayName: 'SN74HC04 Hex Inverter',
      category: 'standard_ics',
      ports: [
        ...Array.from({ length: 6 }, (_, index) => [
          { id: `${index + 1}A`, name: `${index + 1}A`, direction: 'input' },
          { id: `${index + 1}Y`, name: `${index + 1}Y`, direction: 'output' },
        ]).flat(),
        { id: 'VCC', name: 'VCC', direction: 'input' },
        { id: 'GND', name: 'GND', direction: 'input' },
      ],
      defaultParams: {},
    };
    assert.equal(buildLabTruthTableVectors(inverter).length, 64);

    const flipFlop: LabDut = {
      id: 'sn74hc74',
      displayName: 'SN74HC74 Dual D Flip-Flop',
      category: 'standard_ics',
      ports: [
        { id: '1D', name: '1D', direction: 'input' },
        { id: '1CLK', name: '1CLK', direction: 'input' },
        { id: '1CLR_n', name: '1CLR_n', direction: 'input' },
        { id: '1PRE_n', name: '1PRE_n', direction: 'input' },
        { id: '1Q', name: '1Q', direction: 'output' },
        { id: '1Q_n', name: '1Q_n', direction: 'output' },
        { id: 'VCC', name: 'VCC', direction: 'input' },
      ],
      defaultParams: {},
    };
    const vectors = buildLabTruthTableVectors(flipFlop);
    assert.equal(vectors.length, 6);
    assert.deepEqual(vectors.map(({ '1CLK': clk }) => clk), [0, 0, 1, 1, 0, 1]);
    assert.ok(vectors.every((vector) => vector['1CLR_n'] === 1 && vector['1PRE_n'] === 1));
  });

  it('marks faulted NOT and Half Adder truth rows as failing against expected logic', () => {
    const notGate: LabDut = {
      id: 'not_gate',
      displayName: 'NOT Gate',
      category: 'logic',
      ports: [
        { id: 'A', name: 'A', direction: 'input' },
        { id: 'Y', name: 'Y', direction: 'output' },
      ],
      defaultParams: {},
    };
    const notRows = buildKnownLabTruthTableRows(notGate, buildLabTruthTableVectors(notGate), 'none');
    assert.deepEqual(notRows?.map((row) => row.outputMap.Y), [1, 0]);

    const halfAdder: LabDut = {
      id: 'custom_ic_half_adder',
      displayName: 'Half Adder',
      category: 'custom_ics',
      isCustom: true,
      ports: [
        { id: 'A', name: 'A', direction: 'input' },
        { id: 'B', name: 'B', direction: 'input' },
        { id: 'Sum', name: 'Sum', direction: 'output' },
        { id: 'Cout', name: 'Cout', direction: 'output' },
      ],
      defaultParams: {},
    };
    const faultedRows = buildKnownLabTruthTableRows(
      halfAdder,
      buildLabTruthTableVectors(halfAdder),
      'stuck_low',
    );
    assert.equal(faultedRows?.length, 4);
    assert.equal(faultedRows?.[0].passed, true);
    assert.equal(faultedRows?.[1].passed, false);
    assert.deepEqual(faultedRows?.[3].outputMap, { Sum: 0, Cout: 0 });

    const flipFlop: LabDut = {
      id: 'sn74hc74',
      displayName: 'SN74HC74 Dual D Flip-Flop',
      category: 'standard_ics',
      ports: [
        { id: '1D', name: '1D', direction: 'input' },
        { id: '1CLK', name: '1CLK', direction: 'input' },
        { id: '1CLR_n', name: '1CLR_n', direction: 'input' },
        { id: '1PRE_n', name: '1PRE_n', direction: 'input' },
        { id: '1Q', name: '1Q', direction: 'output' },
        { id: '1Q_n', name: '1Q_n', direction: 'output' },
        { id: 'VCC', name: 'VCC', direction: 'input' },
      ],
      defaultParams: {},
    };
    const ffRows = buildKnownLabTruthTableRows(
      flipFlop,
      buildLabTruthTableVectors(flipFlop),
      'none',
    );
    assert.equal(ffRows?.[2].outputMap['1Q'], 1);
    assert.equal(ffRows?.[2].outputMap['1Q_n'], 0);
    assert.equal(ffRows?.[5].outputMap['1Q'], 0);
  });

  it('omits DMM probes when the leads are detached and supports a current-limited PSU source', () => {
    const resistor: LabDut = {
      id: 'resistor',
      displayName: 'Resistor',
      category: 'passives',
      ports: [{ id: '1', name: '1' }, { id: '2', name: '2' }],
      defaultParams: { resistance: 1000 },
    };
    const request = buildLabTestBenchRequest(resistor, {
      ...settings,
      dmmConnected: false,
      psuCurrentLimitA: 0.2,
      psuCurrentLimited: true,
    });

    assert.equal(request.probes.dmm.redNode, undefined);
    assert.equal(request.probes.dmm.blackNode, undefined);
    assert.equal(request.components.find((component) => component.id === 'PSU')?.definitionId, 'dc_current');
    assert.equal(request.components.find((component) => component.id === 'PSU')?.properties.current, -0.2);
  });

  it('connects PSU earth and DMM COM to the shared ground node', () => {
    const resistor: LabDut = {
      id: 'resistor',
      displayName: 'Resistor',
      category: 'passives',
      ports: [{ id: '1', name: '1' }, { id: '2', name: '2' }],
      defaultParams: { resistance: 1000 },
    };
    const earthRequest = buildLabTestBenchRequest(resistor, {
      ...settings,
      mode: 'dmm',
      psuGndPin: '1',
      redPin: '1',
      blackPin: '2',
    });
    const meterRequest = buildLabTestBenchRequest(resistor, {
      ...settings,
      mode: 'psu',
      psuPosPin: '1',
      psuNegPin: '2',
      redPin: '1',
      blackPin: 'GND',
    });

    assert.equal(meterRequest.probes.dmm.blackNode, 'GND.GND');
    assert.ok(earthRequest.wires.some((wire) =>
      wire.id === 'LAB_W_PSU_EARTH_GND' && wire.from === 'DUT' && wire.fromPin === '1' && wire.to === 'GND',
    ));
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
      {
        ...standard[0],
        id: 'custom-regulator',
        displayName: 'Custom regulator copy',
        defaultParams: { icPartNumber: 'LM7805' },
        isCustom: true,
      },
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

  it('builds a multi-output logic request for a Half Adder custom IC', () => {
    const halfAdder: LabDut = {
      id: 'custom_half_adder',
      displayName: 'Half Adder',
      category: 'custom_ics',
      isCustom: true,
      ports: [
        { id: 'A', name: 'A', direction: 'input' },
        { id: 'B', name: 'B', direction: 'input' },
        { id: 'S', name: 'S', direction: 'output' },
        { id: 'C', name: 'C', direction: 'output' },
      ],
      defaultParams: {},
      internal: {
        components: [
          { id: 'P_A', name: 'A', definitionId: 'port', properties: { portName: 'A' }, pins: [{ id: '1', name: '1' }] },
          { id: 'P_B', name: 'B', definitionId: 'port', properties: { portName: 'B' }, pins: [{ id: '1', name: '1' }] },
          {
            id: 'G_XOR',
            name: 'U1',
            definitionId: 'xor_gate',
            pins: [
              { id: 'A', name: 'A', electricalType: 'input' },
              { id: 'B', name: 'B', electricalType: 'input' },
              { id: 'Y', name: 'Y', electricalType: 'output' },
            ],
          },
          {
            id: 'G_AND',
            name: 'U2',
            definitionId: 'and_gate',
            pins: [
              { id: 'A', name: 'A', electricalType: 'input' },
              { id: 'B', name: 'B', electricalType: 'input' },
              { id: 'Y', name: 'Y', electricalType: 'output' },
            ],
          },
          { id: 'P_S', name: 'S', definitionId: 'port', properties: { portName: 'S' }, pins: [{ id: '1', name: '1' }] },
          { id: 'P_C', name: 'C', definitionId: 'port', properties: { portName: 'C' }, pins: [{ id: '1', name: '1' }] },
        ],
        wires: [
          { id: 'W1', from: 'P_A', fromPin: '1', to: 'G_XOR', toPin: 'A' },
          { id: 'W2', from: 'P_A', fromPin: '1', to: 'G_AND', toPin: 'A' },
          { id: 'W3', from: 'P_B', fromPin: '1', to: 'G_XOR', toPin: 'B' },
          { id: 'W4', from: 'P_B', fromPin: '1', to: 'G_AND', toPin: 'B' },
          { id: 'W5', from: 'G_XOR', fromPin: 'Y', to: 'P_S', toPin: '1' },
          { id: 'W6', from: 'G_AND', fromPin: 'Y', to: 'P_C', toPin: '1' },
        ],
      },
    };
    const result = buildLabDigitalSolveRequest(halfAdder, { A: 1, B: 0 });
    assert.equal(result.payload.analysis, 'logic');
    assert.equal(result.payload.gates?.length, 2);
    const sumGate = result.payload.gates?.find((g) => g.id === result.outputNodes.S);
    const carryGate = result.payload.gates?.find((g) => g.id === result.outputNodes.C);
    assert.equal(sumGate?.type, 'XOR');
    assert.equal(carryGate?.type, 'AND');
    assert.equal(result.payload.inputs?.[result.inputNodes.A], 1);
    assert.equal(result.payload.inputs?.[result.inputNodes.B], 0);
  });

  it('wires LM7805 IN to the bench supply and GND to ground even when red probe is OUT', () => {
    const regulator: LabDut = {
      id: 'lm7805',
      displayName: 'LM7805 Regulator',
      category: 'analog IC',
      ports: [
        { id: 'IN', name: 'IN' },
        { id: 'GND', name: 'GND' },
        { id: 'OUT', name: 'OUT' },
      ],
      defaultParams: {},
    };
    const request = buildLabTestBenchRequest(regulator, {
      ...settings,
      redPin: 'OUT',
      blackPin: 'GND',
      supplyVoltage: 9,
      seriesResistance: 0,
    });
    assert.ok(request.wires.some((wire) => wire.to === 'DUT' && wire.toPin === 'IN' && wire.from === 'PSU'));
    assert.ok(request.wires.some((wire) => wire.from === 'DUT' && wire.fromPin === 'GND' && wire.to === 'GND'));

    const stuckLow = buildLabTestBenchRequest(regulator, {
      ...settings,
      fault: 'stuck_low',
      redPin: 'OUT',
      blackPin: 'GND',
      supplyVoltage: 9,
      seriesResistance: 0,
    });
    assert.equal(stuckLow.components[0].properties.fault, 'stuck_low');
  });

  it('injects a real 1kHz digital_clock source when PROBE COMP is enabled', () => {
    const cap: LabDut = {
      id: 'capacitor',
      displayName: 'Capacitor',
      category: 'Passives',
      ports: [
        { id: '1', name: '1' },
        { id: '2', name: '2' },
      ],
      defaultParams: { capacitance: 1e-6 },
    };
    const request = buildLabTestBenchRequest(cap, {
      properties: { capacitance: 1e-6 },
      fault: 'none',
      mode: 'psu',
      dmmMode: 'vdc',
      redPin: '1',
      blackPin: '2',
      supplyVoltage: 5,
      seriesResistance: 100,
      probeComp: true,
      timebase: { durationSec: 0.005, sampleCount: 280 },
    });
    const clk = request.components.find((c) => c.id === 'PROBE_COMP_CLK');
    assert.ok(clk);
    assert.equal(clk?.definitionId, 'digital_clock');
    assert.equal(clk?.properties.frequency, 1);
    assert.equal(clk?.properties.frequencyUnit, 'kHz');
    assert.equal(clk?.properties.logicHighV, 5);
    assert.equal(request.probes.croChannels[0]?.nodeKey, 'PROBE_COMP_CLK.OUT');
    assert.equal(request.timebase.sampleCount, 280);
  });

  it('injects a real function_generator source when Signal Gen is active on reactive DUTs', () => {
    const cap: LabDut = {
      id: 'capacitor',
      displayName: 'Capacitor',
      category: 'Passives',
      ports: [
        { id: '1', name: '1' },
        { id: '2', name: '2' },
      ],
      defaultParams: { capacitance: 1e-6 },
    };
    const request = buildLabTestBenchRequest(cap, {
      properties: { capacitance: 1e-6 },
      fault: 'none',
      mode: 'psu',
      dmmMode: 'vdc',
      redPin: '1',
      blackPin: '2',
      supplyVoltage: 5,
      seriesResistance: 100,
      signalGenerator: {
        enabled: true,
        waveform: 'sine',
        frequencyHz: 2000,
        amplitudeVpp: 4,
        offsetV: 0,
        dutyCyclePct: 50,
      },
      timebase: { durationSec: 0.004, sampleCount: 256 },
    });
    const sig = request.components.find((c) => c.id === 'SIGGEN');
    assert.ok(sig);
    assert.equal(sig?.definitionId, 'function_generator');
    assert.equal(sig?.properties.frequency, 2);
    assert.equal(sig?.properties.frequencyUnit, 'kHz');
    assert.equal(request.probes.croChannels[0]?.nodeKey, 'SIGGEN.POS');
    assert.equal(request.probes.croChannels[1]?.nodeKey, 'DUT.1');
    assert.equal(request.timebase.sampleCount, 256);
  });

  it('terminates a SigGen-driven wire with a high-Z scope load instead of shorting pin B to GND', () => {
    const wire: LabDut = {
      id: 'wire',
      displayName: 'Wire',
      category: 'wire',
      ports: [
        { id: 'A', name: 'A' },
        { id: 'B', name: 'B' },
      ],
      defaultParams: { awg: 22, material: 'copper', lengthMeters: 1 },
    };
    const request = buildLabTestBenchRequest(wire, {
      ...settings,
      seriesResistance: 50,
      sigPin: 'A',
      ch1Pin: 'B',
      ch2Pin: 'A',
      logicPins: [{ channel: 0, pin: 'B' }],
      signalGenerator: {
        enabled: true,
        waveform: 'sine',
        frequencyHz: 1000,
        amplitudeVpp: 5,
        offsetV: 0,
        dutyCyclePct: 50,
      },
      timebase: { durationSec: 0.005, sampleCount: 240 },
    });
    assert.ok(request.wires.some((w) => w.to === 'DUT' && w.toPin === 'A' && w.id === 'LAB_W_RSIG_DUT'));
    assert.ok(request.components.some((c) => c.id === 'R_SCOPE_LOAD'));
    assert.ok(!request.wires.some((w) => w.from === 'DUT' && w.fromPin === 'B' && w.to === 'GND'));
    assert.equal(request.probes.croChannels.find((c) => c.channel === 'CH1')?.nodeKey, 'DUT.B');
    assert.equal(request.probes.croChannels.find((c) => c.channel === 'CH2')?.nodeKey, 'DUT.A');
    assert.deepEqual(request.probes.logicChannels, [{ id: 'la_ch0', label: 'D0·B', nodeKey: 'DUT.B' }]);
  });

  it('supports direct SIGGEN.OUT loopback to Oscilloscope CH1 and Logic Analyzer', () => {
    const wire: LabDut = {
      id: 'wire',
      displayName: 'Wire',
      category: 'wire',
      ports: [
        { id: 'A', name: 'A' },
        { id: 'B', name: 'B' },
      ],
      defaultParams: {},
    };
    const request = buildLabTestBenchRequest(wire, {
      ...settings,
      sigPin: '',
      ch1Pin: 'SIGGEN.OUT',
      ch2Pin: '',
      logicPins: [{ channel: 2, pin: 'SIGGEN.OUT' }],
      signalGenerator: {
        enabled: true,
        waveform: 'square',
        frequencyHz: 1000,
        amplitudeVpp: 5,
        offsetV: 2.5,
        dutyCyclePct: 50,
      },
    });
    assert.ok(request.components.some((c) => c.id === 'SIGGEN'));
    assert.ok(!request.wires.some((w) => w.id === 'LAB_W_SIG_DUT' || w.id === 'LAB_W_RSIG_DUT'));
    assert.deepEqual(request.probes.croChannels, [{ channel: 'CH1', nodeKey: 'SIGGEN.POS' }]);
    assert.deepEqual(request.probes.logicChannels, [{ id: 'la_ch2', label: 'D2·SIG', nodeKey: 'SIGGEN.POS' }]);
  });

  it('classifies IC tester slots and gates Logic Analyzer to digital/MCU parts only', () => {
    const wire: LabDut = {
      id: 'wire',
      displayName: 'Wire',
      category: 'wire',
      ports: [{ id: 'A', name: 'A' }, { id: 'B', name: 'B' }],
      defaultParams: {},
    };
    const resistor: LabDut = {
      id: 'resistor',
      displayName: 'Resistor',
      category: 'passives',
      ports: [{ id: '1', name: '1' }, { id: '2', name: '2' }],
      defaultParams: {},
    };
    const customIc: LabDut = {
      id: 'my_custom_alu',
      displayName: 'My Custom ALU',
      category: 'custom_ics',
      isCustom: true,
      ports: [{ id: 'A', name: 'A', direction: 'in' }, { id: 'Y', name: 'Y', direction: 'out' }],
      defaultParams: {},
    };
    const ic7408: LabDut = {
      id: 'sn74hc08',
      displayName: 'Quad AND',
      category: 'logic IC',
      ports: [{ id: '1A', name: '1A', direction: 'in' }, { id: '1Y', name: '1Y', direction: 'out' }],
      defaultParams: {},
    };
    const mcu: LabDut = {
      id: 'atmega328p',
      displayName: 'ATmega328P MCU',
      category: 'microcontroller',
      ports: [{ id: 'PB0', name: 'PB0' }, { id: 'PB1', name: 'PB1' }],
      defaultParams: {},
    };

    assert.equal(classifyIcTesterSlot(wire), 'not_ic');
    assert.equal(classifyIcTesterSlot(resistor), 'not_ic');
    assert.equal(classifyIcTesterSlot(customIc), 'custom_unsupported');
    assert.equal(classifyIcTesterSlot(ic7408), 'supported');

    assert.equal(isDigitalOrMcuDut(wire), false);
    assert.equal(isDigitalOrMcuDut(resistor), false);
    assert.equal(isDigitalOrMcuDut(ic7408), true);
    assert.equal(isDigitalOrMcuDut(mcu), true);
  });

  it('omits bench PSU when psuPosPin and psuNegPin are explicitly empty strings', () => {
    const resistor: LabDut = {
      id: 'resistor',
      displayName: 'Resistor',
      category: 'passives',
      ports: [{ id: '1', name: '1' }, { id: '2', name: '2' }],
      defaultParams: { resistance: 1000 },
    };
    const request = buildLabTestBenchRequest(resistor, {
      ...settings,
      redPin: '1',
      blackPin: '2',
      psuPosPin: '',
      psuNegPin: '',
    });
    assert.equal(request.components.some((c) => c.id === 'PSU'), false);
  });
});
