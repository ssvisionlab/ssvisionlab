/**
 * Electrical classification of a physical pin connection point.
 */
export type PinElectricalType =
  | 'input'
  | 'output'
  | 'bidirectional'
  | 'passive'
  | 'power'
  | 'ground'
  | 'highZ'
  | 'analog'
  | 'differentialPlus'
  | 'differentialMinus'
  | 'fpgaBank';

/**
 * Port signaling direction.
 */
export type PinDirection = 'in' | 'out' | 'inout' | 'passive';

/**
 * Operating mode configurations for general-purpose input/output (GPIO) pins.
 */
export type GPIOMode = 
  | 'input' 
  | 'output' 
  | 'pullup' 
  | 'pulldown' 
  | 'analog' 
  | 'openDrain';

/**
 * Positional placement of a connection pin on the canvas.
 */
export interface PinPosition {
  readonly x: number;
  readonly y: number;
}

/**
 * Operating electrical voltage boundaries.
 */
export interface VoltageRange {
  readonly min: number;
  readonly max: number;
}

/**
 * Structured schema representing a serialized Pin.
 * Used for project saving and dynamic state transmission.
 */
export interface SerializedPin {
  readonly id: string;
  readonly name: string;
  readonly pinNumber?: number;
  readonly position: PinPosition;
  readonly rotation: number;
  readonly electricalType: PinElectricalType;
  readonly direction: PinDirection;
  readonly voltageLimits: VoltageRange;
  readonly isConnected: boolean;
  readonly visibility: boolean;
  readonly labels: readonly string[];
  readonly aliases: readonly string[];
  readonly categories: readonly string[];
  readonly parentComponentId: string;
  readonly pinGroupId?: string;
  readonly fpgaBankId?: string;
  readonly diffPairPartnerId?: string;
  readonly gpioMode?: GPIOMode;
  readonly busId?: string;
  readonly metadata: Readonly<Record<string, any>>;
}
