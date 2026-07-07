/**
 * Handles workspace grid measurements, coordinates snapping, and visibility.
 */
export class Grid {
  private _snapSize: number = 20;
  private _visible: boolean = true;
  private _snapEnabled: boolean = true;

  /**
   * Current snap distance spacing in pixels.
   */
  public get snapSize(): number { return this._snapSize; }
  public setSnapSize(value: number): void {
    if (value <= 0) {
      throw new Error('Snap size spacing must be greater than zero.');
    }
    this._snapSize = value;
  }

  /**
   * Visibility indicator of the grid pattern background.
   */
  public get visible(): boolean { return this._visible; }
  public setVisible(value: boolean): void { this._visible = value; }

  /**
   * Toggle snapping behavior on/off.
   */
  public get snapEnabled(): boolean { return this._snapEnabled; }
  public setSnapEnabled(value: boolean): void { this._snapEnabled = value; }

  /**
   * Snaps a singular coordinate value to the nearest grid step.
   * 
   * @param val Input coordinate value.
   * @returns Snapped value.
   */
  public snap(val: number): number {
    if (!this._snapEnabled) return val;
    return Math.round(val / this._snapSize) * this._snapSize;
  }

  /**
   * Snaps a 2D coordinate location to the nearest grid nodes intersection.
   * 
   * @param x Horizontal location.
   * @param y Vertical location.
   * @returns Snapped coordinates object.
   */
  public snapPosition(x: number, y: number): { readonly x: number; readonly y: number } {
    return {
      x: this.snap(x),
      y: this.snap(y)
    };
  }
}
