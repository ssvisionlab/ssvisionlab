import { BoardDefinition, Peripheral } from './types';
import { GeometryEngine } from './GeometryEngine';

export class HitTestEngine {
  /**
   * Identifies if an SVG-coordinate click or hover intersects with any interactive peripheral.
   */
  public static findPeripheralAtPoint(
    board: BoardDefinition,
    x: number,
    y: number
  ): Peripheral | null {
    for (const p of board.peripherals) {
      const loc = p.location;
      
      // If a custom hotspot is defined, prioritize it
      if (loc.hotspot) {
        const hs = loc.hotspot;
        if (GeometryEngine.isPointInRect(x, y, loc.x + hs.x, loc.y + hs.y, hs.width, hs.height)) {
          return p;
        }
      } else {
        // Fallback to basic location bounding box
        const rw = loc.width;
        const rh = loc.height;
        if (GeometryEngine.isPointInRect(x, y, loc.x, loc.y, rw, rh)) {
          return p;
        }
      }
    }
    return null;
  }
}
