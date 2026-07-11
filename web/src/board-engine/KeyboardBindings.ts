import { BoardDefinition, Peripheral } from './types';

export class KeyboardBindings {
  /**
   * Matches a keyboard key press to a peripheral action.
   */
  public static matchKeyToPeripheral(
    board: BoardDefinition,
    key: string
  ): { peripheral: Peripheral; action: 'toggle' | 'press' } | null {
    const normalizedKey = key.toLowerCase();

    for (const p of board.peripherals) {
      if (p.type === 'Switch') {
        const sw = p as any;
        if (sw.keyboardShortcut && sw.keyboardShortcut.toLowerCase() === normalizedKey) {
          return { peripheral: p, action: 'toggle' };
        }
      } else if (p.type === 'PushButton') {
        const btn = p as any;
        if (btn.keyboardKey && btn.keyboardKey.toLowerCase() === normalizedKey) {
          return { peripheral: p, action: 'press' };
        }
      }
    }

    return null;
  }
}
