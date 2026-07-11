import { ComponentInteraction } from '../../board-engine/types';

const SWITCH_HOTKEYS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'q', 'w', 'e', 'r', 't', 'y'];

const createSwitchInteractions = (): Record<string, ComponentInteraction> => {
  const map: Record<string, ComponentInteraction> = {};
  for (let i = 0; i < 16; i++) {
    map[`sw${i}`] = {
      behavior: 'toggle',
      cursor: 'pointer',
      hoverGlow: '#38bdf8',
      activePolarity: 'high',
      keyboardShortcut: SWITCH_HOTKEYS[i]
    };
  }
  return map;
};

const createLEDInteractions = (): Record<string, ComponentInteraction> => {
  const map: Record<string, ComponentInteraction> = {};
  for (let i = 0; i < 16; i++) {
    map[`led${i}`] = {
      behavior: 'indicator',
      activePolarity: 'high',
      hoverGlow: '#22c55e'
    };
  }
  return map;
};

const createButtonInteractions = (): Record<string, ComponentInteraction> => {
  return {
    btn_u: { behavior: 'momentary', cursor: 'pointer', hoverGlow: '#f59e0b', activePolarity: 'high', keyboardShortcut: 'ArrowUp' },
    btn_l: { behavior: 'momentary', cursor: 'pointer', hoverGlow: '#f59e0b', activePolarity: 'high', keyboardShortcut: 'ArrowLeft' },
    btn_c: { behavior: 'momentary', cursor: 'pointer', hoverGlow: '#f59e0b', activePolarity: 'high', keyboardShortcut: 'Enter' },
    btn_r: { behavior: 'momentary', cursor: 'pointer', hoverGlow: '#f59e0b', activePolarity: 'high', keyboardShortcut: 'ArrowRight' },
    btn_d: { behavior: 'momentary', cursor: 'pointer', hoverGlow: '#f59e0b', activePolarity: 'high', keyboardShortcut: 'ArrowDown' }
  };
};

const createSevenSegInteractions = (): Record<string, ComponentInteraction> => {
  const map: Record<string, ComponentInteraction> = {};
  for (let i = 0; i < 4; i++) {
    map[`seg_digit${i}`] = {
      behavior: 'indicator',
      hoverGlow: '#ef4444'
    };
  }
  return map;
};

export const Basys3Interactions: Record<string, ComponentInteraction> = {
  ...createSwitchInteractions(),
  ...createLEDInteractions(),
  ...createButtonInteractions(),
  ...createSevenSegInteractions()
};
