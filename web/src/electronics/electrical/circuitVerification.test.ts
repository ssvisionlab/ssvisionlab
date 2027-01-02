import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCircuitDesignSignature,
  computeCircuitSimulationSignature,
  verifyCircuitDesign,
} from './circuitVerification';
import { ERCEngine } from './ERCEngine';
import { getERCPinType } from './ERCRule';
import { Net } from './Net';

describe('circuitVerification', () => {
  it('tracks simulation inputs without invalidating results for transient visual state', () => {
    const component = {
      id: 'FG1',
      definitionId: 'function_generator',
      transform: { position: { x: 0, y: 0 }, rotation: 0, scale: { x: 1, y: 1 } },
      properties: { frequency: 1, frequencyUnit: 'kHz', amplitudeVpp: 5, on: false, brightness: 0 },
    };
    const wires = [{ id: 'w1', from: 'FG1', fromPin: 'POS', to: 'R1', toPin: '1' }];
    const baseline = computeCircuitSimulationSignature([component], wires);

    const changedSource = {
      ...component,
      properties: { ...component.properties, frequency: 2 },
    };
    assert.notEqual(computeCircuitSimulationSignature([changedSource], wires), baseline);

    const changedVisualState = {
      ...component,
      properties: { ...component.properties, on: true, brightness: 1 },
    };
    assert.equal(computeCircuitSimulationSignature([changedVisualState], wires), baseline);
    assert.notEqual(
      computeCircuitSimulationSignature([component], [{ ...wires[0], toPin: '2' }]),
      baseline
    );
  });

  it('does not flag 555 trigger and threshold nets with an RC timing path as floating', () => {
    const timer = {
      id: 'U1',
      definitionId: 'ne555',
      pins: [
        { id: 'TRIG', name: 'TRIG', direction: 'in' },
        { id: 'THRS', name: 'THRS', direction: 'in' },
      ],
    };
    const resistor = {
      id: 'R1',
      definitionId: 'resistor',
      pins: [{ id: '1', name: '1' }, { id: '2', name: '2' }],
    };
    const capacitor = {
      id: 'C1',
      definitionId: 'capacitor',
      pins: [{ id: '1', name: '1' }, { id: '2', name: '2' }],
    };
    const timingNet = new Net('timing');
    ['U1_TRIG', 'U1_THRS', 'R1_2', 'C1_1'].forEach((pinKey) => timingNet.addPin(pinKey));

    const violations = new ERCEngine().run([timingNet], [timer, resistor, capacitor]);
    assert.equal(
      violations.filter((violation) =>
        violation.ruleId === 'floating_pin' &&
        violation.componentId === 'U1' &&
        ['TRIG', 'THRS'].includes(violation.pinName || '')
      ).length,
      0
    );
  });

  it('fails verification when circuit has no parts or no wires', () => {
    const empty = verifyCircuitDesign([], []);
    assert.equal(empty.passed, false);
    assert.equal(empty.status, 'failed');

    const unwired = verifyCircuitDesign(
      [
        {
          id: 'r1',
          definitionId: 'resistor',
          transform: { position: { x: 0, y: 0 }, rotation: 0, scale: { x: 1, y: 1 } },
          pins: [
            { id: '1', name: '1', electricalType: 'passive' },
            { id: '2', name: '2', electricalType: 'passive' },
          ],
          properties: { resistance: '10k' },
        },
      ],
      []
    );
    assert.equal(unwired.passed, false);
    assert.equal(unwired.status, 'failed');
  });

  it('passes verification for a valid wired circuit and rejects shorted power-to-ground rails', () => {
    const battery = {
      id: 'bat1',
      definitionId: 'battery',
      transform: { position: { x: 0, y: 0 }, rotation: 0, scale: { x: 1, y: 1 } },
      pins: [
        { id: 'positive', name: '+', electricalType: 'power' },
        { id: 'negative', name: '-', electricalType: 'ground' },
      ],
      properties: { voltage: '9' },
    };
    const resistor = {
      id: 'res1',
      definitionId: 'resistor',
      transform: { position: { x: 120, y: 0 }, rotation: 0, scale: { x: 1, y: 1 } },
      pins: [
        { id: '1', name: '1', electricalType: 'passive' },
        { id: '2', name: '2', electricalType: 'passive' },
      ],
      properties: { resistance: '10k' },
    };
    const gnd = {
      id: 'gnd1',
      definitionId: 'ground',
      transform: { position: { x: 240, y: 0 }, rotation: 0, scale: { x: 1, y: 1 } },
      pins: [{ id: 'gnd', name: 'GND', electricalType: 'ground' }],
      properties: {},
    };

    const validResult = verifyCircuitDesign(
      [battery, resistor, gnd],
      [
        { id: 'w1', from: 'bat1', fromPin: '+', to: 'res1', toPin: '1' },
        { id: 'w2', from: 'res1', fromPin: '2', to: 'gnd1', toPin: 'GND' },
      ]
    );
    assert.equal(validResult.passed, true);
    assert.equal(validResult.status, 'verified');
    assert.equal(validResult.errorCount, 0);

    const shortedResult = verifyCircuitDesign(
      [battery, gnd],
      [{ id: 'w_short', from: 'bat1', fromPin: '+', to: 'gnd1', toPin: 'GND' }]
    );
    assert.equal(shortedResult.passed, false);
    assert.equal(shortedResult.status, 'failed');
    assert.ok(shortedResult.errorCount >= 1);
  });

  it('reports a direct battery terminal short as a blocking short-circuit error', () => {
    const battery = {
      id: 'bat-short',
      definitionId: 'battery',
      transform: { position: { x: 0, y: 0 }, rotation: 0, scale: { x: 1, y: 1 } },
      pins: [
        { id: 'positive', name: '+', electricalType: 'power' },
        { id: 'negative', name: '-', electricalType: 'ground' },
      ],
      properties: { voltage: '9', internalResistance: '0.2', maxSafeCurrent: '3' },
    };
    const result = verifyCircuitDesign(
      [battery],
      [{ id: 'w-short', from: 'bat-short', fromPin: '+', to: 'bat-short', toPin: '-' }]
    );
    const shortViolation = result.violations.find((violation) => violation.ruleId === 'sim_predict_short');
    assert.ok(shortViolation);
    assert.equal(shortViolation.severity, 'ERROR');
    assert.equal(result.passed, false);
  });

  it('does not report a DC open-loop error for a closed AC path through a capacitor', () => {
    const functionGenerator = {
      id: 'fg1',
      definitionId: 'function_generator',
      pins: [
        { id: 'pos', name: 'POS', electricalType: 'power' },
        { id: 'neg', name: 'NEG', electricalType: 'ground' },
      ],
      properties: { frequency: 1, frequencyUnit: 'kHz', amplitudeVpp: 5 },
    };
    const resistor = {
      id: 'r1',
      definitionId: 'resistor',
      pins: [
        { id: '1', name: '1', electricalType: 'passive' },
        { id: '2', name: '2', electricalType: 'passive' },
      ],
      properties: { resistance: '1k' },
    };
    const capacitor = {
      id: 'c1',
      definitionId: 'capacitor',
      pins: [
        { id: '1', name: '1', electricalType: 'passive' },
        { id: '2', name: '2', electricalType: 'passive' },
      ],
      properties: { capacitance: '100nF' },
    };
    const ground = {
      id: 'gnd1',
      definitionId: 'ground',
      pins: [{ id: 'gnd', name: 'GND', electricalType: 'ground' }],
      properties: {},
    };
    const result = verifyCircuitDesign(
      [functionGenerator, resistor, capacitor, ground],
      [
        { id: 'w1', from: 'fg1', fromPin: 'POS', to: 'r1', toPin: '1' },
        { id: 'w2', from: 'r1', fromPin: '2', to: 'c1', toPin: '1' },
        { id: 'w3', from: 'c1', fromPin: '2', to: 'gnd1', toPin: 'GND' },
        { id: 'w4', from: 'fg1', fromPin: 'NEG', to: 'gnd1', toPin: 'GND' },
      ]
    );
    assert.equal(result.violations.some((violation) => violation.ruleId === 'open_circuit_loop'), false);
  });

  it('does not treat a source driving logic inputs as an analog open-loop failure', () => {
    const source = (id: string) => ({
      id,
      definitionId: 'dc_voltage',
      pins: [
        { id: 'pos', name: 'POS', electricalType: 'power' },
        { id: 'neg', name: 'NEG', electricalType: 'ground' },
      ],
      properties: { voltage: 5 },
    });
    const gate = {
      id: 'g1',
      definitionId: 'and_gate',
      pins: [
        { id: 'a', name: 'A', electricalType: 'input' },
        { id: 'b', name: 'B', electricalType: 'input' },
        { id: 'y', name: 'Y', electricalType: 'output' },
      ],
    };
    const ground = {
      id: 'gnd1',
      definitionId: 'ground',
      pins: [{ id: 'gnd', name: 'GND', electricalType: 'ground' }],
    };
    const result = verifyCircuitDesign(
      [source('v1'), source('v2'), gate, ground],
      [
        { id: 'w1', from: 'v1', fromPin: 'POS', to: 'g1', toPin: 'A' },
        { id: 'w2', from: 'v2', fromPin: 'POS', to: 'g1', toPin: 'B' },
        { id: 'w3', from: 'v1', fromPin: 'NEG', to: 'gnd1', toPin: 'GND' },
        { id: 'w4', from: 'v2', fromPin: 'NEG', to: 'gnd1', toPin: 'GND' },
      ]
    );

    assert.equal(result.violations.some((violation) => violation.ruleId === 'open_circuit_loop'), false);
  });

  it('classifies an op-amp negative supply as a power input', () => {
    assert.equal(
      getERCPinType(
        { name: 'V-', electricalType: 'ground' },
        { definitionId: 'op_amp' }
      ),
      'POWER_IN'
    );
  });

  it('accepts a resistor-biased transistor input and a ground-referenced op-amp input', () => {
    const components = [
      {
        id: 'V1',
        definitionId: 'dc_voltage',
        pins: [
          { name: 'POS', electricalType: 'power' },
          { name: 'NEG', electricalType: 'ground' },
        ],
      },
      { id: 'R1', definitionId: 'resistor', pins: [{ name: '1' }, { name: '2' }] },
      { id: 'R2', definitionId: 'resistor', pins: [{ name: '1' }, { name: '2' }] },
      { id: 'Q1', definitionId: 'bjt_npn', pins: [{ name: 'B', direction: 'in' }] },
      {
        id: 'U1',
        definitionId: 'op_amp',
        pins: [
          { name: 'IN+', direction: 'in' },
          { name: 'IN-', direction: 'in' },
        ],
      },
      { id: 'GND', definitionId: 'ground', pins: [{ name: 'GND', electricalType: 'ground' }] },
    ];
    const nets = [
      new Net('supply'),
      new Net('bias'),
      new Net('ground'),
    ];
    nets[0].addPin('V1_POS');
    nets[0].addPin('R1_1');
    nets[1].addPin('R1_2');
    nets[1].addPin('R2_1');
    nets[1].addPin('Q1_B');
    nets[1].addPin('U1_IN-');
    nets[2].addPin('R2_2');
    nets[2].addPin('V1_NEG');
    nets[2].addPin('GND_GND');
    nets[2].addPin('U1_IN+');

    const floatingRule = new ERCEngine().getRules().find((rule) => rule.id === 'floating_pin');
    assert.ok(floatingRule);
    const violations = floatingRule.run(nets, components);
    assert.equal(violations.some((violation) => violation.componentId === 'Q1' && violation.pinName === 'B'), false);
    assert.equal(violations.some((violation) => violation.componentId === 'U1' && violation.pinName === 'IN+'), false);
    assert.equal(violations.some((violation) => violation.componentId === 'U1' && violation.pinName === 'IN-'), false);
  });

  it('allows a split-supply source whose positive terminal is grounded and return feeds op-amp V-', () => {
    const components = [
      {
        id: 'VNEG',
        definitionId: 'dc_voltage',
        pins: [
          { name: 'POS', electricalType: 'power' },
          { name: 'NEG', electricalType: 'ground' },
        ],
      },
      { id: 'U1', definitionId: 'op_amp', pins: [{ name: 'V-', electricalType: 'ground' }] },
      { id: 'GND', definitionId: 'ground', pins: [{ name: 'GND', electricalType: 'ground' }] },
    ];
    const groundedPositive = new Net('ground');
    groundedPositive.addPin('VNEG_POS');
    groundedPositive.addPin('GND_GND');
    const negativeRail = new Net('negative-rail');
    negativeRail.addPin('VNEG_NEG');
    negativeRail.addPin('U1_V-');

    const shortRule = new ERCEngine().getRules().find((rule) => rule.id === 'power_ground_short');
    assert.ok(shortRule);
    assert.equal(
      shortRule.run([groundedPositive, negativeRail], components).length,
      0
    );

    const groundedNegativeRail = new Net('negative-rail-grounded');
    groundedNegativeRail.addPin('VNEG_NEG');
    groundedNegativeRail.addPin('U1_V-');
    groundedNegativeRail.addPin('GND_GND');
    assert.equal(
      shortRule.run([groundedPositive, groundedNegativeRail], components).length,
      1
    );
  });

  it('does not treat an op-amp high-impedance input as an analog open-loop failure', () => {
    const source = {
      id: 'v1',
      definitionId: 'dc_voltage',
      pins: [
        { id: 'POS', name: 'POS', electricalType: 'power' },
        { id: 'NEG', name: 'NEG', electricalType: 'ground' },
      ],
      properties: { voltage: 5 },
    };
    const opAmp = {
      id: 'u1',
      definitionId: 'ic_lm358_opamp',
      pins: [
        { id: 'IN1+', name: 'IN1+', direction: 'in' },
        { id: 'IN1-', name: 'IN1-', direction: 'in' },
        { id: 'OUT1', name: 'OUT1', direction: 'out' },
        { id: 'VCC', name: 'VCC' },
        { id: 'GND', name: 'GND' },
      ],
    };
    const ground = {
      id: 'gnd1',
      definitionId: 'ground',
      pins: [{ id: 'GND', name: 'GND', electricalType: 'ground' }],
    };
    const result = verifyCircuitDesign(
      [source, opAmp, ground],
      [
        { id: 'w1', from: 'v1', fromPin: 'POS', to: 'u1', toPin: 'IN1+' },
        { id: 'w2', from: 'v1', fromPin: 'NEG', to: 'gnd1', toPin: 'GND' },
        { id: 'w3', from: 'u1', fromPin: 'GND', to: 'gnd1', toPin: 'GND' },
      ]
    );

    assert.equal(result.violations.some((violation) => violation.ruleId === 'open_circuit_loop'), false);
  });

  it('recognizes a digital source connected to a logic input through a wire junction', () => {
    const source = {
      id: 'v1',
      definitionId: 'dc_voltage',
      pins: [
        { id: 'POS', name: 'POS', electricalType: 'power' },
        { id: 'NEG', name: 'NEG', electricalType: 'ground' },
      ],
      properties: { voltage: 5 },
    };
    const junction = {
      id: 'j1',
      definitionId: 'wire_junction',
      pins: [{ id: '1', name: '1', electricalType: 'passive' }],
    };
    const gate = {
      id: 'g1',
      definitionId: 'and_gate',
      pins: [
        { id: 'A', name: 'A', electricalType: 'input' },
        { id: 'B', name: 'B', electricalType: 'input' },
        { id: 'Y', name: 'Y', electricalType: 'output' },
      ],
    };
    const ground = {
      id: 'gnd1',
      definitionId: 'ground',
      pins: [{ id: 'GND', name: 'GND', electricalType: 'ground' }],
    };
    const result = verifyCircuitDesign(
      [source, junction, gate, ground],
      [
        { id: 'w1', from: 'v1', fromPin: 'POS', to: 'j1', toPin: '1' },
        { id: 'w2', from: 'j1', fromPin: '1', to: 'g1', toPin: 'A' },
        { id: 'w3', from: 'v1', fromPin: 'NEG', to: 'gnd1', toPin: 'GND' },
      ]
    );

    assert.equal(result.violations.some((violation) => violation.ruleId === 'open_circuit_loop'), false);
  });

  it('resolves underscored component IDs in ERC nets and reports reference pins', () => {
    const componentId = 'xor_gate_1798886130775';
    const gate = {
      id: componentId,
      definitionId: 'xor_gate',
      properties: { reference: 'G1' },
      pins: [{ id: 'B', name: 'B', electricalType: 'input' }],
    };
    const net = new Net('net_isolated');
    net.addPin(`${componentId}_B`);

    const violations = new ERCEngine().run([net], [gate]);
    const isolated = violations.find((violation) => violation.ruleId === 'isolated_net');

    assert.ok(isolated);
    assert.match(isolated.description, /G1\.B/);
    assert.doesNotMatch(isolated.description, /xor_gate_1798886130775/);
  });

  it('recognizes a connected voltage source as a driver for a digital input', () => {
    const source = {
      id: 'V1',
      definitionId: 'dc_voltage',
      pins: [{ id: 'POS', name: 'POS', electricalType: 'power' }],
    };
    const gate = {
      id: 'xor_gate_1798886130775',
      definitionId: 'xor_gate',
      pins: [{ id: 'B', name: 'B', electricalType: 'input' }],
    };
    const net = new Net('net_logic');
    net.addPin('V1_POS');
    net.addPin(`${gate.id}_B`);

    const violations = new ERCEngine().run([net], [source, gate]);

    assert.equal(
      violations.some((violation) => violation.ruleId === 'floating_pin' && violation.pinName === 'B'),
      false
    );
  });

  it('changes topology signature when parts, values, or wires change', () => {
    const comp = {
      id: 'r1',
      definitionId: 'resistor',
      transform: { position: { x: 100, y: 100 }, rotation: 0, scale: { x: 1, y: 1 } },
      properties: { resistance: '10k' },
    };
    const w1 = { id: 'w1', from: 'r1', fromPin: '1', to: 'c1', toPin: '1' };
    const sigA = computeCircuitDesignSignature([comp], [w1]);
    const sigB = computeCircuitDesignSignature(
      [{ ...comp, properties: { resistance: '4.7k' } }],
      [w1]
    );
    const sigC = computeCircuitDesignSignature([comp], []);
    assert.notEqual(sigA, sigB);
    assert.notEqual(sigA, sigC);

    const sigThinWire = computeCircuitDesignSignature([comp], [{ ...w1, awg: 36, material: 'nichrome', lengthMeters: 2 }]);
    assert.notEqual(sigA, sigThinWire);

    // Live interactive control states (toggled during simulation) must NOT invalidate verification
    const swOpen = {
      id: 'sw1',
      definitionId: 'spst_switch',
      transform: { position: { x: 20, y: 20 }, rotation: 0, scale: { x: 1, y: 1 } },
      properties: { closed: false, state: 'open' },
    };
    const swClosed = { ...swOpen, properties: { closed: true, state: 'closed' } };
    assert.equal(
      computeCircuitDesignSignature([swOpen], []),
      computeCircuitDesignSignature([swClosed], [])
    );

    const toggle0 = {
      id: 'tg1',
      definitionId: 'logic_toggle',
      transform: { position: { x: 40, y: 20 }, rotation: 0, scale: { x: 1, y: 1 } },
      properties: { logicState: 0 },
    };
    const toggle1 = { ...toggle0, properties: { logicState: 1 } };
    assert.equal(
      computeCircuitDesignSignature([toggle0], []),
      computeCircuitDesignSignature([toggle1], [])
    );

    const spdtA = {
      id: 'sw2',
      definitionId: 'spdt_switch',
      transform: { position: { x: 60, y: 20 }, rotation: 0, scale: { x: 1, y: 1 } },
      properties: { activeThrow: 'A' },
    };
    const spdtB = { ...spdtA, properties: { activeThrow: 'B' } };
    assert.equal(
      computeCircuitDesignSignature([spdtA], []),
      computeCircuitDesignSignature([spdtB], [])
    );
  });

  it('models finite wire resistance, voltage drop through thin wires, and thin-wire burnout', async () => {
    const { solveRealWorldCircuit } = await import('../simulation/RealWorldCircuitSolver');
    const makeBattery = (v = '9') => ({
      id: 'bat',
      definitionId: 'battery',
      transform: { position: { x: 0, y: 0 }, rotation: 0, scale: { x: 1, y: 1 } },
      pins: [
        { id: 'pos', name: '+', electricalType: 'power' },
        { id: 'neg', name: '-', electricalType: 'ground' },
      ],
      properties: { voltage: v, internalResistance: '0.2', maxSafeCurrent: '5' },
    });
    const makeLed = () => ({
      id: 'led1',
      definitionId: 'led',
      transform: { position: { x: 200, y: 0 }, rotation: 0, scale: { x: 1, y: 1 } },
      pins: [
        { id: 'a', name: 'A', electricalType: 'passive' },
        { id: 'k', name: 'K', electricalType: 'passive' },
      ],
      properties: { forwardVoltage: '2.0', maxCurrent: '0.03', maxReverseVoltage: '5' },
    });

    // 1. Healthy LED + 330Ω resistor + standard 22 AWG copper wire
    const res = {
      id: 'r1',
      definitionId: 'resistor',
      transform: { position: { x: 100, y: 0 }, rotation: 0, scale: { x: 1, y: 1 } },
      pins: [
        { id: '1', name: '1', electricalType: 'passive' },
        { id: '2', name: '2', electricalType: 'passive' },
      ],
      properties: { resistance: '330', powerRating: '0.25' },
    };
    const healthy = solveRealWorldCircuit(
      [makeBattery('9'), res, makeLed()],
      [
        { id: 'w1', from: 'bat', fromPin: '+', to: 'r1', toPin: '1', awg: 22, material: 'copper', lengthMeters: 0.2 },
        { id: 'w2', from: 'r1', fromPin: '2', to: 'led1', toPin: 'A', awg: 22, material: 'copper', lengthMeters: 0.2 },
        { id: 'w3', from: 'led1', fromPin: 'K', to: 'bat', toPin: '-', awg: 22, material: 'copper', lengthMeters: 0.2 },
      ],
      { mutateComponents: false }
    );
    assert.equal(healthy.loopState, 'CLOSED');
    assert.equal(healthy.activeLedsCount, 1);
    assert.equal(healthy.faultCount, 0);
    assert.ok((healthy.wireFlows.w1.voltageDropV ?? 0) < 0.05);

    // 2. Thin high-resistivity 40 AWG nichrome wire drops major voltage across the wire!
    const thinWireRun = solveRealWorldCircuit(
      [makeBattery('5'), makeLed()],
      [
        { id: 'w1', from: 'bat', fromPin: '+', to: 'led1', toPin: 'A', awg: 40, material: 'nichrome', lengthMeters: 1.0 },
        { id: 'w2', from: 'led1', fromPin: 'K', to: 'bat', toPin: '-', awg: 22, material: 'copper', lengthMeters: 0.2 },
      ],
      { mutateComponents: false }
    );
    assert.ok((thinWireRun.wireFlows.w1.resistanceOhm ?? 0) > 100);
    assert.ok((thinWireRun.wireFlows.w1.voltageDropV ?? 0) > 1.0);

    // 3. Direct LED across 9V with thick copper wire burns out LED with spark
    const ledBurn = solveRealWorldCircuit(
      [makeBattery('9'), makeLed()],
      [
        { id: 'w1', from: 'bat', fromPin: '+', to: 'led1', toPin: 'A', awg: 22, material: 'copper' },
        { id: 'w2', from: 'led1', fromPin: 'K', to: 'bat', toPin: '-', awg: 22, material: 'copper' },
      ],
      { mutateComponents: false }
    );
    assert.equal(ledBurn.loopState, 'FAULT');
    assert.equal(ledBurn.hasSpark, true);
    assert.equal(ledBurn.componentMetrics.led1.broken, true);
    assert.equal(ledBurn.componentMetrics.led1.spark, true);

    // 4. Reverse polarity 9V across LED triggers REV breakdown
    const ledRev = solveRealWorldCircuit(
      [makeBattery('9'), makeLed()],
      [
        { id: 'w1', from: 'bat', fromPin: '+', to: 'led1', toPin: 'K', awg: 22, material: 'copper' },
        { id: 'w2', from: 'led1', fromPin: 'A', to: 'bat', toPin: '-', awg: 22, material: 'copper' },
      ],
      { mutateComponents: false }
    );
    assert.equal(ledRev.componentMetrics.led1.faultCode, 'REV');
    assert.equal(ledRev.componentMetrics.led1.broken, true);

    // 5. Thin 36 AWG copper wire shorting 5V melts open with spark
    const wireMelt = solveRealWorldCircuit(
      [makeBattery('5')],
      [
        { id: 'w_thin', from: 'bat', fromPin: '+', to: 'bat', toPin: '-', awg: 36, material: 'copper', lengthMeters: 0.1 },
      ],
      { mutateComponents: false }
    );
    assert.equal(wireMelt.wireFlows.w_thin.broken, true);
    assert.equal(wireMelt.wireFlows.w_thin.spark, true);
    assert.equal(wireMelt.wireFlows.w_thin.faultCode, 'OC');
  });

  it('handles open/closed switch, fuse blowing, and resistor overpower burnout', async () => {
    const { solveRealWorldCircuit } = await import('../simulation/RealWorldCircuitSolver');
    const bat = {
      id: 'bat',
      definitionId: 'battery',
      transform: { position: { x: 0, y: 0 }, rotation: 0, scale: { x: 1, y: 1 } },
      pins: [
        { id: 'pos', name: '+', electricalType: 'power' },
        { id: 'neg', name: '-', electricalType: 'ground' },
      ],
      properties: { voltage: '12', internalResistance: '0.1', maxSafeCurrent: '5' },
    };
    const fuse = {
      id: 'f1',
      definitionId: 'fuse',
      transform: { position: { x: 80, y: 0 }, rotation: 0, scale: { x: 1, y: 1 } },
      pins: [
        { id: '1', name: '1', electricalType: 'passive' },
        { id: '2', name: '2', electricalType: 'passive' },
      ],
      properties: { currentRating: '0.5' },
    };
    const sw = {
      id: 'sw1',
      definitionId: 'switch',
      transform: { position: { x: 140, y: 0 }, rotation: 0, scale: { x: 1, y: 1 } },
      pins: [
        { id: '1', name: '1', electricalType: 'passive' },
        { id: '2', name: '2', electricalType: 'passive' },
      ],
      properties: { closed: false },
    };
    const lowR = {
      id: 'r_burn',
      definitionId: 'resistor',
      transform: { position: { x: 200, y: 0 }, rotation: 0, scale: { x: 1, y: 1 } },
      pins: [
        { id: '1', name: '1', electricalType: 'passive' },
        { id: '2', name: '2', electricalType: 'passive' },
      ],
      properties: { resistance: '10', powerRating: '0.25' },
    };
    const wires = [
      { id: 'w1', from: 'bat', fromPin: '+', to: 'f1', toPin: '1' },
      { id: 'w2', from: 'f1', fromPin: '2', to: 'sw1', toPin: '1' },
      { id: 'w3', from: 'sw1', fromPin: '2', to: 'r_burn', toPin: '1' },
      { id: 'w4', from: 'r_burn', fromPin: '2', to: 'bat', toPin: '-' },
    ];

    const openRes = solveRealWorldCircuit([bat, fuse, sw, lowR], wires, { mutateComponents: false });
    assert.equal(openRes.loopState, 'OPEN');

    const closedRes = solveRealWorldCircuit(
      [bat, fuse, { ...sw, properties: { closed: true } }, lowR],
      wires,
      { mutateComponents: false }
    );
    assert.equal(closedRes.componentMetrics.f1.blown, true);
    assert.equal(closedRes.componentMetrics.f1.faultCode, 'BLOWN');
    assert.equal(closedRes.componentMetrics.r_burn.broken, true);
    assert.equal(closedRes.componentMetrics.r_burn.faultCode, 'OP');
  });

  it('keeps an LED off when a switch is explicitly open despite stale closed state', async () => {
    const { solveRealWorldCircuit } = await import('../simulation/RealWorldCircuitSolver');
    const components = [
      {
        id: 'bat',
        definitionId: 'battery',
        pins: [
          { id: 'pos', name: '+', electricalType: 'power' },
          { id: 'neg', name: '-', electricalType: 'ground' },
        ],
        properties: { voltage: '9', internalResistance: '0.2' },
      },
      {
        id: 'sw',
        definitionId: 'spst_switch',
        pins: [
          { id: '1', name: '1', electricalType: 'passive' },
          { id: '2', name: '2', electricalType: 'passive' },
        ],
        properties: { closed: false, state: 'closed' },
      },
      {
        id: 'r',
        definitionId: 'resistor',
        pins: [
          { id: '1', name: '1', electricalType: 'passive' },
          { id: '2', name: '2', electricalType: 'passive' },
        ],
        properties: { resistance: '330' },
      },
      {
        id: 'led',
        definitionId: 'led',
        pins: [
          { id: 'a', name: 'A', electricalType: 'passive' },
          { id: 'k', name: 'K', electricalType: 'passive' },
        ],
        properties: { forwardVoltage: '2.0', maxCurrent: '0.03', on: true },
      },
    ];
    const wires = [
      { id: 'w1', from: 'bat', fromPin: '+', to: 'sw', toPin: '1' },
      { id: 'w2', from: 'sw', fromPin: '2', to: 'r', toPin: '1' },
      { id: 'w3', from: 'r', fromPin: '2', to: 'led', toPin: 'A' },
      { id: 'w4', from: 'led', fromPin: 'K', to: 'bat', toPin: '-' },
    ];

    const result = solveRealWorldCircuit(components, wires, { mutateComponents: false });
    assert.equal(result.componentMetrics.led.on, false);
    assert.equal(result.activeLedsCount, 0);
    assert.ok(Math.abs(result.componentMetrics.led.currentMa) < 0.01);
    assert.equal(components[3].properties.on, true);
  });
});
