import { Camera } from './Camera';

/**
 * Screen dimensions specification.
 */
export interface ViewportDimensions {
  readonly width: number;
  readonly height: number;
}

/**
 * Viewport class managing layout scaling and screen/world coordinate mapping.
 */
export class Viewport {
  private _dimensions: ViewportDimensions = { width: 800, height: 600 };

  /**
   * Creates an instance of Viewport.
   * 
   * @param camera Injected viewport camera tracking pans/zooms.
   */
  constructor(private readonly camera: Camera) {}

  /**
   * Spatial dimensions of the active screen window.
   */
  public get dimensions(): ViewportDimensions { return this._dimensions; }
  public resize(width: number, height: number): void {
    this._dimensions = { width, height };
  }

  /**
   * Converts screen-space client pixel coordinate offsets into simulation world offsets.
   * 
   * @param screenX Horizontal screen coordinate.
   * @param screenY Vertical screen coordinate.
   */
  public screenToWorld(screenX: number, screenY: number): { readonly x: number; readonly y: number } {
    const zoom = this.camera.zoom;
    const offset = this.camera.offset;
    return {
      x: (screenX - offset.x) / zoom,
      y: (screenY - offset.y) / zoom
    };
  }

  /**
   * Converts simulation world offset coordinates into screen-space client pixels.
   * 
   * @param worldX Horizontal world coordinate.
   * @param worldY Vertical world coordinate.
   */
  public worldToScreen(worldX: number, worldY: number): { readonly x: number; readonly y: number } {
    const zoom = this.camera.zoom;
    const offset = this.camera.offset;
    return {
      x: worldX * zoom + offset.x,
      y: worldY * zoom + offset.y
    };
  }
}
