import { BoardDefinition } from '../../board-engine/types';
import { Ice40Up5kMetadata } from './metadata';
import { Ice40Up5kPeripherals } from './peripherals';
import { Ice40Up5kPinMap } from './pinmap';
import { Ice40Up5kInteractions } from './interaction';

export const Ice40Up5kDefinition: BoardDefinition = {
  metadata: Ice40Up5kMetadata,
  boardSvg: '/boards/basys3/board.svg',
  assets: {
    boardFront: '/boards/basys3/assets/board_front.png',
    boardBack: '/boards/basys3/assets/board_back.png',
    preview: '/boards/basys3/assets/preview.png',
    overlays: {
      switches: '/boards/basys3/overlays/switches.svg',
      leds: '/boards/basys3/overlays/leds.svg',
      buttons: '/boards/basys3/overlays/buttons.svg',
      sevensegment: '/boards/basys3/overlays/sevensegment.svg',
      connectors: '/boards/basys3/overlays/connectors.svg',
      labels: '/boards/basys3/overlays/labels.svg'
    }
  },
  width: 220,
  height: 180,
  peripherals: Ice40Up5kPeripherals,
  pinmap: Ice40Up5kPinMap,
  interaction: Ice40Up5kInteractions
};
