import { ComponentTransform } from './ComponentTransform';
import { ComponentProperties } from './ComponentProperties';
import { Pin } from './Pin';
import { ComponentDefinition } from './ComponentDefinition';
import { ComponentPackage } from '../../core/services/AssetTypes';
import { DeviceInstance } from './Device';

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

  public get visibleBounds(): any {
    return (this.definition as any).visibleBounds || (this.assetReference as any)?.visibleBounds;
  }

  public get normalizedBounds(): any {
    return (this.definition as any).normalizedBounds || (this.assetReference as any)?.normalizedBounds;
  }

  public addPin(pin: Pin): void {
    this._pins.push(pin);
    this.addPort(pin);
  }
}
