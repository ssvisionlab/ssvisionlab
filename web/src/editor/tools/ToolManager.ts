import {
  Tool,
  ToolContext,
  ToolPointerEvent,
  ToolMouseEvent,
  ToolKeyEvent,
  ToolOverlay,
} from './Tool';

/**
 * ToolManager maintains a single active Tool and forwards all canvas
 * interaction events to it.  It acts as a thin dispatch layer between
 * the host (WorkspaceView) and the currently-active tool implementation.
 */
export class ToolManager {
  private _activeTool: Tool | null = null;

  // ---- Active tool accessors ----

  /** The currently active tool instance, or `null`. */
  get activeTool(): Tool | null {
    return this._activeTool;
  }

  /** Convenience shorthand for the active tool's name. */
  get activeToolName(): string | null {
    return this._activeTool?.name ?? null;
  }

  /**
   * Switch the active tool.  Deactivates the previous tool (if any) and
   * activates the new one.
   */
  setActiveTool(tool: Tool | null, ctx: ToolContext): void {
    if (this._activeTool === tool) {
      return;
    }
    if (this._activeTool) {
      this._activeTool.deactivate(ctx);
    }
    this._activeTool = tool;
    if (tool) {
      tool.activate(ctx);
    }
  }

  // ---- Event forwarding ----

  pointerDown(ctx: ToolContext, e: ToolPointerEvent): void {
    this._activeTool?.pointerDown(ctx, e);
  }

  pointerMove(ctx: ToolContext, e: ToolPointerEvent): void {
    this._activeTool?.pointerMove(ctx, e);
  }

  pointerUp(ctx: ToolContext, e: ToolPointerEvent): void {
    this._activeTool?.pointerUp(ctx, e);
  }

  doubleClick(ctx: ToolContext, e: ToolMouseEvent): void {
    this._activeTool?.doubleClick(ctx, e);
  }

  keyDown(ctx: ToolContext, e: ToolKeyEvent): void {
    this._activeTool?.keyDown(ctx, e);
  }

  keyUp(ctx: ToolContext, e: ToolKeyEvent): void {
    this._activeTool?.keyUp(ctx, e);
  }

  /**
   * Asks the active tool to cancel any in-progress interaction.
   * Returns `true` if the tool had something to cancel.
   */
  cancel(ctx: ToolContext): boolean {
    return this._activeTool?.cancel(ctx) ?? false;
  }

  // ---- Overlay ----

  /** Returns the active tool's overlay data for host rendering. */
  getOverlay(): ToolOverlay | null {
    return this._activeTool?.getOverlay() ?? null;
  }
}
