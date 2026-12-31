import { Component } from './Component';
import { ComponentTransform } from './ComponentTransform';
import { ComponentProperties } from './ComponentProperties';
import { SerializedComponent } from './ComponentState';
import { ComponentRegistry } from './ComponentRegistry';
import { AssetLoader } from '../../core/services/AssetLoader';
import { PinManager } from './PinManager';
import { ComponentFactory } from './ComponentFactory';
import { GenericComponentDefinitionLoader } from '../../core/registry/GenericComponentDefinitionLoader';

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
    initialMetadata?: Record<string, any>
  ): Promise<Component> {
    if (this.componentsMap.has(id)) {
      throw new Error(`Cannot register component: Component with ID "${id}" is already registered.`);
    }

    // Resolve component definition, loading on demand if background library preload has not finished yet
    let definition = this.registry.getComponent(definitionId);
    if (!definition) {
      await GenericComponentDefinitionLoader.getInstance().ensureComponentRegistered(
        this.registry,
        definitionId
      );
      definition = this.registry.getComponent(definitionId);
    }
    if (!definition) {
      throw new Error(`Cannot create component: Definition ID "${definitionId}" is not registered.`);
    }

    // Re-check after awaiting definition load in case another call registered the same instance ID
    if (this.componentsMap.has(id)) {
      throw new Error(`Cannot register component: Component with ID "${id}" is already registered.`);
    }

    // Load component library package only if definition lacks inline SVG or pin definitions
    let pkg;
    const defMeta = (definition as any).metadata || {};
    const hasInlineSvg = typeof (definition as any).componentSvg === 'string' && (definition as any).componentSvg.trim().startsWith('<svg');
    const hasInlinePins = Array.isArray((definition as any).pins) && (definition as any).pins.length > 0;
    if (!defMeta.catalogIc && !defMeta.isCustomIc && (!hasInlineSvg || !hasInlinePins)) {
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

    // Re-check after optional asset load
    if (this.componentsMap.has(id)) {
      throw new Error(`Cannot register component: Component with ID "${id}" is already registered.`);
    }

    // Delegate instantiation and default property & pin initialization to the ComponentFactory
    const component = ComponentFactory.create(
      definition,
      transform,
      initialProperties,
      pkg,
      id
    );

    // Preserve pinned custom IC snapshots, catalog IC shells, and caller-supplied metadata on the instance
    if (initialMetadata || defMeta.customIcSnapshot || defMeta.isCustomIc || defMeta.catalogIc) {
      const mergedMeta: Record<string, any> = {
        ...component.metadata,
        ...(defMeta.catalogIc
          ? {
              catalogIc: true,
              icId: defMeta.icId || definition.id,
              ...(defMeta.icVersion !== undefined ? { icVersion: defMeta.icVersion } : {}),
              displayName: definition.displayName,
              renderType: defMeta.renderType || 'ic_box',
              ports: Array.isArray(defMeta.ports)
                ? JSON.parse(JSON.stringify(defMeta.ports))
                : [],
            }
          : {}),
        ...(defMeta.isCustomIc
          ? {
              isCustomIc: true,
              renderType: defMeta.renderType || 'ic_box',
              customIcId: defMeta.customIcId,
              customIcVersion: defMeta.customIcVersion,
              customIcAuthor: defMeta.customIcAuthor,
              ...(defMeta.customIcAuthorId !== undefined ? { customIcAuthorId: defMeta.customIcAuthorId } : {}),
              customIcVisibility: defMeta.customIcVisibility,
              customIcVerified: defMeta.customIcVerified,
              ...(defMeta.customIcRef
                ? { customIcRef: JSON.parse(JSON.stringify(defMeta.customIcRef)) }
                : {}),
              customIcSnapshot: defMeta.customIcSnapshot
                ? JSON.parse(JSON.stringify(defMeta.customIcSnapshot))
                : undefined,
            }
          : {}),
        ...(initialMetadata ? JSON.parse(JSON.stringify(initialMetadata)) : {}),
      };
      Object.assign(component.metadata, mergedMeta);
    }

    // Register pins in global PinManager, rolling back on failure to avoid orphaned pins
    const registeredPinIds: string[] = [];
    try {
      for (const pin of component.pins) {
        this.pinManager.registerPin(pin);
        registeredPinIds.push(pin.id);
      }
    } catch (err) {
      for (const pinId of registeredPinIds) {
        try {
          this.pinManager.unregisterPin(pinId);
        } catch {
          // Ignore rollback errors
        }
      }
      throw err;
    }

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
