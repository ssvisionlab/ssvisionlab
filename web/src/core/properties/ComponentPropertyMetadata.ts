export interface ComponentPropertySchema {
  key: string;
  displayName: string;
  type: 'text' | 'number' | 'boolean' | 'enum' | 'color' | 'angle' | 'length' | 'voltage' | 'resistance' | 'capacitance' | 'frequency' | 'current';
  defaultValue: any;
  unit?: string;
  category: 'General' | 'Electrical' | 'Appearance' | 'Simulation' | 'Metadata';
  editable: boolean;
  options?: string[] | { label: string; value: any }[];
  minimum?: number;
  maximum?: number;
  step?: number;
  description?: string;
  target: 'PROPERTY' | 'METADATA';
}

const resistorSchema: ComponentPropertySchema[] = [
  {
    key: 'resistance',
    displayName: 'Resistance',
    type: 'resistance',
    defaultValue: '10k',
    unit: 'Ω',
    category: 'Electrical',
    editable: true,
    description: 'Electrical resistance value',
    target: 'PROPERTY'
  },
  {
    key: 'tolerance',
    displayName: 'Tolerance',
    type: 'enum',
    defaultValue: '5%',
    category: 'Electrical',
    editable: true,
    options: ['1%', '2%', '5%', '10%'],
    description: 'Manufacturing tolerance percentage',
    target: 'PROPERTY'
  },
  {
    key: 'powerRating',
    displayName: 'Power Rating',
    type: 'enum',
    defaultValue: '0.25W',
    category: 'Electrical',
    editable: true,
    options: ['0.125W', '0.25W', '0.5W', '1W', '2W', '5W'],
    description: 'Maximum power dissipation limit',
    target: 'PROPERTY'
  },
  {
    key: 'maxVoltage',
    displayName: 'Max Voltage',
    type: 'voltage',
    defaultValue: '250V',
    unit: 'V',
    category: 'Electrical',
    editable: true,
    description: 'Maximum working voltage before breakdown',
    target: 'PROPERTY'
  },
  {
    key: 'opacity',
    displayName: 'Opacity',
    type: 'number',
    defaultValue: 1,
    minimum: 0,
    maximum: 1,
    step: 0.05,
    category: 'Appearance',
    editable: true,
    description: 'Visual opacity slider',
    target: 'PROPERTY'
  },
  {
    key: 'color',
    displayName: 'Body Color',
    type: 'color',
    defaultValue: '#F3E8D5',
    category: 'Appearance',
    editable: true,
    description: 'Resistor chassis color theme',
    target: 'PROPERTY'
  }
];

const ledSchema: ComponentPropertySchema[] = [
  {
    key: 'ledColor',
    displayName: 'Color',
    type: 'color',
    defaultValue: '#ef4444',
    category: 'Electrical',
    editable: true,
    description: 'Light emitting diode output color',
    target: 'PROPERTY'
  },
  {
    key: 'forwardVoltage',
    displayName: 'Forward Voltage',
    type: 'voltage',
    defaultValue: '2.0V',
    unit: 'V',
    category: 'Electrical',
    editable: true,
    description: 'Voltage drop across LED when forward biased',
    target: 'PROPERTY'
  },
  {
    key: 'maxCurrent',
    displayName: 'Max Current',
    type: 'current',
    defaultValue: '30mA',
    unit: 'A',
    category: 'Electrical',
    editable: true,
    description: 'Maximum continuous forward current before burnout',
    target: 'PROPERTY'
  },
  {
    key: 'maxReverseVoltage',
    displayName: 'Max Reverse V',
    type: 'voltage',
    defaultValue: '5V',
    unit: 'V',
    category: 'Electrical',
    editable: true,
    description: 'Reverse breakdown limit before LED damage',
    target: 'PROPERTY'
  }
];

const batterySchema: ComponentPropertySchema[] = [
  {
    key: 'voltage',
    displayName: 'Voltage',
    type: 'voltage',
    defaultValue: '9V',
    unit: 'V',
    category: 'Electrical',
    editable: true,
    description: 'Battery nominal output voltage',
    target: 'PROPERTY'
  },
  {
    key: 'internalResistance',
    displayName: 'Internal Resistance',
    type: 'resistance',
    defaultValue: '1.2',
    unit: 'Ω',
    category: 'Electrical',
    editable: true,
    description: 'Equivalent series internal resistance',
    target: 'PROPERTY'
  },
  {
    key: 'maxSafeCurrent',
    displayName: 'Max Safe Current',
    type: 'current',
    defaultValue: '2A',
    unit: 'A',
    category: 'Electrical',
    editable: true,
    description: 'Maximum safe discharge current before short-circuit spark',
    target: 'PROPERTY'
  },
  {
    key: 'chemistry',
    displayName: 'Chemistry',
    type: 'enum',
    defaultValue: 'Alkaline',
    category: 'Electrical',
    editable: true,
    options: ['Alkaline', 'Lithium-Ion', 'NiMH', 'Lead-Acid'],
    description: 'Battery cell chemistry composition',
    target: 'PROPERTY'
  },
  {
    key: 'opacity',
    displayName: 'Opacity',
    type: 'number',
    defaultValue: 1,
    minimum: 0,
    maximum: 1,
    step: 0.05,
    category: 'Appearance',
    editable: true,
    description: 'Visual opacity slider',
    target: 'PROPERTY'
  }
];

const groundSchema: ComponentPropertySchema[] = [
  {
    key: 'groundType',
    displayName: 'Ground Type',
    type: 'enum',
    defaultValue: 'standard',
    category: 'Electrical',
    editable: true,
    options: ['standard', 'chassis', 'digital'],
    description: 'Type of ground reference symbol',
    target: 'PROPERTY'
  },
  {
    key: 'opacity',
    displayName: 'Opacity',
    type: 'number',
    defaultValue: 1,
    minimum: 0,
    maximum: 1,
    step: 0.05,
    category: 'Appearance',
    editable: true,
    description: 'Visual opacity slider',
    target: 'PROPERTY'
  }
];

const switchSchema: ComponentPropertySchema[] = [
  {
    key: 'state',
    displayName: 'Switch State',
    type: 'enum',
    defaultValue: 'open',
    category: 'Electrical',
    editable: true,
    options: ['open', 'closed'],
    description: 'Physical position state of the switch contacts',
    target: 'PROPERTY'
  },
  {
    key: 'maxCurrent',
    displayName: 'Contact Current Max',
    type: 'current',
    defaultValue: '5A',
    unit: 'A',
    category: 'Electrical',
    editable: true,
    description: 'Maximum rated contact current',
    target: 'PROPERTY'
  },
  {
    key: 'opacity',
    displayName: 'Opacity',
    type: 'number',
    defaultValue: 1,
    minimum: 0,
    maximum: 1,
    step: 0.05,
    category: 'Appearance',
    editable: true,
    description: 'Visual opacity slider',
    target: 'PROPERTY'
  }
];

const capacitorSchema: ComponentPropertySchema[] = [
  {
    key: 'capacitance',
    displayName: 'Capacitance',
    type: 'capacitance',
    defaultValue: '100nF',
    unit: 'F',
    category: 'Electrical',
    editable: true,
    description: 'Electrical capacitance value',
    target: 'PROPERTY'
  },
  {
    key: 'voltageRating',
    displayName: 'Voltage Rating',
    type: 'voltage',
    defaultValue: '50V',
    unit: 'V',
    category: 'Electrical',
    editable: true,
    description: 'Maximum voltage limit rating',
    target: 'PROPERTY'
  },
  {
    key: 'esr',
    displayName: 'ESR',
    type: 'resistance',
    defaultValue: '0.2',
    unit: 'Ω',
    category: 'Electrical',
    editable: true,
    description: 'Equivalent series resistance',
    target: 'PROPERTY'
  }
];

const diodeSchema: ComponentPropertySchema[] = [
  {
    key: 'forwardVoltageDrop',
    displayName: 'Forward V',
    type: 'voltage',
    defaultValue: '0.7V',
    unit: 'V',
    category: 'Electrical',
    editable: true,
    description: 'Voltage drop when conducting forward bias',
    target: 'PROPERTY'
  },
  {
    key: 'maxCurrent',
    displayName: 'Max Current',
    type: 'current',
    defaultValue: '1A',
    unit: 'A',
    category: 'Electrical',
    editable: true,
    description: 'Maximum continuous forward current',
    target: 'PROPERTY'
  },
  {
    key: 'maxReverseVoltage',
    displayName: 'Max Reverse V',
    type: 'voltage',
    defaultValue: '50V',
    unit: 'V',
    category: 'Electrical',
    editable: true,
    description: 'Peak inverse voltage rating',
    target: 'PROPERTY'
  }
];

const zenerSchema: ComponentPropertySchema[] = [
  {
    key: 'zenerVoltage',
    displayName: 'Zener Voltage',
    type: 'voltage',
    defaultValue: '5.1V',
    unit: 'V',
    category: 'Electrical',
    editable: true,
    description: 'Reverse breakdown zener voltage',
    target: 'PROPERTY'
  },
  {
    key: 'forwardVoltage',
    displayName: 'Forward V',
    type: 'voltage',
    defaultValue: '0.7V',
    unit: 'V',
    category: 'Electrical',
    editable: true,
    description: 'Forward conduction voltage drop',
    target: 'PROPERTY'
  },
  {
    key: 'powerDissipation',
    displayName: 'Power Rating',
    type: 'enum',
    defaultValue: '0.5W',
    category: 'Electrical',
    editable: true,
    options: ['0.25W', '0.5W', '1W', '2W'],
    description: 'Maximum rated power dissipation',
    target: 'PROPERTY'
  },
  {
    key: 'maxCurrent',
    displayName: 'Max Current',
    type: 'current',
    defaultValue: '0.1A',
    unit: 'A',
    category: 'Electrical',
    editable: true,
    description: 'Maximum safe zener current',
    target: 'PROPERTY'
  }
];

const fuseSchema: ComponentPropertySchema[] = [
  {
    key: 'currentRating',
    displayName: 'Current Rating',
    type: 'current',
    defaultValue: '1A',
    unit: 'A',
    category: 'Electrical',
    editable: true,
    description: 'Nominal trip current rating',
    target: 'PROPERTY'
  }
];

const potentiometerSchema: ComponentPropertySchema[] = [
  {
    key: 'resistance',
    displayName: 'Total Resistance',
    type: 'resistance',
    defaultValue: '10k',
    unit: 'Ω',
    category: 'Electrical',
    editable: true,
    description: 'Total end-to-end electrical resistance',
    target: 'PROPERTY'
  },
  {
    key: 'wiperPosition',
    displayName: 'Wiper Position',
    type: 'number',
    defaultValue: 0.5,
    minimum: 0,
    maximum: 1,
    step: 0.05,
    category: 'Electrical',
    editable: true,
    description: 'Wiper position ratio along resistive element',
    target: 'PROPERTY'
  },
  {
    key: 'powerRating',
    displayName: 'Power Rating',
    type: 'enum',
    defaultValue: '0.25W',
    category: 'Electrical',
    editable: true,
    options: ['0.125W', '0.25W', '0.5W', '1W'],
    description: 'Maximum resistive track power rating',
    target: 'PROPERTY'
  },
  {
    key: 'taper',
    displayName: 'Taper Curve',
    type: 'enum',
    defaultValue: 'linear',
    category: 'Electrical',
    editable: true,
    options: ['linear', 'logarithmic'],
    description: 'Resistance distribution taper curve',
    target: 'PROPERTY'
  },
  {
    key: 'opacity',
    displayName: 'Opacity',
    type: 'number',
    defaultValue: 1,
    minimum: 0,
    maximum: 1,
    step: 0.05,
    category: 'Appearance',
    editable: true,
    description: 'Visual opacity slider',
    target: 'PROPERTY'
  }
];

const inductorSchema: ComponentPropertySchema[] = [
  { key: 'inductance', displayName: 'Inductance', type: 'text', defaultValue: '1mH', unit: 'H', category: 'Electrical', editable: true, description: 'Inductance value (e.g. 100uH, 1mH)', target: 'PROPERTY' },
  { key: 'dcResistance', displayName: 'DC Resistance', type: 'resistance', defaultValue: '0.5', unit: 'Ω', category: 'Electrical', editable: true, description: 'Winding DC resistance', target: 'PROPERTY' },
  { key: 'maxCurrent', displayName: 'Max Current', type: 'current', defaultValue: '1A', unit: 'A', category: 'Electrical', editable: true, description: 'Maximum safe winding current', target: 'PROPERTY' },
];

const dcVoltageSchema: ComponentPropertySchema[] = [
  { key: 'voltage', displayName: 'Voltage', type: 'voltage', defaultValue: '5V', unit: 'V', category: 'Electrical', editable: true, description: 'Output DC voltage', target: 'PROPERTY' },
  { key: 'internalResistance', displayName: 'Internal R', type: 'resistance', defaultValue: '0.1', unit: 'Ω', category: 'Electrical', editable: true, description: 'Thevenin source internal resistance', target: 'PROPERTY' },
  { key: 'maxSafeCurrent', displayName: 'Max Current', type: 'current', defaultValue: '3A', unit: 'A', category: 'Electrical', editable: true, description: 'Short-circuit current limit', target: 'PROPERTY' },
];

const acVoltageSchema: ComponentPropertySchema[] = [
  { key: 'amplitude', displayName: 'Amplitude', type: 'voltage', defaultValue: '5V', unit: 'V', category: 'Electrical', editable: true, description: 'Peak AC amplitude voltage', target: 'PROPERTY' },
  { key: 'frequency', displayName: 'Frequency', type: 'frequency', defaultValue: '60', unit: 'Hz', category: 'Electrical', editable: true, description: 'Signal frequency in Hz', target: 'PROPERTY' },
  { key: 'maxSafeCurrent', displayName: 'Max Current', type: 'current', defaultValue: '2A', unit: 'A', category: 'Electrical', editable: true, description: 'Max safe output current', target: 'PROPERTY' },
];

const bjtSchema: ComponentPropertySchema[] = [
  { key: 'beta', displayName: 'Gain (β / hFE)', type: 'number', defaultValue: 100, minimum: 10, maximum: 800, step: 10, category: 'Electrical', editable: true, description: 'DC current gain hFE', target: 'PROPERTY' },
  { key: 'vceMax', displayName: 'Vce Max', type: 'voltage', defaultValue: '40V', unit: 'V', category: 'Electrical', editable: true, description: 'Collector-emitter breakdown voltage', target: 'PROPERTY' },
  { key: 'icMax', displayName: 'Ic Max', type: 'current', defaultValue: '0.5A', unit: 'A', category: 'Electrical', editable: true, description: 'Max safe collector current', target: 'PROPERTY' },
];

const mosfetSchema: ComponentPropertySchema[] = [
  { key: 'threshold', displayName: 'Vgs(th)', type: 'voltage', defaultValue: '2.0V', unit: 'V', category: 'Electrical', editable: true, description: 'Gate threshold voltage', target: 'PROPERTY' },
  { key: 'rdsOn', displayName: 'Rds(on)', type: 'resistance', defaultValue: '0.25', unit: 'Ω', category: 'Electrical', editable: true, description: 'Drain-source on resistance', target: 'PROPERTY' },
  { key: 'vdsMax', displayName: 'Vds Max', type: 'voltage', defaultValue: '50V', unit: 'V', category: 'Electrical', editable: true, description: 'Max drain-source voltage', target: 'PROPERTY' },
  { key: 'vgsMax', displayName: 'Vgs Max', type: 'voltage', defaultValue: '20V', unit: 'V', category: 'Electrical', editable: true, description: 'Max gate-source oxide voltage', target: 'PROPERTY' },
  { key: 'idMax', displayName: 'Id Max', type: 'current', defaultValue: '2A', unit: 'A', category: 'Electrical', editable: true, description: 'Max continuous drain current', target: 'PROPERTY' },
];

const relaySchema: ComponentPropertySchema[] = [
  { key: 'coilVoltage', displayName: 'Coil Voltage', type: 'voltage', defaultValue: '5V', unit: 'V', category: 'Electrical', editable: true, description: 'Nominal relay coil voltage', target: 'PROPERTY' },
  { key: 'coilResistance', displayName: 'Coil R', type: 'resistance', defaultValue: '70', unit: 'Ω', category: 'Electrical', editable: true, description: 'Coil winding resistance', target: 'PROPERTY' },
  { key: 'maxCurrent', displayName: 'Contact Max I', type: 'current', defaultValue: '5A', unit: 'A', category: 'Electrical', editable: true, description: 'Max contact switching current', target: 'PROPERTY' },
];

const currentSourceSchema: ComponentPropertySchema[] = [
  { key: 'current', displayName: 'Current', type: 'current', defaultValue: '10mA', unit: 'A', category: 'Electrical', editable: true, description: 'Output source current', target: 'PROPERTY' },
  { key: 'maxVoltage', displayName: 'Max Voltage', type: 'voltage', defaultValue: '35V', unit: 'V', category: 'Electrical', editable: true, description: 'Compliance voltage limit', target: 'PROPERTY' },
];

const controlledSourceSchema: ComponentPropertySchema[] = [
  { key: 'gain', displayName: 'Gain', type: 'number', defaultValue: 1, category: 'Electrical', editable: true, description: 'Dependent source gain factor', target: 'PROPERTY' },
];

const transformerSchema: ComponentPropertySchema[] = [
  { key: 'turnsRatio', displayName: 'Turns Ratio', type: 'text', defaultValue: '10:1', category: 'Electrical', editable: true, description: 'Primary to secondary winding turns ratio', target: 'PROPERTY' },
  { key: 'coupling', displayName: 'Coupling (k)', type: 'number', defaultValue: 0.99, minimum: 0.1, maximum: 1, step: 0.01, category: 'Electrical', editable: true, description: 'Magnetic coupling coefficient', target: 'PROPERTY' },
];

const crystalSchema: ComponentPropertySchema[] = [
  { key: 'frequency', displayName: 'Frequency', type: 'frequency', defaultValue: '16MHz', unit: 'Hz', category: 'Electrical', editable: true, description: 'Resonant oscillation frequency', target: 'PROPERTY' },
];

const thyristorSchema: ComponentPropertySchema[] = [
  { key: 'forwardVoltage', displayName: 'Forward V', type: 'voltage', defaultValue: '1.2V', unit: 'V', category: 'Electrical', editable: true, description: 'On-state forward voltage drop', target: 'PROPERTY' },
  { key: 'holdingCurrent', displayName: 'Holding I', type: 'current', defaultValue: '10mA', unit: 'A', category: 'Electrical', editable: true, description: 'Minimum holding current', target: 'PROPERTY' },
  { key: 'maxCurrent', displayName: 'Max Current', type: 'current', defaultValue: '5A', unit: 'A', category: 'Electrical', editable: true, description: 'Maximum continuous current', target: 'PROPERTY' },
];

const optoSchema: ComponentPropertySchema[] = [
  { key: 'forwardVoltage', displayName: 'LED Forward V', type: 'voltage', defaultValue: '1.2V', unit: 'V', category: 'Electrical', editable: true, description: 'Emitter forward voltage drop', target: 'PROPERTY' },
  { key: 'ctr', displayName: 'CTR (%)', type: 'number', defaultValue: 100, minimum: 10, maximum: 500, step: 10, category: 'Electrical', editable: true, description: 'Current transfer ratio percentage', target: 'PROPERTY' },
  { key: 'maxCurrent', displayName: 'Max Current', type: 'current', defaultValue: '50mA', unit: 'A', category: 'Electrical', editable: true, description: 'Maximum emitter/collector current', target: 'PROPERTY' },
];

const meterSchema: ComponentPropertySchema[] = [
  { key: 'internalResistance', displayName: 'Internal R', type: 'resistance', defaultValue: '10M', unit: 'Ω', category: 'Electrical', editable: true, description: 'Meter input/shunt resistance', target: 'PROPERTY' },
];

const logicGateSchema: ComponentPropertySchema[] = [
  { key: 'icPartNumber', displayName: 'IC Part Number', type: 'text', defaultValue: '', category: 'Metadata', editable: true, description: 'Standard 74xx/CMOS IC part number (e.g. 7400, 7401, 7408)', target: 'PROPERTY' },
  { key: 'propagationDelay', displayName: 'Prop Delay', type: 'text', defaultValue: '10ns', category: 'Simulation', editable: true, description: 'Gate switching propagation delay', target: 'PROPERTY' },
  { key: 'vcc', displayName: 'Logic VCC', type: 'voltage', defaultValue: '5V', unit: 'V', category: 'Electrical', editable: true, description: 'Logic high supply rail voltage', target: 'PROPERTY' },
];

const fpgaTargetSchema: ComponentPropertySchema[] = [
  { key: 'clockFreqMHz', displayName: 'System Clock', type: 'number', defaultValue: 100, minimum: 1, maximum: 450, step: 1, unit: 'MHz', category: 'Simulation', editable: true, description: 'Onboard oscillator frequency', target: 'PROPERTY' },
  { key: 'ioStandard', displayName: 'I/O Standard', type: 'enum', defaultValue: 'LVCMOS33', category: 'Electrical', editable: true, options: ['LVCMOS33', 'LVCMOS18', 'LVTTL'], description: 'Default FPGA bank I/O voltage standard', target: 'PROPERTY' },
];

const schemaRegistry: Record<string, ComponentPropertySchema[]> = {
  resistor: resistorSchema,
  resistor_analog: resistorSchema,
  led: ledSchema,
  led_analog: ledSchema,
  battery: batterySchema,
  dc_voltage: dcVoltageSchema,
  power_source: dcVoltageSchema,
  voltage_ref_analog: dcVoltageSchema,
  ac_voltage: acVoltageSchema,
  sine_generator: acVoltageSchema,
  square_generator: acVoltageSchema,
  triangle_generator: acVoltageSchema,
  pulse_generator: acVoltageSchema,
  function_generator_analog: acVoltageSchema,
  current_source: currentSourceSchema,
  dc_current: currentSourceSchema,
  ac_current: currentSourceSchema,
  ac_current_source: currentSourceSchema,
  vcvs: controlledSourceSchema,
  vccs: controlledSourceSchema,
  ccvs: controlledSourceSchema,
  cccs: controlledSourceSchema,
  ground: groundSchema,
  switch: switchSchema,
  switch_spst: switchSchema,
  spst_switch: switchSchema,
  push_button: switchSchema,
  capacitor: capacitorSchema,
  capacitor_electrolytic: capacitorSchema,
  capacitor_analog: capacitorSchema,
  inductor: inductorSchema,
  inductor_analog: inductorSchema,
  transformer: transformerSchema,
  center_tapped_transformer: transformerSchema,
  crystal: crystalSchema,
  oscillator: crystalSchema,
  diode: diodeSchema,
  diode_analog: diodeSchema,
  schottky_diode_analog: diodeSchema,
  tunnel_diode_analog: diodeSchema,
  zener_diode: zenerSchema,
  zener_diode_analog: zenerSchema,
  zener: zenerSchema,
  fuse: fuseSchema,
  potentiometer: potentiometerSchema,
  potentiometer_analog: potentiometerSchema,
  npn_transistor: bjtSchema,
  pnp_transistor: bjtSchema,
  darlington_npn: bjtSchema,
  bjt_npn: bjtSchema,
  bjt_pnp: bjtSchema,
  n_mosfet_enh: mosfetSchema,
  p_mosfet_enh: mosfetSchema,
  n_mosfet_dep: mosfetSchema,
  p_mosfet_dep: mosfetSchema,
  n_jfet: mosfetSchema,
  p_jfet: mosfetSchema,
  jfet: mosfetSchema,
  igbt: mosfetSchema,
  scr: thyristorSchema,
  triac: thyristorSchema,
  diac: thyristorSchema,
  photodiode: optoSchema,
  phototransistor: optoSchema,
  optocoupler: optoSchema,
  relay: relaySchema,
  spst_relay: relaySchema,
  spdt_relay: relaySchema,
  dpdt_relay: relaySchema,
  voltmeter_analog: meterSchema,
  ammeter_analog: meterSchema,
  buffer: logicGateSchema,
  not: logicGateSchema,
  and: logicGateSchema,
  nand: logicGateSchema,
  or: logicGateSchema,
  nor: logicGateSchema,
  xor: logicGateSchema,
  xnor: logicGateSchema,
  tri_state_buffer: logicGateSchema,
  basys3: fpgaTargetSchema,
  digital_clock: [
    { key: 'frequency', displayName: 'Frequency', type: 'number', category: 'Simulation', editable: true, target: 'PROPERTY', defaultValue: 1 },
    {
      key: 'frequencyUnit',
      displayName: 'Unit',
      type: 'enum',
      category: 'Simulation',
      editable: true,
      target: 'PROPERTY',
      defaultValue: 'kHz',
      options: [
        { label: 'Hz', value: 'Hz' },
        { label: 'kHz', value: 'kHz' },
        { label: 'MHz', value: 'MHz' },
      ],
    },
    { key: 'dutyCyclePct', displayName: 'Duty Cycle (%)', type: 'number', category: 'Simulation', editable: true, target: 'PROPERTY', defaultValue: 50 },
    { key: 'logicHighV', displayName: 'Logic High (V)', type: 'number', category: 'Electrical', editable: true, target: 'PROPERTY', defaultValue: 5 },
  ],
  vcc: [
    { key: 'voltage', displayName: 'Rail Voltage (V)', type: 'number', category: 'Electrical', editable: true, target: 'PROPERTY', defaultValue: 5 },
  ],
  logic_toggle: [
    {
      key: 'logicState',
      displayName: 'Logic State',
      type: 'enum',
      category: 'Simulation',
      editable: true,
      target: 'PROPERTY',
      defaultValue: 0,
      options: [
        { label: '0 (LOW)', value: 0 },
        { label: '1 (HIGH)', value: 1 },
      ],
    },
    { key: 'logicHighV', displayName: 'High Level (V)', type: 'number', category: 'Electrical', editable: true, target: 'PROPERTY', defaultValue: 5 },
  ],
  spdt_switch: [
    {
      key: 'activeThrow',
      displayName: 'Active Throw',
      type: 'enum',
      category: 'Simulation',
      editable: true,
      target: 'PROPERTY',
      defaultValue: 'A',
      options: [
        { label: 'Throw A (Top)', value: 'A' },
        { label: 'Throw B (Bottom)', value: 'B' },
      ],
    },
  ],
  cro_probe: [
    {
      key: 'channel',
      displayName: 'CRO Channel',
      type: 'enum',
      category: 'General',
      editable: true,
      target: 'PROPERTY',
      defaultValue: 'CH1',
      options: [
        { label: 'CH1 (Amber)', value: 'CH1' },
        { label: 'CH2 (Cyan)', value: 'CH2' },
        { label: 'CH3 (Emerald)', value: 'CH3' },
        { label: 'CH4 (Rose)', value: 'CH4' },
      ],
    },
  ],
  logic_analyzer_probe: [
    { key: 'channel', displayName: 'Channel Name', type: 'text', category: 'General', editable: true, target: 'PROPERTY', defaultValue: 'D0' },
  ],
  op_amp: [
    { key: 'openLoopGain', displayName: 'Open-Loop Gain (Aol)', type: 'number', category: 'Electrical', editable: true, target: 'PROPERTY', defaultValue: 200000 },
    { key: 'inputImpedance', displayName: 'Input Impedance (Rin)', type: 'text', category: 'Electrical', editable: true, target: 'PROPERTY', defaultValue: '2 MΩ' },
    { key: 'outputImpedance', displayName: 'Output Impedance (Rout)', type: 'text', category: 'Electrical', editable: true, target: 'PROPERTY', defaultValue: '75 Ω' },
    { key: 'supplyVoltage', displayName: 'Supply (±V)', type: 'number', category: 'Electrical', editable: true, target: 'PROPERTY', defaultValue: 15 },
    { key: 'showSupplyRails', displayName: 'Show V+ / V− Rails', type: 'boolean', category: 'Appearance', editable: true, target: 'PROPERTY', defaultValue: false },
  ],
  buzzer: [
    { key: 'toneHz', displayName: 'Tone Freq (Hz)', type: 'number', category: 'Simulation', editable: true, target: 'PROPERTY', defaultValue: 2400 },
    { key: 'thresholdV', displayName: 'Trigger (V)', type: 'number', category: 'Electrical', editable: true, target: 'PROPERTY', defaultValue: 2.5 },
  ],
  logic_lamp: [
    { key: 'thresholdV', displayName: 'Threshold (V)', type: 'number', category: 'Electrical', editable: true, target: 'PROPERTY', defaultValue: 2.0 },
  ],
  seven_segment: [
    {
      key: 'commonMode',
      displayName: 'Configuration',
      type: 'enum',
      category: 'Electrical',
      editable: true,
      target: 'PROPERTY',
      defaultValue: 'cathode',
      options: [
        { label: 'Common Cathode', value: 'cathode' },
        { label: 'Common Anode', value: 'anode' },
      ],
    },
  ],
  port: [
    {
      key: 'name',
      displayName: 'Port Name',
      type: 'text',
      category: 'General',
      editable: true,
      target: 'PROPERTY',
      defaultValue: 'P1',
      description: 'Unique pin label shown on the packaged IC symbol.',
    },
    {
      key: 'direction',
      displayName: 'Direction',
      type: 'enum',
      category: 'Electrical',
      editable: true,
      target: 'PROPERTY',
      defaultValue: 'BIDIR',
      options: [
        { label: 'IN', value: 'IN' },
        { label: 'OUT', value: 'OUT' },
        { label: 'BIDIR', value: 'BIDIR' },
      ],
      description: 'Signal direction for validation and pin ordering.',
    },
    {
      key: 'side',
      displayName: 'IC Side',
      type: 'enum',
      category: 'Appearance',
      editable: true,
      target: 'PROPERTY',
      defaultValue: 'left',
      options: [
        { label: 'Left', value: 'left' },
        { label: 'Right', value: 'right' },
        { label: 'Top', value: 'top' },
        { label: 'Bottom', value: 'bottom' },
      ],
      description: 'Which edge of the packaged IC body displays this pin.',
    },
  ],
};

const KNOWN_PARAM_DISPLAY_HINTS: Record<
  string,
  {
    displayName: string;
    unit?: string;
    type?: ComponentPropertySchema['type'];
    minimum?: number;
    maximum?: number;
    step?: number;
  }
> = {
  resistance: { displayName: 'Resistance', unit: 'Ω', type: 'resistance' },
  capacitance: { displayName: 'Capacitance', unit: 'F', type: 'capacitance' },
  inductance: { displayName: 'Inductance', unit: 'H', type: 'text' },
  esr: { displayName: 'ESR', unit: 'Ω', type: 'resistance' },
  dcResistance: { displayName: 'DC Resistance', unit: 'Ω', type: 'resistance' },
  internalResistance: { displayName: 'Internal R', unit: 'Ω', type: 'resistance' },
  powerRatingW: { displayName: 'Power Rating', unit: 'W', type: 'number', minimum: 0.01, step: 0.05 },
  wiper: { displayName: 'Wiper Position', type: 'number', minimum: 0, maximum: 1, step: 0.05 },
  wiperPosition: { displayName: 'Wiper Position', type: 'number', minimum: 0, maximum: 1, step: 0.05 },
  vth: { displayName: 'Vgs(th)', unit: 'V', type: 'voltage' },
  rdsOn: { displayName: 'Rds(on)', unit: 'Ω', type: 'resistance' },
  rOn: { displayName: 'R(on)', unit: 'Ω', type: 'resistance' },
  vf: { displayName: 'Forward V', unit: 'V', type: 'voltage' },
  vz: { displayName: 'Zener V', unit: 'V', type: 'voltage' },
  rating: { displayName: 'Rating', unit: 'A', type: 'current' },
  voltage: { displayName: 'Voltage', unit: 'V', type: 'voltage' },
  current: { displayName: 'Current', unit: 'A', type: 'current' },
  amplitude: { displayName: 'Amplitude', unit: 'V', type: 'voltage' },
  dc_offset: { displayName: 'DC Offset', unit: 'V', type: 'voltage' },
  freq_hz: { displayName: 'Frequency', unit: 'Hz', type: 'frequency' },
  frequency: { displayName: 'Frequency', unit: 'Hz', type: 'frequency' },
  duty_cycle: { displayName: 'Duty Cycle', unit: '%', type: 'number', minimum: 0, maximum: 100, step: 1 },
  phase_deg: { displayName: 'Phase', unit: '°', type: 'number', minimum: -360, maximum: 360, step: 5 },
  v_high: { displayName: 'Logic High', unit: 'V', type: 'voltage' },
  v_low: { displayName: 'Logic Low', unit: 'V', type: 'voltage' },
  beta: { displayName: 'Gain (β / hFE)', type: 'number', minimum: 1, step: 10 },
  hfe: { displayName: 'Gain (hFE)', type: 'number', minimum: 1, step: 10 },
  closed: { displayName: 'Closed', type: 'boolean' },
};

const VALID_SCHEMA_TYPES = new Set<ComponentPropertySchema['type']>([
  'text',
  'number',
  'boolean',
  'enum',
  'color',
  'angle',
  'length',
  'voltage',
  'resistance',
  'capacitance',
  'frequency',
  'current',
]);

function humanizeParamKey(key: string): string {
  const hint = KNOWN_PARAM_DISPLAY_HINTS[key];
  if (hint) return hint.displayName;
  return String(key || '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((w) => (w.length <= 2 ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ');
}

function normalizeSchemaType(rawType: unknown, defaultValue: unknown, key: string): ComponentPropertySchema['type'] {
  const t = String(rawType || '').trim().toLowerCase();
  if (VALID_SCHEMA_TYPES.has(t as ComponentPropertySchema['type'])) {
    return t as ComponentPropertySchema['type'];
  }
  if (t === 'select' || t === 'choice' || t === 'dropdown') return 'enum';
  if (t === 'bool' || t === 'toggle' || t === 'checkbox') return 'boolean';
  if (t === 'float' || t === 'int' || t === 'integer' || t === 'slider') return 'number';
  if (t === 'string') return 'text';
  if (typeof defaultValue === 'boolean') return 'boolean';
  const hint = KNOWN_PARAM_DISPLAY_HINTS[key];
  if (hint?.type) return hint.type;
  if (typeof defaultValue === 'number') return 'number';
  return 'text';
}

function normalizeSchemaCategory(rawCategory: unknown): ComponentPropertySchema['category'] {
  const c = String(rawCategory || '').trim().toLowerCase();
  if (c === 'general') return 'General';
  if (c === 'appearance') return 'Appearance';
  if (c === 'simulation') return 'Simulation';
  if (c === 'metadata') return 'Metadata';
  return 'Electrical';
}

/**
 * Derives Inspector property schemas directly from DB metadata (`paramSchema` first,
 * then `defaultParams`). Supports both array and object-map `paramSchema` shapes.
 */
export function derivePropertySchemasFromDefinition(definition: any): ComponentPropertySchema[] {
  const meta = definition?.metadata;
  if (!meta || typeof meta !== 'object') return [];

  const defaultParams: Record<string, any> =
    meta.defaultParams && typeof meta.defaultParams === 'object' ? meta.defaultParams : {};

  // 1. Explicit DB paramSchema (array or record map)
  const rawSchema = meta.paramSchema;
  if (rawSchema && typeof rawSchema === 'object') {
    const entries: Array<{ key: string; spec: Record<string, any> }> = Array.isArray(rawSchema)
      ? rawSchema
          .filter((item) => item && typeof item === 'object' && typeof (item.key || item.name) === 'string')
          .map((item) => ({ key: String(item.key || item.name).trim(), spec: item }))
      : Object.entries(rawSchema)
          .filter(([, spec]) => spec && typeof spec === 'object')
          .map(([key, spec]) => ({ key: key.trim(), spec: spec as Record<string, any> }));

    const derived: ComponentPropertySchema[] = [];
    for (const { key, spec } of entries) {
      if (!key) continue;
      const defaultValue =
        spec.defaultValue !== undefined
          ? spec.defaultValue
          : spec.default !== undefined
            ? spec.default
            : defaultParams[key];
      const options = Array.isArray(spec.options) ? spec.options : undefined;
      const type: ComponentPropertySchema['type'] = options
        ? 'enum'
        : normalizeSchemaType(spec.type, defaultValue, key);
      const hint = KNOWN_PARAM_DISPLAY_HINTS[key];
      const minimum =
        typeof spec.minimum === 'number'
          ? spec.minimum
          : typeof spec.min === 'number'
            ? spec.min
            : hint?.minimum;
      const maximum =
        typeof spec.maximum === 'number'
          ? spec.maximum
          : typeof spec.max === 'number'
            ? spec.max
            : hint?.maximum;
      const step = typeof spec.step === 'number' ? spec.step : hint?.step;

      derived.push({
        key,
        displayName: String(spec.displayName || spec.label || humanizeParamKey(key)),
        type,
        defaultValue: defaultValue !== undefined ? defaultValue : type === 'boolean' ? false : type === 'number' ? 0 : '',
        ...(spec.unit || hint?.unit ? { unit: String(spec.unit || hint?.unit) } : {}),
        category: normalizeSchemaCategory(spec.category),
        editable: spec.editable !== false,
        ...(options ? { options } : {}),
        ...(minimum !== undefined ? { minimum } : {}),
        ...(maximum !== undefined ? { maximum } : {}),
        ...(step !== undefined ? { step } : {}),
        ...(typeof spec.description === 'string' ? { description: spec.description } : {}),
        target: spec.target === 'METADATA' ? 'METADATA' : 'PROPERTY',
      });
    }
    if (derived.length > 0) {
      return derived;
    }
  }

  // 2. Fallback derivation strictly from DB defaultParams when paramSchema is omitted
  const paramEntries = Object.entries(defaultParams).filter(([key, value]) => {
    if (!key || key.startsWith('_')) return false;
    if (key === 'icPartNumber' || key === 'icGateUnit' || key === 'partNumber') return false;
    if (value !== null && typeof value === 'object' && !('value' in value)) return false;
    return true;
  });

  if (paramEntries.length > 0) {
    return paramEntries.map(([key, rawVal]) => {
      const value = rawVal && typeof rawVal === 'object' && 'value' in rawVal ? (rawVal as any).value : rawVal;
      const hint = KNOWN_PARAM_DISPLAY_HINTS[key];
      const type = normalizeSchemaType(undefined, value, key);
      return {
        key,
        displayName: humanizeParamKey(key),
        type,
        defaultValue: value,
        ...(hint?.unit ? { unit: hint.unit } : {}),
        category: 'Electrical',
        editable: true,
        ...(hint?.minimum !== undefined ? { minimum: hint.minimum } : {}),
        ...(hint?.maximum !== undefined ? { maximum: hint.maximum } : {}),
        ...(hint?.step !== undefined ? { step: hint.step } : {}),
        target: 'PROPERTY',
      };
    });
  }

  return [];
}

export function getComponentPropertySchemas(
  definitionId: string,
  definition?: any
): ComponentPropertySchema[] {
  const fromDb = derivePropertySchemasFromDefinition(definition);
  if (fromDb.length > 0) {
    return fromDb;
  }
  const normalized = definitionId.toLowerCase().trim();
  return schemaRegistry[normalized] || [];
}

/**
 * Property keys managed by dedicated Inspector or Physical Twin controls
 * (e.g. `Standard IC Part Number` pills) that should stay hidden from the generic `Params` editor.
 */
export const DEDICATED_UI_MANAGED_PARAM_KEYS: ReadonlySet<string> = new Set([
  'icPartNumber',
  'icGateUnit',
  'coreType',
  'turns',
  'coilLengthMm',
  'coilRadiusMm',
  'capType',
  'maxVoltage',
  'voltageRating',
  'ledColor',
  'waveform',
  'frequencyUnit',
  'amplitudeVpp',
  'dcOffsetV',
  'phaseDeg',
  'dutyCyclePct',
  'isOfficial',
]);

export function isHiddenInspectorParamKey(
  key: string,
  viewMode: 'schematic' | 'physical' = 'schematic'
): boolean {
  if (DEDICATED_UI_MANAGED_PARAM_KEYS.has(key)) return true;
  if (viewMode === 'physical' && key === 'powerRating') return true;
  return false;
}

export function filterVisibleInspectorSchemas(
  schemas: readonly ComponentPropertySchema[],
  viewMode: 'schematic' | 'physical' = 'schematic'
): ComponentPropertySchema[] {
  return schemas.filter((schema) => !isHiddenInspectorParamKey(schema.key, viewMode));
}

