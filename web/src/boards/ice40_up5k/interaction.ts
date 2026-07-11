import { ComponentInteraction } from '../../board-engine/types';

export const Ice40Up5kInteractions: Record<string, ComponentInteraction> = {
  sw0: { behavior: 'toggle', cursor: 'pointer', hoverGlow: '#38bdf8', activePolarity: 'high', keyboardShortcut: '0' },
  sw1: { behavior: 'toggle', cursor: 'pointer', hoverGlow: '#38bdf8', activePolarity: 'high', keyboardShortcut: '1' },
  sw2: { behavior: 'toggle', cursor: 'pointer', hoverGlow: '#38bdf8', activePolarity: 'high', keyboardShortcut: '2' },
  sw3: { behavior: 'toggle', cursor: 'pointer', hoverGlow: '#38bdf8', activePolarity: 'high', keyboardShortcut: '3' },
  led0: { behavior: 'indicator', activePolarity: 'low', hoverGlow: '#60a5fa' },
  led1: { behavior: 'indicator', activePolarity: 'low', hoverGlow: '#34d399' },
  led2: { behavior: 'indicator', activePolarity: 'low', hoverGlow: '#f87171' }
};
