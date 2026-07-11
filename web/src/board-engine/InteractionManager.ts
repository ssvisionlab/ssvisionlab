import { BoardDefinition } from './types';
import { KeyboardBindings } from './KeyboardBindings';

export class InteractionManager {
  /**
   * Translates native keyboard events into discrete peripheral actions.
   */
  public static handleKeyEvent(
    event: KeyboardEvent,
    board: BoardDefinition,
    onSwitchToggle: (id: string) => void,
    onButtonPress: (id: string, isPressed: boolean) => void
  ): boolean {
    // Prevent short-cuts inside typing elements
    const target = event.target as HTMLElement;
    if (
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.isContentEditable
    ) {
      return false;
    }

    const match = KeyboardBindings.matchKeyToPeripheral(board, event.key);
    if (!match) return false;

    event.preventDefault();

    if (match.action === 'toggle' && event.type === 'keydown') {
      onSwitchToggle(match.peripheral.id);
      return true;
    } else if (match.action === 'press') {
      const isPressed = event.type === 'keydown';
      onButtonPress(match.peripheral.id, isPressed);
      return true;
    }

    return false;
  }
}
