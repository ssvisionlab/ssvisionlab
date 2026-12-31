export type SignalState = 0 | 1 | 'High-Z';

export interface Pin {
  name: string;
  x: number; // percentage coordinate X (0-100)
  y: number; // percentage coordinate Y (0-100)
  type: 'input' | 'output' | 'io' | 'power' | 'clock' | 'reset';
  value?: SignalState;
}

export type ComponentType = 
  | 'and' 
  | 'or' 
  | 'xor' 
  | 'not' 
  | 'dff' 
  | 'clock' 
  | 'switch' 
  | 'button' 
  | 'led' 
  | '7seg' 
  | 'cro' 
  | 'breadboard'
  | 'lcd1602'
  | 'board'
  | 'resistor'
  | 'capacitor'
  | 'uno'
  | 'stm32'
  | 'nucleo'
  | 'esp32'
  | 'basys3';

export interface TraceSample {
  time: number; // timestamp in nanoseconds
  value: number | string; // 0, 1, or hex string for bus
}

export interface ChannelTrace {
  name: string;
  isBus: boolean;
  samples: TraceSample[];
}

export interface Component {
  id: string;
  type: ComponentType;
  name: string;
  gridX: number; // grid units
  gridY: number;
  x: number; // layout pixels
  y: number;
  pins: Pin[];
  state?: any;
  width?: number; // width in grid cells
  height?: number; // height in grid cells
  toggled?: boolean;
  color?: string;
  rotation?: number; // rotation in degrees: 0, 90, 180, 270
}

export type WireMaterial =
  | 'copper'
  | 'tinned_copper'
  | 'aluminum'
  | 'silver'
  | 'nichrome'
  | 'brass'
  | 'steel';

export interface Wire {
  id: string;
  from: string; // componentId
  fromPin: string;
  to: string; // componentId
  toPin: string;
  color: string;
  colorMode?: 'auto' | 'manual';
  thickness?: number;
  
  // Sprint M4.1 Wire Data Model requirements
  startComponentId: string;
  startPin: string;
  endComponentId: string;
  endPin: string;
  segments?: Array<{ x: number; y: number }>;
  style?: string;
  selected?: boolean;
  bendPoints?: Array<{ x: number; y: number }>;

  // Real-world physical conductor specifications
  awg?: number; // American Wire Gauge (e.g., 10..40; default 22 AWG hookup wire)
  material?: WireMaterial; // Conductor material (default 'copper')
  lengthMeters?: number; // Explicit physical length in meters (auto-estimated if omitted)
  insulationV?: number; // Insulation breakdown voltage rating (default 300V)
  maxTempC?: number; // Max safe conductor temperature (default 80°C)

  // Runtime simulation fault flags (cleared on Simulation Reset)
  broken?: boolean;
  overheated?: boolean;
  spark?: boolean;
  faultCode?: string;
  faultMessage?: string;
}

export interface SimEvent {
  timestamp: number; // simulated time in nanoseconds
  targetCompId: string;
  targetPinName: string;
  value: SignalState;
}

export interface ChecklistItem {
  id: string;
  category: 'build' | 'security' | 'meta' | 'assets';
  title: string;
  description: string;
  completed: boolean;
  severity: 'high' | 'medium' | 'info';
}

export interface DeploymentPlatform {
  id: string;
  name: string;
  iconName: string;
  description: string;
  steps: {
    title: string;
    description: string;
    command?: string;
    fileContent?: string;
    fileName?: string;
  }[];
}

export interface SimulatedMetric {
  name: string;
  value: string;
  change: string;
  trend: 'up' | 'down' | 'neutral';
  color: string;
  percentage: number;
}

export interface ConsoleLog {
  timestamp: string;
  type: 'info' | 'success' | 'warn' | 'error';
  message: string;
}

