import { Workspace } from './Workspace';
import { DeleteComponentCommand, DuplicateComponentCommand, DeleteWireCommand, UpdateComponentPropertiesCommand } from '../commands/Command';
import { Component } from '../../electronics/component/Component';

export class ShortcutManager {
  private escapeInterceptors: (() => boolean)[] = [];

  constructor(private readonly workspace: Workspace) {
    // Bind the event handler to this instance
    this.handleKeyDown = this.handleKeyDown.bind(this);
    // Listen to keydown events on the window
    window.addEventListener('keydown', this.handleKeyDown);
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
   * Cleans up the event listeners.
   */
  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const target = e.target as HTMLElement;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable)
    ) {
      return;
    }

    const isCtrlOrMeta = e.ctrlKey || e.metaKey;

    // R -> Rotate selected components 90° clockwise
    if ((e.key === 'r' || e.key === 'R') && !isCtrlOrMeta && !e.altKey) {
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
            this.workspace.emit('stateRestore', { reason: 'simulation' });
          })
        );
      }
      return;
    }

    // Ctrl + Z -> Undo
    if ((e.key === 'z' || e.key === 'Z') && isCtrlOrMeta && !e.shiftKey) {
      e.preventDefault();
      this.workspace.commandManager.undo();
      return;
    }

    // Ctrl + Shift + Z -> Redo
    if ((e.key === 'z' || e.key === 'Z') && isCtrlOrMeta && e.shiftKey) {
      e.preventDefault();
      this.workspace.commandManager.redo();
      return;
    }

    // Ctrl + Y -> Redo
    if ((e.key === 'y' || e.key === 'Y') && isCtrlOrMeta) {
      e.preventDefault();
      this.workspace.commandManager.redo();
      return;
    }

    // Delete -> Delete selected components or selected wire
    if (e.key === 'Delete' || e.key === 'Backspace') {
      const selectedWireId = this.workspace.selectedWireId;
      if (selectedWireId && this.workspace.wireManager) {
        e.preventDefault();
        const wire = this.workspace.wireManager.getWire(selectedWireId);
        if (wire) {
          const cmd = new DeleteWireCommand(this.workspace, wire, () => {
            this.workspace.emit('stateRestore', { reason: 'simulation' });
          });
          this.workspace.commandManager.execute(cmd);
          this.workspace.selectedWireId = null;
        }
        return;
      }

      const selectedIds = this.workspace.selection.selectedComponentIds;
      if (selectedIds.length > 0) {
        e.preventDefault();
        const compsToDelete = selectedIds
          .map(id => this.workspace.componentManager.getComponent(id))
          .filter((c): c is Component => !!c);
        if (compsToDelete.length > 0) {
          const cmd = new DeleteComponentCommand(this.workspace, compsToDelete, undefined, () => {
            this.workspace.emit('stateRestore', { reason: 'simulation' });
          });
          this.workspace.commandManager.execute(cmd);
        }
      }
      return;
    }

    // Escape -> Clear selection
    if (e.key === 'Escape') {
      e.preventDefault();
      
      // Check interceptors first (e.g. canceling active drag or active tool in WorkspaceView)
      let intercepted = false;
      for (const interceptor of this.escapeInterceptors) {
        if (interceptor()) {
          intercepted = true;
        }
      }
      if (intercepted) {
        return;
      }

      // Default Escape behavior:
      if ((this.workspace as any).currentTool) {
        (this.workspace as any).currentTool = null;
        this.workspace.emit('toolChange' as any, { tool: null });
      } else {
        this.workspace.selectedWireId = null;
        this.workspace.selection.clear();
        this.workspace.emit('stateRestore', { reason: 'simulation' });
      }
      return;
    }

    // W -> Set tool to wire
    if ((e.key === 'w' || e.key === 'W') && !isCtrlOrMeta && !e.altKey) {
      e.preventDefault();
      (this.workspace as any).currentTool = 'wire';
      this.workspace.emit('toolChange' as any, { tool: 'wire' });
      return;
    }

    // J -> Set tool to junction node
    if ((e.key === 'j' || e.key === 'J') && !isCtrlOrMeta && !e.altKey) {
      e.preventDefault();
      (this.workspace as any).currentTool = 'junction';
      this.workspace.emit('toolChange' as any, { tool: 'junction' });
      return;
    }

    // V or S -> Set tool back to default Select/Move tool
    if ((e.key === 'v' || e.key === 'V' || e.key === 's' || e.key === 'S') && !isCtrlOrMeta && !e.altKey) {
      e.preventDefault();
      (this.workspace as any).currentTool = null;
      this.workspace.emit('toolChange' as any, { tool: null });
      return;
    }

    // Ctrl + D -> Duplicate
    if ((e.key === 'd' || e.key === 'D') && isCtrlOrMeta) {
      const selectedIds = this.workspace.selection.selectedComponentIds;
      if (selectedIds.length > 0) {
        e.preventDefault();
        const compsToClone = selectedIds
          .map(id => this.workspace.componentManager.getComponent(id))
          .filter((c): c is Component => !!c);

        if (compsToClone.length > 0) {
          const cmd = new DuplicateComponentCommand(this.workspace, compsToClone);
          this.workspace.commandManager.execute(cmd).catch(err => {
            console.error('Failed to duplicate components:', err);
          });
        }
      }
      return;
    }
  }
}
