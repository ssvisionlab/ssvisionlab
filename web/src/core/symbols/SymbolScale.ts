import { SymbolFamily } from './SymbolGeometry';

export class SymbolScale {
  /**
   * Returns the ideal scale factor to normalize a family symbol's physical size
   * relative to a baseline reference.
   */
  public static getFamilyScaleFactor(family: SymbolFamily, numPins: number = 2): number {
    switch (family) {
      case SymbolFamily.FAMILY_A_TWO_TERMINAL:
        return 1.0; // Baseline resistor/LED size
      case SymbolFamily.FAMILY_B_THREE_TERMINAL:
        return 1.1; // Balanced height with LED
      case SymbolFamily.FAMILY_C_TRIANGLE:
        return 1.1; // Balanced height with LED
      case SymbolFamily.FAMILY_D_SMALL_RECTANGLE:
        return 1.25; // 1.25x LED size
      case SymbolFamily.FAMILY_E_MEDIUM_RECTANGLE:
        return 1.8; // 1.8x LED size
      case SymbolFamily.FAMILY_F_TALL_IC:
        return 2.2; // Proportional height for many pins
      case SymbolFamily.FAMILY_G_LARGE_IC:
        // Escalates dynamically depending on physical pin counts
        if (numPins > 40) return 3.2;
        if (numPins > 20) return 2.6;
        return 2.0;
      case SymbolFamily.FAMILY_H_SOURCES:
        return 1.0; // Resistor size compatibility
      case SymbolFamily.FAMILY_I_VIRTUAL_INSTRUMENTS:
        return 1.7; // Visually balanced dashboard instruments
      default:
        return 1.0;
    }
  }
}
