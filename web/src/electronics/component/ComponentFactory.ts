import { ComponentInstance } from './ComponentInstance';
import { ComponentDefinition } from './ComponentDefinition';
import { ComponentTransform } from './ComponentTransform';
import { ComponentProperties } from './ComponentProperties';
import { ComponentPackage } from '../../core/services/AssetTypes';
import { Pin } from './Pin';
import { PinDefinition } from './PinDefinition';
import { SymbolScale, classifyComponentToFamily } from '../../core/symbols';
import { resolveComponentRenderScale } from '../../editor/workspace/schematicTheme';

/**
 * Factory class responsible for creating, cloning, serializing, and deserializing component instances.
 */
export class ComponentFactory {
  private static instanceCounter = 0;

  /**
   * Generates a unique, collision-resistant identifier for a component instance.
   */
  public static generateId(definitionId: string): string {
    this.instanceCounter++;
    const rand = Math.random().toString(36).substring(2, 9);
    return `${definitionId}_${Date.now()}_${this.instanceCounter}_${rand}`;
  }

  /**
   * Instantiates a new ComponentInstance from a ComponentDefinition template.
   */
  public static create(
    definition: ComponentDefinition,
    transform?: ComponentTransform,
    properties?: ComponentProperties,
    pkg?: ComponentPackage,
    customId?: string
  ): ComponentInstance {
    const id = customId || this.generateId(definition.id);

    // Unify and apply the family scale factor from the Golden Symbol System,
    // clamping multi-pin ICs strictly to 1:1 so leads, pins, and wires never drift.
    const family = classifyComponentToFamily(definition.id);
    const pinCount = (definition as any).pins?.length || 2;
    const renderType = String((definition as any).metadata?.renderType || (definition as any).manifest?.renderType || '');
    const rawScaleFactor = SymbolScale.getFamilyScaleFactor(family, pinCount);
    const clampedDefault = resolveComponentRenderScale(
      definition.id,
      String((definition as any).categoryId || ''),
      pinCount,
      { x: rawScaleFactor, y: rawScaleFactor },
      renderType
    );

    let componentTransform: ComponentTransform;
    if (transform) {
      const requested = {
        x: transform.scale && transform.scale.x !== 1 ? transform.scale.x : clampedDefault.x,
        y: transform.scale && transform.scale.y !== 1 ? transform.scale.y : clampedDefault.y,
      };
      const finalScale = resolveComponentRenderScale(
        definition.id,
        String((definition as any).categoryId || ''),
        pinCount,
        requested,
        renderType
      );
      componentTransform = {
        position: transform.position || { x: 0, y: 0 },
        rotation: transform.rotation || 0,
        scale: finalScale
      };
    } else {
      componentTransform = {
        position: { x: 0, y: 0 },
        rotation: 0,
        scale: clampedDefault
      };
    }

    // Safely resolve runtime properties using definition metadata defaults if needed
    const runtimeProperties: ComponentProperties = {};
    const INTERNAL_DEF_META_KEYS = new Set([
      'catalogIc',
      'icId',
      'icVersion',
      'dbId',
      'inspectable',
      'verified',
      'visibility',
      'displayName',
      'renderType',
      'ports',
      'defaultParams',
      'paramSchema',
      'schematic',
      'physical',
      'limits',
      'catalogSource',
      'catalogCategory',
      'sortOrder',
      'partNumber',
      'icPartNumber',
      'electrical',
      'isCustomIc',
      'customIcId',
      'customIcVersion',
      'customIcAuthor',
      'customIcAuthorId',
      'customIcVisibility',
      'customIcVerified',
      'customIcStarsCount',
      'customIcIsStarred',
      'customIcRef',
      'customIcSnapshot',
    ]);
    const defMeta = (definition as any).metadata;
    if (defMeta && typeof defMeta === 'object') {
      if (defMeta.defaultParams && typeof defMeta.defaultParams === 'object') {
        Object.assign(runtimeProperties, defMeta.defaultParams);
      }
      for (const [key, val] of Object.entries(defMeta)) {
        if (INTERNAL_DEF_META_KEYS.has(key)) continue;
        if (val && typeof val === 'object' && 'value' in val) {
          runtimeProperties[key] = (val as any).value;
        } else {
          runtimeProperties[key] = val;
        }
      }
    }

    if (properties) {
      Object.assign(runtimeProperties, properties);
    }

    const instance = new ComponentInstance(
      id,
      definition,
      componentTransform,
      runtimeProperties,
      pkg
    );

    // Register terminal pins dynamically from package pins, falling back to definition pins
    const pinsToRegister = (pkg && pkg.pins)
      ? pkg.pins.map((p: any) => ({ id: p.id, x: p.position?.x ?? 0, y: p.position?.y ?? 0, electricalType: p.electricalType }))
      : ((definition as any).pins
        ? (definition as any).pins.map((p: any) => ({
            id: p.id || p.name,
            x: p.position?.x ?? 0,
            y: p.position?.y ?? 0,
            electricalType: p.type || 'passive'
          }))
        : []);

    pinsToRegister.forEach((pinDef: any) => {
      const fullPinDef: PinDefinition = {
        id: `${id}_${pinDef.id}`,
        name: pinDef.id,
        position: { x: pinDef.x, y: pinDef.y },
        rotation: 0,
        electricalType: pinDef.electricalType as any,
        direction: 'passive',
        voltageLimits: { min: 0, max: 5.0 },
        parentComponentId: id
      };

      const pin = new Pin(fullPinDef);
      instance.addPin(pin);
    });

    return instance;
  }

  /**
   * Creates a deep clone of a ComponentInstance with a new unique ID.
   * Copies over properties, transform, lock status, visibility, and pin state.
   */
  public static clone(instance: ComponentInstance): ComponentInstance {
    const clonedProperties = { ...instance.properties };
    const clonedTransform: ComponentTransform = {
      position: { ...instance.transform.position },
      rotation: instance.transform.rotation,
      scale: { ...instance.transform.scale }
    };

    const cloneInstance = this.create(
      instance.definition,
      clonedTransform,
      clonedProperties,
      instance.assetReference
    );

    cloneInstance.setName(`${instance.name} (Copy)`);
    cloneInstance.setVisibility(instance.visibility);
    cloneInstance.setLocked(instance.locked);

    // Deep copy current pin status
    instance.pins.forEach((oldPin, idx) => {
      const newPin = cloneInstance.pins[idx];
      if (newPin) {
        newPin.setConnected(oldPin.isConnected);
        newPin.setVoltage(oldPin.currentVoltage);
        if (oldPin.gpioMode) {
          newPin.setGPIOMode(oldPin.gpioMode);
        }
      }
    });

    return cloneInstance;
  }

  /**
   * Serializes a component instance into a standard JSON format ready for save or sync.
   */
  public static serialize(instance: ComponentInstance): any {
    return {
      id: instance.id,
      definitionId: instance.definitionId,
      name: instance.name,
      transform: {
        position: { ...instance.transform.position },
        rotation: instance.transform.rotation,
        scale: { ...instance.transform.scale }
      },
      properties: { ...instance.properties },
      isSelected: instance.isSelected,
      visibility: instance.visibility,
      locked: instance.locked,
      pins: instance.pins.map(pin => pin.serialize())
    };
  }

  /**
   * Reconstructs a ComponentInstance from a serialized state.
   */
  public static deserialize(
    serialized: any,
    definition: ComponentDefinition,
    pkg?: ComponentPackage
  ): ComponentInstance {
    const transform: ComponentTransform = serialized.transform;
    const properties: ComponentProperties = serialized.properties;

    const instance = new ComponentInstance(
      serialized.id,
      definition,
      transform,
      properties,
      pkg
    );

    instance.setName(serialized.name);
    instance.setSelected(serialized.isSelected || false);
    instance.setVisibility(serialized.visibility !== undefined ? serialized.visibility : true);
    instance.setLocked(serialized.locked || false);

    // Deserialize pin states
    if (serialized.pins && Array.isArray(serialized.pins)) {
      serialized.pins.forEach((pinData: any) => {
        const pin = Pin.deserialize(pinData);
        instance.addPin(pin);
      });
    }

    return instance;
  }
}
