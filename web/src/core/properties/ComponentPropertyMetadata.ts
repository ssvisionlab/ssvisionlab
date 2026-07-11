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
    options: ['0.125W', '0.25W', '0.5W', '1W'],
    description: 'Maximum power dissipation limit',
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
    displayName: 'LED Color',
    type: 'color',
    defaultValue: '#ef4444',
    category: 'Appearance',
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
    displayName: 'Maximum Current',
    type: 'current',
    defaultValue: '30mA',
    unit: 'A',
    category: 'Electrical',
    editable: true,
    description: 'Maximum continuous forward current',
    target: 'PROPERTY'
  },
  {
    key: 'on',
    displayName: 'On State',
    type: 'boolean',
    defaultValue: false,
    category: 'Simulation',
    editable: true,
    description: 'Current illumination state of the LED',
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

const diodeSchema: ComponentPropertySchema[] = [
  {
    key: 'orientation',
    displayName: 'Orientation',
    type: 'enum',
    defaultValue: 'normal',
    category: 'Electrical',
    editable: true,
    options: ['normal', 'reversed'],
    description: 'Orientation of the cathode band',
    target: 'PROPERTY'
  },
  {
    key: 'forwardVoltageDrop',
    displayName: 'Forward Voltage Drop',
    type: 'voltage',
    defaultValue: '0.7V',
    unit: 'V',
    category: 'Electrical',
    editable: true,
    description: 'Voltage drop when conducting forward bias',
    target: 'PROPERTY'
  },
  {
    key: 'cathodeHighlight',
    displayName: 'Cathode Highlight',
    type: 'boolean',
    defaultValue: false,
    category: 'Appearance',
    editable: true,
    description: 'Highlight the cathode band',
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
    key: 'powerDissipation',
    displayName: 'Power Dissipation',
    type: 'enum',
    defaultValue: '0.5W',
    category: 'Electrical',
    editable: true,
    options: ['0.25W', '0.5W', '1W'],
    description: 'Maximum rated power dissipation',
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
  },
  {
    key: 'blown',
    displayName: 'Blown State',
    type: 'boolean',
    defaultValue: false,
    category: 'Simulation',
    editable: true,
    description: 'Whether the fuse element is ruptured',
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

const schemaRegistry: Record<string, ComponentPropertySchema[]> = {
  resistor: resistorSchema,
  led: ledSchema,
  battery: batterySchema,
  ground: groundSchema,
  switch: switchSchema,
  switch_spst: switchSchema,
  capacitor: capacitorSchema,
  diode: diodeSchema,
  zener_diode: zenerSchema,
  zener: zenerSchema,
  fuse: fuseSchema,
  potentiometer: potentiometerSchema
};

export function getComponentPropertySchemas(definitionId: string): ComponentPropertySchema[] {
  const normalized = definitionId.toLowerCase().trim();
  return schemaRegistry[normalized] || [];
}
