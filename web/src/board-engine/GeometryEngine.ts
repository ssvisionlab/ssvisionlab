import { Peripheral } from './types';

export class GeometryEngine {
  /**
   * Calculates the exact center coordinate of a peripheral.
   */
  public static getPeripheralCenter(peripheral: Peripheral): { x: number; y: number } {
    const loc = peripheral.location;
    const halfWidth = loc.width / 2;
    const halfHeight = loc.height / 2;
    return {
      x: loc.x + (loc.radius !== undefined ? 0 : halfWidth),
      y: loc.y + (loc.radius !== undefined ? 0 : halfHeight)
    };
  }

  /**
   * Determines if a 2D coordinate point lies within a rectangular bounding box.
   */
  public static isPointInRect(
    px: number,
    py: number,
    rx: number,
    ry: number,
    rw: number,
    rh: number
  ): boolean {
    return px >= rx && px <= rx + rw && py >= ry && py <= ry + rh;
  }

  /**
   * Translates a component's angle into a clean SVG transform rotate property.
   */
  public static getRotationTransform(angle?: number, cx = 0, cy = 0): string {
    if (!angle) return '';
    return `rotate(${angle}, ${cx}, ${cy})`;
  }
}
