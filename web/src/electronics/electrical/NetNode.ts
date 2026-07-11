/**
 * Represents a connection point (pin) in the electrical connectivity graph.
 */
export class NetNode {
  public readonly id: string; // Uniquely identifies the node, standard format: "componentId_PINNAME"
  public readonly componentId: string;
  public readonly pinName: string;

  constructor(componentId: string, pinName: string) {
    this.componentId = componentId;
    this.pinName = pinName;
    this.id = `${componentId}_${pinName.toUpperCase()}`;
  }

  /**
   * Getter for backward compatibility and semantic match.
   */
  public get pinKey(): string {
    return this.id;
  }
}
