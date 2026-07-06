/**
 * Represents a constructor function reference for a simulation logic class.
 * This class handles cycle-accurate delta-cycle simulation events.
 * It is fully generic, allowing any constructor signature.
 */
export type SimulationClassRef = new (...args: any[]) => any;

/**
 * Represents the complete specification of an electronic component registered in the system.
 */
export interface ComponentDefinition {
  /**
   * Unique identifier of the component (e.g. "resistor", "led-red").
   */
  readonly id: string;

  /**
   * Human-readable display name.
   */
  readonly displayName: string;

  /**
   * ID of the ComponentCategory this component belongs to.
   */
  readonly categoryId: string;

  /**
   * Detailed explanation of the component's functions and inputs/outputs.
   */
  readonly description: string;

  /**
   * Path to the SVG definition or vector asset representation.
   */
  readonly svgPath: string;

  /**
   * Icon representation identifier (e.g. key or markup) to display in lists.
   */
  readonly icon: string;

  /**
   * Reference to the simulation backend execution logic class.
   */
  readonly simulationClass: SimulationClassRef;

  /**
   * Tags associated with this component to aid in query filtering.
   */
  readonly tags: readonly string[];

  /**
   * Key-value metadata store supporting custom options, ports mapping,
   * electrical characteristics, or future extensions/plugins.
   */
  readonly metadata: Readonly<Record<string, any>>;
}
