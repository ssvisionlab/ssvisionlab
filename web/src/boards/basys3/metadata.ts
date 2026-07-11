import { BoardMetadata } from '../../board-engine/types';

export const Basys3Metadata: BoardMetadata = {
  id: 'basys3',
  name: 'Xilinx Basys 3 Development Board',
  vendor: 'Digilent',
  fpgaFamily: 'Artix-7',
  fpgaPart: 'xc7a35tcpg236-1',
  clockPin: 'W5',
  clockFreqHz: 100000000,
  description: 'The standard Digilent Basys 3 board with 16 switches, 16 LEDs, 5 buttons, and a 4-digit seven-segment display multiplexed.',
  gpioCount: 40,
  switchCount: 16,
  ledCount: 16,
  buttonCount: 5,
  sevenSegmentCount: 4,
  pmodCount: 4
};
