/**
 * Represents a logical classification category for electronic components.
 * Examples: "Passives", "Logic Gates", "Microcontrollers", "Instruments".
 */
export interface ComponentCategory {
  /**
   * Unique identifier of the category (e.g. "passives", "gates").
   */
  readonly id: string;

  /**
   * Human-readable display label (e.g. "Passive Components", "Logic Gates").
   */
  readonly displayName: string;

  /**
   * Optional context/description of components belonging to this category.
   */
  readonly description?: string;
}
