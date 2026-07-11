import { Workspace } from '../workspace/Workspace';
import { Component } from '../../electronics/component/Component';
import { ComponentTransform } from '../../electronics/component/ComponentTransform';
import { ComponentProperties } from '../../electronics/component/ComponentProperties';
import { Wire } from '../../types';

export interface Command {
  readonly timestamp: number;
  description(): string;
  execute(): Promise<void> | void;
  undo(): Promise<void> | void;
  redo(): Promise<void> | void;
}

export class CommandManager {
  private undoStack: Command[] = [];
  private redoStack: Command[] = [];
  public readonly maxHistorySize: number = 50;

  constructor(private readonly onHistoryChange?: () => void) {}

  public async execute(command: Command): Promise<void> {
    const result = command.execute();
    if (result instanceof Promise) {
      await result;
    }
    this.undoStack.push(command);
    if (this.undoStack.length > this.maxHistorySize) {
      this.undoStack.shift();
    }
    this.redoStack = []; // Clear redo stack on new command
    this.onHistoryChange?.();
  }

  public async undo(): Promise<void> {
    const command = this.undoStack.pop();
    if (!command) return;

    const result = command.undo();
    if (result instanceof Promise) {
      await result;
    }
    this.redoStack.push(command);
    this.onHistoryChange?.();
  }

  public async redo(): Promise<void> {
    const command = this.redoStack.pop();
    if (!command) return;

    const result = command.redo();
    if (result instanceof Promise) {
      await result;
    }
    this.undoStack.push(command);
    this.onHistoryChange?.();
  }

  public getUndoStack(): Command[] {
    return [...this.undoStack];
  }

  public getRedoStack(): Command[] {
    return [...this.redoStack];
  }

  public clear(): void {
    this.undoStack = [];
    this.redoStack = [];
    this.onHistoryChange?.();
  }
}

export class PlaceComponentCommand implements Command {
  public readonly timestamp = Date.now();

  constructor(
    private readonly workspace: Workspace,
    private readonly componentId: string,
    private readonly definitionId: string,
    private readonly transform: ComponentTransform,
    private readonly properties?: ComponentProperties,
    private readonly metadata?: Record<string, any>,
    private readonly onSelectComponent?: (comp: Component | null) => void,
    private readonly onUpdate?: () => void
  ) {}

  public description(): string {
    return `Place ${this.definitionId}`;
  }

  public async execute(): Promise<void> {
    const component = await this.workspace.componentManager.createComponent(
      this.componentId,
      this.definitionId,
      this.transform,
      this.properties,
      this.metadata
    );
    this.workspace.selection.clear();
    this.workspace.selection.select(this.componentId);
    this.onSelectComponent?.(component);
    this.onUpdate?.();
  }

  public async undo(): Promise<void> {
    this.workspace.componentManager.deleteComponent(this.componentId);
    this.workspace.selection.deselect(this.componentId);
    this.onSelectComponent?.(null);
    this.onUpdate?.();
  }

  public async redo(): Promise<void> {
    await this.execute();
  }
}

export interface MoveItem {
  id: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

export class MoveComponentCommand implements Command {
  public readonly timestamp = Date.now();

  constructor(
    private readonly workspace: Workspace,
    private readonly items: MoveItem[],
    private readonly onUpdate?: () => void
  ) {}

  public description(): string {
    return `Move ${this.items.length} component(s)`;
  }

  public execute(): void {
    this.items.forEach(item => {
      const comp = this.workspace.componentManager.getComponent(item.id);
      if (comp) {
        const transform = comp.transform as any;
        transform.position = { x: item.endX, y: item.endY };
        comp.pins.forEach((pin: any) => {
          const pinDef = pin.definition as any;
          const relativePins = comp.assetReference?.pins || (comp.definition as any).pins || [];
          const match = relativePins.find((p: any) => (p.id || p.name) === pin.name);
          if (match) {
            const localX = match.position?.x ?? match.x ?? 0;
            const localY = match.position?.y ?? match.y ?? 0;
            pinDef.position = {
              x: item.endX + localX,
              y: item.endY + localY
            };
          }
        });
      }
    });
    this.onUpdate?.();
  }

  public undo(): void {
    this.items.forEach(item => {
      const comp = this.workspace.componentManager.getComponent(item.id);
      if (comp) {
        const transform = comp.transform as any;
        transform.position = { x: item.startX, y: item.startY };
        comp.pins.forEach((pin: any) => {
          const pinDef = pin.definition as any;
          const relativePins = comp.assetReference?.pins || (comp.definition as any).pins || [];
          const match = relativePins.find((p: any) => (p.id || p.name) === pin.name);
          if (match) {
            const localX = match.position?.x ?? match.x ?? 0;
            const localY = match.position?.y ?? match.y ?? 0;
            pinDef.position = {
              x: item.startX + localX,
              y: item.startY + localY
            };
          }
        });
      }
    });
    this.onUpdate?.();
  }

  public redo(): void {
    this.execute();
  }
}

export interface DeleteItem {
  id: string;
  definitionId: string;
  transform: ComponentTransform;
  properties: ComponentProperties;
  metadata: Record<string, any>;
}

export class DeleteComponentCommand implements Command {
  public readonly timestamp = Date.now();
  private readonly items: DeleteItem[] = [];

  constructor(
    private readonly workspace: Workspace,
    components: Component[],
    private readonly onSelectComponent?: (comp: Component | null) => void,
    private readonly onUpdate?: () => void
  ) {
    this.items = components.map(c => ({
      id: c.id,
      definitionId: c.definitionId,
      transform: JSON.parse(JSON.stringify(c.transform)),
      properties: JSON.parse(JSON.stringify(c.properties)),
      metadata: JSON.parse(JSON.stringify(c.metadata))
    }));
    const deletedIds = components.map(c => c.id);
    this.deletedWires = workspace.wireManager ? workspace.wireManager.getWires().filter((w: Wire) =>
      deletedIds.includes(w.from) || deletedIds.includes(w.to)
    ) : [];
  }
  private readonly deletedWires: Wire[] = [];

  public description(): string {
    return `Delete ${this.items.length} component(s)`;
  }

  public execute(): void {
    this.items.forEach(item => {
      try {
        this.workspace.componentManager.deleteComponent(item.id);
      } catch (err) {
        console.warn(`Failed to delete component: ${item.id}`, err);
      }
      this.workspace.selection.deselect(item.id);
    });
    this.deletedWires.forEach(w => this.workspace.wireManager?.unregisterWire(w.id));
    this.onSelectComponent?.(null);
    this.onUpdate?.();
  }

  public async undo(): Promise<void> {
    this.workspace.selection.clear();
    const promises = this.items.map(async (item) => {
      const comp = await this.workspace.componentManager.createComponent(
        item.id,
        item.definitionId,
        item.transform,
        item.properties,
        item.metadata
      );
      this.workspace.selection.select(item.id);
      return comp;
    });

    const restored = await Promise.all(promises);
    this.deletedWires.forEach(w => this.workspace.wireManager?.registerWire(w));
    if (restored.length > 0) {
      this.onSelectComponent?.(restored[restored.length - 1]);
    }
    this.onUpdate?.();
  }

  public redo(): void {
    this.execute();
  }
}

export interface DuplicateItem {
  id: string;
  definitionId: string;
  transform: ComponentTransform;
  properties: ComponentProperties;
  metadata: Record<string, any>;
}

export class DuplicateComponentCommand implements Command {
  public readonly timestamp = Date.now();
  private readonly newItems: DuplicateItem[] = [];
  private readonly originalSelectionIds: string[] = [];

  constructor(
    private readonly workspace: Workspace,
    components: Component[],
    private readonly onSelectComponent?: (comp: Component | null) => void,
    private readonly onUpdate?: () => void
  ) {
    this.originalSelectionIds = [...workspace.selection.selectedComponentIds];
    this.newItems = components.map(comp => {
      const newId = `${comp.definitionId}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const offset = workspace.grid.snapSize;
      return {
        id: newId,
        definitionId: comp.definitionId,
        transform: {
          position: {
            x: comp.transform.position.x + offset,
            y: comp.transform.position.y + offset
          },
          rotation: comp.transform.rotation,
          scale: JSON.parse(JSON.stringify(comp.transform.scale))
        },
        properties: JSON.parse(JSON.stringify(comp.properties)),
        metadata: JSON.parse(JSON.stringify(comp.metadata))
      };
    });
  }

  public description(): string {
    return `Duplicate ${this.newItems.length} component(s)`;
  }

  public async execute(): Promise<void> {
    this.workspace.selection.clear();
    const promises = this.newItems.map(async (item) => {
      const comp = await this.workspace.componentManager.createComponent(
        item.id,
        item.definitionId,
        item.transform,
        item.properties,
        item.metadata
      );
      this.workspace.selection.select(item.id);
      return comp;
    });

    const duplicated = await Promise.all(promises);
    if (duplicated.length > 0) {
      this.onSelectComponent?.(duplicated[duplicated.length - 1]);
    }
    this.onUpdate?.();
  }

  public undo(): void {
    this.newItems.forEach(item => {
      try {
        this.workspace.componentManager.deleteComponent(item.id);
      } catch (err) {
        console.warn(`Failed to delete duplicated component during undo: ${item.id}`, err);
      }
    });
    this.workspace.selection.clear();
    this.originalSelectionIds.forEach(id => {
      this.workspace.selection.select(id);
    });
    const remainingIds = this.workspace.selection.selectedComponentIds;
    if (remainingIds.length > 0) {
      const last = this.workspace.componentManager.getComponent(remainingIds[remainingIds.length - 1]);
      this.onSelectComponent?.(last || null);
    } else {
      this.onSelectComponent?.(null);
    }
    this.onUpdate?.();
  }

  public async redo(): Promise<void> {
    await this.execute();
  }
}

export class PlaceWireCommand implements Command {
  public readonly timestamp = Date.now();

  constructor(
    private readonly workspace: Workspace,
    private readonly wire: Wire,
    private readonly onUpdate?: () => void
  ) {}

  public description(): string {
    return `Connect ${this.wire.from}:${this.wire.fromPin} to ${this.wire.to}:${this.wire.toPin}`;
  }

  public execute(): void {
    this.workspace.wireManager.registerWire(this.wire);
    this.workspace.emit('WireCompleted', { wire: this.wire });
    this.onUpdate?.();
  }

  public undo(): void {
    this.workspace.wireManager.unregisterWire(this.wire.id);
    this.workspace.emit('WireDeleted', { wire: this.wire });
    this.onUpdate?.();
  }

  public redo(): void {
    this.execute();
  }
}

export class DeleteWireCommand implements Command {
  public readonly timestamp = Date.now();

  constructor(
    private readonly workspace: Workspace,
    private readonly wire: Wire,
    private readonly onUpdate?: () => void
  ) {}

  public description(): string {
    return `Disconnect ${this.wire.from}:${this.wire.fromPin} from ${this.wire.to}:${this.wire.toPin}`;
  }

  public execute(): void {
    this.workspace.wireManager.unregisterWire(this.wire.id);
    this.workspace.emit('WireDeleted', { wire: this.wire });
    this.onUpdate?.();
  }

  public undo(): void {
    this.workspace.wireManager.registerWire(this.wire);
    this.workspace.emit('WireCompleted', { wire: this.wire });
    this.onUpdate?.();
  }

  public redo(): void {
    this.execute();
  }
}

export interface PropertyDelta {
  componentId: string;
  previousName?: string;
  newName?: string;
  previousTransform?: ComponentTransform;
  newTransform?: ComponentTransform;
  previousProperties?: ComponentProperties;
  newProperties?: ComponentProperties;
  previousMetadata?: Record<string, any>;
  newMetadata?: Record<string, any>;
  previousVisibility?: boolean;
  newVisibility?: boolean;
}

export class UpdateComponentPropertiesCommand implements Command {
  public readonly timestamp = Date.now();

  constructor(
    private readonly workspace: Workspace,
    private readonly deltas: PropertyDelta[],
    private readonly onUpdate?: () => void
  ) {}

  public description(): string {
    return `Edit properties of ${this.deltas.length} component(s)`;
  }

  public execute(): void {
    this.deltas.forEach(delta => {
      const comp = this.workspace.componentManager.getComponent(delta.componentId);
      if (!comp) return;

      if (delta.newName !== undefined) {
        comp.setName(delta.newName);
      }
      if (delta.newTransform !== undefined) {
        const transform = comp.transform as any;
        transform.position = { ...delta.newTransform.position };
        transform.rotation = delta.newTransform.rotation;
        transform.scale = { ...delta.newTransform.scale };
        
        comp.pins.forEach((pin: any) => {
          const pinDef = pin.definition as any;
          const relativePins = comp.assetReference?.pins || (comp.definition as any).pins || [];
          const match = relativePins.find((p: any) => (p.id || p.name) === pin.name);
          if (match) {
            const localX = match.position?.x ?? match.x ?? 0;
            const localY = match.position?.y ?? match.y ?? 0;
            pinDef.position = {
              x: delta.newTransform!.position.x + localX,
              y: delta.newTransform!.position.y + localY
            };
          }
        });
      }
      if (delta.newProperties !== undefined) {
        Object.keys(comp.properties).forEach(key => delete comp.properties[key]);
        Object.assign(comp.properties, JSON.parse(JSON.stringify(delta.newProperties)));
        Object.entries(delta.newProperties).forEach(([key, value]) => {
          this.workspace.emit('DeviceStateChanged', { componentId: comp.id, key, value });
        });
      }
      if (delta.newMetadata !== undefined) {
        Object.keys(comp.metadata).forEach(key => delete comp.metadata[key]);
        Object.assign(comp.metadata, JSON.parse(JSON.stringify(delta.newMetadata)));
      }
      if (delta.newVisibility !== undefined) {
        comp.setVisibility(delta.newVisibility);
      }
    });
    this.onUpdate?.();
  }

  public undo(): void {
    this.deltas.forEach(delta => {
      const comp = this.workspace.componentManager.getComponent(delta.componentId);
      if (!comp) return;

      if (delta.previousName !== undefined) {
        comp.setName(delta.previousName);
      }
      if (delta.previousTransform !== undefined) {
        const transform = comp.transform as any;
        transform.position = { ...delta.previousTransform.position };
        transform.rotation = delta.previousTransform.rotation;
        transform.scale = { ...delta.previousTransform.scale };
        
        comp.pins.forEach((pin: any) => {
          const pinDef = pin.definition as any;
          const relativePins = comp.assetReference?.pins || (comp.definition as any).pins || [];
          const match = relativePins.find((p: any) => (p.id || p.name) === pin.name);
          if (match) {
            const localX = match.position?.x ?? match.x ?? 0;
            const localY = match.position?.y ?? match.y ?? 0;
            pinDef.position = {
              x: delta.previousTransform!.position.x + localX,
              y: delta.previousTransform!.position.y + localY
            };
          }
        });
      }
      if (delta.previousProperties !== undefined) {
        Object.keys(comp.properties).forEach(key => delete comp.properties[key]);
        Object.assign(comp.properties, JSON.parse(JSON.stringify(delta.previousProperties)));
        Object.entries(delta.previousProperties).forEach(([key, value]) => {
          this.workspace.emit('DeviceStateChanged', { componentId: comp.id, key, value });
        });
      }
      if (delta.previousMetadata !== undefined) {
        Object.keys(comp.metadata).forEach(key => delete comp.metadata[key]);
        Object.assign(comp.metadata, JSON.parse(JSON.stringify(delta.previousMetadata)));
      }
      if (delta.previousVisibility !== undefined) {
        comp.setVisibility(delta.previousVisibility);
      }
    });
    this.onUpdate?.();
  }

  public redo(): void {
    this.execute();
  }
}
