import { RenderContext } from './RenderContext';

/**
 * Base contract for rendering nodes within the electronic simulator.
 * Coordinates rendering cycles, coordinates translations, and handles cleanups.
 */
export interface Renderer {
  /**
   * Triggers the rendering logic onto the specified target context.
   * 
   * @param context Target viewport and layer configurations context.
   */
  render(context: RenderContext): void;

  /**
   * Destroys and cleans up resources (removing nodes from DOM layers, clearing subscriptions).
   */
  destroy(): void;
}
