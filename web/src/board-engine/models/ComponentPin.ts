export interface ComponentPin {
  id: string;
  label: string;
  direction: 'IN' | 'OUT' | 'INOUT';
  voltage: number;
  signal: number | null;
  connectionAnchor: { x: number, y: number };
}
