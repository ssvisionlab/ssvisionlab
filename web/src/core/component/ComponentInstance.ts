import { ComponentTransform } from './ComponentTransform';
import { ComponentProperties } from './ComponentProperties';
import { Pin } from '../pin/Pin';
import { ComponentDefinition } from '../registry/ComponentDefinition';
import { ComponentPackage } from '../assets/AssetTypes';
import { DeviceInstance } from '../abstractions/Device';

/**
 * Represents a runtime component instance on the simulation canvas.
 * Encapsulates the visual transforms, properties, pins, dynamic assets, and simulation model hooks.
 * All static metadata is accessed dynamically from the immutable ComponentDefinition.
 * Inherits from DeviceInstance for modern multi-device and generic Core Abstraction integration.
 */
export class ComponentInstance extends DeviceInstance {
  private readonly _pins: Pin[] = [];

  /**
   * Creates an instance of ComponentInstance.
   * 
   * @param id Unique identifier of the component instance.
   * @param definition Blueprint component specification from the registry.
   * @param transform Positional transform configurations.
   * @param initialProperties Initial operating settings.
   * @param assetReference Dynamic package assets reference.
   */
  constructor(
    id: string,
    definition: ComponentDefinition,
    transform: ComponentTransform,
    initialProperties?: ComponentProperties,
    assetReference?: ComponentPackage
  ) {
    super(id, definition, transform, initialProperties, assetReference);
  }

  public get pins(): Pin[] {
    return this._pins;
  }

  public addPin(pin: Pin): void {
    this._pins.push(pin);
    this.addPort(pin);
  }
}
