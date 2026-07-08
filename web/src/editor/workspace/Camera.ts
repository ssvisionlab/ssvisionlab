/**
 * Horizontal and vertical camera offsets.
 */
export interface CameraOffset {
  x: number;
  y: number;
}

/**
 * Camera class managing zoom scale levels and pan offset coordinates.
 */
export class Camera {
  private _zoom: number = 1.0;
  private readonly _offset: CameraOffset = { x: 0, y: 0 };
  private readonly _minZoom: number = 0.1;
  private readonly _maxZoom: number = 8.0;

  /**
   * Current camera zoom level (bounded by min/max boundaries).
   */
  public get zoom(): number { return this._zoom; }
  public setZoom(value: number): void {
    this._zoom = Math.max(this._minZoom, Math.min(this._maxZoom, value));
  }

  /**
   * Horizontal and vertical panning offsets.
   */
  public get offset(): CameraOffset { return this._offset; }
  public pan(dx: number, dy: number): void {
    this._offset.x += dx;
    this._offset.y += dy;
  }

  /**
   * Viewport camera rotation (default 0).
   */
  public get rotation(): number { return 0; }

  /**
   * Resets offset coordinates and zoom scale factors.
   */
  public reset(): void {
    this._zoom = 1.0;
    this._offset.x = 0;
    this._offset.y = 0;
  }
}
