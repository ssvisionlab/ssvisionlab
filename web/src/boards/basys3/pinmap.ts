import { PinMapping } from '../../board-engine/types';

export const Basys3PinMap: PinMapping[] = [
  // 16 Switches
  { logicalSignal: 'sw[0]', physicalPin: 'V17', componentId: 'sw0' },
  { logicalSignal: 'sw[1]', physicalPin: 'V16', componentId: 'sw1' },
  { logicalSignal: 'sw[2]', physicalPin: 'W16', componentId: 'sw2' },
  { logicalSignal: 'sw[3]', physicalPin: 'W17', componentId: 'sw3' },
  { logicalSignal: 'sw[4]', physicalPin: 'W15', componentId: 'sw4' },
  { logicalSignal: 'sw[5]', physicalPin: 'V15', componentId: 'sw5' },
  { logicalSignal: 'sw[6]', physicalPin: 'W14', componentId: 'sw6' },
  { logicalSignal: 'sw[7]', physicalPin: 'W13', componentId: 'sw7' },
  { logicalSignal: 'sw[8]', physicalPin: 'V2', componentId: 'sw8' },
  { logicalSignal: 'sw[9]', physicalPin: 'T3', componentId: 'sw9' },
  { logicalSignal: 'sw[10]', physicalPin: 'T2', componentId: 'sw10' },
  { logicalSignal: 'sw[11]', physicalPin: 'R3', componentId: 'sw11' },
  { logicalSignal: 'sw[12]', physicalPin: 'W2', componentId: 'sw12' },
  { logicalSignal: 'sw[13]', physicalPin: 'U1', componentId: 'sw13' },
  { logicalSignal: 'sw[14]', physicalPin: 'T1', componentId: 'sw14' },
  { logicalSignal: 'sw[15]', physicalPin: 'R2', componentId: 'sw15' },

  // 16 LEDs
  { logicalSignal: 'led[0]', physicalPin: 'U16', componentId: 'led0' },
  { logicalSignal: 'led[1]', physicalPin: 'E19', componentId: 'led1' },
  { logicalSignal: 'led[2]', physicalPin: 'U19', componentId: 'led2' },
  { logicalSignal: 'led[3]', physicalPin: 'V19', componentId: 'led3' },
  { logicalSignal: 'led[4]', physicalPin: 'W18', componentId: 'led4' },
  { logicalSignal: 'led[5]', physicalPin: 'U15', componentId: 'led5' },
  { logicalSignal: 'led[6]', physicalPin: 'U14', componentId: 'led6' },
  { logicalSignal: 'led[7]', physicalPin: 'V14', componentId: 'led7' },
  { logicalSignal: 'led[8]', physicalPin: 'V13', componentId: 'led8' },
  { logicalSignal: 'led[9]', physicalPin: 'V3', componentId: 'led9' },
  { logicalSignal: 'led[10]', physicalPin: 'W3', componentId: 'led10' },
  { logicalSignal: 'led[11]', physicalPin: 'U3', componentId: 'led11' },
  { logicalSignal: 'led[12]', physicalPin: 'P3', componentId: 'led12' },
  { logicalSignal: 'led[13]', physicalPin: 'N3', componentId: 'led13' },
  { logicalSignal: 'led[14]', physicalPin: 'P1', componentId: 'led14' },
  { logicalSignal: 'led[15]', physicalPin: 'L1', componentId: 'led15' },

  // 5 Push Buttons
  { logicalSignal: 'btnu', physicalPin: 'T18', componentId: 'btn_u' },
  { logicalSignal: 'btnl', physicalPin: 'W19', componentId: 'btn_l' },
  { logicalSignal: 'btnc', physicalPin: 'U18', componentId: 'btn_c' },
  { logicalSignal: 'btnr', physicalPin: 'T17', componentId: 'btn_r' },
  { logicalSignal: 'btnd', physicalPin: 'U17', componentId: 'btn_d' },

  // 4 SevenSegment anodes
  { logicalSignal: 'an[3]', physicalPin: 'W4', componentId: 'seg_digit3' },
  { logicalSignal: 'an[2]', physicalPin: 'V4', componentId: 'seg_digit2' },
  { logicalSignal: 'an[1]', physicalPin: 'U4', componentId: 'seg_digit1' },
  { logicalSignal: 'an[0]', physicalPin: 'U2', componentId: 'seg_digit0' }
];
