import { Workspace } from './Workspace';
import {
  ClipboardSnapshot,
  DeleteComponentCommand,
  DeleteWireCommand,
  DuplicateComponentCommand,
  MoveComponentCommand,
  PasteClipboardCommand,
  RemoveAndBridgeCommand,
  UpdateComponentPropertiesCommand,
} from '../commands/Command';
import { Component } from '../../electronics/component/Component';
import { canHealInlineComponent, WIRE_VISUAL_STANDARD } from './wireRouter';

// Shared in-memory clipboard so Copy/Cut/Paste works reliably without browser permission prompts
let sharedClipboard: ClipboardSnapshot | null = null;
let sharedPasteCount = 0;

export class ShortcutManager {
  private escapeInterceptors: (() => boolean)[] = [];
  private rotateInterceptors: (() => boolean)[] = [];
  private backspaceInterceptors: (() => boolean)[] = [];

  constructor(private readonly workspace: Workspace) {
    // Bind the event handler to this instance
    this.handleKeyDown = this.handleKeyDown.bind(this);
    // Listen to keydown events on the window
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.handleKeyDown);
    }
  }

  /**
   * Registers a callback to intercept Escape key before default handling.
   * If any interceptor returns true, default Escape handling is bypassed.
   */
  public registerEscapeInterceptor(interceptor: () => boolean): () => void {
    this.escapeInterceptors.push(interceptor);
    return () => {
      this.escapeInterceptors = this.escapeInterceptors.filter(i => i !== interceptor);
    };
  }

  /**
   * Registers a callback to intercept R (rotate) while dragging/placing a component ghost.
   */
  public registerRotateInterceptor(interceptor: () => boolean): () => void {
    this.rotateInterceptors.push(interceptor);
    return () => {
      this.rotateInterceptors = this.rotateInterceptors.filter(i => i !== interceptor);
    };
  }

  /**
   * Registers a callback to intercept Backspace while actively drawing a wire (undo last corner).
   */
  public registerBackspaceInterceptor(interceptor: () => boolean): () => void {
    this.backspaceInterceptors.push(interceptor);
    return () => {
      this.backspaceInterceptors = this.backspaceInterceptors.filter(i => i !== interceptor);
    };
  }

  /**
   * Cleans up the event listeners.
   */
  public dispose(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.handleKeyDown);
    }
  }

  private captureSelectionSnapshot(): ClipboardSnapshot | null {
    const selectedIds = this.workspace.selection.selectedComponentIds;
    if (selectedIds.length === 0) return null;

    const selectedSet = new Set(selectedIds);
    const components = selectedIds
      .map(id => this.workspace.componentManager.getComponent(id))
      .filter((c): c is Component => !!c)
      .map(comp => ({
        sourceId: comp.id,
        definitionId: comp.definitionId,
        transform: JSON.parse(JSON.stringify(comp.transform)),
        properties: JSON.parse(JSON.stringify(comp.properties || {})),
        metadata: JSON.parse(JSON.stringify(comp.metadata || {})),
      }));

    if (components.length === 0) return null;

    const wires = (this.workspace.wireManager?.getWires() || [])
      .filter(w => selectedSet.has(w.from) && selectedSet.has(w.to))
      .map(w => ({
        fromSourceId: w.from,
        fromPin: w.fromPin,
        toSourceId: w.to,
        toPin: w.toPin,
        color: w.color || WIRE_VISUAL_STANDARD.idleColor,
        bendPoints: w.bendPoints ? w.bendPoints.map(pt => ({ x: pt.x, y: pt.y })) : [],
      }));

    return { components, wires };
  }

  private notifyCanvasUpdate(): void {
    this.workspace.emit('stateRestore', { reason: 'simulation' });
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }

    const isCtrlOrMeta = e.ctrlKey || e.metaKey;
    const keyLower = e.key.toLowerCase();

    // Ctrl/Cmd + A -> Select all components on canvas
    if (keyLower === 'a' && isCtrlOrMeta && !e.altKey) {
      const allComps = this.workspace.componentManager.getAllComponents();
      if (allComps.length > 0) {
        e.preventDefault();
        this.workspace.selectedWireId = null;
        this.workspace.selection.clear();
        for (const comp of allComps) {
          this.workspace.selection.select(comp.id);
        }
        this.notifyCanvasUpdate();
      }
      return;
    }

    // Ctrl/Cmd + C -> Copy selected components (+ interconnecting wires)
    if (keyLower === 'c' && isCtrlOrMeta && !e.altKey) {
      const snapshot = this.captureSelectionSnapshot();
      if (snapshot) {
        e.preventDefault();
        sharedClipboard = snapshot;
        sharedPasteCount = 0;
        this.workspace.emit('clipboardAction' as any, {
          action: 'copy',
          count: snapshot.components.length,
        });
      }
      return;
    }

    // Ctrl/Cmd + X -> Cut selected components (+ interconnecting wires, undoable)
    if (keyLower === 'x' && isCtrlOrMeta && !e.altKey) {
      const snapshot = this.captureSelectionSnapshot();
      if (snapshot) {
        e.preventDefault();
        sharedClipboard = snapshot;
        sharedPasteCount = 0;
        const compsToDelete = snapshot.components
          .map(item => this.workspace.componentManager.getComponent(item.sourceId))
          .filter((c): c is Component => !!c);
        if (compsToDelete.length > 0) {
          void this.workspace.commandManager.execute(
            new DeleteComponentCommand(this.workspace, compsToDelete, undefined, () => {
              this.notifyCanvasUpdate();
            })
          );
        }
        this.workspace.emit('clipboardAction' as any, {
          action: 'cut',
          count: snapshot.components.length,
        });
      }
      return;
    }

    // Ctrl/Cmd + V -> Paste copied components & wires with grid-snapped offset (undoable)
    if (keyLower === 'v' && isCtrlOrMeta && !e.altKey) {
      if (sharedClipboard && sharedClipboard.components.length > 0) {
        e.preventDefault();
        sharedPasteCount += 1;
        const step = Math.max(20, this.workspace.grid.snapSize || 20);
        const offset = step * 2 * sharedPasteCount;
        const cmd = new PasteClipboardCommand(
          this.workspace,
          sharedClipboard,
          offset,
          offset,
          undefined,
          () => this.notifyCanvasUpdate()
        );
        void this.workspace.commandManager.execute(cmd).catch(err => {
          console.error('Failed to paste components:', err);
        });
        this.workspace.emit('clipboardAction' as any, {
          action: 'paste',
          count: sharedClipboard.components.length,
        });
      }
      return;
    }

    // Ctrl/Cmd + D -> Duplicate selected components (undoable, triggers immediate redraw)
    if (keyLower === 'd' && isCtrlOrMeta && !e.altKey) {
      const selectedIds = this.workspace.selection.selectedComponentIds;
      if (selectedIds.length > 0) {
        e.preventDefault();
        const compsToClone = selectedIds
          .map(id => this.workspace.componentManager.getComponent(id))
          .filter((c): c is Component => !!c);

        if (compsToClone.length > 0) {
          const cmd = new DuplicateComponentCommand(
            this.workspace,
            compsToClone,
            undefined,
            () => this.notifyCanvasUpdate()
          );
          this.workspace.commandManager.execute(cmd).catch(err => {
            console.error('Failed to duplicate components:', err);
          });
        }
      }
      return;
    }

    // R -> Rotate active placement ghost OR selected components 90° clockwise
    if (keyLower === 'r' && !isCtrlOrMeta && !e.altKey) {
      let intercepted = false;
      for (const interceptor of this.rotateInterceptors) {
        if (interceptor()) {
          intercepted = true;
          break;
        }
      }
      if (intercepted) {
        e.preventDefault();
        return;
      }
      const selectedComps = this.workspace.selection.selectedComponents;
      if (selectedComps.length > 0) {
        e.preventDefault();
        const deltas = selectedComps.map(comp => {
          const prevTransform = JSON.parse(JSON.stringify(comp.transform));
          return {
            componentId: comp.id,
            previousTransform: prevTransform,
            newTransform: {
              ...prevTransform,
              rotation: ((prevTransform.rotation || 0) + 90) % 360,
            },
          };
        });
        void this.workspace.commandManager.execute(
          new UpdateComponentPropertiesCommand(this.workspace, deltas, () => {
            this.notifyCanvasUpdate();
          })
        );
      }
      return;
    }

    // Arrow keys -> Nudge selected components by 1 grid unit (Shift = 2 grid units)
    if (
      !isCtrlOrMeta &&
      !e.altKey &&
      (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')
    ) {
      const selectedComps = this.workspace.selection.selectedComponents;
      if (selectedComps.length > 0) {
        e.preventDefault();
        const step = (this.workspace.grid.snapSize || 20) * (e.shiftKey ? 2 : 1);
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        const items = selectedComps.map(comp => ({
          id: comp.id,
          startX: comp.transform.position.x,
          startY: comp.transform.position.y,
          endX: comp.transform.position.x + dx,
          endY: comp.transform.position.y + dy,
        }));
        void this.workspace.commandManager.execute(
          new MoveComponentCommand(this.workspace, items, () => this.notifyCanvasUpdate())
        );
      }
      return;
    }

    // Ctrl + Z -> Undo
    if (keyLower === 'z' && isCtrlOrMeta && !e.shiftKey) {
      e.preventDefault();
      this.workspace.commandManager.undo();
      return;
    }

    // Ctrl + Shift + Z -> Redo
    if (keyLower === 'z' && isCtrlOrMeta && e.shiftKey) {
      e.preventDefault();
      this.workspace.commandManager.redo();
      return;
    }

    // Ctrl + Y -> Redo
    if (keyLower === 'y' && isCtrlOrMeta) {
      e.preventDefault();
      this.workspace.commandManager.redo();
      return;
    }

    // Delete / Backspace -> Undo last wire corner (if intercepted), Heal-on-Delete (Shift+Delete), or delete selected
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (e.key === 'Backspace') {
        let intercepted = false;
        for (const interceptor of this.backspaceInterceptors) {
          if (interceptor()) {
            intercepted = true;
            break;
          }
        }
        if (intercepted) {
          e.preventDefault();
          return;
        }
      }

      const selectedWireId = this.workspace.selectedWireId;
      if (selectedWireId && this.workspace.wireManager) {
        e.preventDefault();
        const wire = this.workspace.wireManager.getWire(selectedWireId);
        if (wire) {
          const cmd = new DeleteWireCommand(this.workspace, wire, () => {
            this.notifyCanvasUpdate();
          });
          this.workspace.commandManager.execute(cmd);
          this.workspace.selectedWireId = null;
        }
        return;
      }

      const selectedIds = this.workspace.selection.selectedComponentIds;
      if (selectedIds.length > 0) {
        e.preventDefault();
        if (e.shiftKey && selectedIds.length === 1 && this.workspace.wireManager) {
          const comp = this.workspace.componentManager.getComponent(selectedIds[0]);
          const healPlan = canHealInlineComponent(comp, this.workspace.wireManager.getWires());
          if (healPlan) {
            const cmd = new RemoveAndBridgeCommand(this.workspace, healPlan, undefined, () => {
              this.notifyCanvasUpdate();
            });
            this.workspace.commandManager.execute(cmd);
            return;
          }
        }
        const compsToDelete = selectedIds
          .map(id => this.workspace.componentManager.getComponent(id))
          .filter((c): c is Component => !!c);
        if (compsToDelete.length > 0) {
          const cmd = new DeleteComponentCommand(this.workspace, compsToDelete, undefined, () => {
            this.notifyCanvasUpdate();
          });
          this.workspace.commandManager.execute(cmd);
        }
      }
      return;
    }

    // Escape -> Clear selection / cancel active tool
    if (e.key === 'Escape') {
      e.preventDefault();

      let intercepted = false;
      for (const interceptor of this.escapeInterceptors) {
        if (interceptor()) {
          intercepted = true;
        }
      }
      if (intercepted) {
        return;
      }

      if ((this.workspace as any).currentTool) {
        (this.workspace as any).currentTool = null;
        this.workspace.emit('toolChange' as any, { tool: null });
      } else {
        this.workspace.selectedWireId = null;
        this.workspace.selection.clear();
        this.notifyCanvasUpdate();
      }
      return;
    }

    // W -> Toggle Wire tool
    if (keyLower === 'w' && !isCtrlOrMeta && !e.altKey) {
      e.preventDefault();
      const nextTool = (this.workspace as any).currentTool === 'wire' ? null : 'wire';
      (this.workspace as any).currentTool = nextTool;
      this.workspace.emit('toolChange' as any, { tool: nextTool });
      return;
    }

    // J -> Set tool to junction node
    if (keyLower === 'j' && !isCtrlOrMeta && !e.altKey) {
      e.preventDefault();
      (this.workspace as any).currentTool = 'junction';
      this.workspace.emit('toolChange' as any, { tool: 'junction' });
      return;
    }

    // V or S -> Set tool back to default Select/Move tool
    if ((keyLower === 'v' || keyLower === 's') && !isCtrlOrMeta && !e.altKey) {
      e.preventDefault();
      (this.workspace as any).currentTool = null;
      this.workspace.emit('toolChange' as any, { tool: null });
      return;
    }
  }
}

