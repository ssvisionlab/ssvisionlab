import { Pin } from '../../electronics/component/Pin';

/**
 * Valid event triggers supported by the Pin class.
 */
export type PinEventName =
  | 'voltageChange'
  | 'connectionChange'
  | 'stateChange'
  | 'gpioModeChange'
  | 'interactionChange';

/**
 * Event notification packet sent to registered Pin event listeners.
 */
export interface PinEvent {
  /**
   * Event trigger classification name.
   */
  readonly type: PinEventName;

  /**
   * The Pin object instance originating the event.
   */
  readonly target: Pin;

  /**
   * Milliseconds timestamp of the event trigger.
   */
  readonly timestamp: number;

  /**
   * Key-value packet payload with updated parameters.
   */
  readonly details: Readonly<Record<string, any>>;
}

/**
 * Callback function listener definition for Pin event packets.
 */
export type PinEventListener = (event: PinEvent) => void;
