import { PropertyManager, PropertySchemaEntry } from './PropertyManager';

export interface IPropertyRegistry {
  registerComponent(componentId: string, definitionId: string, schema?: PropertySchemaEntry[]): PropertyManager;
  getManager(componentId: string): PropertyManager | undefined;
  removeManager(componentId: string): void;
  getAllManagers(): PropertyManager[];
}

export class PropertyRegistry implements IPropertyRegistry {
  private readonly managers = new Map<string, PropertyManager>();

  public registerComponent(componentId: string, definitionId: string, schema: PropertySchemaEntry[] = []): PropertyManager {
    const manager = new PropertyManager(componentId, definitionId);
    manager.registerSchema(schema);
    this.managers.set(componentId, manager);
    return manager;
  }

  public getManager(componentId: string): PropertyManager | undefined {
    return this.managers.get(componentId);
  }

  public removeManager(componentId: string): void {
    this.managers.delete(componentId);
  }

  public getAllManagers(): PropertyManager[] {
    return Array.from(this.managers.values());
  }
}
