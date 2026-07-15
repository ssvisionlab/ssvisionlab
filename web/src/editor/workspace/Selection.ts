import { Component } from '../../electronics/component/Component';

/**
 * Handles selection indices for active components on the canvas.
 * Manages selections, deselections, and queries.
 */
export class Selection {
  private readonly selectedIds = new Set<string>();
  private _primarySelectionId: string | null = null;
  private _componentResolver?: () => Component[];
  
  // Forward-compatible architectural hooks for professional CAD features
  private readonly lockedIds = new Set<string>();
  private readonly hiddenIds = new Set<string>();
  private readonly groups = new Map<string, Set<string>>(); // Group ID -> Set of Component IDs

  /**
   * Creates an instance of Selection.
   * 
   * @param onChange Optional callback triggered whenever the selection state changes.
   */
  constructor(private readonly onChange?: () => void) {}

  /**
   * Configures the resolver for mapping selected component IDs back to instances.
   */
  public setComponentResolver(resolver: () => Component[]): void {
    this._componentResolver = resolver;
  }

  /**
   * List of component IDs that are currently selected.
   */
  public get selectedComponentIds(): string[] {
    return Array.from(this.selectedIds);
  }

  /**
   * List of component instances that are currently selected.
   */
  public get selectedComponents(): Component[] {
    if (!this._componentResolver) return [];
    const all = this._componentResolver();
    return all.filter(c => this.selectedIds.has(c.id));
  }

  /**
   * The primary selected component instance.
   */
  public get primarySelection(): Component | null {
    if (!this._primarySelectionId) return null;
    if (!this._componentResolver) return null;
    const all = this._componentResolver();
    return all.find(c => c.id === this._primarySelectionId) || null;
  }

  /**
   * Gets or sets the primary selection ID.
   */
  public get primarySelectionId(): string | null {
    return this._primarySelectionId;
  }

  public setPrimarySelectionId(id: string | null): void {
    if (id === null || this.selectedIds.has(id)) {
      this._primarySelectionId = id;
      this.onChange?.();
    }
  }

  /**
   * Adds a component ID to the selection.
   * Locked components are ignored during selection to prevent modification.
   * 
   * @param id Unique ID of the component.
   */
  public select(id: string): void {
    if (this.isLocked(id)) {
      return;
    }
    if (!this.selectedIds.has(id)) {
      this.selectedIds.add(id);
      this._primarySelectionId = id;
      this.onChange?.();
    } else {
      if (this._primarySelectionId !== id) {
        this._primarySelectionId = id;
        this.onChange?.();
      }
    }
  }

  /**
   * Removes a component ID from the selection.
   * 
   * @param id Unique ID of the component.
   */
  public deselect(id: string): void {
    if (this.selectedIds.has(id)) {
      this.selectedIds.delete(id);
      if (this._primarySelectionId === id) {
        const remaining = Array.from(this.selectedIds);
        this._primarySelectionId = remaining.length > 0 ? remaining[remaining.length - 1] : null;
      }
      this.onChange?.();
    }
  }

  /**
   * Checks if a component ID is selected.
   * 
   * @param id Unique ID of the component.
   * @returns Selection indicator.
   */
  public isSelected(id: string): boolean {
    return this.selectedIds.has(id);
  }

  /**
   * Clears the current selection pool.
   */
  public clear(): void {
    if (this.selectedIds.size > 0) {
      this.selectedIds.clear();
      this._primarySelectionId = null;
      this.onChange?.();
    }
  }

  /**
   * Count of currently selected components.
   */
  public get size(): number {
    return this.selectedIds.size;
  }

  // ==========================================
  // Architectural Hooks for Future CAD Features
  // ==========================================

  /**
   * Locks a component, preventing it from being selected or dragged.
   */
  public lock(id: string): void {
    this.lockedIds.add(id);
    this.deselect(id); // Deselect if already selected
  }

  /**
   * Unlocks a component, permitting selection again.
   */
  public unlock(id: string): void {
    this.lockedIds.delete(id);
  }

  /**
   * Verifies if a component is locked.
   */
  public isLocked(id: string): boolean {
    return this.lockedIds.has(id);
  }

  /**
   * Hides a component from view.
   */
  public hide(id: string): void {
    this.hiddenIds.add(id);
    this.deselect(id); // Deselect if hidden
  }

  /**
   * Shows a hidden component.
   */
  public show(id: string): void {
    this.hiddenIds.delete(id);
  }

  /**
   * Checks if a component is hidden.
   */
  public isHidden(id: string): boolean {
    return this.hiddenIds.has(id);
  }

  /**
   * Creates or adds components to a structural CAD group.
   */
  public addToGroup(groupId: string, id: string): void {
    let group = this.groups.get(groupId);
    if (!group) {
      group = new Set<string>();
      this.groups.set(groupId, group);
    }
    group.add(id);
  }

  /**
   * Removes a component from a structural CAD group.
   */
  public removeFromGroup(groupId: string, id: string): void {
    this.groups.get(groupId)?.delete(id);
  }

  /**
   * Returns all component IDs belonging to a specific group.
   */
  public getGroupComponents(groupId: string): string[] {
    const group = this.groups.get(groupId);
    return group ? Array.from(group) : [];
  }

  // ==========================================================
  // Architectural Hooks for Future CAD Features & Commands
  // ==========================================================

  /**
   * Aligns selected components.
   * @param direction 'left' | 'right' | 'top' | 'bottom' | 'center-h' | 'center-v'
   */
  public alignSelected(direction: 'left' | 'right' | 'top' | 'bottom' | 'center-h' | 'center-v'): void {
    if (process.env.NODE_ENV !== 'production') {
      console.log(`Command Executed: Align ${direction} for components:`, this.selectedComponentIds);
    }
    this.onChange?.();
  }

  /**
   * Distributes selected components evenly.
   * @param axis 'horizontal' | 'vertical'
   */
  public distributeSelected(axis: 'horizontal' | 'vertical'): void {
    if (process.env.NODE_ENV !== 'production') {
      console.log(`Command Executed: Distribute ${axis} for components:`, this.selectedComponentIds);
    }
    this.onChange?.();
  }

  /**
   * Groups selected components into a new structural CAD group.
   */
  public groupSelected(): void {
    const ids = this.selectedComponentIds;
    if (ids.length < 2) return;
    const groupId = `group_${Date.now()}`;
    ids.forEach(id => this.addToGroup(groupId, id));
    if (process.env.NODE_ENV !== 'production') {
      console.log(`Command Executed: Group created with ID ${groupId} for components:`, ids);
    }
    this.onChange?.();
  }

  /**
   * Ungroups any grouped components in the selection.
   */
  public ungroupSelected(): void {
    const ids = this.selectedComponentIds;
    ids.forEach(id => {
      for (const [groupId, group] of this.groups.entries()) {
        if (group.has(id)) {
          this.removeFromGroup(groupId, id);
          if (process.env.NODE_ENV !== 'production') {
            console.log(`Command Executed: Removed component ${id} from group ${groupId}`);
          }
        }
      }
    });
    this.onChange?.();
  }

  /**
   * Locks all selected components.
   */
  public lockSelected(): void {
    const ids = this.selectedComponentIds;
    ids.forEach(id => this.lock(id));
    if (process.env.NODE_ENV !== 'production') {
      console.log(`Command Executed: Locked components:`, ids);
    }
    this.onChange?.();
  }

  /**
   * Unlocks components by ID.
   */
  public unlockComponents(ids: string[]): void {
    ids.forEach(id => this.unlock(id));
    if (process.env.NODE_ENV !== 'production') {
      console.log(`Command Executed: Unlocked components:`, ids);
    }
    this.onChange?.();
  }
}
