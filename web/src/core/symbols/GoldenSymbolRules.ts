import { SymbolMetrics } from './SymbolMetrics';
import { SymbolFamily, classifyComponentToFamily } from './SymbolGeometry';

export interface ValidationResult {
  readonly isValid: boolean;
  readonly errors: string[];
  readonly warnings: string[];
}

export class GoldenSymbolRules {
  /**
   * Programmatically validates a component's structural properties against the Golden standards.
   */
  public static validateComponent(comp: {
    readonly id: string;
    readonly type: string;
    readonly pins: Array<{ readonly name: string; readonly x?: number; readonly y?: number }>;
    readonly bounds: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  }): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    const family = classifyComponentToFamily(comp.type);

    // Rule 1: Size validation based on bounds
    if (comp.bounds.width <= 0 || comp.bounds.height <= 0) {
      errors.push(`Invalid bounds size: width (${comp.bounds.width}) and height (${comp.bounds.height}) must be greater than 0.`);
    }

    // Two Terminal check: should be close to reference
    if (family === SymbolFamily.FAMILY_A_TWO_TERMINAL) {
      if (comp.bounds.width > 120 || comp.bounds.height > 100) {
        warnings.push(`Two-terminal component "${comp.id}" exceeds standard reference sizes (${comp.bounds.width}x${comp.bounds.height}).`);
      }
    }

    // Rule 2: Pin Alignment to grid or standard offsets
    comp.pins.forEach(p => {
      const px = p.x ?? 0;
      const py = p.y ?? 0;
      // Pins should ideally align to multiples of 5 or 2.5
      if (px % 2.5 !== 0 || py % 2.5 !== 0) {
        warnings.push(`Pin "${p.name}" on component "${comp.id}" is off-grid (x: ${px}, y: ${py}). Pins must align to 2.5 grid increments.`);
      }
    });

    // Rule 3: Visual styling checks
    if (comp.bounds.width < SymbolMetrics.DEFAULT_PADDING * 2) {
      errors.push(`Component too small for proper padding buffer: width is ${comp.bounds.width}`);
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }
}
