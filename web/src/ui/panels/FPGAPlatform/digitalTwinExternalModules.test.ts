import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getExternalPinSpec } from '../../components/boardPinCatalog';
import {
  computeDigitalTwinAutoLayout,
  computeExternalPinDrive,
  computeNextModulePlacement,
  computeOrthogonalWirePoints,
  evaluateExternalModule,
  formatTwinCapacitance,
  formatTwinResistance,
  getTwinResistorBands,
  resolveCombinedPinVoltage,
  routeAllDigitalTwinWires,
  splitTwinExternalWireAtJunction,
  solveDigitalTwinCircuit,
  type AutoLayoutBoardInput,
  type TwinExternalModule,
  type TwinExternalWire,
  type WireEndpoint,
} from './digitalTwinExternalModules';

describe('digitalTwinExternalModules', () => {
  it('evaluates external LED glow, current, and overvoltage accurately', () => {
    const mod: TwinExternalModule = {
      id: 'mod_led_1',
      type: 'led',
      label: 'LED1',
      x: 100,
      y: 100,
      ledColor: 'green',
    };
    // Anode-only wire (no GND return) MUST stay OFF
    const openWires: TwinExternalWire[] = [
      { id: 'w1', pinName: 'JA1', moduleId: 'mod_led_1', color: '#22c55e' },
    ];
    const openReading = evaluateExternalModule(mod, openWires, true, () => ({ high: true, volts: 3.3 }));
    assert.equal(openReading.high, false);
    assert.equal(openReading.currentMa, 0);

    // Properly closed loop with GND return MUST turn ON with exact current
    const gnd: TwinExternalModule = {
      id: 'mod_gnd_1',
      type: 'gnd_rail',
      label: 'GND1',
      x: 220,
      y: 100,
    };
    const closedWires: TwinExternalWire[] = [
      {
        id: 'w_a',
        from: { kind: 'board_pin', boardId: 'b1', pinName: 'JA1' },
        to: { kind: 'module_pin', moduleId: 'mod_led_1', pinId: 'A' },
        color: '#22c55e',
      },
      {
        id: 'w_k',
        from: { kind: 'module_pin', moduleId: 'mod_led_1', pinId: 'K' },
        to: { kind: 'module_pin', moduleId: 'mod_gnd_1', pinId: 'GND' },
        color: '#64748b',
      },
    ];
    const onSolved = solveDigitalTwinCircuit([mod, gnd], closedWires, () => ({ high: true, volts: 3.3 }));
    const onReading = onSolved.moduleReadings.mod_led_1;
    assert.equal(onReading.high, true);
    assert.equal(onReading.overVoltage, false);
    assert.ok(onReading.currentMa > 6 && onReading.currentMa < 7.5);
    assert.equal(onReading.statusTag, 'ON');

    const offSolved = solveDigitalTwinCircuit([mod, gnd], closedWires, () => ({ high: false, volts: 0 }));
    const offReading = offSolved.moduleReadings.mod_led_1;
    assert.equal(offReading.high, false);
    assert.equal(offReading.statusTag, 'OFF');
  });

  it('requires real closed GND return across all active MCU/digital-twin devices (no fake ground)', () => {
    const supply: TwinExternalModule = { id: 'v1', type: 'dc_supply', label: 'V1', x: 0, y: 0, supplyVolts: 5, on: true };
    const gnd: TwinExternalModule = { id: 'g1', type: 'gnd_rail', label: 'GND', x: 0, y: 80 };
    const lamp: TwinExternalModule = { id: 'lp1', type: 'lamp', label: 'LP1', x: 100, y: 0, ratedVolts: 5 };
    const buzzer: TwinExternalModule = { id: 'bz1', type: 'buzzer', label: 'BZ1', x: 100, y: 60, buzzerHz: 2400 };
    const servo: TwinExternalModule = { id: 'sv1', type: 'servo_motor', label: 'SV1', x: 100, y: 120 };
    const pot: TwinExternalModule = { id: 'pot1', type: 'potentiometer', label: 'RV1', x: 100, y: 180, potPercent: 50 };
    const us: TwinExternalModule = { id: 'us1', type: 'ultrasonic', label: 'US1', x: 100, y: 240, distanceCm: 50 };
    const dht: TwinExternalModule = { id: 'dht1', type: 'dht11', label: 'TH1', x: 100, y: 300, tempC: 26, humidityPct: 60 };
    const res: TwinExternalModule = { id: 'r1', type: 'resistor', label: 'R1', x: 100, y: 360, resistanceOhm: 1000 };
    const cap: TwinExternalModule = { id: 'c1', type: 'capacitor', label: 'C1', x: 100, y: 420, capacitanceUf: 100 };
    const probe: TwinExternalModule = { id: 'vm1', type: 'volt_probe', label: 'VM1', x: 100, y: 480 };

    const openOnlyPosWires: TwinExternalWire[] = [
      { id: 'w1', from: { kind: 'module_pin', moduleId: 'v1', pinId: '+' }, to: { kind: 'module_pin', moduleId: 'lp1', pinId: '+' }, color: '#ef4444' },
      { id: 'w2', from: { kind: 'module_pin', moduleId: 'v1', pinId: '+' }, to: { kind: 'module_pin', moduleId: 'bz1', pinId: '+' }, color: '#ef4444' },
      { id: 'w3', from: { kind: 'module_pin', moduleId: 'v1', pinId: '+' }, to: { kind: 'module_pin', moduleId: 'sv1', pinId: 'PWM' }, color: '#38bdf8' },
      { id: 'w4', from: { kind: 'module_pin', moduleId: 'v1', pinId: '+' }, to: { kind: 'module_pin', moduleId: 'pot1', pinId: 'VCC' }, color: '#ef4444' },
      { id: 'w5', from: { kind: 'module_pin', moduleId: 'v1', pinId: '+' }, to: { kind: 'module_pin', moduleId: 'us1', pinId: 'VCC' }, color: '#ef4444' },
      { id: 'w6', from: { kind: 'module_pin', moduleId: 'v1', pinId: '+' }, to: { kind: 'module_pin', moduleId: 'dht1', pinId: 'VCC' }, color: '#ef4444' },
      { id: 'w7', from: { kind: 'module_pin', moduleId: 'v1', pinId: '+' }, to: { kind: 'module_pin', moduleId: 'r1', pinId: 'P1' }, color: '#ef4444' },
      { id: 'w8', from: { kind: 'module_pin', moduleId: 'v1', pinId: '+' }, to: { kind: 'module_pin', moduleId: 'c1', pinId: '+' }, color: '#ef4444' },
      { id: 'w9', from: { kind: 'module_pin', moduleId: 'v1', pinId: '+' }, to: { kind: 'module_pin', moduleId: 'vm1', pinId: 'V+' }, color: '#ef4444' },
    ];

    const openSolved = solveDigitalTwinCircuit(
      [supply, gnd, lamp, buzzer, servo, pot, us, dht, res, cap, probe],
      openOnlyPosWires,
      () => ({ high: false, volts: 0 })
    );
    assert.equal(openSolved.moduleReadings.lp1.high, false);
    assert.equal(openSolved.moduleReadings.bz1.high, false);
    assert.equal(openSolved.moduleReadings.sv1.high, false);
    assert.equal(openSolved.moduleReadings.pot1.volts, 0);
    assert.equal(openSolved.moduleReadings.us1.high, false);
    assert.equal(openSolved.moduleReadings.us1.volts, 0);
    assert.equal(openSolved.moduleReadings.dht1.high, false);
    assert.equal(openSolved.moduleReadings.dht1.volts, 0);
    assert.equal(openSolved.moduleReadings.r1.volts, 0);
    assert.equal(openSolved.moduleReadings.r1.currentMa, 0);
    assert.equal(openSolved.moduleReadings.c1.volts, 0);
    assert.equal(openSolved.moduleReadings.vm1.volts, 0);

    // Now tie every device's GND / - / P2 to g1 -> every device MUST come alive accurately
    const closedWires: TwinExternalWire[] = [
      ...openOnlyPosWires,
      { id: 'g_lp', from: { kind: 'module_pin', moduleId: 'lp1', pinId: '-' }, to: { kind: 'module_pin', moduleId: 'g1', pinId: 'GND' }, color: '#64748b' },
      { id: 'g_bz', from: { kind: 'module_pin', moduleId: 'bz1', pinId: '-' }, to: { kind: 'module_pin', moduleId: 'g1', pinId: 'GND' }, color: '#64748b' },
      { id: 'v_sv', from: { kind: 'module_pin', moduleId: 'v1', pinId: '+' }, to: { kind: 'module_pin', moduleId: 'sv1', pinId: 'VCC' }, color: '#ef4444' },
      { id: 'g_sv', from: { kind: 'module_pin', moduleId: 'sv1', pinId: 'GND' }, to: { kind: 'module_pin', moduleId: 'g1', pinId: 'GND' }, color: '#64748b' },
      { id: 'g_pot', from: { kind: 'module_pin', moduleId: 'pot1', pinId: 'GND' }, to: { kind: 'module_pin', moduleId: 'g1', pinId: 'GND' }, color: '#64748b' },
      { id: 'g_us', from: { kind: 'module_pin', moduleId: 'us1', pinId: 'GND' }, to: { kind: 'module_pin', moduleId: 'g1', pinId: 'GND' }, color: '#64748b' },
      { id: 'g_dht', from: { kind: 'module_pin', moduleId: 'dht1', pinId: 'GND' }, to: { kind: 'module_pin', moduleId: 'g1', pinId: 'GND' }, color: '#64748b' },
      { id: 'g_r', from: { kind: 'module_pin', moduleId: 'r1', pinId: 'P2' }, to: { kind: 'module_pin', moduleId: 'g1', pinId: 'GND' }, color: '#64748b' },
      { id: 'g_c', from: { kind: 'module_pin', moduleId: 'c1', pinId: '-' }, to: { kind: 'module_pin', moduleId: 'g1', pinId: 'GND' }, color: '#64748b' },
      { id: 'g_vm', from: { kind: 'module_pin', moduleId: 'vm1', pinId: 'GND' }, to: { kind: 'module_pin', moduleId: 'g1', pinId: 'GND' }, color: '#64748b' },
    ];
    const closedSolved = solveDigitalTwinCircuit(
      [supply, gnd, lamp, buzzer, servo, pot, us, dht, res, cap, probe],
      closedWires,
      () => ({ high: false, volts: 0 })
    );
    assert.equal(closedSolved.moduleReadings.lp1.high, true);
    assert.equal(closedSolved.moduleReadings.bz1.high, true);
    assert.equal(closedSolved.moduleReadings.sv1.high, true);
    assert.equal(closedSolved.moduleReadings.pot1.volts, 2.5);
    assert.equal(closedSolved.moduleReadings.us1.high, true);
    assert.ok(closedSolved.moduleReadings.us1.volts > 0);
    assert.equal(closedSolved.moduleReadings.dht1.high, true);
    assert.equal(closedSolved.moduleReadings.dht1.volts, 3.3);
    assert.equal(closedSolved.moduleReadings.r1.volts, 5);
    assert.equal(closedSolved.moduleReadings.r1.currentMa, 5);
    assert.equal(closedSolved.moduleReadings.c1.volts, 5);
    assert.equal(closedSolved.moduleReadings.vm1.volts, 5);
  });

  it('drives connected board pin voltage when external push button is pressed', () => {
    const btn: TwinExternalModule = {
      id: 'mod_btn_1',
      type: 'push_button',
      label: 'BTN1',
      x: -100,
      y: 200,
      pressed: true,
    };
    const wires: TwinExternalWire[] = [
      { id: 'w_btn', pinName: 'JB1', moduleId: 'mod_btn_1', color: '#38bdf8' },
    ];

    const drive = computeExternalPinDrive('JB1', [btn], wires, true);
    assert.equal(drive.hasActiveDriver, true);
    assert.equal(drive.drivenHigh, true);

    const spec = getExternalPinSpec('fpga', 'JB1', 3.3);
    const resolved = resolveCombinedPinVoltage(true, spec, false, undefined, drive);
    assert.equal(resolved.high, true);
    assert.equal(resolved.volts, 3.3);
    assert.equal(resolved.tag, 'HIGH');
  });

  it('energizes SPDT relay coil from board pin and switches 9V DC supply across COM to NO to run DC motor', () => {
    const relay: TwinExternalModule = {
      id: 'k1',
      type: 'relay_spdt',
      label: 'K1',
      x: 200,
      y: 200,
      coilVolts: 5,
    };
    const supply9v: TwinExternalModule = {
      id: 'v1',
      type: 'dc_supply',
      label: 'V1',
      x: 400,
      y: 120,
      supplyVolts: 9,
      on: true,
    };
    const motor: TwinExternalModule = {
      id: 'm1',
      type: 'dc_motor',
      label: 'M1',
      x: 450,
      y: 260,
    };
    const gnd: TwinExternalModule = {
      id: 'g1',
      type: 'gnd_rail',
      label: 'GND1',
      x: 450,
      y: 350,
    };

    const wires: TwinExternalWire[] = [
      // MCU D13 drives relay IN coil
      {
        id: 'w_in',
        from: { kind: 'board_pin', boardId: 'b1', pinName: 'D13' },
        to: { kind: 'module_pin', moduleId: 'k1', pinId: 'IN' },
        color: '#38bdf8',
      },
      {
        id: 'w_vcc',
        from: { kind: 'board_pin', boardId: 'b1', pinName: '5V' },
        to: { kind: 'module_pin', moduleId: 'k1', pinId: 'VCC' },
        color: '#ef4444',
      },
      {
        id: 'w_coil_gnd',
        from: { kind: 'module_pin', moduleId: 'k1', pinId: 'GND' },
        to: { kind: 'module_pin', moduleId: 'g1', pinId: 'GND' },
        color: '#64748b',
      },
      // 9V+ -> Relay COM
      {
        id: 'w_com',
        from: { kind: 'module_pin', moduleId: 'v1', pinId: '+' },
        to: { kind: 'module_pin', moduleId: 'k1', pinId: 'COM' },
        color: '#ef4444',
      },
      // Relay NO -> Motor +
      {
        id: 'w_no',
        from: { kind: 'module_pin', moduleId: 'k1', pinId: 'NO' },
        to: { kind: 'module_pin', moduleId: 'm1', pinId: '+' },
        color: '#f59e0b',
      },
      // Motor - -> GND
      {
        id: 'w_gnd',
        from: { kind: 'module_pin', moduleId: 'm1', pinId: '-' },
        to: { kind: 'module_pin', moduleId: 'g1', pinId: 'GND' },
        color: '#64748b',
      },
    ];

    const onSolved = solveDigitalTwinCircuit(
      [relay, supply9v, motor, gnd],
      wires,
      (pin) =>
        pin === 'D13' || pin === '5V'
          ? { high: true, volts: 5 }
          : { high: false, volts: 0 },
      () => true,
      'b1'
    );
    assert.equal(onSolved.moduleReadings['k1'].energized, true);
    assert.equal(onSolved.moduleReadings['k1'].statusTag, 'COM→NO');
    assert.equal(onSolved.moduleReadings['m1'].high, true);
    assert.equal(onSolved.moduleReadings['m1'].volts, 9);
    assert.equal(onSolved.moduleReadings['m1'].spinDirection, 'CW');
    assert.ok((onSolved.moduleReadings['m1'].rpm ?? 0) > 8000);

    const openCoilReturn = solveDigitalTwinCircuit(
      [relay, supply9v, motor, gnd],
      wires.filter((wire) => wire.id !== 'w_coil_gnd'),
      (pin) =>
        pin === 'D13' || pin === '5V'
          ? { high: true, volts: 5 }
          : { high: false, volts: 0 },
      () => true,
      'b1'
    );
    assert.equal(openCoilReturn.moduleReadings['k1'].energized, false);
    assert.equal(openCoilReturn.moduleReadings['m1'].high, false);
    assert.ok(openCoilReturn.issues.some((issue) => issue.code === 'RELAY_COIL_OPEN'));

    const offSolved = solveDigitalTwinCircuit(
      [relay, supply9v, motor, gnd],
      wires,
      (pin) => (pin === '5V' ? { high: true, volts: 5 } : { high: false, volts: 0 }),
      () => true,
      'b1'
    );
    assert.equal(offSolved.moduleReadings['k1'].energized, false);
    assert.equal(offSolved.moduleReadings['k1'].statusTag, 'COM→NC');
    assert.equal(offSolved.moduleReadings['m1'].high, false);
    assert.equal(offSolved.moduleReadings['m1'].volts, 0);
  });

  it('keeps a DC motor open when its negative terminal has no ground return', () => {
    const supply: TwinExternalModule = {
      id: 'v1',
      type: 'dc_supply',
      label: 'V1',
      x: 100,
      y: 100,
      supplyVolts: 5,
      on: true,
    };
    const motor: TwinExternalModule = {
      id: 'm1',
      type: 'dc_motor',
      label: 'M1',
      x: 300,
      y: 100,
    };
    const positiveWire: TwinExternalWire = {
      id: 'w_pos',
      from: { kind: 'module_pin', moduleId: 'v1', pinId: '+' },
      to: { kind: 'module_pin', moduleId: 'm1', pinId: '+' },
      color: '#ef4444',
    };
    const floatingNegativeWire: TwinExternalWire = {
      id: 'w_float',
      from: { kind: 'module_pin', moduleId: 'm1', pinId: '-' },
      to: { kind: 'board_pin', boardId: 'b1', pinName: 'D4' },
      color: '#64748b',
    };
    const checkOpenMotor = (wires: TwinExternalWire[]) => {
      const solved = solveDigitalTwinCircuit(
        [supply, motor],
        wires,
        () => ({ high: false, volts: 0 }),
        () => true,
        'b1'
      );
      const reading = solved.moduleReadings.m1;
      assert.equal(reading.high, false);
      assert.equal(reading.rpm, 0);
      assert.equal(reading.currentMa, 0);
      assert.equal(reading.volts, 0);
      assert.equal(reading.statusTag, 'OPEN');
      assert.ok(solved.issues.some((issue) => issue.code === 'MOTOR_RETURN'));
    };

    checkOpenMotor([positiveWire]);
    checkOpenMotor([positiveWire, floatingNegativeWire]);
  });

  it('reports ERC short circuit when DC supply + connects directly to GND', () => {
    const supply: TwinExternalModule = {
      id: 'v1',
      type: 'dc_supply',
      label: 'V1',
      x: 100,
      y: 100,
      supplyVolts: 5,
      on: true,
    };
    const gnd: TwinExternalModule = {
      id: 'g1',
      type: 'gnd_rail',
      label: 'GND1',
      x: 240,
      y: 100,
    };
    const wires: TwinExternalWire[] = [
      {
        id: 'w_short',
        from: { kind: 'module_pin', moduleId: 'v1', pinId: '+' },
        to: { kind: 'module_pin', moduleId: 'g1', pinId: 'GND' },
        color: '#ef4444',
      },
    ];
    const solved = solveDigitalTwinCircuit([supply, gnd], wires, () => ({ high: false, volts: 0 }));
    assert.ok(solved.issues.some((i) => i.code === 'SHORT'));
  });

  it('computes orthogonal Manhattan wire paths around obstacles', () => {
    const pts = computeOrthogonalWirePoints(
      { x: 0, y: 0 },
      { x: 200, y: 100 },
      [{ x: 60, y: -20, width: 80, height: 80 }]
    );
    assert.ok(pts.length >= 3);
    assert.deepEqual(pts[0], { x: 0, y: 0 });
    assert.deepEqual(pts[pts.length - 1], { x: 200, y: 100 });
    for (let i = 0; i < pts.length - 1; i++) {
      const sameX = Math.abs(pts[i].x - pts[i + 1].x) < 0.01;
      const sameY = Math.abs(pts[i].y - pts[i + 1].y) < 0.01;
      assert.ok(sameX || sameY, 'Each segment must be orthogonal');
    }
  });

  it('places new external modules around the board perimeter without overlapping existing ones', () => {
    const p1 = computeNextModulePlacement([], { width: 920, height: 580 });
    const existing: TwinExternalModule[] = [
      { id: 'm1', type: 'led', label: 'LED1', x: p1.x, y: p1.y },
    ];
    const p2 = computeNextModulePlacement(existing, { width: 920, height: 580 });
    assert.ok(Math.hypot(p2.x - p1.x, p2.y - p1.y) >= 70);
  });

  it('computes dynamic EIA resistor bands, capacitance formatting, and extended module property controls', () => {
    const b470 = getTwinResistorBands(470);
    assert.equal(b470.band1, '#eab308'); // 4 Yellow
    assert.equal(b470.band2, '#a855f7'); // 7 Violet
    assert.equal(b470.band3, '#92400e'); // x10 Brown
    assert.equal(formatTwinResistance(4700), '4.7kΩ');
    assert.equal(formatTwinCapacitance(0.1), '100nF');
    assert.equal(formatTwinCapacitance(470), '470µF');

    const modules: TwinExternalModule[] = [
      { id: 'c1', type: 'capacitor', label: 'C1', x: 0, y: 0, capacitanceUf: 470 },
      { id: 'sv1', type: 'servo_motor', label: 'SV1', x: 100, y: 0, testAngleDeg: 135 },
      { id: 'bz1', type: 'buzzer', label: 'BZ1', x: 200, y: 0, buzzerHz: 3200, on: true },
      { id: 'q1', type: 'npn_switch', label: 'Q1', x: 300, y: 0, on: true },
      { id: 'th1', type: 'dht11', label: 'TH1', x: 400, y: 0, tempC: 31, humidityPct: 68 },
      { id: 'm_ccw', type: 'dc_motor', label: 'M2', x: 500, y: 0, ratedVolts: 5 },
      { id: 'g1', type: 'gnd_rail', label: 'GND1', x: 600, y: 0 },
      { id: 'v_rev', type: 'dc_supply', label: 'V2', x: 700, y: 0, ratedVolts: 5 },
    ];
    const wires: TwinExternalWire[] = [
      {
        id: 'w_rev',
        from: { kind: 'module_pin', moduleId: 'v_rev', pinId: '+' },
        to: { kind: 'module_pin', moduleId: 'm_ccw', pinId: '-' },
        color: '#38bdf8',
      },
      {
        id: 'w_motor_gnd',
        from: { kind: 'module_pin', moduleId: 'm_ccw', pinId: '+' },
        to: { kind: 'module_pin', moduleId: 'g1', pinId: 'GND' },
        color: '#64748b',
      },
      {
        id: 'w_supply_gnd',
        from: { kind: 'module_pin', moduleId: 'v_rev', pinId: '-' },
        to: { kind: 'module_pin', moduleId: 'g1', pinId: 'GND' },
        color: '#64748b',
      },
    ];

    const solved = solveDigitalTwinCircuit(
      modules,
      wires,
      (pin) => (pin === 'D5' ? { high: true, volts: 5 } : { high: false, volts: 0 }),
      () => true,
      'b1'
    );

    assert.equal(solved.moduleReadings['c1'].statusTag, '470µF');
    assert.equal(solved.moduleReadings['sv1'].servoAngleDeg, 135);
    assert.equal(solved.moduleReadings['sv1'].statusTag, '135°');
    assert.equal(solved.moduleReadings['bz1'].high, true);
    assert.equal(solved.moduleReadings['bz1'].toneHz, 3200);
    assert.equal(solved.moduleReadings['q1'].high, true);
    // Unpowered DHT11 stays OPEN until both VCC and GND are wired
    assert.equal(solved.moduleReadings['th1'].statusTag, 'OPEN');
    const poweredSolved = solveDigitalTwinCircuit(
      modules,
      [
        ...wires,
        { id: 'w_th_vcc', from: { kind: 'board_pin', boardId: 'b1', pinName: 'D5' }, to: { kind: 'module_pin', moduleId: 'th1', pinId: 'VCC' }, color: '#ef4444' },
        { id: 'w_th_gnd', from: { kind: 'module_pin', moduleId: 'th1', pinId: 'GND' }, to: { kind: 'module_pin', moduleId: 'g1', pinId: 'GND' }, color: '#64748b' },
      ],
      (pin) => (pin === 'D5' ? { high: true, volts: 5 } : { high: false, volts: 0 }),
      () => true,
      'b1'
    );
    assert.equal(poweredSolved.moduleReadings['th1'].statusTag, '31°C · 68%');
    assert.equal(solved.moduleReadings['m_ccw'].spinDirection, 'CCW');
  });

  it('routes wires outside boards from interior board pins and separates parallel corridors', () => {
    const boards: AutoLayoutBoardInput[] = [
      { instanceId: 'b1', boardKey: 'arduino_uno', x: 100, y: 80, width: 320, height: 420 },
    ];
    const modules: TwinExternalModule[] = [
      { id: 'led1', type: 'led', label: 'LED1', x: 560, y: 180 },
      { id: 'led2', type: 'led', label: 'LED2', x: 560, y: 260 },
    ];
    const wires: TwinExternalWire[] = [
      // Board pins placed near left interior edge of board while modules sit on the right
      { id: 'w1', from: { kind: 'board_pin', boardId: 'b1', pinName: 'D2' }, to: { kind: 'module_pin', moduleId: 'led1', pinId: 'A' }, color: '#22c55e' },
      { id: 'w2', from: { kind: 'board_pin', boardId: 'b1', pinName: 'D3' }, to: { kind: 'module_pin', moduleId: 'led2', pinId: 'A' }, color: '#38bdf8' },
    ];

    const routed = routeAllDigitalTwinWires(
      wires,
      modules,
      boards,
      (_bId, pinName) => (pinName === 'D2' ? { x: 120, y: 200 } : { x: 120, y: 220 })
    );

    assert.equal(routed.length, 2);
    assert.ok((routed[0].bendPoints?.length ?? 0) >= 2, 'Expected outer bend points around board');
    assert.ok((routed[1].bendPoints?.length ?? 0) >= 2, 'Expected outer bend points around board');
    // Outer corridor coordinates should differ so wires do not overlap
    assert.notDeepEqual(routed[0].bendPoints, routed[1].bendPoints);
  });

  it('auto-layouts boards and modules with zero overlapping boxes and routed wires', () => {
    const boards: AutoLayoutBoardInput[] = [
      { instanceId: 'b1', boardKey: 'arduino_uno', x: 0, y: 0, width: 320, height: 420 },
      { instanceId: 'b2', boardKey: 'esp32_devkit', x: 50, y: 20, width: 300, height: 400 },
    ];
    const modules: TwinExternalModule[] = [
      { id: 'btn1', type: 'push_button', label: 'BTN1', x: 100, y: 100 },
      { id: 'led1', type: 'led', label: 'LED1', x: 100, y: 100 },
      { id: 'r1', type: 'resistor', label: 'R1', x: 100, y: 100 },
    ];
    const wires: TwinExternalWire[] = [
      { id: 'w_btn', from: { kind: 'board_pin', boardId: 'b1', pinName: 'D2' }, to: { kind: 'module_pin', moduleId: 'btn1', pinId: 'B' }, color: '#38bdf8' },
      { id: 'w_led', from: { kind: 'board_pin', boardId: 'b1', pinName: 'D13' }, to: { kind: 'module_pin', moduleId: 'led1', pinId: 'A' }, color: '#22c55e' },
      { id: 'w_r', from: { kind: 'board_pin', boardId: 'b2', pinName: 'GPIO4' }, to: { kind: 'module_pin', moduleId: 'r1', pinId: 'P1' }, color: '#f59e0b' },
    ];

    const layout = computeDigitalTwinAutoLayout(
      boards,
      modules,
      wires,
      (_bId, pin) => (pin === 'D2' ? { xPct: 12, yPct: 35 } : { xPct: 88, yPct: 45 }),
      (_bId, pin, bOverride) => {
        const b = bOverride || boards[0];
        const xPct = pin === 'D2' ? 12 : 88;
        return { x: b.x + (xPct / 100) * b.width, y: b.y + 0.4 * b.height };
      }
    );

    assert.equal(layout.boards.length, 2);
    // Second board sits completely clear of first board + right-side modules
    assert.ok(layout.boards[1].x >= layout.boards[0].x + 320 + 400);
    // All modules sit cleanly outside boards without overlapping each other
    for (let i = 0; i < layout.modules.length; i++) {
      for (let j = i + 1; j < layout.modules.length; j++) {
        const dist = Math.hypot(layout.modules[i].x - layout.modules[j].x, layout.modules[i].y - layout.modules[j].y);
        assert.ok(dist >= 80, `Modules ${layout.modules[i].id} and ${layout.modules[j].id} too close: ${dist}`);
      }
    }
    assert.equal(layout.wires.length, 3);
  });

  it('models resistive voltage dividers and distinguishes resistors from direct short circuits', () => {
    const supply: TwinExternalModule = { id: 'v1', type: 'dc_supply', label: 'V1', x: 0, y: 0, supplyVolts: 5, on: true };
    const r1: TwinExternalModule = { id: 'r1', type: 'resistor', label: 'R1', x: 100, y: 0, resistanceOhm: 10000 };
    const r2: TwinExternalModule = { id: 'r2', type: 'resistor', label: 'R2', x: 200, y: 0, resistanceOhm: 10000 };
    const mid: TwinExternalModule = { id: 'j1', type: 'junction', label: 'MID', x: 150, y: 80 };
    const gnd: TwinExternalModule = { id: 'g1', type: 'gnd_rail', label: 'GND1', x: 300, y: 0 };

    const wires: TwinExternalWire[] = [
      { id: 'w1', from: { kind: 'module_pin', moduleId: 'v1', pinId: '+' }, to: { kind: 'module_pin', moduleId: 'r1', pinId: 'P1' }, color: '#ef4444' },
      { id: 'w2', from: { kind: 'module_pin', moduleId: 'r1', pinId: 'P2' }, to: { kind: 'module_pin', moduleId: 'j1', pinId: 'NODE' }, color: '#f59e0b' },
      { id: 'w3', from: { kind: 'module_pin', moduleId: 'j1', pinId: 'NODE' }, to: { kind: 'module_pin', moduleId: 'r2', pinId: 'P1' }, color: '#f59e0b' },
      { id: 'w4', from: { kind: 'module_pin', moduleId: 'r2', pinId: 'P2' }, to: { kind: 'module_pin', moduleId: 'g1', pinId: 'GND' }, color: '#64748b' },
    ];

    const solved = solveDigitalTwinCircuit([supply, r1, r2, mid, gnd], wires, () => ({ high: false, volts: 0 }));
    assert.equal(solved.issues.some((i) => i.code === 'SHORT'), false);
    assert.ok(Math.abs((solved.moduleReadings['j1'].volts ?? 0) - 2.5) < 0.05);
    assert.ok(Math.abs((solved.moduleReadings['r1'].volts ?? 0) - 2.5) < 0.05);
  });

  it('splits a wire and connects a branch through an automatically created junction', () => {
    const from: WireEndpoint = {
      kind: 'module_pin',
      moduleId: 'v1',
      pinId: '+',
    };
    const to: WireEndpoint = {
      kind: 'module_pin',
      moduleId: 'r1',
      pinId: 'P1',
    };
    const wire: TwinExternalWire = {
      id: 'w1',
      from,
      to,
      color: '#ef4444',
      bendPoints: [{ x: 80, y: 40 }],
    };
    const branchFrom: WireEndpoint = {
      kind: 'module_pin',
      moduleId: 'probe',
      pinId: 'V+',
    };

    const split = splitTwinExternalWireAtJunction(
      wire,
      { from, to },
      'j1',
      branchFrom,
      [{ x: 80, y: 40 }],
      [{ x: 120, y: 40 }],
      { first: 'w1_a', second: 'w1_b', branch: 'w_branch' }
    );

    assert.deepEqual(split.first.from, from);
    assert.deepEqual(split.first.to, { kind: 'module_pin', moduleId: 'j1', pinId: 'NODE' });
    assert.deepEqual(split.second.from, split.first.to);
    assert.deepEqual(split.second.to, to);
    assert.deepEqual(split.branch.from, branchFrom);
    assert.deepEqual(split.branch.to, split.first.to);
    assert.equal(split.first.color, wire.color);
    assert.deepEqual(split.first.bendPoints, [{ x: 80, y: 40 }]);

    const solved = solveDigitalTwinCircuit(
      [
        { id: 'v1', type: 'dc_supply', label: 'V1', x: 0, y: 0, supplyVolts: 5, on: true },
        { id: 'r1', type: 'resistor', label: 'R1', x: 100, y: 0, resistanceOhm: 1000 },
        { id: 'j1', type: 'junction', label: 'J1', x: 80, y: 40 },
        { id: 'probe', type: 'volt_probe', label: 'VP1', x: 160, y: 80 },
        { id: 'g1', type: 'gnd_rail', label: 'GND1', x: 200, y: 80 },
      ],
      [
        split.first,
        split.second,
        split.branch,
        {
          id: 'w_probe_gnd',
          from: { kind: 'module_pin', moduleId: 'probe', pinId: 'GND' },
          to: { kind: 'module_pin', moduleId: 'g1', pinId: 'GND' },
          color: '#64748b',
        },
      ],
      () => ({ high: false, volts: 0 }),
      () => true
    );
    assert.equal(solved.moduleReadings['j1'].volts, 5);
    assert.equal(solved.moduleReadings.probe?.volts, 5);
  });

  it('catches voltage bus conflicts, 3.3V GPIO over-voltage, capacitor reverse polarity, resistor thermal overload, and missing common ground', () => {
    const v5: TwinExternalModule = { id: 'v5', type: 'dc_supply', label: 'V5', x: 0, y: 0, supplyVolts: 5, on: true };
    const v9: TwinExternalModule = { id: 'v9', type: 'dc_supply', label: 'V9', x: 0, y: 100, supplyVolts: 9, on: true };
    const rHot: TwinExternalModule = { id: 'r_hot', type: 'resistor', label: 'R_HOT', x: 100, y: 0, resistanceOhm: 10 };
    const gnd: TwinExternalModule = { id: 'g1', type: 'gnd_rail', label: 'GND1', x: 200, y: 0 };
    const cap: TwinExternalModule = { id: 'c1', type: 'capacitor', label: 'C1', x: 200, y: 100, capacitanceUf: 100 };

    // 1. Supply bus conflict (5V wired directly to 9V)
    const conflictSolved = solveDigitalTwinCircuit(
      [v5, v9],
      [{ id: 'wc', from: { kind: 'module_pin', moduleId: 'v5', pinId: '+' }, to: { kind: 'module_pin', moduleId: 'v9', pinId: '+' }, color: '#ef4444' }],
      () => ({ high: false, volts: 0 })
    );
    assert.ok(conflictSolved.issues.some((i) => i.code === 'CONFLICT'));
    assert.equal(conflictSolved.wireTelemetry['wc'].fault, 'CONFLICT');

    // 2. 3.3V GPIO receiving 5V directly
    const gpioOvSolved = solveDigitalTwinCircuit(
      [v5],
      [{ id: 'wov', from: { kind: 'module_pin', moduleId: 'v5', pinId: '+' }, to: { kind: 'board_pin', boardId: 'stm1', pinName: 'PA0' }, color: '#ef4444' }],
      () => ({ high: false, volts: 0 }),
      () => true,
      'stm1',
      { getBoardLogicVolts: () => 3.3 }
    );
    assert.ok(gpioOvSolved.issues.some((i) => i.code === 'GPIO_OV'));
    assert.equal(gpioOvSolved.wireTelemetry['wov'].fault, 'GPIO_OV');

    // 3. Resistor thermal overload (5V across 10 ohm = 2.5W)
    const thermSolved = solveDigitalTwinCircuit(
      [v5, rHot, gnd],
      [
        { id: 'wr1', from: { kind: 'module_pin', moduleId: 'v5', pinId: '+' }, to: { kind: 'module_pin', moduleId: 'r_hot', pinId: 'P1' }, color: '#ef4444' },
        { id: 'wr2', from: { kind: 'module_pin', moduleId: 'r_hot', pinId: 'P2' }, to: { kind: 'module_pin', moduleId: 'g1', pinId: 'GND' }, color: '#64748b' },
      ],
      () => ({ high: false, volts: 0 })
    );
    assert.ok(thermSolved.issues.some((i) => i.code === 'THERMAL'));
    assert.equal(thermSolved.moduleReadings['r_hot'].statusTag, 'BURN!');

    // 4. Electrolytic capacitor reverse polarity (5V on '-', GND on '+')
    const capRevSolved = solveDigitalTwinCircuit(
      [v5, cap, gnd],
      [
        { id: 'wcp1', from: { kind: 'module_pin', moduleId: 'v5', pinId: '+' }, to: { kind: 'module_pin', moduleId: 'c1', pinId: '-' }, color: '#ef4444' },
        { id: 'wcp2', from: { kind: 'module_pin', moduleId: 'c1', pinId: '+' }, to: { kind: 'module_pin', moduleId: 'g1', pinId: 'GND' }, color: '#64748b' },
      ],
      () => ({ high: false, volts: 0 })
    );
    assert.ok(capRevSolved.issues.some((i) => i.code === 'REV_POL'));
    assert.equal(capRevSolved.moduleReadings['c1'].statusTag, 'REV!');

    // 5. Two boards connected by signal without a shared GND
    const gndWarnSolved = solveDigitalTwinCircuit(
      [],
      [{ id: 'wb', from: { kind: 'board_pin', boardId: 'b1', pinName: 'D2' }, to: { kind: 'board_pin', boardId: 'b2', pinName: 'PA0' }, color: '#38bdf8' }],
      () => ({ high: true, volts: 3.3 }),
      () => true,
      'b1',
      { getBoardLogicVolts: () => 3.3 }
    );
    assert.ok(gndWarnSolved.issues.some((i) => i.code === 'COMMON_GND'));
  });
});

