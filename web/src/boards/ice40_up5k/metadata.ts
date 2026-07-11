import { BoardMetadata } from '../../board-engine/types';

export const Ice40Up5kMetadata: BoardMetadata = {
  id: 'ice40_up5k',
  name: 'Lattice iCE40 UltraPlus Breakout',
  vendor: 'Lattice Semiconductor',
  fpgaFamily: 'iCE40',
  fpgaPart: 'iCE40UP5K-SG48',
  clockPin: '35',
  clockFreqHz: 12000000,
  description: 'An ultra-low power FPGA board with RGB LED indicators and simple switches.',
  gpioCount: 32,
  switchCount: 4,
  ledCount: 3,
  buttonCount: 2,
  sevenSegmentCount: 0,
  pmodCount: 1
};
