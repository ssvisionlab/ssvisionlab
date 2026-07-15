import { Peripheral } from '../../board-engine/types';

const SWITCH_HOTKEYS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'q', 'w', 'e', 'r', 't', 'y'];

const createSwitches = (): Peripheral[] => {
  const pins = ["V17", "V16", "W16", "W17", "W15", "V15", "W14", "W13", "V2", "T3", "T2", "R3", "W2", "U1", "T1", "R2"];
  const xs = [195.0, 182.8, 170.6, 158.4, 146.2, 134.0, 121.8, 109.6, 97.4, 85.2, 73.0, 60.8, 48.6, 36.4, 24.2, 12.0];
  
  return pins.map((pin, index) => ({
    id: `sw${index}`,
    type: 'Switch',
    label: `SW${index}`,
    location: { 
      x: xs[index], 
      y: 142, 
      width: 8, 
      height: 16,
      rotation: 0,
      hotspot: { x: 0, y: 0, width: 8, height: 16 }
    },
    pins: [pin],
    activePolarity: 'high',
    keyboardShortcut: SWITCH_HOTKEYS[index]
  }));
};

const createLEDs = (): Peripheral[] => {
  const pins = ["U16", "E19", "U19", "V19", "W18", "U15", "U14", "V14", "V13", "V3", "W3", "U3", "P3", "N3", "P1", "L1"];
  const xs = [199.0, 186.8, 174.6, 162.4, 150.2, 138.0, 125.8, 113.6, 101.4, 89.2, 77.0, 64.8, 52.6, 40.4, 28.2, 16.0];

  return pins.map((pin, index) => ({
    id: `led${index}`,
    type: 'LED',
    label: `LD${index}`,
    location: { 
      x: xs[index], 
      y: 132.0, 
      width: 5, 
      height: 5,
      radius: 2.5
    },
    pins: [pin],
    activePolarity: 'high',
    color: 'green'
  }));
};

const createButtons = (): Peripheral[] => {
  return [
    { 
      id: "btn_u", 
      type: "PushButton", 
      label: "BTNU", 
      location: { x: 180, y: 60, width: 10, height: 10, rotation: 0, hotspot: { x: 0, y: 0, width: 10, height: 10 } }, 
      pins: ["T18"], 
      activePolarity: 'high', 
      keyboardKey: 'ArrowUp' 
    },
    { 
      id: "btn_l", 
      type: "PushButton", 
      label: "BTNL", 
      location: { x: 165, y: 75, width: 10, height: 10, rotation: 0, hotspot: { x: 0, y: 0, width: 10, height: 10 } }, 
      pins: ["W19"], 
      activePolarity: 'high', 
      keyboardKey: 'ArrowLeft' 
    },
    { 
      id: "btn_c", 
      type: "PushButton", 
      label: "BTNC", 
      location: { x: 180, y: 75, width: 10, height: 10, rotation: 0, hotspot: { x: 0, y: 0, width: 10, height: 10 } }, 
      pins: ["U18"], 
      activePolarity: 'high', 
      keyboardKey: 'Enter' 
    },
    { 
      id: "btn_r", 
      type: "PushButton", 
      label: "BTNR", 
      location: { x: 195, y: 75, width: 10, height: 10, rotation: 0, hotspot: { x: 0, y: 0, width: 10, height: 10 } }, 
      pins: ["T17"], 
      activePolarity: 'high', 
      keyboardKey: 'ArrowRight' 
    },
    { 
      id: "btn_d", 
      type: "PushButton", 
      label: "BTND", 
      location: { x: 180, y: 90, width: 10, height: 10, rotation: 0, hotspot: { x: 0, y: 0, width: 10, height: 10 } }, 
      pins: ["U17"], 
      activePolarity: 'high', 
      keyboardKey: 'ArrowDown' 
    }
  ];
};

const createSevenSegments = (): Peripheral[] => {
  const pins = ["W4", "V4", "U4", "U2"]; // AN3, AN2, AN1, AN0
  const xs = [80, 96, 112, 128];
  
  const cathodePins = {
    a: "W7",
    b: "W6",
    c: "U8",
    d: "V8",
    e: "U5",
    f: "V5",
    g: "U7",
    dp: "V7"
  };

  const segmentLayout = {
    a: { x: 2, y: 2, width: 8, height: 1.8 },
    b: { x: 9, y: 3.5, width: 1.8, height: 5 },
    c: { x: 9, y: 9.5, width: 1.8, height: 5 },
    d: { x: 2, y: 14, width: 8, height: 1.8 },
    e: { x: 1, y: 9.5, width: 1.8, height: 5 },
    f: { x: 1, y: 3.5, width: 1.8, height: 5 },
    g: { x: 2, y: 8, width: 8, height: 1.8 },
    dp: { x: 11.2, y: 14.8, r: 0.75 }
  };

  return pins.map((pin, index) => ({
    id: `seg_digit${3 - index}`,
    type: 'SevenSegment',
    label: `DISP${3 - index}`,
    location: { x: xs[index], y: 20, width: 12, height: 18 },
    pins: [pin, ...Object.values(cathodePins)],
    index: 3 - index,
    anodePin: pin,
    cathodePins,
    segmentLayout
  }));
};

export const Basys3Peripherals: Peripheral[] = [
  ...createSwitches(),
  ...createLEDs(),
  ...createButtons(),
  ...createSevenSegments()
];
