import { BoardDefinition } from './types';

export interface TooltipDetails {
  name: string;
  signal: string;
  pin: string;
  logicState: '0' | '1';
  hotkey?: string;
}

export class TooltipManager {
  /**
   * Generates a structural tooltip description for a given hovered peripheral.
   */
  public static getTooltipText(
    board: BoardDefinition,
    hoveredId: string | null,
    physicalInputs: Record<string, boolean> = {},
    physicalOutputs: Record<string, boolean> = {}
  ): TooltipDetails | null {
    if (!hoveredId) return null;

    const peripheral = board.peripherals.find(p => p.id === hoveredId);
    if (!peripheral) return null;

    // Find pin mapping from board's pinmap
    const mapping = board.pinmap.find(m => m.componentId === hoveredId);
    const signal = mapping ? mapping.logicalSignal : 'N/A';
    const pin = mapping ? mapping.physicalPin : 'N/A';

    // Determine current logic state based on active inputs/outputs
    let isActive = false;
    if (peripheral.type === 'Switch' || peripheral.type === 'PushButton') {
      isActive = !!physicalInputs[pin.toUpperCase()];
    } else if (peripheral.type === 'LED' || peripheral.type === 'SevenSegment') {
      isActive = !!physicalOutputs[pin.toUpperCase()];
    }

    const logicState: '0' | '1' = isActive ? '1' : '0';

    let hotkey: string | undefined;
    if (peripheral.type === 'Switch') {
      const sw = peripheral as any;
      hotkey = sw.keyboardShortcut;
    } else if (peripheral.type === 'PushButton') {
      const btn = peripheral as any;
      hotkey = btn.keyboardKey === 'Enter' ? 'Enter' : btn.keyboardKey;
    }

    return {
      name: peripheral.label,
      signal,
      pin,
      logicState,
      hotkey
    };
  }
}
