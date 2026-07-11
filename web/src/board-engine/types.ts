export type PeripheralType =
  | 'Switch'
  | 'LED'
  | 'PushButton'
  | 'SevenSegment'
  | 'RGBLED'
  | 'Clock'
  | 'UART'
  | 'USB'
  | 'VGA'
  | 'PMOD';

export interface PeripheralLocation {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number; // degrees of rotation
  radius?: number; // for LEDs or circular elements
  hotspot?: { x: number; y: number; width: number; height: number }; // override interactive area
}

export interface BasePeripheral {
  id: string;
  type: PeripheralType;
  label: string;
  location: PeripheralLocation;
  pins: string[]; // List of physical pins mapped to this peripheral, e.g. ["V17"] or multiple for 7seg
  activePolarity?: 'high' | 'low';
}

export interface SwitchPeripheral extends BasePeripheral {
  type: 'Switch';
  keyboardShortcut?: string;
}

export interface LEDPeripheral extends BasePeripheral {
  type: 'LED';
  color?: string; // e.g. "green", "red", "blue"
  glowColor?: string;
  radius?: number;
}

export interface PushButtonPeripheral extends BasePeripheral {
  type: 'PushButton';
  keyboardKey?: string;
}

export interface SevenSegmentSegment {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SevenSegmentPeripheral extends BasePeripheral {
  type: 'SevenSegment';
  index: number; // 0, 1, 2, 3...
  anodePin: string;
  cathodePins: Record<string, string>; // "a" -> "W7", "b" -> "W6", etc.
  segmentLayout?: {
    a: SevenSegmentSegment;
    b: SevenSegmentSegment;
    c: SevenSegmentSegment;
    d: SevenSegmentSegment;
    e: SevenSegmentSegment;
    f: SevenSegmentSegment;
    g: SevenSegmentSegment;
    dp: { x: number; y: number; r: number };
  };
}

export type Peripheral =
  | SwitchPeripheral
  | LEDPeripheral
  | PushButtonPeripheral
  | SevenSegmentPeripheral
  | BasePeripheral;

export interface BoardMetadata {
  id: string;
  name: string;
  vendor: string;
  fpgaFamily: string;
  fpgaPart: string;
  clockPin: string;
  clockFreqHz: number;
  description?: string;
  gpioCount: number;
  switchCount: number;
  ledCount: number;
  buttonCount: number;
  sevenSegmentCount: number;
  pmodCount: number;
}

export interface PinMapping {
  logicalSignal: string; // e.g., "sw[0]", "led[0]"
  physicalPin: string;    // e.g., "V17", "U16"
  componentId: string;    // e.g., "sw0", "led0"
}

export interface ComponentInteraction {
  behavior: 'toggle' | 'momentary' | 'indicator';
  cursor?: string;
  hoverGlow?: string;
  activePolarity?: 'high' | 'low';
  keyboardShortcut?: string;
}

export interface BoardAssets {
  boardFront: string; // URL reference to PNG/SVG background, e.g. "/boards/basys3/assets/board_front.png"
  boardBack?: string; // URL reference to back artwork
  preview?: string;   // URL to preview card
  overlays?: {
    switches?: string;
    leds?: string;
    buttons?: string;
    sevensegment?: string;
    connectors?: string;
    labels?: string;
  };
}

export interface BoardDefinition {
  metadata: BoardMetadata;
  boardSvg: string; // Backwards compatibility fallback or raw SVG string
  assets: BoardAssets;
  width: number;
  height: number;
  peripherals: Peripheral[];
  pinmap: PinMapping[];
  interaction: Record<string, ComponentInteraction>; // componentId -> interaction
  layers?: Record<string, string>; // Dynamically loaded SVG layer strings
}
