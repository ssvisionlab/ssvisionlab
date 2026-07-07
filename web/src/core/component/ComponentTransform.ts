/**
 * Positional coordinates representing the component placement on the canvas.
 */
export interface ComponentPosition {
  readonly x: number;
  readonly y: number;
}

/**
 * Scale factors representing the dimensional scaling of the component.
 */
export interface ComponentScale {
  readonly x: number;
  readonly y: number;
}

/**
 * Transform state of a canvas component instance.
 */
export interface ComponentTransform {
  /**
   * Positional coordinates on the 2D plane.
   */
  readonly position: ComponentPosition;

  /**
   * Angle rotation of the component in degrees (typically 0, 90, 180, 270).
   */
  readonly rotation: number;

  /**
   * Scaling values.
   */
  readonly scale: ComponentScale;
}
