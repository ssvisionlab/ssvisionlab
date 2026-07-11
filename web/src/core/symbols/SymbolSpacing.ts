import { SymbolMetrics } from './SymbolMetrics';

export class SymbolSpacing {
  /**
   * Calculates standard label placement relative to visible component artwork bounds and current rotation.
   */
  public static getLabelPosition(
    bounds: { x: number; y: number; width: number; height: number },
    _rotation: number,
    labelType: 'designator' | 'value'
  ): { x: number; y: number; textAnchor: 'start' | 'middle' | 'end' } {
    const cx = bounds.x + bounds.width / 2;
    const offset = SymbolMetrics.TEXT_OFFSET;

    if (labelType === 'designator') {
      // Top-centered text
      return {
        x: cx,
        y: bounds.y - offset,
        textAnchor: 'middle'
      };
    } else {
      // Bottom-centered text
      return {
        x: cx,
        y: bounds.y + bounds.height + offset + 8, // text height adjustment
        textAnchor: 'middle'
      };
    }
  }

  /**
   * Standard spacing between two adjacent pins on integrated circuits.
   */
  public static getPinPitch(): number {
    return SymbolMetrics.IC_PIN_SPACING;
  }

  /**
   * Standard grid clearance around components.
   */
  public static getGridClearance(): number {
    return SymbolMetrics.NEGATIVE_SPACE;
  }
}
