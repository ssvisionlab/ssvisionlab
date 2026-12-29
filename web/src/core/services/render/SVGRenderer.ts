import { Renderer } from './Renderer';
import { RenderContext } from './RenderContext';
import { Component } from '../../../electronics/component/Component';
import { SVGParser } from './SVGParser';
import { ComponentAppearanceEngine } from '../../../electronics/component/AppearanceEngine';
import { 
  getComponentSvgDimensions, 
  getVisibleArtworkBounds, 
  SvgDimensions 
} from '../../../electronics/component/ComponentTransform';
import {
  SymbolHitbox
} from '../../symbols';

export { getComponentSvgDimensions };
export type { SvgDimensions };

/**
 * Concrete renderer class for SVG vector components.
 * Operates directly on SVG DOM nodes to apply viewport offsets, highlights, and pin states.
 */
export class SVGRenderer implements Renderer {
  private svgElement: SVGElement | null = null;
  private unsubscribeProperties: (() => void) | null = null;
  private isSubscribedToWorkspace = false;

  /**
   * Creates an instance of SVGRenderer.
   * 
   * @param component The Component instance.
   */
  constructor(private readonly component: Component) {}

  public render(context: RenderContext): void {
    const rawSvg = this.component.assetReference?.schematicSvgContent || (this.component.definition as any).componentSvg;
    if (!rawSvg) {
      return;
    }

    const workspace = context.options?.workspace;
    if (workspace && !this.isSubscribedToWorkspace) {
      this.isSubscribedToWorkspace = true;
      const onDeviceStateChange = (event: any) => {
        const payload = event.details;
        if (payload && payload.componentId === this.component.id) {
          if (payload.key) {
            this.component.properties[payload.key] = payload.value;
          }
          if (this.svgElement) {
            const appearanceEngine = ComponentAppearanceEngine.getInstance();
            const innerSvg =
              this.svgElement.tagName.toLowerCase() === 'svg'
                ? this.svgElement
                : (this.svgElement.querySelector('svg') || this.svgElement);
            if (appearanceEngine.hasProcessor(this.component.definitionId)) {
              appearanceEngine.process(this.component as any, innerSvg);
            }
            const resolvedOpacity =
              this.component.visibility === false
                ? '0'
                : String(this.component.properties?.opacity ?? 1);
            this.svgElement.setAttribute('opacity', resolvedOpacity);
          }
        }
      };
      this.unsubscribeProperties = workspace.addEventListener('DeviceStateChanged', onDeviceStateChange);
    }

        // Parse the SVG string if not already cached
    if (!this.svgElement) {
      try {
        const parsed = SVGParser.parse(rawSvg);
        // Create a wrapping <g> element for browser-independent and robust coordinate transformations
        const wrapper = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        wrapper.appendChild(parsed);
        this.svgElement = wrapper;
      } catch (error) {
        console.error(`SVGRenderer failed to parse SVG for component "${this.component.id}":`, error);
        return;
      }
    }

    const svg = this.svgElement;
    const innerSvgNode = svg.tagName.toLowerCase() === 'svg' ? svg : (svg.querySelector('svg') || svg);
    if (innerSvgNode instanceof SVGElement) {
      const dimensions = getComponentSvgDimensions(this.component);
      innerSvgNode.setAttribute('viewBox', `${dimensions.minX} ${dimensions.minY} ${dimensions.width} ${dimensions.height}`);
      innerSvgNode.setAttribute('width', `${dimensions.width}`);
      innerSvgNode.setAttribute('height', `${dimensions.height}`);
    }

    // Set the unique instance ID on the root SVG element
    svg.setAttribute('id', this.component.id);

    // Ensure background hitbox is present for robust hit-testing
    this.ensureHitBox(svg);

    // Ensure selection highlight and hover outline structures are present
    // Handled externally in WorkspaceView.tsx's #overlays-layer for strict layer ordering (Task 4)
    // this.ensureSelectionAndHoverGroups(svg);

    // Ensure interactive pin overlays are present and updated
    // Handled externally in WorkspaceView.tsx's #pins-layer for strict layer ordering (Task 4)
    // this.ensurePinsGroup(svg, context);

    // Apply translations, rotations, and scaling
    const { position, rotation, scale } = this.component.transform;
    const scaleX = scale?.x !== undefined ? scale.x : 1;
    const scaleY = scale?.y !== undefined ? scale.y : 1;

    // Unify scaling, rotation, and flipping relative to visual center
    const dimensions = getComponentSvgDimensions(this.component);
    const cx = dimensions.centerX;
    const cy = dimensions.centerY;
    const minX = dimensions.minX;
    const minY = dimensions.minY;

    // Use layout-coordinate visual center for accurate rotation/scaling inside SVG viewBox context
    const lcx = cx - minX;
    const lcy = cy - minY;

    // Incorporate viewport transforms and align local (0,0) to world (position.x, position.y)
    const tx = (position.x + minX) * context.viewport.scale + context.viewport.translation.x;
    const ty = (position.y + minY) * context.viewport.scale + context.viewport.translation.y;

    svg.setAttribute(
      'transform',
      `translate(${tx}, ${ty}) scale(${context.viewport.scale}) translate(${lcx}, ${lcy}) rotate(${rotation}) scale(${scaleX}, ${scaleY}) translate(${-lcx}, ${-lcy})`
    );

    // Disable built-in selection and hover overlays from original SVGs to prevent interference with unified overlays-layer
    const selectionGroup = svg.querySelector('#selection-group');
    if (selectionGroup instanceof SVGElement) {
      selectionGroup.setAttribute('opacity', '0');
    }

    const hoverGroup = svg.querySelector('#hover-group');
    if (hoverGroup instanceof SVGElement) {
      hoverGroup.setAttribute('opacity', '0');
    }

    const legacyValueLabel = svg.querySelector('#value-label');
    if (legacyValueLabel instanceof SVGElement) {
      legacyValueLabel.setAttribute('opacity', '0');
    }

    // Resolve Pin IDs and dynamic electrical colors
    this.component.pins.forEach(pin => {
      const pinName = pin.name;
      const pinNode = svg.querySelector(`#pin-${pinName}`);
      if (pinNode instanceof SVGElement) {
        pinNode.setAttribute('stroke', pin.isConnected ? '#22c55e' : '#94a3b8');
      }
    });

    const appearanceEngine = ComponentAppearanceEngine.getInstance();
    if (appearanceEngine.hasProcessor(this.component.definitionId)) {
      const innerSvg = svg.tagName.toLowerCase() === 'svg' ? svg : (svg.querySelector('svg') || svg);
      appearanceEngine.process(this.component, innerSvg);
    }

    // Ensure crisp visible color for stroke="currentColor" symbols and respect visibility/opacity properties
    svg.style.color = '#f1f5f9';
    svg.style.display = this.component.visibility === false ? 'none' : '';
    const resolvedOpacity =
      this.component.visibility === false
        ? '0'
        : String(this.component.properties?.opacity ?? 1);
    svg.setAttribute('opacity', resolvedOpacity);

    // Attach SVG node to the corresponding layer container
    const targetLayer = context.layering.getLayerContainer('components');
    if (targetLayer && svg.parentNode !== targetLayer) {
      targetLayer.appendChild(svg);
    }
  }





  private ensureHitBox(svg: SVGElement): void {
    const innerSvg = svg.tagName.toLowerCase() === 'svg' ? svg : (svg.querySelector('svg') || svg);
    let hitBox = innerSvg.querySelector('.component-hit-box');
    if (!hitBox) {
      const artwork = getVisibleArtworkBounds(this.component);
      const hitAttrs = SymbolHitbox.getHitboxAttributes(artwork);
      
      hitBox = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      hitBox.setAttribute('class', 'component-hit-box');
      hitBox.setAttribute('x', hitAttrs.x.toString());
      hitBox.setAttribute('y', hitAttrs.y.toString());
      hitBox.setAttribute('width', hitAttrs.width.toString());
      hitBox.setAttribute('height', hitAttrs.height.toString());
      hitBox.setAttribute('fill', hitAttrs.fill);
      hitBox.setAttribute('pointer-events', hitAttrs.pointerEvents);
      
      innerSvg.insertBefore(hitBox, innerSvg.firstChild);
    }
  }

  public destroy(): void {
    if (this.unsubscribeProperties) {
      this.unsubscribeProperties();
      this.unsubscribeProperties = null;
    }
    if (this.svgElement && this.svgElement.parentNode) {
      this.svgElement.parentNode.removeChild(this.svgElement);
    }
    this.svgElement = null;
  }
}
