import { Pin } from './Pin';

/**
 * Manager class for registering, indexing, and querying Pin objects.
 * Acts as the centralized registry for connection terminals across the simulator.
 */
export class PinManager {
  private readonly pinMap = new Map<string, Pin>();
  private readonly componentPinMap = new Map<string, Set<string>>();

  /**
   * Registers a Pin in the manager.
   * 
   * @param pin The Pin instance.
   */
  public registerPin(pin: Pin): void {
    if (this.pinMap.has(pin.id)) {
      throw new Error(`Cannot register pin: Pin with ID "${pin.id}" is already registered.`);
    }
    this.pinMap.set(pin.id, pin);

    // Index by parent component
    const parentId = pin.parentComponentId;
    let set = this.componentPinMap.get(parentId);
    if (!set) {
      set = new Set();
      this.componentPinMap.set(parentId, set);
    }
    set.add(pin.id);
  }

  /**
   * Unregisters a Pin by its ID.
   * 
   * @param pinId Unique identifier of the pin.
   */
  public unregisterPin(pinId: string): void {
    const pin = this.pinMap.get(pinId);
    if (!pin) {
      throw new Error(`Cannot unregister pin: Pin with ID "${pinId}" is not registered.`);
    }
    this.pinMap.delete(pinId);

    // Remove from parent component index
    const parentId = pin.parentComponentId;
    const set = this.componentPinMap.get(parentId);
    if (set) {
      set.delete(pinId);
      if (set.size === 0) {
        this.componentPinMap.delete(parentId);
      }
    }
  }

  /**
   * Retrieves a registered Pin by its ID.
   * 
   * @param pinId Unique identifier of the pin.
   * @returns Pin instance or undefined if not found.
   */
  public getPin(pinId: string): Pin | undefined {
    return this.pinMap.get(pinId);
  }

  /**
   * Retrieves all registered pins belonging to a specific component.
   * 
   * @param componentId Unique parent component identifier.
   * @returns List of pins for the component.
   */
  public getPinsByComponent(componentId: string): Pin[] {
    const set = this.componentPinMap.get(componentId);
    if (!set) {
      return [];
    }
    return Array.from(set)
      .map(id => this.pinMap.get(id)!)
      .filter(Boolean);
  }

  /**
   * Retrieves all registered pins in the manager.
   * 
   * @returns List of all pins.
   */
  public getAllPins(): Pin[] {
    return Array.from(this.pinMap.values());
  }

  /**
   * Resets and clears all registry indexes.
   */
  public clear(): void {
    this.pinMap.clear();
    this.componentPinMap.clear();
  }
}
