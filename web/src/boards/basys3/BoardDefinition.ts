import { BoardDefinition } from '../../board-engine/types';
import { Basys3Metadata } from './metadata';
import { Basys3Peripherals } from './peripherals';
import { Basys3PinMap } from './pinmap';
import { Basys3Interactions } from './interaction';

export const Basys3Definition: BoardDefinition = {
  metadata: Basys3Metadata,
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
  peripherals: Basys3Peripherals,
  pinmap: Basys3PinMap,
  interaction: Basys3Interactions
};
