import { Workspace } from '../workspace/Workspace';
import { Component } from '../../electronics/component/Component';

// ---------------------------------------------------------------------------
// Event interfaces – framework-agnostic wrappers that React synthetic events
// already satisfy, so WorkspaceView can pass them directly.
// ---------------------------------------------------------------------------

export interface ToolPointerEvent {
  readonly clientX: number;
  readonly clientY: number;
  readonly button: number;
  readonly pointerId: number;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  readonly target: EventTarget | null;
  stopPropagation(): void;
  preventDefault(): void;
}

export interface ToolMouseEvent {
  readonly clientX: number;
  readonly clientY: number;
  readonly button: number;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  readonly target: EventTarget | null;
  stopPropagation(): void;
  preventDefault(): void;
}

export interface ToolKeyEvent {
  readonly key: string;
  readonly code: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  stopPropagation(): void;
  preventDefault(): void;
}

// ---------------------------------------------------------------------------
// Context provided by the host (WorkspaceView) to every tool method call.
// ---------------------------------------------------------------------------

export interface ToolContext {
  readonly workspace: Workspace;
  /** Convert screen-space client coords to coords relative to the SVG container. */
  getRelativeCoords(clientX: number, clientY: number): { x: number; y: number };
  /** Walk the DOM tree to find which Component a target element belongs to. */
  getComponentFromElement(element: Element): Component | null;
  /** Propagate selected component to the property-panel / inspector. */
  onSelectComponent(component: Component | null): void;
  /** Request a React re-render. */
  onUpdate(): void;
  /** Request pointer capture on the canvas SVG element. */
  capturePointer(pointerId: number): void;
  /** Release pointer capture from the canvas SVG element. */
  releasePointer(pointerId: number): void;
}

// ---------------------------------------------------------------------------
// Overlay data that a tool may request the host to render.
// ---------------------------------------------------------------------------

export interface SelectionBoxOverlay {
  type: 'selectionBox';
  worldX: number;
  worldY: number;
  worldWidth: number;
  worldHeight: number;
}

export type ToolOverlay = SelectionBoxOverlay;

// ---------------------------------------------------------------------------
// Tool interface – the generic lifecycle contract every tool implements.
// ---------------------------------------------------------------------------

/**
 * A Tool encapsulates a single mode of interaction with the workspace canvas
 * (e.g. Select, Wire, Place). The ToolManager activates exactly one tool at a
 * time and forwards all host events to it.
 */
export interface Tool {
  /** Unique identifier for this tool. */
  readonly name: string;

  /** Called when this tool becomes the active tool. */
  activate(ctx: ToolContext): void;

  /** Called when this tool is replaced by another tool. */
  deactivate(ctx: ToolContext): void;

  // ---- Pointer lifecycle ----
  pointerDown(ctx: ToolContext, e: ToolPointerEvent): void;
  pointerMove(ctx: ToolContext, e: ToolPointerEvent): void;
  pointerUp(ctx: ToolContext, e: ToolPointerEvent): void;

  // ---- Mouse ----
  doubleClick(ctx: ToolContext, e: ToolMouseEvent): void;

  // ---- Keyboard ----
  keyDown(ctx: ToolContext, e: ToolKeyEvent): void;
  keyUp(ctx: ToolContext, e: ToolKeyEvent): void;

  /**
   * Cancel any in-progress interaction (e.g. active drag, selection box).
   * Returns `true` if there was something to cancel, `false` otherwise.
   */
  cancel(ctx: ToolContext): boolean;

  /**
   * Returns overlay geometry that the host should render on the canvas,
   * or `null` if the tool has no overlay.
   */
  getOverlay(): ToolOverlay | null;
}
