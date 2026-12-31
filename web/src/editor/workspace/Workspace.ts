import { Camera } from './Camera';
import { Viewport } from './Viewport';
import { Grid } from './Grid';
import { Selection } from './Selection';
import { ComponentManager } from '../../electronics/component/ComponentManager';
import { ComponentRenderer } from '../../core/services/render/ComponentRenderer';
import { RenderContext } from '../../core/services/render/RenderContext';
import { WorkspaceEventName, WorkspaceEventListener, WorkspaceEvent } from '../../core/events/WorkspaceEvents';
import { CommandManager } from '../commands/Command';
import { ShortcutManager } from './ShortcutManager';
import { Pin } from '../../electronics/component/Pin';
import { WireManager } from '../../electronics/electrical/WireManager';
import { SelectionManager } from './SelectionManager';
import type { WorkspaceViewMode } from '../../electronics/electrical/realWorldModel';
import { buildComponentLabelMap } from './schematicAnnotations';

/**
 * Root coordinate manager representing the core workspace session of the electronic simulator.
 * Orchestrates camera zoom levels, coordinate projections, snapping grids, selections, and dependency-injected render sequences.
 */
export class Workspace {
  public readonly camera = new Camera();
  public readonly viewport: Viewport;
  public readonly grid = new Grid();
  public readonly selection = new Selection(() => {
    this.emit('selectionChange', { selectedIds: this.selection.selectedComponentIds });
  });
  public readonly commandManager = new CommandManager(() => {
    this.emit('historyChange', {});
  });
  public readonly shortcutManager = new ShortcutManager(this);
  public readonly wireManager = new WireManager();
  public selectedWireId: string | null = null;
  public showComponentLabels: boolean = true;
  public viewMode: WorkspaceViewMode = 'schematic';
  
  /**
   * Currently hovered component ID for visual outline rendering.
   */
  public hoveredComponentId: string | null = null;

  /**
   * Component IDs currently being dragged (rendered at 85% opacity, instant 0ms grid snap).
   */
  public draggingComponentIds: string[] = [];

  /**
   * Currently selected pins (supports up to 2 concurrent selected pins).
   */
  public selectedPins: Pin[] = [];

  private readonly eventListeners = new Map<WorkspaceEventName, Set<WorkspaceEventListener>>();

  /**
   * Creates an instance of Workspace.
   * 
   * @param componentManager Dependency-injected component manager.
   * @param componentRenderer Dependency-injected renderer engine.
   */
  constructor(
    public readonly componentManager: ComponentManager,
    public readonly componentRenderer: ComponentRenderer
  ) {
    this.viewport = new Viewport(this.camera);
    this.selection.setComponentResolver(() => this.componentManager.getAllComponents());
  }

  /**
   * Subscribes a listener to Workspace events.
   * 
   * @param event The event classification.
   * @param listener The callback handler.
   * @returns Unsubscription function.
   */
  public addEventListener(event: WorkspaceEventName, listener: WorkspaceEventListener): () => void {
    let set = this.eventListeners.get(event);
    if (!set) {
      set = new Set();
      this.eventListeners.set(event, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
    };
  }

  /**
   * Broadcasts a WorkspaceEvent to registered listeners.
   * 
   * @param event Event classification name.
   * @param details Key-value parameters.
   */
  public emit(event: WorkspaceEventName, details: Record<string, any>): void {
    const set = this.eventListeners.get(event);
    if (set) {
      const workspaceEvent: WorkspaceEvent = {
        type: event,
        target: this,
        timestamp: Date.now(),
        details
      };
      for (const listener of set) {
        try {
          listener(workspaceEvent);
        } catch (error) {
          console.error(`Error notifying workspace event listener for "${event}":`, error);
        }
      }
    }
  }

  /**
   * Runs a complete rendering frame of the workspace components.
   * Synchronizes active components, checks selection status, and forwards viewport parameters.
   * 
   * @param renderTargetContainer The rendering root target container.
   * @param getLayerContainer Callback returning container elements for specified layers.
   */
  public updateRender(renderTargetContainer: any, getLayerContainer: (layerName: string) => any): void {
    const components = this.componentManager.getAllComponents();
    
    // Sync components list inside the component renderer
    this.componentRenderer.sync(components);

    // Apply workspace selections onto component model states
    components.forEach(comp => {
      comp.setSelected(this.selection.isSelected(comp.id));
    });

    const context: RenderContext = {
      container: renderTargetContainer,
      viewport: {
        translation: { x: 0, y: 0 },
        rotation: 0,
        scale: 1
      },
      layering: {
        getLayerContainer
      },
      options: {
        selectedComponentIds: this.selection.selectedComponentIds,
        hoveredComponentId: this.hoveredComponentId,
        draggingComponentIds: this.draggingComponentIds,
        highlightedComponentIds: (() => {
          const raw: unknown[] = Array.isArray((this as any).highlightedComponentIds)
            ? (this as any).highlightedComponentIds
            : [];
          if (raw.length === 0) return [];
          const tokenSet = new Set(raw.map((t) => String(t || '').trim().toUpperCase()).filter(Boolean));
          const labelMap = buildComponentLabelMap(components);
          const resolved = new Set<string>(raw.map((t) => String(t || '').trim()).filter(Boolean));
          for (const comp of components) {
            const refUpper = String(labelMap.get(comp.id)?.reference || '').trim().toUpperCase();
            const nameUpper = String(comp.name || '').trim().toUpperCase();
            if (tokenSet.has(comp.id.toUpperCase()) || (refUpper && tokenSet.has(refUpper)) || (nameUpper && tokenSet.has(nameUpper))) {
              resolved.add(comp.id);
            }
          }
          return Array.from(resolved);
        })(),
        viewMode: this.viewMode,
        workspace: this
      }
    };

    // Execute drawing passes
    this.componentRenderer.render(context);
  }

  public hoveredPin: Pin | null = null;

  /**
   * Handle hover interaction for a pin.
   */
  public hoverPin(pin: Pin, isHovered: boolean): void {
    pin.setHovered(isHovered);
    if (isHovered) {
      this.hoveredPin = pin;
    } else if (this.hoveredPin === pin) {
      this.hoveredPin = null;
    }
    this.emit('pinInteractionChange', { pin, isHovered });
    this.emit('PinHovered', { pin, isHovered });
  }

  /**
   * Handle select interaction for a pin.
   * Limits selection to up to 2 concurrently selected pins.
   */
  public selectPin(pin: Pin): void {
    const selectionManager = SelectionManager.getInstance();

    if (this.selectedPins.includes(pin)) {
      // Toggle selection: deselect if already selected
      this.selectedPins = this.selectedPins.filter(p => p !== pin);
      pin.setSelected(false);
      selectionManager.deselectPin(pin);
      this.emit('pinSelectionChange', { selectedPins: this.selectedPins });
      return;
    }

    if (this.selectedPins.length >= 2) {
      const oldest = this.selectedPins.shift();
      if (oldest) {
        oldest.setSelected(false);
        selectionManager.deselectPin(oldest);
      }
    }

    this.selectedPins.push(pin);
    pin.setSelected(true);
    selectionManager.selectPin(pin);
    this.emit('pinSelectionChange', { selectedPins: this.selectedPins });
    this.emit('PinSelected', { pin });
  }

  /**
   * Clears the active pin selection.
   */
  public clearPinSelection(): void {
    if (this.selectedPins.length > 0) {
      this.selectedPins.forEach(p => p.setSelected(false));
      this.selectedPins = [];
      SelectionManager.getInstance().clearPinSelection();
      this.emit('pinSelectionChange', { selectedPins: [] });
    }
  }

  /**
   * Reset offsets, selections, and clear components.
   */
  public reset(): void {
    this.clearPinSelection();
    SelectionManager.getInstance().clearPinSelection();
    this.selection.clear();
    this.camera.reset();
    this.componentManager.clear();
    this.commandManager.clear();
    this.wireManager.clear();
    this.selectedWireId = null;
    this.emit('stateRestore', { reason: 'reset' });
  }
}
