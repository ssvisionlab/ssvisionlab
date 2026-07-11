import { PinMapping } from '../../board-engine/types';

export const Ice40Up5kPinMap: PinMapping[] = [
  { logicalSignal: 'sw[0]', physicalPin: '4', componentId: 'sw0' },
  { logicalSignal: 'sw[1]', physicalPin: '5', componentId: 'sw1' },
  { logicalSignal: 'sw[2]', physicalPin: '6', componentId: 'sw2' },
  { logicalSignal: 'sw[3]', physicalPin: '7', componentId: 'sw3' },
  { logicalSignal: 'led_blue', physicalPin: '39', componentId: 'led0' },
  { logicalSignal: 'led_green', physicalPin: '40', componentId: 'led1' },
  { logicalSignal: 'led_red', physicalPin: '41', componentId: 'led2' }
];
