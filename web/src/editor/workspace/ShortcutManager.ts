import { Workspace } from './Workspace';
import { DeleteComponentCommand, DuplicateComponentCommand, DeleteWireCommand } from '../commands/Command';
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
        this.workspace.selection.clear();
      }
      return;
    }

    // W -> Set tool to wire
    if ((e.key === 'w' || e.key === 'W') && !isCtrlOrMeta) {
      const activeEl = document.activeElement;
      const isTyping = activeEl && (
        activeEl.tagName === 'INPUT' || 
        activeEl.tagName === 'TEXTAREA' || 
        activeEl.getAttribute('contenteditable') === 'true'
      );
      if (!isTyping) {
        e.preventDefault();
        (this.workspace as any).currentTool = 'wire';
        this.workspace.emit('toolChange' as any, { tool: 'wire' });
      }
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
