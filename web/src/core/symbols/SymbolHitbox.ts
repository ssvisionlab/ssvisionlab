import { SymbolMetrics } from './SymbolMetrics';

export interface HitboxAttributes {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly fill: string;
  readonly pointerEvents: string;
}

export class SymbolHitbox {
  /**
   * Generates hitbox attributes for standard SVG hitboxes.
   */
  public static getHitboxAttributes(bounds: { x: number; y: number; width: number; height: number }): HitboxAttributes {
    const pad = SymbolMetrics.HITBOX_PADDING;
    return {
      x: bounds.x - pad,
      y: bounds.y - pad,
      width: bounds.width + pad * 2,
      height: bounds.height + pad * 2,
      fill: 'transparent',
      pointerEvents: 'all' // Ensuring mouse interaction works on transparent space
    };
  }
}
