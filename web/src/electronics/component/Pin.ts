import { PinDefinition } from './PinDefinition';
import { VoltageRange, GPIOMode, SerializedPin } from './PinTypes';
import { PinEventListener, PinEvent, PinEventName } from '../../core/events/PinEvents';
import { ElectricalPort } from './Port';

/**
 * Core runtime class representing a physical or logical connection pin.
 * Handles state updates, serialization, and event propagation.
 * Inherits from ElectricalPort for abstract unified port representation.
 */
export class Pin extends ElectricalPort {
  private readonly eventListeners = new Map<PinEventName, Set<PinEventListener>>();

  // Mutable state variables (shadowing or referencing super properties)
  private readonly _labels = new Set<string>();
  private readonly _aliases = new Set<string>();
  private readonly _categories = new Set<string>();

  /**
   * Creates an instance of Pin.
   * 
   * @param definition The blueprint configuration of the pin.
   */
  constructor(public readonly definition: PinDefinition) {
    super(definition);
    if (definition.aliases) {
      definition.aliases.forEach(alias => this._aliases.add(alias));
    }
    if (definition.categories) {
      definition.categories.forEach(cat => this._categories.add(cat));
    }
  }

  // Basic properties from definition
  public get pinNumber(): number | undefined { return this.definition.pinNumber; }
  public get rotation(): number { return this.definition.rotation; }
  public get voltageLimits(): VoltageRange { return this.definition.voltageLimits; }
  public get parentComponentId(): string { return this.definition.parentComponentId; }
  public get pinGroupId(): string | undefined { return this.definition.pinGroupId; }
  public get fpgaBankId(): string | undefined { return this.definition.fpgaBankId; }
  public get diffPairPartnerId(): string | undefined { return this.definition.diffPairPartnerId; }
  public get busId(): string | undefined { return this.definition.busId; }

  // Connection State
  public get isConnected(): boolean { return this._isConnected; }
  public setConnected(value: boolean): void {
    if (this._isConnected !== value) {
      this._isConnected = value;
      this.emit('connectionChange', { isConnected: value });
    }
  }

  // Hover State
  public get isHovered(): boolean { return this._isHovered; }
  public setHovered(value: boolean): void {
    if (this._isHovered !== value) {
      this._isHovered = value;
      this.emit('interactionChange', { isHovered: value });
    }
  }

  // Selected State
  public get isSelected(): boolean { return this._isSelected; }
  public setSelected(value: boolean): void {
    if (this._isSelected !== value) {
      this._isSelected = value;
      this.emit('interactionChange', { isSelected: value });
    }
  }

  // Visibility
  public get visibility(): boolean { return this._visibility; }
  public setVisibility(value: boolean): void {
    if (this._visibility !== value) {
      this._visibility = value;
      this.emit('stateChange', { visibility: value });
    }
  }

  // Current Voltage Limit State
  public setVoltage(value: number): void {
    if (this.currentVoltage !== value) {
      super.setVoltage(value);
      this.emit('voltageChange', { voltage: value });
    }
  }

  // GPIO Mode configuration
  public setGPIOMode(value: GPIOMode): void {
    if (this.gpioMode !== value) {
      super.setGPIOMode(value);
      this.emit('gpioModeChange', { gpioMode: value });
    }
  }

  // Dynamic Labels
  public get labels(): string[] { return Array.from(this._labels); }
  public addLabel(label: string): void {
    if (!this._labels.has(label)) {
      this._labels.add(label);
      this.emit('stateChange', { addedLabel: label });
    }
  }
  public removeLabel(label: string): void {
    if (this._labels.delete(label)) {
      this.emit('stateChange', { removedLabel: label });
    }
  }

  // Aliases
  public get aliases(): string[] { return Array.from(this._aliases); }
  public addAlias(alias: string): void {
    if (!this._aliases.has(alias)) {
      this._aliases.add(alias);
      this.emit('stateChange', { addedAlias: alias });
    }
  }

  // Pin Categories
  public get categories(): string[] { return Array.from(this._categories); }
  public addCategory(category: string): void {
    if (!this._categories.has(category)) {
      this._categories.add(category);
      this.emit('stateChange', { addedCategory: category });
    }
  }

  // Metadata dict
  public get metadata(): Record<string, any> { return this._metadata; }

  // Event Subscription
  public addEventListener(event: PinEventName, listener: PinEventListener): () => void {
    let set = this.eventListeners.get(event);
    if (!set) {
      set = new Set();
      this.eventListeners.set(event, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
    };
  }

  private emit(event: PinEventName, details: Record<string, any>): void {
    const set = this.eventListeners.get(event);
    if (set) {
      const pinEvent: PinEvent = {
        type: event,
        target: this,
        timestamp: Date.now(),
        details
      };
      for (const listener of set) {
        try {
          listener(pinEvent);
        } catch (error) {
          console.error(`Error notifying listener of pin event "${event}":`, error);
        }
      }
    }
  }

  // Serialization & Deserialization
  public serialize(): SerializedPin {
    return {
      id: this.id,
      name: this.name,
      pinNumber: this.pinNumber,
      position: { ...this.position },
      rotation: this.rotation,
      electricalType: this.electricalType,
      direction: this.direction,
      voltageLimits: { ...this.voltageLimits },
      isConnected: this.isConnected,
      visibility: this.visibility,
      labels: this.labels,
      aliases: this.aliases,
      categories: this.categories,
      parentComponentId: this.parentComponentId,
      pinGroupId: this.pinGroupId,
      fpgaBankId: this.fpgaBankId,
      diffPairPartnerId: this.diffPairPartnerId,
      gpioMode: this.gpioMode,
      busId: this.busId,
      metadata: { ...this.metadata }
    };
  }

  public static deserialize(serialized: SerializedPin): Pin {
    const definition: PinDefinition = {
      id: serialized.id,
      name: serialized.name,
      pinNumber: serialized.pinNumber,
      position: serialized.position,
      rotation: serialized.rotation,
      electricalType: serialized.electricalType,
      direction: serialized.direction,
      voltageLimits: serialized.voltageLimits,
      parentComponentId: serialized.parentComponentId,
      pinGroupId: serialized.pinGroupId,
      fpgaBankId: serialized.fpgaBankId,
      diffPairPartnerId: serialized.diffPairPartnerId,
      gpioMode: serialized.gpioMode,
      busId: serialized.busId,
      aliases: serialized.aliases,
      categories: serialized.categories,
      metadata: serialized.metadata
    };
    const pin = new Pin(definition);
    pin.setConnected(serialized.isConnected);
    pin.setVisibility(serialized.visibility);
    serialized.labels.forEach(label => pin.addLabel(label));
    return pin;
  }
}
