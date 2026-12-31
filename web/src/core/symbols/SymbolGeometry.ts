export enum SymbolFamily {
  FAMILY_A_TWO_TERMINAL = 'Family A: Two Terminal',
  FAMILY_B_THREE_TERMINAL = 'Family B: Three Terminal',
  FAMILY_C_TRIANGLE = 'Family C: Triangle',
  FAMILY_D_SMALL_RECTANGLE = 'Family D: Small Rectangle',
  FAMILY_E_MEDIUM_RECTANGLE = 'Family E: Medium Rectangle',
  FAMILY_F_TALL_IC = 'Family F: Tall IC',
  FAMILY_G_LARGE_IC = 'Family G: Large IC',
  FAMILY_H_SOURCES = 'Family H: Sources',
  FAMILY_I_VIRTUAL_INSTRUMENTS = 'Family I: Virtual Instruments'
}

export interface FamilyGeometry {
  readonly family: SymbolFamily;
  readonly defaultWidth: number;
  readonly defaultHeight: number;
  readonly aspect: number;
  readonly description: string;
}

export const FamilyGeometries: Record<SymbolFamily, FamilyGeometry> = {
  [SymbolFamily.FAMILY_A_TWO_TERMINAL]: {
    family: SymbolFamily.FAMILY_A_TWO_TERMINAL,
    defaultWidth: 50,
    defaultHeight: 30,
    aspect: 1.67,
    description: 'Resistors, capacitors, inductors, diodes, batteries, grounds'
  },
  [SymbolFamily.FAMILY_B_THREE_TERMINAL]: {
    family: SymbolFamily.FAMILY_B_THREE_TERMINAL,
    defaultWidth: 40,
    defaultHeight: 40,
    aspect: 1.0,
    description: 'Transistors (BJT, MOSFET, JFET), potentiometers'
  },
  [SymbolFamily.FAMILY_C_TRIANGLE]: {
    family: SymbolFamily.FAMILY_C_TRIANGLE,
    defaultWidth: 50,
    defaultHeight: 40,
    aspect: 1.25,
    description: 'Operational amplifiers, comparators'
  },
  [SymbolFamily.FAMILY_D_SMALL_RECTANGLE]: {
    family: SymbolFamily.FAMILY_D_SMALL_RECTANGLE,
    defaultWidth: 60,
    defaultHeight: 40,
    aspect: 1.5,
    description: 'Logic gates, simple flip-flops, adders'
  },
  [SymbolFamily.FAMILY_E_MEDIUM_RECTANGLE]: {
    family: SymbolFamily.FAMILY_E_MEDIUM_RECTANGLE,
    defaultWidth: 80,
    defaultHeight: 60,
    aspect: 1.33,
    description: 'MUX, DEMUX, encoders, decoders, registers'
  },
  [SymbolFamily.FAMILY_F_TALL_IC]: {
    family: SymbolFamily.FAMILY_F_TALL_IC,
    defaultWidth: 80,
    defaultHeight: 120,
    aspect: 0.67,
    description: 'Memory ICs (RAM, ROM, EEPROM, Flash), data converters (ADC, DAC)'
  },
  [SymbolFamily.FAMILY_G_LARGE_IC]: {
    family: SymbolFamily.FAMILY_G_LARGE_IC,
    defaultWidth: 120,
    defaultHeight: 120,
    aspect: 1.0,
    description: 'Microcontrollers (MCU), FPGAs, processors'
  },
  [SymbolFamily.FAMILY_H_SOURCES]: {
    family: SymbolFamily.FAMILY_H_SOURCES,
    defaultWidth: 40,
    defaultHeight: 40,
    aspect: 1.0,
    description: 'Voltage sources, current sources, clocks, signal generators'
  },
  [SymbolFamily.FAMILY_I_VIRTUAL_INSTRUMENTS]: {
    family: SymbolFamily.FAMILY_I_VIRTUAL_INSTRUMENTS,
    defaultWidth: 100,
    defaultHeight: 80,
    aspect: 1.25,
    description: 'Oscilloscopes, multimeters, frequency counters'
  }
};

/**
 * Classifies a component ID or type into its golden symbol family.
 */
export function classifyComponentToFamily(componentType: string): SymbolFamily {
  const t = componentType.toLowerCase();
  
  // Sources
  if (t.includes('source') || t.includes('vsource') || t.includes('isource') || t.includes('clock') || t.includes('generator')) {
    return SymbolFamily.FAMILY_H_SOURCES;
  }
  
  // Virtual Instruments
  if (
    t.includes('oscilloscope') ||
    t.includes('multimeter') ||
    t.includes('scope') ||
    t.includes('analyzer') ||
    t.includes('frequency_counter') ||
    t.includes('freq_counter')
  ) {
    return SymbolFamily.FAMILY_I_VIRTUAL_INSTRUMENTS;
  }
  
  // OpAmps / Triangle
  if (t.includes('opamp') || t.includes('comparator') || t.includes('amplifier')) {
    return SymbolFamily.FAMILY_C_TRIANGLE;
  }
  
  // Three Terminal
  if (t.includes('bjt') || t.includes('mosfet') || t.includes('jfet') || t.includes('potentiometer') || t.includes('transistor')) {
    return SymbolFamily.FAMILY_B_THREE_TERMINAL;
  }

  // Large ICs
  if (t.includes('mcu') || t.includes('fpga') || t.includes('processor') || t.includes('microcontroller') || t.includes('stm32')) {
    return SymbolFamily.FAMILY_G_LARGE_IC;
  }

  // Tall ICs
  if (t.includes('ram') || t.includes('rom') || t.includes('adc') || t.includes('dac') || t.includes('eeprom') || t.includes('flash') || t.includes('memory')) {
    return SymbolFamily.FAMILY_F_TALL_IC;
  }

  // Medium Rectangles
  if (
    t.includes('mux') ||
    t.includes('demux') ||
    t.includes('encoder') ||
    t.includes('decoder') ||
    t.includes('register') ||
    t.includes('shift') ||
    t.includes('counter')
  ) {
    return SymbolFamily.FAMILY_E_MEDIUM_RECTANGLE;
  }

  // Small Rectangles
  if (t.includes('gate') || t.includes('and') || t.includes('or') || t.includes('not') || t.includes('nand') || t.includes('nor') || t.includes('xor') || t.includes('xnor') || t.includes('flip') || t.includes('flop') || t.includes('latch') || t.includes('adder')) {
    return SymbolFamily.FAMILY_D_SMALL_RECTANGLE;
  }

  // Two Terminal default
  return SymbolFamily.FAMILY_A_TWO_TERMINAL;
}
