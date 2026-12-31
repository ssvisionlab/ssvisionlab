import { Workspace } from '../workspace/Workspace';
import { Component } from '../../electronics/component/Component';
import { ComponentTransform, resolvePinWorldPosition } from '../../electronics/component/ComponentTransform';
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

  public canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  public canRedo(): boolean {
    return this.redoStack.length > 0;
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
          const worldPinPos = resolvePinWorldPosition(comp, { name: pin.name }, this.workspace.viewMode || 'schematic');
          pinDef.position = {
            x: worldPinPos.x,
            y: worldPinPos.y
          };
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
          const worldPinPos = resolvePinWorldPosition(comp, { name: pin.name }, this.workspace.viewMode || 'schematic');
          pinDef.position = {
            x: worldPinPos.x,
            y: worldPinPos.y
          };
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

export interface WireEditSnapshot {
  bendPoints: Array<{ x: number; y: number }>;
  color?: string;
  colorMode?: Wire['colorMode'];
  thickness?: number;
  awg?: number;
  material?: Wire['material'];
  lengthMeters?: number;
  insulationV?: number;
  maxTempC?: number;
}

export class UpdateWireCommand implements Command {
  public readonly timestamp = Date.now();
  private readonly prevState: WireEditSnapshot;
  private readonly nextState: WireEditSnapshot;

  constructor(
    private readonly workspace: Workspace,
    private readonly wireId: string,
    previousState: WireEditSnapshot,
    nextState: WireEditSnapshot,
    private readonly onUpdate?: () => void
  ) {
    this.prevState = {
      bendPoints: (previousState.bendPoints || []).map(p => ({ ...p })),
      color: previousState.color,
      colorMode: previousState.colorMode,
      thickness: previousState.thickness,
      awg: previousState.awg,
      material: previousState.material,
      lengthMeters: previousState.lengthMeters,
      insulationV: previousState.insulationV,
      maxTempC: previousState.maxTempC,
    };
    this.nextState = {
      bendPoints: (nextState.bendPoints || []).map(p => ({ ...p })),
      color: nextState.color,
      colorMode: nextState.colorMode,
      thickness: nextState.thickness,
      awg: nextState.awg,
      material: nextState.material,
      lengthMeters: nextState.lengthMeters,
      insulationV: nextState.insulationV,
      maxTempC: nextState.maxTempC,
    };
  }

  public description(): string {
    return `Edit wire ${this.wireId}`;
  }

  private applySnapshot(snapshot: WireEditSnapshot): void {
    const wire = this.workspace.wireManager.getWire(this.wireId);
    if (!wire) return;
    wire.bendPoints = snapshot.bendPoints.map(p => ({ ...p }));
    if (snapshot.color !== undefined) wire.color = snapshot.color;
    wire.colorMode = snapshot.colorMode;
    if (snapshot.thickness !== undefined) wire.thickness = snapshot.thickness;
    if (snapshot.awg !== undefined) wire.awg = snapshot.awg;
    if (snapshot.material !== undefined) wire.material = snapshot.material;
    wire.lengthMeters = snapshot.lengthMeters;
    if (snapshot.insulationV !== undefined) wire.insulationV = snapshot.insulationV;
    if (snapshot.maxTempC !== undefined) wire.maxTempC = snapshot.maxTempC;
    this.workspace.emit('stateRestore', { reason: 'simulation' });
    this.onUpdate?.();
  }

  public execute(): void {
    this.applySnapshot(this.nextState);
  }

  public undo(): void {
    this.applySnapshot(this.prevState);
  }

  public redo(): void {
    this.execute();
  }
}

export class InsertJunctionOnWireCommand implements Command {
  public readonly timestamp = Date.now();
  private readonly originalWireSnapshot: Wire;
  private readonly wireA: Wire;
  private readonly wireB: Wire;
  private readonly branchWire?: Wire;

  constructor(
    private readonly workspace: Workspace,
    private readonly junctionId: string,
    private readonly position: { x: number; y: number },
    originalWire: Wire,
    beforeBends: Array<{ x: number; y: number }> = [],
    afterBends: Array<{ x: number; y: number }> = [],
    branchFrom?: { componentId: string; pinName: string; color?: string },
    private readonly onSelectComponent?: (comp: Component | null) => void,
    private readonly onUpdate?: () => void
  ) {
    this.originalWireSnapshot = {
      ...originalWire,
      bendPoints: (originalWire.bendPoints || []).map(p => ({ ...p })),
    };

    const inheritedSpecs = {
      awg: originalWire.awg,
      material: originalWire.material,
      insulationV: originalWire.insulationV,
      maxTempC: originalWire.maxTempC,
    };
    const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    this.wireA = {
      id: `wire_${stamp}_a`,
      from: originalWire.from,
      fromPin: originalWire.fromPin,
      to: junctionId,
      toPin: '1',
      startComponentId: originalWire.from,
      startPin: originalWire.fromPin,
      endComponentId: junctionId,
      endPin: '1',
      color: originalWire.color || '#10b981',
      thickness: originalWire.thickness,
      style: originalWire.style || 'solid',
      ...inheritedSpecs,
      segments: [],
      bendPoints: beforeBends.map(p => ({ ...p })),
    };
    this.wireB = {
      id: `wire_${stamp}_b`,
      from: junctionId,
      fromPin: '1',
      to: originalWire.to,
      toPin: originalWire.toPin,
      startComponentId: junctionId,
      startPin: '1',
      endComponentId: originalWire.to,
      endPin: originalWire.toPin,
      color: originalWire.color || '#10b981',
      thickness: originalWire.thickness,
      style: originalWire.style || 'solid',
      ...inheritedSpecs,
      segments: [],
      bendPoints: afterBends.map(p => ({ ...p })),
    };

    if (branchFrom) {
      this.branchWire = {
        id: `wire_${stamp}_t`,
        from: branchFrom.componentId,
        fromPin: branchFrom.pinName,
        to: junctionId,
        toPin: '1',
        startComponentId: branchFrom.componentId,
        startPin: branchFrom.pinName,
        endComponentId: junctionId,
        endPin: '1',
        color: branchFrom.color || originalWire.color || '#10b981',
        thickness: originalWire.thickness,
        style: 'solid',
        ...inheritedSpecs,
        segments: [],
        bendPoints: [],
      };
    }
  }

  public description(): string {
    return `Insert junction on wire ${this.originalWireSnapshot.id}`;
  }

  public async execute(): Promise<void> {
    const comp = await this.workspace.componentManager.createComponent(
      this.junctionId,
      'wire_junction',
      {
        position: { x: this.position.x, y: this.position.y },
        rotation: 0,
        scale: { x: 1, y: 1 },
      },
      {},
      {}
    );
    this.workspace.wireManager.unregisterWire(this.originalWireSnapshot.id);
    this.workspace.wireManager.registerWire(this.wireA);
    this.workspace.wireManager.registerWire(this.wireB);
    if (this.branchWire) {
      this.workspace.wireManager.registerWire(this.branchWire);
    }
    this.workspace.selectedWireId = null;
    this.workspace.selection.clear();
    if (!this.branchWire) {
      this.workspace.selection.select(this.junctionId);
      this.onSelectComponent?.(comp);
    } else {
      this.onSelectComponent?.(null);
    }
    this.workspace.emit('stateRestore', { reason: 'simulation' });
    this.onUpdate?.();
  }

  public undo(): void {
    if (this.branchWire) {
      this.workspace.wireManager.unregisterWire(this.branchWire.id);
    }
    this.workspace.wireManager.unregisterWire(this.wireA.id);
    this.workspace.wireManager.unregisterWire(this.wireB.id);
    try {
      this.workspace.componentManager.deleteComponent(this.junctionId);
    } catch {
      /* ignore */
    }
    this.workspace.selection.deselect(this.junctionId);
    this.workspace.wireManager.registerWire({
      ...this.originalWireSnapshot,
      bendPoints: (this.originalWireSnapshot.bendPoints || []).map(p => ({ ...p })),
    });
    this.onSelectComponent?.(null);
    this.workspace.emit('stateRestore', { reason: 'simulation' });
    this.onUpdate?.();
  }

  public async redo(): Promise<void> {
    await this.execute();
  }
}

export interface PinJunctionSplitPlan {
  junctionId: string;
  position: { x: number; y: number };
  componentId: string;
  pinName: string;
  existingWireIds: string[];
  stubWire: Wire;
}

/**
 * Connects a new wire while enforcing the strict EDA rule:
 * each non-junction component pin connects to AT MOST 1 wire.
 * Whenever a target pin already has >=1 wire attached, this command automatically
 * creates a `wire_junction` node, re-targets existing wire endpoints to the junction,
 * adds a single short stub wire from the pin to the junction, and attaches the new wire
 * to the junction. Fully undoable and redoable.
 */
export class AutoJunctionWireCommand implements Command {
  public readonly timestamp = Date.now();
  private readonly originalWireSnapshots = new Map<string, Wire>();
  private readonly updatedWires = new Map<string, Wire>();

  constructor(
    private readonly workspace: Workspace,
    private readonly splits: PinJunctionSplitPlan[],
    private readonly newWire: Wire,
    private readonly onUpdate?: () => void
  ) {
    // Snapshot every wire that will be re-targeted to an auto-created junction
    const retargetMap = new Map<string, string>(); // "compId::pinName" -> junctionId
    for (const split of splits) {
      retargetMap.set(`${split.componentId}::${split.pinName}`, split.junctionId);
    }

    const touchedWireIds = new Set<string>();
    for (const split of splits) {
      for (const wid of split.existingWireIds) {
        touchedWireIds.add(wid);
      }
    }

    for (const wid of touchedWireIds) {
      const existing = workspace.wireManager.getWire(wid);
      if (!existing) continue;
      this.originalWireSnapshots.set(wid, {
        ...existing,
        bendPoints: (existing.bendPoints || []).map(p => ({ ...p })),
      });

      const next: Wire = {
        ...existing,
        bendPoints: (existing.bendPoints || []).map(p => ({ ...p })),
      };
      const fromJ = retargetMap.get(`${next.from}::${next.fromPin}`);
      if (fromJ) {
        next.from = fromJ;
        next.fromPin = '1';
        next.startComponentId = fromJ;
        next.startPin = '1';
      }
      const toJ = retargetMap.get(`${next.to}::${next.toPin}`);
      if (toJ) {
        next.to = toJ;
        next.toPin = '1';
        next.endComponentId = toJ;
        next.endPin = '1';
      }
      this.updatedWires.set(wid, next);
    }
  }

  public description(): string {
    return `Connect wire with ${this.splits.length} auto-junction(s)`;
  }

  public async execute(): Promise<void> {
    for (const split of this.splits) {
      if (!this.workspace.componentManager.getComponent(split.junctionId)) {
        await this.workspace.componentManager.createComponent(
          split.junctionId,
          'wire_junction',
          {
            position: { x: split.position.x, y: split.position.y },
            rotation: 0,
            scale: { x: 1, y: 1 },
          },
          {},
          {}
        );
      }
    }

    for (const [wid, nextWire] of this.updatedWires.entries()) {
      this.workspace.wireManager.unregisterWire(wid);
      this.workspace.wireManager.registerWire({
        ...nextWire,
        bendPoints: (nextWire.bendPoints || []).map(p => ({ ...p })),
      });
    }

    for (const split of this.splits) {
      this.workspace.wireManager.registerWire({
        ...split.stubWire,
        bendPoints: (split.stubWire.bendPoints || []).map(p => ({ ...p })),
      });
    }

    this.workspace.wireManager.registerWire({
      ...this.newWire,
      bendPoints: (this.newWire.bendPoints || []).map(p => ({ ...p })),
    });

    this.workspace.emit('stateRestore', { reason: 'simulation' });
    this.onUpdate?.();
  }

  public undo(): void {
    this.workspace.wireManager.unregisterWire(this.newWire.id);
    for (const split of this.splits) {
      this.workspace.wireManager.unregisterWire(split.stubWire.id);
    }
    for (const [wid, origWire] of this.originalWireSnapshots.entries()) {
      this.workspace.wireManager.unregisterWire(wid);
      this.workspace.wireManager.registerWire({
        ...origWire,
        bendPoints: (origWire.bendPoints || []).map(p => ({ ...p })),
      });
    }
    for (const split of this.splits) {
      try {
        this.workspace.componentManager.deleteComponent(split.junctionId);
      } catch {
        /* ignore */
      }
      this.workspace.selection.deselect(split.junctionId);
    }
    this.workspace.emit('stateRestore', { reason: 'simulation' });
    this.onUpdate?.();
  }

  public async redo(): Promise<void> {
    await this.execute();
  }
}

export class MergeJunctionCommand implements Command {
  public readonly timestamp = Date.now();
  private readonly junctionSnapshot: DeleteItem;
  private readonly wireASnapshot: Wire;
  private readonly wireBSnapshot: Wire;
  private readonly mergedWire: Wire;

  constructor(
    private readonly workspace: Workspace,
    junction: Component,
    wireA: Wire,
    wireB: Wire,
    private readonly onSelectComponent?: (comp: Component | null) => void,
    private readonly onUpdate?: () => void
  ) {
    this.junctionSnapshot = {
      id: junction.id,
      definitionId: junction.definitionId,
      transform: JSON.parse(JSON.stringify(junction.transform)),
      properties: JSON.parse(JSON.stringify(junction.properties)),
      metadata: JSON.parse(JSON.stringify(junction.metadata)),
    };
    this.wireASnapshot = {
      ...wireA,
      bendPoints: (wireA.bendPoints || []).map(p => ({ ...p })),
    };
    this.wireBSnapshot = {
      ...wireB,
      bendPoints: (wireB.bendPoints || []).map(p => ({ ...p })),
    };

    const endA = wireA.from === junction.id
      ? { compId: wireA.to, pinName: wireA.toPin, bends: [...(wireA.bendPoints || [])].reverse() }
      : { compId: wireA.from, pinName: wireA.fromPin, bends: [...(wireA.bendPoints || [])] };
    const endB = wireB.from === junction.id
      ? { compId: wireB.to, pinName: wireB.toPin, bends: [...(wireB.bendPoints || [])] }
      : { compId: wireB.from, pinName: wireB.fromPin, bends: [...(wireB.bendPoints || [])].reverse() };

    this.mergedWire = {
      id: `wire_merged_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      from: endA.compId,
      fromPin: endA.pinName,
      to: endB.compId,
      toPin: endB.pinName,
      startComponentId: endA.compId,
      startPin: endA.pinName,
      endComponentId: endB.compId,
      endPin: endB.pinName,
      color: wireA.color || wireB.color || '#10b981',
      thickness: wireA.thickness || wireB.thickness,
      style: wireA.style || wireB.style || 'solid',
      awg: wireA.awg ?? wireB.awg,
      material: wireA.material ?? wireB.material,
      insulationV: wireA.insulationV ?? wireB.insulationV,
      maxTempC: wireA.maxTempC ?? wireB.maxTempC,
      segments: [],
      bendPoints: [
        ...endA.bends.map(p => ({ ...p })),
        { x: junction.transform.position.x, y: junction.transform.position.y },
        ...endB.bends.map(p => ({ ...p })),
      ],
    };
  }

  public description(): string {
    return `Merge wires at junction ${this.junctionSnapshot.id}`;
  }

  public execute(): void {
    this.workspace.wireManager.unregisterWire(this.wireASnapshot.id);
    this.workspace.wireManager.unregisterWire(this.wireBSnapshot.id);
    try {
      this.workspace.componentManager.deleteComponent(this.junctionSnapshot.id);
    } catch {
      /* ignore */
    }
    this.workspace.selection.deselect(this.junctionSnapshot.id);
    this.workspace.wireManager.registerWire({
      ...this.mergedWire,
      bendPoints: (this.mergedWire.bendPoints || []).map(p => ({ ...p })),
    });
    this.workspace.selectedWireId = this.mergedWire.id;
    this.onSelectComponent?.(null);
    this.workspace.emit('stateRestore', { reason: 'simulation' });
    this.onUpdate?.();
  }

  public async undo(): Promise<void> {
    this.workspace.wireManager.unregisterWire(this.mergedWire.id);
    if (this.workspace.selectedWireId === this.mergedWire.id) {
      this.workspace.selectedWireId = null;
    }
    const comp = await this.workspace.componentManager.createComponent(
      this.junctionSnapshot.id,
      this.junctionSnapshot.definitionId,
      this.junctionSnapshot.transform,
      this.junctionSnapshot.properties,
      this.junctionSnapshot.metadata
    );
    this.workspace.wireManager.registerWire({
      ...this.wireASnapshot,
      bendPoints: (this.wireASnapshot.bendPoints || []).map(p => ({ ...p })),
    });
    this.workspace.wireManager.registerWire({
      ...this.wireBSnapshot,
      bendPoints: (this.wireBSnapshot.bendPoints || []).map(p => ({ ...p })),
    });
    this.workspace.selection.clear();
    this.workspace.selection.select(comp.id);
    this.onSelectComponent?.(comp);
    this.workspace.emit('stateRestore', { reason: 'simulation' });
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

export interface WireRouteDelta {
  wireId: string;
  previousBendPoints: Array<{ x: number; y: number }>;
  newBendPoints: Array<{ x: number; y: number }>;
}

export class UpdateWiresBatchCommand implements Command {
  public readonly timestamp = Date.now();

  constructor(
    private readonly workspace: Workspace,
    private readonly deltas: readonly WireRouteDelta[],
    private readonly onUpdate?: () => void
  ) {}

  public description(): string {
    return `Auto-route ${this.deltas.length} wire(s)`;
  }

  public execute(): void {
    for (const d of this.deltas) {
      const wire = this.workspace.wireManager?.getWire(d.wireId);
      if (wire) {
        wire.bendPoints = d.newBendPoints.map((p) => ({ ...p }));
      }
    }
    this.onUpdate?.();
  }

  public undo(): void {
    for (const d of this.deltas) {
      const wire = this.workspace.wireManager?.getWire(d.wireId);
      if (wire) {
        wire.bendPoints = d.previousBendPoints.map((p) => ({ ...p }));
      }
    }
    this.onUpdate?.();
  }

  public redo(): void {
    this.execute();
  }
}

export class AutoLayoutCommand implements Command {
  public readonly timestamp = Date.now();

  constructor(
    private readonly workspace: Workspace,
    private readonly moveItems: readonly MoveItem[],
    private readonly wireDeltas: readonly WireRouteDelta[],
    private readonly onUpdate?: () => void
  ) {}

  public description(): string {
    return `Auto-layout ${this.moveItems.length} component(s)`;
  }

  private applyComponentPositions(useEnd: boolean): void {
    for (const item of this.moveItems) {
      const comp = this.workspace.componentManager.getComponent(item.id);
      if (!comp) continue;
      const transform = comp.transform as any;
      transform.position = {
        x: useEnd ? item.endX : item.startX,
        y: useEnd ? item.endY : item.startY,
      };
      comp.pins.forEach((pin: any) => {
        const pinDef = pin.definition as any;
        const worldPinPos = resolvePinWorldPosition(comp, { name: pin.name }, this.workspace.viewMode || 'schematic');
        pinDef.position = { x: worldPinPos.x, y: worldPinPos.y };
      });
    }
  }

  public execute(): void {
    this.applyComponentPositions(true);
    for (const d of this.wireDeltas) {
      const wire = this.workspace.wireManager?.getWire(d.wireId);
      if (wire) {
        wire.bendPoints = d.newBendPoints.map((p) => ({ ...p }));
      }
    }
    this.onUpdate?.();
  }

  public undo(): void {
    this.applyComponentPositions(false);
    for (const d of this.wireDeltas) {
      const wire = this.workspace.wireManager?.getWire(d.wireId);
      if (wire) {
        wire.bendPoints = d.previousBendPoints.map((p) => ({ ...p }));
      }
    }
    this.onUpdate?.();
  }

  public redo(): void {
    this.execute();
  }
}

export interface ClipboardComponentSnapshot {
  sourceId: string;
  definitionId: string;
  transform: ComponentTransform;
  properties: ComponentProperties;
  metadata: Record<string, any>;
}

export interface ClipboardWireSnapshot {
  fromSourceId: string;
  fromPin: string;
  toSourceId: string;
  toPin: string;
  color: string;
  bendPoints?: Array<{ x: number; y: number }>;
}

export interface ClipboardSnapshot {
  components: ClipboardComponentSnapshot[];
  wires: ClipboardWireSnapshot[];
}

/**
 * Pastes a copied group of components and their interconnecting wires at a grid-snapped offset.
 * Remaps all IDs deterministically so Undo/Redo restores the exact pasted subgraph cleanly.
 */
export class PasteClipboardCommand implements Command {
  public readonly timestamp = Date.now();
  private readonly items: DuplicateItem[] = [];
  private readonly wires: Wire[] = [];
  private readonly previousSelectionIds: string[] = [];

  constructor(
    private readonly workspace: Workspace,
    snapshot: ClipboardSnapshot,
    offsetX: number,
    offsetY: number,
    private readonly onSelectComponent?: (comp: Component | null) => void,
    private readonly onUpdate?: () => void
  ) {
    this.previousSelectionIds = [...workspace.selection.selectedComponentIds];
    const idMap = new Map<string, string>();
    const stamp = Date.now();

    snapshot.components.forEach((src, idx) => {
      const rand = Math.random().toString(36).substring(2, 6);
      const newId = `${src.definitionId}_${stamp}_${idx}_${rand}`;
      idMap.set(src.sourceId, newId);
      const rawX = src.transform.position.x + offsetX;
      const rawY = src.transform.position.y + offsetY;
      const snapped = workspace.grid.snapPosition(rawX, rawY);
      this.items.push({
        id: newId,
        definitionId: src.definitionId,
        transform: {
          position: { x: snapped.x, y: snapped.y },
          rotation: src.transform.rotation || 0,
          scale: JSON.parse(JSON.stringify(src.transform.scale || { x: 1, y: 1 })),
        },
        properties: JSON.parse(JSON.stringify(src.properties || {})),
        metadata: JSON.parse(JSON.stringify(src.metadata || {})),
      });
    });

    snapshot.wires.forEach((w, idx) => {
      const fromId = idMap.get(w.fromSourceId);
      const toId = idMap.get(w.toSourceId);
      if (!fromId || !toId) return;
      const rand = Math.random().toString(36).substring(2, 6);
      this.wires.push({
        id: `wire_${stamp}_${idx}_${rand}`,
        from: fromId,
        fromPin: w.fromPin,
        to: toId,
        toPin: w.toPin,
        color: w.color || '#34D399',
        bendPoints: w.bendPoints
          ? w.bendPoints.map((pt) => workspace.grid.snapPosition(pt.x + offsetX, pt.y + offsetY))
          : [],
      } as Wire);
    });
  }

  public description(): string {
    return `Paste ${this.items.length} component(s)`;
  }

  public async execute(): Promise<void> {
    this.workspace.selection.clear();
    this.workspace.selectedWireId = null;

    const created: Component[] = [];
    for (const item of this.items) {
      const comp = await this.workspace.componentManager.createComponent(
        item.id,
        item.definitionId,
        item.transform,
        item.properties,
        item.metadata
      );
      this.workspace.selection.select(item.id);
      created.push(comp);
    }

    if (this.workspace.wireManager) {
      for (const wire of this.wires) {
        this.workspace.wireManager.registerWire(wire);
        this.workspace.emit('WireCompleted', { wire });
      }
    }

    if (created.length > 0) {
      this.onSelectComponent?.(created[created.length - 1]);
    }
    this.onUpdate?.();
  }

  public undo(): void {
    if (this.workspace.wireManager) {
      for (const wire of this.wires) {
        this.workspace.wireManager.unregisterWire(wire.id);
        this.workspace.emit('WireDeleted', { wire });
      }
    }
    for (const item of this.items) {
      try {
        this.workspace.componentManager.deleteComponent(item.id);
      } catch {
        // ignore if already removed
      }
    }
    this.workspace.selection.clear();
    for (const id of this.previousSelectionIds) {
      this.workspace.selection.select(id);
    }
    const lastId = this.previousSelectionIds[this.previousSelectionIds.length - 1];
    this.onSelectComponent?.(lastId ? this.workspace.componentManager.getComponent(lastId) || null : null);
    this.onUpdate?.();
  }

  public async redo(): Promise<void> {
    await this.execute();
  }
}
