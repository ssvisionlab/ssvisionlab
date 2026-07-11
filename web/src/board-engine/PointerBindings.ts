import { Peripheral } from './types';

export class PointerBindings {
  /**
   * Helper to handle pointer hover state updates.
   */
  public static handleHover(
    peripheral: Peripheral | null,
    onHoverChange: (id: string | null) => void
  ): void {
    onHoverChange(peripheral ? peripheral.id : null);
  }
}
