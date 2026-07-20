export interface Point {
  x: number;
  y: number;
}

export interface WireSegment {
  start: Point;
  end: Point;
}

export interface Net {
  id: string;
  sourceId: string | null;
  destinationIds: string[];
  voltage: number;
  logicState: 0 | 1 | 'Z' | 'U';
  color: string;
  wireSegments: WireSegment[];
}
