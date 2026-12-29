import { Camera } from './Camera';
import { Workspace } from './Workspace';
import { zoomAtPoint, zoomByWheelDelta } from './cadCameraMath';

/**
 * Snapshot of the internal camera controller state for React rendering.
 */
export interface CameraState {
  readonly isPanning: boolean;
  readonly isSpacePressed: boolean;
}

/**
 * CameraController centralises all camera-related operations that were
 * previously scattered across WorkspaceView:
 *
 *  • Pan (middle-click / right-click / space+left-click drag)
 *  • Zoom (scroll wheel with focal-point preservation, +/- buttons)
 *  • Fit View (reset camera to origin & 100 %)
 *  • Center View (reset offset keeping zoom)
 *  • Camera State (isPanning / isSpacePressed for cursor feedback)
 *
 * WorkspaceView delegates to this controller and reads back `CameraState`
 * for rendering purposes.
 */
export class CameraController {
  // --------------- internal mutable state ---------------
  private _isPanning = false;
  private _isSpacePressed = false;
  private _panStart = { x: 0, y: 0 };
  private _offsetStart = { x: 0, y: 0 };

  // Keyboard listener cleanup function
  private _cleanupKeyboardListeners: (() => void) | null = null;

  constructor(private readonly workspace: Workspace) {}

  // --------------- public read-only state ---------------
  /** Whether the user is currently panning the viewport. */
  get isPanning(): boolean { return this._isPanning; }

  /** Whether the spacebar is held (hand-tool mode). */
  get isSpacePressed(): boolean { return this._isSpacePressed; }

  /** Convenience accessor to the underlying Camera. */
  get camera(): Camera { return this.workspace.camera; }

  /** Returns a frozen snapshot of the camera state for React rendering. */
  getState(): CameraState {
    return {
      isPanning: this._isPanning,
      isSpacePressed: this._isSpacePressed,
    };
  }

  // --------------- spacebar keyboard tracking ---------------
  /**
   * Installs global keyboard listeners that track the Space key for
   * hand-tool panning.  Returns an unsubscribe function.
   */
  installKeyboardListeners(): () => void {
    // Prevent double-installation
    if (this._cleanupKeyboardListeners) {
      this._cleanupKeyboardListeners();
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.key === ' ' || e.code === 'Space') {
        if (!this._isSpacePressed) {
          e.preventDefault();
          this._isSpacePressed = true;
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.code === 'Space') {
        if (this._isSpacePressed) {
          this._isSpacePressed = false;
        }
      }
    };

    const handleBlur = () => {
      if (this._isSpacePressed) {
        this._isSpacePressed = false;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);

    const cleanup = () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
      this._cleanupKeyboardListeners = null;
    };

    this._cleanupKeyboardListeners = cleanup;
    return cleanup;
  }

  // --------------- pan lifecycle ---------------
  /**
   * Returns `true` if the given pointer event should trigger panning.
   *
   * Pan triggers:
   *  • Middle mouse button (button 1)
   *  • Right mouse button (button 2)
   *  • Left button + Space key held
   */
  isPanTrigger(button: number): boolean {
    return button === 1 || button === 2 || (button === 0 && this._isSpacePressed);
  }

  /**
   * Begins a pan operation, recording the start position and current camera
   * offset so that subsequent `updatePan` calls compute a delta.
   */
  startPan(clientX: number, clientY: number): void {
    this._isPanning = true;
    this._panStart = { x: clientX, y: clientY };
    this._offsetStart = {
      x: this.camera.offset.x,
      y: this.camera.offset.y,
    };
  }

  /**
   * Updates the camera offset based on the current pointer position relative
   * to the pan start.
   */
  updatePan(clientX: number, clientY: number): void {
    if (!this._isPanning) return;
    const dx = clientX - this._panStart.x;
    const dy = clientY - this._panStart.y;

    const offset = this.camera.offset;
    offset.x = this._offsetStart.x + dx;
    offset.y = this._offsetStart.y + dy;

    this.workspace.emit('cameraChange', { offset } as any);
  }

  /**
   * Ends the pan operation.
   */
  endPan(): void {
    this._isPanning = false;
  }

  // --------------- zoom ---------------
  /**
   * Handles scroll-wheel zoom with focal-point preservation.
   *
   * @param deltaY Wheel delta (negative = zoom in).
   * @param relativeX X coordinate relative to the SVG container.
   * @param relativeY Y coordinate relative to the SVG container.
   */
  handleWheelZoom(deltaY: number, relativeX: number, relativeY: number): void {
    const next = zoomByWheelDelta(
      {
        panX: this.camera.offset.x,
        panY: this.camera.offset.y,
        zoom: this.camera.zoom,
      },
      deltaY,
      relativeX,
      relativeY
    );

    this.camera.setZoom(next.zoom);
    this.camera.offset.x = next.panX;
    this.camera.offset.y = next.panY;

    this.workspace.emit('cameraChange', { zoom: this.camera.zoom, offset: this.camera.offset } as any);
  }

  /**
   * Steps zoom in by 20 %.
   */
  zoomIn(): void {
    this.camera.setZoom(this.camera.zoom * 1.2);
    this.workspace.emit('cameraChange', { zoom: this.camera.zoom } as any);
  }

  zoomInAt(relativeX: number, relativeY: number): void {
    this.zoomToPoint(this.camera.zoom * 1.2, relativeX, relativeY);
  }

  /**
   * Steps zoom out by 20 %.
   */
  zoomOut(): void {
    this.camera.setZoom(this.camera.zoom * 0.8);
    this.workspace.emit('cameraChange', { zoom: this.camera.zoom } as any);
  }

  zoomOutAt(relativeX: number, relativeY: number): void {
    this.zoomToPoint(this.camera.zoom * 0.8, relativeX, relativeY);
  }

  private zoomToPoint(targetZoom: number, relativeX: number, relativeY: number): void {
    const next = zoomAtPoint(
      {
        panX: this.camera.offset.x,
        panY: this.camera.offset.y,
        zoom: this.camera.zoom,
      },
      targetZoom,
      relativeX,
      relativeY
    );

    this.camera.setZoom(next.zoom);
    this.camera.offset.x = next.panX;
    this.camera.offset.y = next.panY;
    this.workspace.emit('cameraChange', { zoom: this.camera.zoom, offset: this.camera.offset } as any);
  }

  /**
   * Resets zoom to exactly 100 % without moving the offset.
   */
  resetZoom(): void {
    this.camera.setZoom(1.0);
    this.workspace.emit('cameraChange', { zoom: 1.0 } as any);
  }

  // --------------- fit / center ---------------
  /**
   * Resets both zoom and offset to the default origin (Fit View).
   */
  fitView(): void {
    this.camera.reset();
    this.workspace.emit('cameraChange', { zoom: 1.0 } as any);
  }

  /**
   * Resets offset and zoom to default origin (Center View / Reset Camera).
   */
  centerView(): void {
    this.camera.reset();
  }

  // --------------- cursor helper ---------------
  /**
   * Returns the appropriate CSS cursor string based on the current camera
   * interaction state.
   */
  getCursor(): string {
    if (this._isPanning) return 'grabbing';
    if (this._isSpacePressed) return 'grab';
    return 'default';
  }

  // --------------- cleanup ---------------
  /**
   * Call on component unmount to force-release any keyboard listeners.
   */
  dispose(): void {
    if (this._cleanupKeyboardListeners) {
      this._cleanupKeyboardListeners();
    }
    this._isPanning = false;
    this._isSpacePressed = false;
  }
}
