import { Peripheral } from '../../board-engine/types';

export const Ice40Up5kPeripherals: Peripheral[] = [
  // Switches (SW0 - SW3)
  {
    id: "sw0",
    type: 'Switch',
    label: "SW0",
    location: { x: 30, y: 140, width: 8, height: 16 },
    pins: ["4"],
    activePolarity: 'high',
    keyboardShortcut: '0'
  },
  {
    id: "sw1",
    type: 'Switch',
    label: "SW1",
    location: { x: 50, y: 140, width: 8, height: 16 },
    pins: ["5"],
    activePolarity: 'high',
    keyboardShortcut: '1'
  },
  {
    id: "sw2",
    type: 'Switch',
    label: "SW2",
    location: { x: 70, y: 140, width: 8, height: 16 },
    pins: ["6"],
    activePolarity: 'high',
    keyboardShortcut: '2'
  },
  {
    id: "sw3",
    type: 'Switch',
    label: "SW3",
    location: { x: 90, y: 140, width: 8, height: 16 },
    pins: ["7"],
    activePolarity: 'high',
    keyboardShortcut: '3'
  },

  // RGB LED pins or separate Blue/Red/Green LEDs
  {
    id: "led0",
    type: 'LED',
    label: "RGB_B",
    location: { x: 130, y: 140, width: 6, height: 6 },
    pins: ["39"],
    activePolarity: 'low',
    color: 'blue'
  },
  {
    id: "led1",
    type: 'LED',
    label: "RGB_G",
    location: { x: 145, y: 140, width: 6, height: 6 },
    pins: ["40"],
    activePolarity: 'low',
    color: 'green'
  },
  {
    id: "led2",
    type: 'LED',
    label: "RGB_R",
    location: { x: 160, y: 140, width: 6, height: 6 },
    pins: ["41"],
    activePolarity: 'low',
    color: 'red'
  }
];
