import { PinElectricalType, PinDirection, PinPosition, VoltageRange, GPIOMode } from './PinTypes';

/**
 * Immutable definition/specification of a component pin connection terminal.
 */
export interface PinDefinition {
  /**
   * Unique identifier of the pin.
   */
  readonly id: string;

  /**
   * Human-readable label (e.g. 'CLK', 'ANODE', 'GPIO_0').
   */
  readonly name: string;

  /**
   * Optional physical pin numbering (e.g. 1-40 on a DIP chip).
   */
  readonly pinNumber?: number;

  /**
   * Spatial placement coordinates offset on the visual diagram/component.
   */
  readonly position: PinPosition;

  /**
   * Angular rotation orientation of the pin connector (0, 90, 180, 270 degrees).
   */
  readonly rotation: number;

  /**
   * Electrical specification classification.
   */
  readonly electricalType: PinElectricalType;

  /**
   * Signal direction flow properties.
   */
  readonly direction: PinDirection;

  /**
   * Max/min safe operating voltages.
   */
  readonly voltageLimits: VoltageRange;

  /**
   * Unique identifier of the parent component hosting this pin.
   */
  readonly parentComponentId: string;

  /**
   * Optional category or group ID grouping related pins together.
   */
  readonly pinGroupId?: string;

  /**
   * Optional bank ID targeting FPGA IO bank boundaries.
   */
  readonly fpgaBankId?: string;

  /**
   * Reference partner pin ID forming a differential pair (positive or negative leg).
   */
  readonly diffPairPartnerId?: string;

  /**
   * Initial active GPIO operation mode.
   */
  readonly gpioMode?: GPIOMode;

  /**
   * Optional bus ID grouping pins into parallel channels.
   */
  readonly busId?: string;

  /**
   * List of lookup names or shorthand aliases.
   */
  readonly aliases?: readonly string[];

  /**
   * Classifications categories (e.g. 'POWER', 'GPIO', 'ADC').
   */
  readonly categories?: readonly string[];

  /**
   * Open configuration parameters for plugins or simulation rules.
   */
  readonly metadata?: Readonly<Record<string, any>>;
}
