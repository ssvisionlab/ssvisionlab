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

const opampSchema: ComponentPropertySchema[] = [
  { key: 'v_max', displayName: 'Supply Max V', type: 'voltage', defaultValue: '15V', unit: 'V', category: 'Electrical', editable: true, description: 'Maximum supply rail voltage', target: 'PROPERTY' },
  { key: 'gain', displayName: 'Open-Loop Gain', type: 'number', defaultValue: 100000, category: 'Electrical', editable: true, description: 'Differential voltage gain', target: 'PROPERTY' },
];

const meterSchema: ComponentPropertySchema[] = [
  { key: 'range', displayName: 'Range', type: 'text', defaultValue: 'Auto', category: 'Electrical', editable: true, description: 'Measurement range', target: 'PROPERTY' },
];

const transformerSchema: ComponentPropertySchema[] = [
  { key: 'turnsRatio', displayName: 'Turns Ratio', type: 'text', defaultValue: '10:1', category: 'Electrical', editable: true, description: 'Primary to secondary winding turns ratio (Np:Ns)', target: 'PROPERTY' },
  { key: 'maxCurrent', displayName: 'Max Current', type: 'current', defaultValue: '2A', unit: 'A', category: 'Electrical', editable: true, description: 'Maximum secondary winding current rating', target: 'PROPERTY' },
  { key: 'opacity', displayName: 'Opacity', type: 'number', defaultValue: 1, minimum: 0, maximum: 1, step: 0.05, category: 'Appearance', editable: true, description: 'Visual opacity slider', target: 'PROPERTY' },
];

const crystalSchema: ComponentPropertySchema[] = [
  { key: 'frequency', displayName: 'Frequency', type: 'frequency', defaultValue: '16MHz', unit: 'Hz', category: 'Electrical', editable: true, description: 'Resonant oscillation frequency', target: 'PROPERTY' },
  { key: 'loadCapacitance', displayName: 'Load Cap', type: 'capacitance', defaultValue: '18pF', unit: 'F', category: 'Electrical', editable: true, description: 'Specified load capacitance', target: 'PROPERTY' },
  { key: 'opacity', displayName: 'Opacity', type: 'number', defaultValue: 1, minimum: 0, maximum: 1, step: 0.05, category: 'Appearance', editable: true, description: 'Visual opacity slider', target: 'PROPERTY' },
];

const controlledSourceSchema: ComponentPropertySchema[] = [
  { key: 'gain', displayName: 'Transfer Gain', type: 'number', defaultValue: 2, minimum: -1000, maximum: 1000, step: 0.5, category: 'Electrical', editable: true, description: 'Linear dependent source gain factor', target: 'PROPERTY' },
  { key: 'maxOutput', displayName: 'Compliance Limit', type: 'text', defaultValue: '15V', category: 'Electrical', editable: true, description: 'Maximum output swing before saturation', target: 'PROPERTY' },
];

const thyristorSchema: ComponentPropertySchema[] = [
  { key: 'triggerCurrent', displayName: 'Gate Trigger (Igt)', type: 'current', defaultValue: '15mA', unit: 'A', category: 'Electrical', editable: true, description: 'Minimum gate current required to latch on', target: 'PROPERTY' },
  { key: 'holdingCurrent', displayName: 'Holding Current', type: 'current', defaultValue: '10mA', unit: 'A', category: 'Electrical', editable: true, description: 'Minimum anode current to maintain conduction', target: 'PROPERTY' },
  { key: 'vBreakover', displayName: 'Blocking Voltage', type: 'voltage', defaultValue: '400V', unit: 'V', category: 'Electrical', editable: true, description: 'Peak repetitive off-state blocking voltage', target: 'PROPERTY' },
];

const optoSchema: ComponentPropertySchema[] = [
  { key: 'ctr', displayName: 'Transfer Ratio (%)', type: 'number', defaultValue: 100, minimum: 10, maximum: 600, step: 10, category: 'Electrical', editable: true, description: 'Optical current transfer ratio / sensitivity', target: 'PROPERTY' },
  { key: 'forwardVoltage', displayName: 'Emitter Vf', type: 'voltage', defaultValue: '1.2V', unit: 'V', category: 'Electrical', editable: true, description: 'IR emitter forward voltage drop', target: 'PROPERTY' },
  { key: 'maxCurrent', displayName: 'Max Current', type: 'current', defaultValue: '50mA', unit: 'A', category: 'Electrical', editable: true, description: 'Maximum continuous collector/emitter current', target: 'PROPERTY' },
];

const logicGateSchema: ComponentPropertySchema[] = [
  { key: 'logicFamily', displayName: 'Logic Family', type: 'enum', defaultValue: 'CMOS 5V', category: 'Electrical', editable: true, options: ['TTL 5V', 'CMOS 5V', 'LVCMOS 3.3V'], description: 'Switching voltage threshold standard', target: 'PROPERTY' },
  { key: 'propagationDelay', displayName: 'Prop Delay', type: 'text', defaultValue: '10ns', unit: 's', category: 'Simulation', editable: true, description: 'Gate output propagation delay', target: 'PROPERTY' },
  { key: 'opacity', displayName: 'Opacity', type: 'number', defaultValue: 1, minimum: 0, maximum: 1, step: 0.05, category: 'Appearance', editable: true, description: 'Visual opacity slider', target: 'PROPERTY' },
];

const sequentialSchema: ComponentPropertySchema[] = [
  { key: 'clockEdge', displayName: 'Clock Edge', type: 'enum', defaultValue: 'rising', category: 'Simulation', editable: true, options: ['rising', 'falling'], description: 'Active clock trigger transition edge', target: 'PROPERTY' },
  { key: 'initialState', displayName: 'Reset State', type: 'enum', defaultValue: '0', category: 'Simulation', editable: true, options: ['0', '1'], description: 'Initial output state at power-up', target: 'PROPERTY' },
  { key: 'logicFamily', displayName: 'Logic Family', type: 'enum', defaultValue: 'CMOS 5V', category: 'Electrical', editable: true, options: ['TTL 5V', 'CMOS 5V', 'LVCMOS 3.3V'], description: 'Logic supply voltage standard', target: 'PROPERTY' },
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
  opamp: opampSchema,
  op_amp: opampSchema,
  comparator: opampSchema,
  instrumentation_amp: opampSchema,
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
  sr_latch: sequentialSchema,
  d_latch: sequentialSchema,
  jk_latch: sequentialSchema,
  d_flip_flop: sequentialSchema,
  jk_flip_flop: sequentialSchema,
  t_flip_flop: sequentialSchema,
  ms_d_flip_flop: sequentialSchema,
  ms_jk_flip_flop: sequentialSchema,
  register_4bit: sequentialSchema,
  register_8bit: sequentialSchema,
  shift_register: sequentialSchema,
  universal_shift_register: sequentialSchema,
  binary_counter: sequentialSchema,
  bcd_counter: sequentialSchema,
  basys3: fpgaTargetSchema,
};

export function getComponentPropertySchemas(definitionId: string): ComponentPropertySchema[] {
  const normalized = definitionId.toLowerCase().trim();
  return schemaRegistry[normalized] || [];
}
