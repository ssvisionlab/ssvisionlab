import { Renderer } from './Renderer';
import { RenderContext } from './RenderContext';
import { Component } from '../../../electronics/component/Component';
import { SVGRenderer } from './SVGRenderer';

/**
 * Orchestrator class managing runtime rendering instances of all active components on the canvas.
 * Syncs additions/deletions, delegates drawing commands, and supports dynamic layers.
 */
export class ComponentRenderer implements Renderer {
  private readonly renderers = new Map<string, Renderer>();

  /**
   * Synchronizes the rendering pool with the current components collection.
   * Creates new renderers for newly added components and removes/destroys decommissioned renderers.
   * 
   * @param components Active components on the canvas.
   */
  public sync(components: Component[]): void {
    const activeIds = new Set(components.map(c => c.id));

    // Destroy and remove renderers for deleted components
    for (const [id, renderer] of this.renderers.entries()) {
      if (!activeIds.has(id)) {
        renderer.destroy();
        this.renderers.delete(id);
      }
    }

    // Instantiate renderers for newly introduced components
    components.forEach(comp => {
      if (!this.renderers.has(comp.id)) {
        this.renderers.set(comp.id, new SVGRenderer(comp));
      }
    });
  }

  public render(context: RenderContext): void {
    // Sequentially render components on the target layers
    for (const renderer of this.renderers.values()) {
      renderer.render(context);
    }
  }

  public destroy(): void {
    for (const renderer of this.renderers.values()) {
      renderer.destroy();
    }
    this.renderers.clear();
  }
}
