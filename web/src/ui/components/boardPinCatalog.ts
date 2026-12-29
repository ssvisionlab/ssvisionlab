import type { SupportedBoardFamily } from './BoardSVGs';

export type ExternalPinKind = 'gpio' | 'power' | 'ground' | 'input' | 'output' | 'reset';

export type ExternalPinCapability = 'GPIO' | 'PWM' | 'ADC' | 'UART' | 'SPI' | 'I2C' | 'CLK' | 'PWR' | 'GND' | 'RST';

export interface ExternalPinSpec {
  id: string;
  label: string;
  group: string;
  ball?: string;
  kind: ExternalPinKind;
  railVolts: number;
  capabilities: ExternalPinCapability[];
  note: string;
}

export interface PmodHeaderDef {
  id: 'JA' | 'JB' | 'JC' | 'JXADC';
  label: string;
  vertical: boolean;
  pins: ExternalPinSpec[];
}

function makePmodPins(
  id: 'JA' | 'JB' | 'JC' | 'JXADC',
  ioBalls: readonly string[],
  ioNotes: readonly string[],
  isAnalog = false
): ExternalPinSpec[] {
  const signalOrder = [
    { num: 1, ballIdx: 0 },
    { num: 2, ballIdx: 1 },
    { num: 3, ballIdx: 2 },
    { num: 4, ballIdx: 3 },
    { num: 5, fixed: 'GND' as const },
    { num: 6, fixed: '3V3' as const },
    { num: 7, ballIdx: 4 },
    { num: 8, ballIdx: 5 },
    { num: 9, ballIdx: 6 },
    { num: 10, ballIdx: 7 },
    { num: 11, fixed: 'GND' as const },
    { num: 12, fixed: '3V3' as const },
  ];

  return signalOrder.map((entry) => {
    const pinId = `${id}${entry.num}`;
    if (entry.fixed === 'GND') {
      return {
        id: pinId,
        label: pinId,
        group: id,
        kind: 'ground',
        railVolts: 0,
        capabilities: ['GND'],
        note: 'Ground Reference (0V)',
      };
    }
    if (entry.fixed === '3V3') {
      return {
        id: pinId,
        label: pinId,
        group: id,
        kind: 'power',
        railVolts: 3.3,
        capabilities: ['PWR'],
        note: 'Regulated +3.3V Rail',
      };
    }
    const ball = ioBalls[entry.ballIdx];
    const extraNote = ioNotes[entry.ballIdx];
    return {
      id: pinId,
      label: pinId,
      group: id,
      ball,
      kind: 'gpio',
      railVolts: 3.3,
      capabilities: isAnalog ? ['GPIO', 'ADC', 'PWM'] : ['GPIO', 'PWM', 'SPI', 'I2C'],
      note: extraNote || `Artix-7 I/O (${ball})`,
    };
  });
}

/** Authentic Digilent Basys 3 (XC7A35T-1CPG236C) external Pmod headers */
export const BASYS3_PMOD_HEADERS: readonly PmodHeaderDef[] = [
  {
    id: 'JA',
    label: 'JA',
    vertical: false,
    pins: makePmodPins(
      'JA',
      ['J1', 'L2', 'J2', 'G2', 'H1', 'K2', 'H2', 'G3'],
      [
        'JA1 · High-Speed I/O (J1)',
        'JA2 · High-Speed I/O (L2)',
        'JA3 · High-Speed I/O (J2)',
        'JA4 · High-Speed I/O (G2)',
        'JA7 · High-Speed I/O (H1)',
        'JA8 · High-Speed I/O (K2)',
        'JA9 · High-Speed I/O (H2)',
        'JA10 · High-Speed I/O (G3)',
      ]
    ),
  },
  {
    id: 'JB',
    label: 'JB',
    vertical: false,
    pins: makePmodPins(
      'JB',
      ['A14', 'A16', 'B15', 'B16', 'A15', 'A17', 'C15', 'C16'],
      [
        'JB1 · Digital I/O (A14)',
        'JB2 · Digital I/O (A16)',
        'JB3 · Digital I/O (B15)',
        'JB4 · Digital I/O (B16)',
        'JB7 · Digital I/O (A15)',
        'JB8 · Digital I/O (A17)',
        'JB9 · Digital I/O (C15)',
        'JB10 · Digital I/O (C16)',
      ]
    ),
  },
  {
    id: 'JC',
    label: 'JC',
    vertical: true,
    pins: makePmodPins(
      'JC',
      ['K17', 'M18', 'N17', 'P18', 'L17', 'M19', 'P17', 'R18'],
      [
        'JC1 · Digital I/O (K17)',
        'JC2 · Digital I/O (M18)',
        'JC3 · Digital I/O (N17)',
        'JC4 · Digital I/O (P18)',
        'JC7 · Digital I/O (L17)',
        'JC8 · Digital I/O (M19)',
        'JC9 · Digital I/O (P17)',
        'JC10 · Digital I/O (R18)',
      ]
    ),
  },
  {
    id: 'JXADC',
    label: 'JXADC',
    vertical: true,
    pins: makePmodPins(
      'JXADC',
      ['J3', 'L3', 'M2', 'N2', 'K3', 'M3', 'M1', 'N1'],
      [
        'JXADC1 · VAUXP[6] (J3)',
        'JXADC2 · VAUXP[14] (L3)',
        'JXADC3 · VAUXP[7] (M2)',
        'JXADC4 · VAUXP[15] (N2)',
        'JXADC7 · VAUXN[6] (K3)',
        'JXADC8 · VAUXN[14] (M3)',
        'JXADC9 · VAUXN[7] (M1)',
        'JXADC10 · VAUXN[15] (N1)',
      ],
      true
    ),
  },
];

const BASYS3_SW_BALLS = [
  'V17', 'V16', 'W16', 'W17', 'W15', 'V15', 'W14', 'W13',
  'V2', 'T3', 'T2', 'R3', 'W2', 'U1', 'T1', 'R2',
];

const BASYS3_LD_BALLS = [
  'U16', 'E19', 'U19', 'V19', 'W18', 'U15', 'U14', 'V14',
  'V13', 'V3', 'W3', 'U3', 'P3', 'N3', 'P1', 'L1',
];

const BASYS3_BTN_BALLS: Record<string, string> = {
  BTNU: 'T18',
  BTNL: 'W19',
  BTNC: 'U18',
  BTNR: 'T17',
  BTND: 'U17',
};

const BASYS3_SPECIAL_PINS: Record<string, ExternalPinSpec> = {};

BASYS3_PMOD_HEADERS.forEach((hdr) => {
  hdr.pins.forEach((pin) => {
    BASYS3_SPECIAL_PINS[pin.id] = pin;
  });
});

for (let i = 0; i < 16; i++) {
  BASYS3_SPECIAL_PINS[`SW${i}`] = {
    id: `SW${i}`,
    label: `SW${i}`,
    group: 'SW',
    ball: BASYS3_SW_BALLS[i],
    kind: 'input',
    railVolts: 3.3,
    capabilities: ['GPIO'],
    note: `Slide Switch ${i} (${BASYS3_SW_BALLS[i]})`,
  };
  BASYS3_SPECIAL_PINS[`LD${i}`] = {
    id: `LD${i}`,
    label: `LD${i}`,
    group: 'LD',
    ball: BASYS3_LD_BALLS[i],
    kind: 'output',
    railVolts: 3.3,
    capabilities: ['GPIO', 'PWM'],
    note: `User LED ${i} (${BASYS3_LD_BALLS[i]})`,
  };
}

Object.entries(BASYS3_BTN_BALLS).forEach(([btn, ball]) => {
  BASYS3_SPECIAL_PINS[btn] = {
    id: btn,
    label: btn,
    group: 'BTN',
    ball,
    kind: 'input',
    railVolts: 3.3,
    capabilities: ['GPIO'],
    note: `Pushbutton ${btn} (${ball})`,
  };
});

BASYS3_SPECIAL_PINS.PROGB = {
  id: 'PROGB',
  label: 'PROGB',
  group: 'SYS',
  kind: 'reset',
  railVolts: 3.3,
  capabilities: ['RST'],
  note: 'FPGA Program/Reset Trigger',
};

BASYS3_SPECIAL_PINS.PWR_SW = {
  id: 'PWR_SW',
  label: 'POWER',
  group: 'SYS',
  kind: 'power',
  railVolts: 3.3,
  capabilities: ['PWR'],
  note: 'Main Board Power Switch',
};

const POWER_PIN_NAMES = new Set(['5V', '3V3', 'VBUS', 'VSYS', 'VCC', 'VDD', 'VDD2', 'IOREF', 'AREF', 'VBAT', 'VIN']);
const GND_PIN_NAMES = new Set(['GND', 'GND2', 'GND3', 'GND4', 'GND5', 'GND6', 'GND7', 'VSS', 'VSS2', 'AGND']);
const RST_PIN_NAMES = new Set(['RST', 'MCLR', 'EN', 'RUN']);

const PWM_BY_FAMILY: Partial<Record<SupportedBoardFamily, Set<string>>> = {
  avr: new Set(['D3', 'D5', 'D6', 'D9', 'D10', 'D11']),
  esp32: new Set(['IO2', 'IO4', 'IO5', 'IO12', 'IO13', 'IO14', 'IO15', 'IO16', 'IO17', 'IO18', 'IO19', 'IO21', 'IO22', 'IO23', 'IO25', 'IO26', 'IO27', 'IO32', 'IO33']),
  stm32: new Set(['PA0', 'PA1', 'PA2', 'PA3', 'PA6', 'PA7', 'PA8', 'PA9', 'PA10', 'PB0', 'PB1', 'PB6', 'PB7', 'PB14', 'PB15', 'PD12', 'PD13', 'PD14', 'PD15']),
  rp2040: new Set(Array.from({ length: 29 }, (_, i) => `GP${i}`)),
  pic: new Set(['RC1', 'RC2']),
  msp430: new Set(['P1.2', 'P1.6', 'P2.1', 'P2.4', 'P2.5']),
};

const ADC_BY_FAMILY: Partial<Record<SupportedBoardFamily, Set<string>>> = {
  avr: new Set(['A0', 'A1', 'A2', 'A3', 'A4', 'A5']),
  esp32: new Set(['VP', 'VN', 'IO32', 'IO33', 'IO34', 'IO35', 'IO25', 'IO26', 'IO27', 'IO14', 'IO12', 'IO13', 'IO4', 'IO2', 'IO15']),
  stm32: new Set(['PA0', 'PA1', 'PA2', 'PA3', 'PA4', 'PA5', 'PA6', 'PA7', 'PB0', 'PB1']),
  rp2040: new Set(['GP26', 'GP27', 'GP28']),
  pic: new Set(['RA0', 'RA1', 'RA2', 'RA3', 'RA5', 'RE0', 'RE1', 'RE2']),
  msp430: new Set(['P1.0', 'P1.1', 'P1.2', 'P1.3', 'P1.4', 'P1.5', 'P1.6', 'P1.7']),
};

export function getExternalPinSpec(
  family: SupportedBoardFamily,
  pinName: string,
  defaultLogicHighV: number
): ExternalPinSpec {
  if (family === 'fpga') {
    const found = BASYS3_SPECIAL_PINS[pinName];
    if (found) return found;
  }

  if (GND_PIN_NAMES.has(pinName)) {
    return {
      id: pinName,
      label: pinName,
      group: 'PWR',
      kind: 'ground',
      railVolts: 0,
      capabilities: ['GND'],
      note: 'Ground Reference (0.0V)',
    };
  }

  if (POWER_PIN_NAMES.has(pinName)) {
    const rail = pinName === '5V' || pinName === 'VBUS' || pinName === 'VIN' ? 5.0 : pinName === '3V3' || pinName === 'VSYS' ? 3.3 : defaultLogicHighV;
    return {
      id: pinName,
      label: pinName,
      group: 'PWR',
      kind: 'power',
      railVolts: rail,
      capabilities: ['PWR'],
      note: `Power Rail (+${rail.toFixed(1)}V)`,
    };
  }

  if (RST_PIN_NAMES.has(pinName)) {
    return {
      id: pinName,
      label: pinName,
      group: 'SYS',
      kind: 'reset',
      railVolts: defaultLogicHighV,
      capabilities: ['RST'],
      note: 'Active Reset / Enable Line',
    };
  }

  const caps: ExternalPinCapability[] = ['GPIO'];
  if (PWM_BY_FAMILY[family]?.has(pinName)) caps.push('PWM');
  if (ADC_BY_FAMILY[family]?.has(pinName)) caps.push('ADC');
  if (pinName === 'TX0' || pinName === 'RX0' || pinName === 'D0' || pinName === 'D1' || pinName === 'P3.0' || pinName === 'P3.1' || pinName === 'RC6' || pinName === 'RC7') {
    caps.push('UART');
  }
  if (pinName === 'SDA' || pinName === 'SCL' || pinName === 'IO21' || pinName === 'IO22' || pinName === 'PB6' || pinName === 'PB7' || pinName === 'A4' || pinName === 'A5') {
    caps.push('I2C');
  }
  if (pinName === 'D10' || pinName === 'D11' || pinName === 'D12' || pinName === 'D13' || pinName === 'IO18' || pinName === 'IO19' || pinName === 'IO23' || pinName === 'PA5' || pinName === 'PA6' || pinName === 'PA7') {
    caps.push('SPI');
  }

  return {
    id: pinName,
    label: pinName,
    group: family.toUpperCase(),
    kind: 'gpio',
    railVolts: defaultLogicHighV,
    capabilities: caps,
    note: `${caps.join(' / ')} · ${defaultLogicHighV.toFixed(1)}V Logic`,
  };
}

export function computePinVoltage(
  powerOn: boolean,
  spec: ExternalPinSpec,
  digitalHigh: boolean,
  pwmDutyPercent: number | undefined
): number {
  if (!powerOn && spec.id !== 'PWR_SW') return 0;
  if (spec.kind === 'ground') return 0;
  if (spec.kind === 'power') return spec.railVolts;
  if (pwmDutyPercent !== undefined) {
    const clamped = Math.max(0, Math.min(100, pwmDutyPercent));
    return Number(((clamped / 100) * spec.railVolts).toFixed(2));
  }
  return digitalHigh ? spec.railVolts : 0;
}

export const EXTERNAL_WIRE_COLORS = [
  '#22c55e',
  '#38bdf8',
  '#f59e0b',
  '#f43f5e',
  '#a78bfa',
  '#2dd4bf',
] as const;
