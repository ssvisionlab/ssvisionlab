import {
  Tool,
  ToolContext,
  ToolPointerEvent,
  ToolMouseEvent,
  ToolKeyEvent,
  ToolOverlay,
  SelectionBoxOverlay,
} from './Tool';
import { Component } from '../../electronics/component/Component';
import { getComponentWorkspaceBounds, resolvePinWorldPosition } from '../../electronics/component/ComponentTransform';
import { MoveComponentCommand } from '../commands/Command';

const getWireIdFromElement = (element: Element | null): string | null => {
  let curr: Element | null = element;
  while (curr && curr.tagName && curr.tagName.toLowerCase() !== 'svg') {
    if (curr.id && curr.id.startsWith('wire_')) {
      return curr.id;
    }
    if (curr.classList && curr.classList.contains('wire-group')) {
      const path = curr.querySelector('path');
      if (path && path.id && path.id.startsWith('wire_')) {
        return path.id;
      }
    }
    curr = curr.parentElement;
  }
  return null;
};

/**
 * SelectionTool handles all selection-related workspace interactions:
 *
 *  • Click on a component to select it
 *  • Ctrl+Click to toggle (add/remove) selection
 *  • Click on empty canvas to deselect
 *  • Drag to move selected components (with grid snapping)
 *  • Rubber-band (selection box) drag to area-select
 *  • Double-click on a Switch to toggle its state
 *  • Escape to cancel an active drag or selection box
 *
 * This was previously inline in WorkspaceView.  WorkspaceView now delegates
 * to ToolManager → SelectionTool for all the above interactions.
 */
export class SelectionTool implements Tool {
  readonly name = 'select';

  // ---- Drag state ----
  private draggedComponents: { comp: Component; startX: number; startY: number }[] = [];
  private dragStart = { x: 0, y: 0 };
  private clickedAlreadySelected = false;
  private hasDragged = false;

  // ---- Selection box state ----
  private selectionBox: { startX: number; startY: number; endX: number; endY: number } | null = null;
  private isSelectingBox = false;
  private selectionBoxStart = { x: 0, y: 0 };

  // ---- Lifecycle ----

  activate(_ctx: ToolContext): void {
    // SelectionTool is the default tool – no initialisation needed.
  }

  deactivate(ctx: ToolContext): void {
    this.cancelDrag(ctx);
    this.cancelSelectionBox();
  }

  // ---- Pointer events ----

  pointerDown(ctx: ToolContext, e: ToolPointerEvent): void {
    if (e.button !== 0) return; // Only left click

    const { workspace } = ctx;
    const isCtrlPressed = e.ctrlKey || e.metaKey;
    const targetComponent = ctx.getComponentFromElement(e.target as Element);

    if (targetComponent) {
      // ---- Click on component ----
      this.clickedAlreadySelected = workspace.selection.isSelected(targetComponent.id);
      this.hasDragged = false;

      if (isCtrlPressed) {
        // Toggle selection
        if (workspace.selection.isSelected(targetComponent.id)) {
          workspace.selection.deselect(targetComponent.id);
        } else {
          workspace.selection.select(targetComponent.id);
        }

        // Update property panel to the last active selected component
        const selectedIds = workspace.selection.selectedComponentIds;
        if (selectedIds.length > 0) {
          const comp = workspace.componentManager.getComponent(selectedIds[selectedIds.length - 1]);
          ctx.onSelectComponent(comp || null);
        } else {
          ctx.onSelectComponent(null);
        }
      } else {
        // If not already selected, clear previous and select this one immediately
        if (!this.clickedAlreadySelected) {
          workspace.selection.clear();
          workspace.selectedWireId = null;
          workspace.selection.select(targetComponent.id);
          ctx.onSelectComponent(targetComponent);
        }
      }

      // Initialise multi-drag references for all selected components
      const coords = ctx.getRelativeCoords(e.clientX, e.clientY);
      const worldPos = workspace.viewport.screenToWorld(coords.x, coords.y);
      this.dragStart = { x: worldPos.x, y: worldPos.y };

      const selectedComps = workspace.componentManager.getAllComponents().filter(
        c => workspace.selection.isSelected(c.id)
      );

      this.draggedComponents = selectedComps.map(comp => ({
        comp,
        startX: comp.transform.position.x,
        startY: comp.transform.position.y,
      }));

      ctx.capturePointer(e.pointerId);
      e.stopPropagation();
      ctx.onUpdate();

    } else {
      const targetWireId = getWireIdFromElement(e.target as Element);
      if (targetWireId) {
        // ---- Click on wire ----
        workspace.selection.clear();
        workspace.selectedWireId = targetWireId;
        ctx.onSelectComponent(null);
        ctx.onUpdate();
        e.stopPropagation();
      } else {
        // ---- Left click on empty workspace → start selection box ----
        this.isSelectingBox = true;
        const coords = ctx.getRelativeCoords(e.clientX, e.clientY);
        const worldPos = workspace.viewport.screenToWorld(coords.x, coords.y);
        this.selectionBoxStart = { x: worldPos.x, y: worldPos.y };
        this.selectionBox = {
          startX: worldPos.x,
          startY: worldPos.y,
          endX: worldPos.x,
          endY: worldPos.y,
        };

        if (!isCtrlPressed) {
          workspace.selection.clear();
          workspace.selectedWireId = null;
          ctx.onSelectComponent(null);
        }

        ctx.capturePointer(e.pointerId);
        ctx.onUpdate();
      }
    }
  }

  pointerMove(ctx: ToolContext, e: ToolPointerEvent): void {
    const { workspace } = ctx;
    const coords = ctx.getRelativeCoords(e.clientX, e.clientY);
    const worldPos = workspace.viewport.screenToWorld(coords.x, coords.y);

    // ---- Hover tracking (when no active interaction) ----
    if (this.draggedComponents.length === 0 && !this.isSelectingBox) {
      const hoveredComp = ctx.getComponentFromElement(e.target as Element);
      const nextHoveredId = hoveredComp ? hoveredComp.id : null;
      if (workspace.hoveredComponentId !== nextHoveredId) {
        workspace.hoveredComponentId = nextHoveredId;
        ctx.onUpdate();
      }
      return;
    }

    if (this.draggedComponents.length > 0) {
      // ---- Dragging all selected components ----
      const dx = worldPos.x - this.dragStart.x;
      const dy = worldPos.y - this.dragStart.y;

      if (!this.hasDragged && Math.hypot(dx, dy) > 4) {
        this.hasDragged = true;
      }

      if (!this.hasDragged) {
        return;
      }

      const movedIds = new Set(this.draggedComponents.map(item => item.comp.id));
      workspace.draggingComponentIds = Array.from(movedIds);
      if (workspace.wireManager) {
        for (const w of workspace.wireManager.getWires()) {
          if ((movedIds.has(w.from) || movedIds.has(w.to)) && w.bendPoints && w.bendPoints.length > 0) {
            w.bendPoints = [];
          }
        }
      }

      this.draggedComponents.forEach(item => {
        const newX = item.startX + dx;
        const newY = item.startY + dy;
        const snappedPos = workspace.grid.snapPosition(newX, newY);

        // Mutate coordinates directly
        const transform = item.comp.transform as any;
        transform.position = { x: snappedPos.x, y: snappedPos.y };

        // Update pin world positions accurately (accounting for SVG center & rotation)
        item.comp.pins.forEach(pin => {
          const pinDef = pin.definition as any;
          const worldPinPos = resolvePinWorldPosition(item.comp, { name: pin.name }, workspace.viewMode || 'schematic');
          pinDef.position = {
            x: worldPinPos.x,
            y: worldPinPos.y,
          };
        });
      });

      ctx.onUpdate();
    } else if (this.isSelectingBox) {
      // ---- Update selection box extents ----
      if (this.selectionBox) {
        this.selectionBox = {
          ...this.selectionBox,
          endX: worldPos.x,
          endY: worldPos.y,
        };
      }
      ctx.onUpdate();
    }
  }

  pointerUp(ctx: ToolContext, e: ToolPointerEvent): void {
    const { workspace } = ctx;
    const isCtrlPressed = e.ctrlKey || e.metaKey;

    ctx.releasePointer(e.pointerId);

    if (this.draggedComponents.length > 0) {
      if (!this.hasDragged && this.clickedAlreadySelected && !isCtrlPressed) {
        // Click on already-selected component without drag → select only it
        const primaryComp = this.draggedComponents[0]?.comp;
        if (primaryComp) {
          workspace.selection.clear();
          workspace.selection.select(primaryComp.id);
          ctx.onSelectComponent(primaryComp);
        }
      } else if (this.hasDragged) {
        // Record MoveComponentCommand for undo/redo
        const moveItems = this.draggedComponents.map(item => ({
          id: item.comp.id,
          startX: item.startX,
          startY: item.startY,
          endX: item.comp.transform.position.x,
          endY: item.comp.transform.position.y,
        }));
        const cmd = new MoveComponentCommand(workspace, moveItems, ctx.onUpdate);
        workspace.commandManager.execute(cmd);
      }
      this.draggedComponents = [];
      workspace.draggingComponentIds = [];
    }

    if (this.isSelectingBox && this.selectionBox) {
      this.resolveSelectionBox(ctx, isCtrlPressed);
    }

    ctx.onUpdate();
  }

  // ---- Double click ----

  doubleClick(ctx: ToolContext, e: ToolMouseEvent): void {
    const targetComp = ctx.getComponentFromElement(e.target as Element);
    if (targetComp) {
      if (targetComp.definitionId === 'switch') {
        targetComp.properties.closed = !targetComp.properties.closed;
        ctx.workspace.emit('stateRestore', { reason: 'simulation' });
        ctx.onUpdate();
      } else if (targetComp.definitionId === 'basys3_fpga' || targetComp.definitionId.toLowerCase().includes('fpga')) {
        ctx.workspace.emit('openFPGAProject', {
          componentId: targetComp.id,
          definitionId: targetComp.definitionId,
          name: targetComp.properties?.name?.value || targetComp.name || 'Basys 3 FPGA Board'
        });
        ctx.onUpdate();
      } else {
        const defIdLower = targetComp.definitionId.toLowerCase();
        const nameLower = (targetComp.name || '').toLowerCase();
        const isMCU = defIdLower.includes('mcu') || 
                      defIdLower.includes('esp32') || 
                      defIdLower.includes('stm32') || 
                      defIdLower.includes('atmega') || 
                      defIdLower.includes('arduino') ||
                      defIdLower.includes('pic') ||
                      defIdLower.includes('8051') ||
                      defIdLower.includes('msp430') ||
                      defIdLower.includes('rp2040') ||
                      defIdLower.includes('cpu') ||
                      nameLower.includes('mcu') ||
                      nameLower.includes('microcontroller') ||
                      nameLower.includes('esp32') ||
                      nameLower.includes('stm32');

        if (isMCU) {
          ctx.workspace.emit('openEmbeddedProject' as any, {
            componentId: targetComp.id,
            definitionId: targetComp.definitionId,
            name: targetComp.properties?.name?.value || targetComp.name || 'Microcontroller Unit'
          });
          ctx.onUpdate();
        }
      }
    }
  }

  // ---- Keyboard (unused by SelectionTool) ----

  keyDown(_ctx: ToolContext, _e: ToolKeyEvent): void { /* no-op */ }
  keyUp(_ctx: ToolContext, _e: ToolKeyEvent): void { /* no-op */ }

  // ---- Cancel ----

  cancel(ctx: ToolContext): boolean {
    if (this.draggedComponents.length > 0) {
      this.cancelDrag(ctx);
      return true;
    }
    if (this.isSelectingBox) {
      this.cancelSelectionBox();
      ctx.onUpdate();
      return true;
    }
    return false;
  }

  // ---- Overlay ----

  getOverlay(): ToolOverlay | null {
    if (!this.selectionBox) return null;
    return {
      type: 'selectionBox',
      worldX: Math.min(this.selectionBox.startX, this.selectionBox.endX),
      worldY: Math.min(this.selectionBox.startY, this.selectionBox.endY),
      worldWidth: Math.abs(this.selectionBox.endX - this.selectionBox.startX),
      worldHeight: Math.abs(this.selectionBox.endY - this.selectionBox.startY),
    } satisfies SelectionBoxOverlay;
  }

  // ---- Public query ----

  /** True when the tool has an active drag or selection-box interaction. */
  get isInteracting(): boolean {
    return this.draggedComponents.length > 0 || this.isSelectingBox;
  }

  // ---- Pointer leave helper (called by host, not a Tool lifecycle method) ----

  /**
   * Reset interaction state on pointer-leave.  The host calls this directly
   * because pointer-leave is a canvas-level concern, not a tool event.
   */
  handlePointerLeave(ctx: ToolContext): void {
    this.draggedComponents = [];
    this.cancelSelectionBox();
    ctx.workspace.hoveredComponentId = null;
  }

  // =========================================================================
  // Private helpers
  // =========================================================================

  private cancelDrag(ctx: ToolContext): void {
    this.draggedComponents.forEach(item => {
      const transform = item.comp.transform as any;
      transform.position = { x: item.startX, y: item.startY };

      // Restore pin positions
      item.comp.pins.forEach(pin => {
        const pinDef = pin.definition as any;
        const worldPinPos = resolvePinWorldPosition(item.comp, { name: pin.name }, ctx.workspace.viewMode || 'schematic');
        pinDef.position = {
          x: worldPinPos.x,
          y: worldPinPos.y,
        };
      });
    });
    this.draggedComponents = [];
    this.hasDragged = false;
    ctx.workspace.draggingComponentIds = [];
    ctx.onUpdate();
  }

  private cancelSelectionBox(): void {
    this.isSelectingBox = false;
    this.selectionBox = null;
  }

  private resolveSelectionBox(ctx: ToolContext, isCtrlPressed: boolean): void {
    const { workspace } = ctx;

    const getComponentBounds = (comp: Component) => {
      return getComponentWorkspaceBounds(comp, true, workspace.viewMode || 'schematic');
    };

    const box = {
      x: Math.min(this.selectionBoxStart.x, this.selectionBox!.endX),
      y: Math.min(this.selectionBoxStart.y, this.selectionBox!.endY),
      width: Math.abs(this.selectionBox!.endX - this.selectionBoxStart.x),
      height: Math.abs(this.selectionBox!.endY - this.selectionBoxStart.y),
    };

    const overlaps = (r1: typeof box, r2: ReturnType<typeof getComponentBounds>) => {
      return !(r1.x + r1.width < r2.x ||
               r2.x + r2.width < r1.x ||
               r1.y + r1.height < r2.y ||
               r2.y + r2.height < r1.y);
    };

    const overlappingComps = workspace.componentManager.getAllComponents().filter(comp => {
      const bounds = getComponentBounds(comp);
      return overlaps(box, bounds);
    });

    if (overlappingComps.length > 0) {
      if (!isCtrlPressed) workspace.selection.clear();
      overlappingComps.forEach(comp => workspace.selection.select(comp.id));
      ctx.onSelectComponent(overlappingComps[overlappingComps.length - 1]);
    } else {
      if (!isCtrlPressed) {
        workspace.selection.clear();
        ctx.onSelectComponent(null);
      }
    }

    this.cancelSelectionBox();
  }
}
