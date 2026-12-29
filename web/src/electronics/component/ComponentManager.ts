import { Component } from './Component';
import { ComponentTransform } from './ComponentTransform';
import { ComponentProperties } from './ComponentProperties';
import { SerializedComponent } from './ComponentState';
import { ComponentRegistry } from './ComponentRegistry';
import { AssetLoader } from '../../core/services/AssetLoader';
import { PinManager } from './PinManager';
import { ComponentFactory } from './ComponentFactory';

/**
 * Manager class coordinating Component runtime instantiation, lifecycle events, and dependency mapping.
 * Uses Dependency Injection to integrate with the Registry, Asset Loader, and Pin Engine.
 */
export class ComponentManager {
  private readonly componentsMap = new Map<string, Component>();

  /**
   * Creates an instance of ComponentManager.
   * 
   * @param registry Component definition registry.
   * @param assetLoader Dynamic package asset downloader/loader.
   * @param pinManager Global Pin management engine.
   */
  constructor(
    private readonly registry: ComponentRegistry,
    private readonly assetLoader: AssetLoader,
    private readonly pinManager: PinManager
  ) {}

  public getRegistry(): ComponentRegistry {
    return this.registry;
  }

  /**
   * Spawns a component dynamically on the canvas.
   * Pulls structural specifications from the registry, downloads vector layouts via asset loader,
   * registers connection terminal nodes, and prepares simulation execution models.
   * 
   * @param id Unique ID of the component instance on canvas.
   * @param definitionId Key pointing to registered component definition blueprint.
   * @param transform Positional transform layout parameters.
   * @param initialProperties Initial operating settings.
   * @param initialMetadata Contextual metadata parameters.
   */
  public async createComponent(
    id: string,
    definitionId: string,
    transform: ComponentTransform,
    initialProperties?: ComponentProperties,
    _initialMetadata?: Record<string, any>
  ): Promise<Component> {
    if (this.componentsMap.has(id)) {
      throw new Error(`Cannot register component: Component with ID "${id}" is already registered.`);
    }

    // Resolve component definition
    const definition = this.registry.getComponent(definitionId);
    if (!definition) {
      throw new Error(`Cannot create component: Definition ID "${definitionId}" is not registered.`);
    }

    // Load component library package only if definition lacks inline SVG or pin definitions
    let pkg;
    const hasInlineSvg = typeof (definition as any).componentSvg === 'string' && (definition as any).componentSvg.trim().startsWith('<svg');
    const hasInlinePins = Array.isArray((definition as any).pins) && (definition as any).pins.length > 0;
    if (!hasInlineSvg || !hasInlinePins) {
      try {
        const getCategoryFolder = (catId: string): string => {
          const id = (catId || 'passive').toLowerCase();
          if (id === 'passives' || id === 'passive') return 'passive';
          if (id === 'logic') return 'logic';
          if (id === 'mcus' || id === 'mcu') return 'mcu';
          if (id === 'fpgas' || id === 'fpga') return 'fpga';
          if (id === 'mixedsignal' || id === 'mixed_signal') return 'mixed_signal';
          if (id === 'analogics' || id === 'analog') return 'analog';
          return id;
        };
        const catFolder = getCategoryFolder(definition.categoryId);
        pkg = await this.assetLoader.loadPackage(`./component-library/${catFolder}/${definitionId}`);
      } catch {
        // Gracefully fall back to registry definition fields
      }
    }

    // Delegate instantiation and default property & pin initialization to the ComponentFactory
    const component = ComponentFactory.create(
      definition,
      transform,
      initialProperties,
      pkg,
      id
    );

    // Register pins in global PinManager
    component.pins.forEach(pin => {
      this.pinManager.registerPin(pin);
    });

    this.componentsMap.set(id, component);
    return component;
  }

  /**
   * Deletes a component instance and unregisters all associated connection terminal pins.
   * 
   * @param id Unique ID of the component.
   */
  public deleteComponent(id: string): void {
    const component = this.componentsMap.get(id);
    if (!component) {
      throw new Error(`Cannot delete component: Component with ID "${id}" is not registered.`);
    }

    // Evict all pins associated with this component
    component.pins.forEach(pin => {
      this.pinManager.unregisterPin(pin.id);
    });

    this.componentsMap.delete(id);
  }

  /**
   * Retrieves a Component by ID.
   * 
   * @param id Unique ID of the component.
   * @returns Component instance or undefined if not found.
   */
  public getComponent(id: string): Component | undefined {
    return this.componentsMap.get(id);
  }

  /**
   * Retrieves all components currently registered.
   * 
   * @returns List of Components.
   */
  public getAllComponents(): Component[] {
    return Array.from(this.componentsMap.values());
  }

  /**
   * Serializes all component instances currently active on the canvas.
   * 
   * @returns List of SerializedComponents.
   */
  public serialize(): SerializedComponent[] {
    return this.getAllComponents().map(comp => ComponentFactory.serialize(comp));
  }

  /**
   * Evicts all component instances and clears the active simulation canvas.
   */
  public clear(): void {
    const ids = Array.from(this.componentsMap.keys());
    ids.forEach(id => this.deleteComponent(id));
  }
}
