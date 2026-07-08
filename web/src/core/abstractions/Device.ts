import { Entity } from './Entity';
import { ComponentDefinition } from '../registry/ComponentDefinition';
import { ComponentTransform } from '../component/ComponentTransform';
import { ComponentProperties } from '../component/ComponentProperties';
import { ComponentPackage } from '../assets/AssetTypes';
import { Port } from './Port';
import { PropertyManager } from '../properties/PropertyManager';

/**
 * Type alias/interface extension for ComponentDefinition.
 * Represents the static metadata blueprint of a physical or logical device template.
 */
export interface DeviceDefinition extends ComponentDefinition {}

/**
 * Concrete class representing a specific physical or logical device runtime instance placed on the canvas.
 * Inherits from Entity and encapsulates ports, properties, transform configurations, and simulation hooks.
 */
export class DeviceInstance extends Entity {
  private readonly _ports: Port[] = [];
  private readonly _properties: ComponentProperties = {};
  private readonly _propertyManager: PropertyManager;
  private readonly _propertiesProxy: ComponentProperties;
  private _metadataProxy: Record<string, any> | null = null;
  private readonly _transform: ComponentTransform;
  private readonly _simulationInstance: any;

  constructor(
    id: string,
    public readonly definition: DeviceDefinition,
    transform: ComponentTransform,
    initialProperties?: ComponentProperties,
    public readonly assetReference?: ComponentPackage
  ) {
    super(id, definition.displayName);
    this._transform = {
      position: { ...transform.position },
      rotation: transform.rotation,
      scale: { ...transform.scale }
    };

    this._propertyManager = new PropertyManager(id, definition.id);
    this._propertyManager.onChange(change => {
      if (change.value === undefined) {
        delete this._properties[change.key];
      } else {
        this._properties[change.key] = change.value;
      }
    });
    this._propertiesProxy = new Proxy(this._properties, {
      get: (target, prop, receiver) => {
        if (typeof prop === 'string') {
          return Reflect.get(target, prop, receiver);
        }
        return Reflect.get(target, prop, receiver);
      },
      set: (target, prop, value) => {
        if (typeof prop === 'string') {
          target[prop] = value;
          this._propertyManager.set(prop, value, 'proxy');
          return true;
        }
        return Reflect.set(target, prop, value);
      },
      deleteProperty: (target, prop) => {
        if (typeof prop === 'string') {
          delete target[prop];
          this._propertyManager.delete(prop);
          return true;
        }
        return Reflect.deleteProperty(target, prop);
      },
      ownKeys: (target) => Reflect.ownKeys(target),
      getOwnPropertyDescriptor: (target, prop) => {
        return Reflect.getOwnPropertyDescriptor(target, prop);
      }
    }) as ComponentProperties;

    if (initialProperties) {
      Object.assign(this._properties, initialProperties);
      this._propertyManager.hydrate(initialProperties);
    }

    if (definition.simulationClass) {
      try {
        this._simulationInstance = new definition.simulationClass(this);
      } catch (error) {
        console.error(`DeviceInstance failed to instantiate simulation backend for ID "${id}":`, error);
      }
    }
  }

  public get definitionId(): string {
    return this.definition.id;
  }

  public get transform(): ComponentTransform {
    return this._transform;
  }

  public get properties(): ComponentProperties {
    return this._propertiesProxy;
  }

  public get propertyManager(): PropertyManager {
    return this._propertyManager;
  }

  public get ports(): Port[] {
    return this._ports;
  }

  public addPort(port: Port): void {
    this._ports.push(port);
  }

  public get simulationInstance(): any {
    return this._simulationInstance;
  }

  /**
   * Dynamic metadata proxy ensuring runtime-specific metadata overlays static blueprint metadata.
   */
  public get metadata(): Record<string, any> {
    if (!this._metadataProxy) {
      this._metadataProxy = new Proxy(this._metadata, {
        get: (target, prop) => {
          if (typeof prop === 'string') {
            if (prop in target) {
              return target[prop];
            }
            return (this.definition.metadata as any)?.[prop];
          }
          return undefined;
        },
        set: (target, prop, value) => {
          if (typeof prop === 'string') {
            target[prop] = value;
            return true;
          }
          return false;
        },
        ownKeys: (target) => {
          const defKeys = Object.keys(this.definition.metadata || {});
          const instKeys = Object.keys(target);
          return Array.from(new Set([...defKeys, ...instKeys]));
        },
        getOwnPropertyDescriptor: (_target, _prop) => {
          return {
            enumerable: true,
            configurable: true,
            writable: true
          };
        }
      });
    }
    return this._metadataProxy;
  }

  public serialize(): any {
    return {
      id: this.id,
      definitionId: this.definitionId,
      name: this.name,
      transform: {
        position: { ...this._transform.position },
        rotation: this._transform.rotation,
        scale: { ...this._transform.scale }
      },
      properties: this.propertyManager.snapshot(),
      isSelected: this.isSelected,
      visibility: this.visibility,
      locked: this.locked,
      ports: this._ports.map(p => p.serialize())
    };
  }
}
