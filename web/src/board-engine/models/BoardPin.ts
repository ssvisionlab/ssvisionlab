export interface BoardPin {
  id: string;
  label: string;
  x: number;
  y: number;
  type: 'IO' | 'POWER' | 'GND' | 'CLOCK' | 'NC';
  voltage: number;
  direction: 'IN' | 'OUT' | 'INOUT' | 'NONE';
  connectedNetId: string | null;
  simulationValue: number | null;
  metadata: Record<string, any>;
}
