/**
 * Viewport transform settings containing zoom levels, offsets, and rotation.
 */
export interface ViewportTransform {
  /**
   * Horizontal and vertical offsets.
   */
  readonly translation: { readonly x: number; readonly y: number };

  /**
   * Viewport rotation (e.g. 0).
   */
  readonly rotation: number;

  /**
   * Viewport zoom scale.
   */
  readonly scale: number;
}

/**
 * Layer mapping interface.
 * Supports rendering components, wires, and node overlays on separate layers.
 */
export interface RenderLayering {
  /**
   * Retrieves the target container node representing a named rendering layer.
   * 
   * @param layerName Name of the layer (e.g. 'components', 'wires', 'pins').
   * @returns The container DOM element/context.
   */
  getLayerContainer(layerName: string): any;
}

/**
 * Centralized rendering context detailing the drawing canvas target, transforms, and layer partitions.
 * Stays generic, allowing support for SVG DOM, Canvas, or WebGL targets.
 */
export interface RenderContext {
  /**
   * Root drawing canvas target container.
   */
  readonly container: any;

  /**
   * Viewport coordinates scaling and translation values.
   */
  readonly viewport: ViewportTransform;

  /**
   * Multi-layer management.
   */
  readonly layering: RenderLayering;

  /**
   * Custom metadata configurations for plugins.
   */
  readonly options?: Readonly<Record<string, any>>;
}
