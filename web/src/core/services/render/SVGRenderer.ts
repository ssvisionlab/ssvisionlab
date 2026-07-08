import { Renderer } from './Renderer';
import { RenderContext } from './RenderContext';
import { Component } from '../../../electronics/component/Component';
import { SVGParser } from './SVGParser';
import { ComponentAppearanceEngine } from '../../../electronics/component/AppearanceEngine';

/**
 * Concrete renderer class for SVG vector components.
 * Operates directly on SVG DOM nodes to apply viewport offsets, highlights, and pin states.
 */
export class SVGRenderer implements Renderer {
  private svgElement: SVGElement | null = null;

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

    // Parse the SVG string if not already cached
    if (!this.svgElement) {
      try {
        this.svgElement = SVGParser.parse(rawSvg);
      } catch (error) {
        console.error(`SVGRenderer failed to parse SVG for component "${this.component.id}":`, error);
        return;
      }
    }

    const svg = this.svgElement;

    // Set the unique instance ID on the root SVG element
    svg.setAttribute('id', this.component.id);

    // Ensure background hitbox is present for robust hit-testing
    this.ensureHitBox(svg);

    // Ensure selection highlight and hover outline structures are present
    this.ensureSelectionAndHoverGroups(svg);

    // Ensure interactive pin overlays are present and updated
    this.ensurePinsGroup(svg, context);

    // Apply translations, rotations, and scaling
    const { position, rotation, scale } = this.component.transform;
    
    // Incorporate viewport transforms
    const tx = position.x * context.viewport.scale + context.viewport.translation.x;
    const ty = position.y * context.viewport.scale + context.viewport.translation.y;
    const uniformScale = context.viewport.scale * scale.x;

    // Apply standard SVG transformations attribute
    svg.setAttribute(
      'transform',
      `translate(${tx}, ${ty}) rotate(${rotation}) scale(${uniformScale})`
    );

    // Toggle selection highlights overlay (Open-Closed design)
    const selectionGroup = svg.querySelector('#selection-group');
    if (selectionGroup instanceof SVGElement) {
      selectionGroup.setAttribute('opacity', this.component.isSelected ? '1' : '0');
    }

    // Toggle hover outlines overlay
    const hoverGroup = svg.querySelector('#hover-group');
    if (hoverGroup instanceof SVGElement) {
      const isHovered = context.options?.hoveredComponentId === this.component.id;
      hoverGroup.setAttribute('opacity', isHovered ? '1' : '0');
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
      appearanceEngine.process(this.component, svg);
    }

    // Attach SVG node to the corresponding layer container
    const targetLayer = context.layering.getLayerContainer('components');
    if (targetLayer && svg.parentNode !== targetLayer) {
      targetLayer.appendChild(svg);
    }
  }

  private ensureSelectionAndHoverGroups(svg: SVGElement): void {
    const viewBoxAttr = svg.getAttribute('viewBox');
    let minX = 0;
    let minY = 0;
    let w = 50;
    let h = 50;

    if (viewBoxAttr) {
      const parts = viewBoxAttr.trim().split(/\s+/).map(parseFloat);
      if (parts.length === 4 && parts.every(p => !isNaN(p))) {
        minX = parts[0];
        minY = parts[1];
        w = parts[2];
        h = parts[3];
      }
    } else {
      const widthAttr = svg.getAttribute('width');
      const heightAttr = svg.getAttribute('height');
      w = widthAttr ? parseFloat(widthAttr) || 50 : 50;
      h = heightAttr ? parseFloat(heightAttr) || 50 : 50;
    }

    let selectionGroup = svg.querySelector('#selection-group');
    if (!selectionGroup) {
      selectionGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      selectionGroup.setAttribute('id', 'selection-group');
      selectionGroup.setAttribute('opacity', '0');
      selectionGroup.setAttribute('pointer-events', 'none');
      
      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', (minX - 2).toString());
      rect.setAttribute('y', (minY - 2).toString());
      rect.setAttribute('width', (w + 4).toString());
      rect.setAttribute('height', (h + 4).toString());
      rect.setAttribute('fill', 'rgba(56, 189, 248, 0.08)');
      rect.setAttribute('stroke', '#38bdf8');
      rect.setAttribute('stroke-width', '1.5');
      rect.setAttribute('rx', '4');
      rect.setAttribute('pointer-events', 'none');
      
      selectionGroup.appendChild(rect);
      svg.appendChild(selectionGroup);
    }

    let hoverGroup = svg.querySelector('#hover-group');
    if (!hoverGroup) {
      hoverGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      hoverGroup.setAttribute('id', 'hover-group');
      hoverGroup.setAttribute('opacity', '0');
      hoverGroup.setAttribute('pointer-events', 'none');
      
      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', (minX - 2).toString());
      rect.setAttribute('y', (minY - 2).toString());
      rect.setAttribute('width', (w + 4).toString());
      rect.setAttribute('height', (h + 4).toString());
      rect.setAttribute('fill', 'none');
      rect.setAttribute('stroke', '#22c55e');
      rect.setAttribute('stroke-width', '1.5');
      rect.setAttribute('stroke-dasharray', '3,3');
      rect.setAttribute('rx', '4');
      rect.setAttribute('pointer-events', 'none');
      
      hoverGroup.appendChild(rect);
      svg.appendChild(hoverGroup);
    }
  }

  private ensurePinsGroup(svg: SVGElement, context: RenderContext): void {
    let pinsGroup = svg.querySelector('#pins-interactive-overlay');
    const workspace = context.options?.workspace;

    if (!pinsGroup) {
      pinsGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      pinsGroup.setAttribute('id', 'pins-interactive-overlay');
      svg.appendChild(pinsGroup);

      this.component.pins.forEach(pin => {
        const relativePins = this.component.assetReference?.pins || (this.component.definition as any).pins || [];
        const match = relativePins.find((p: any) => (p.id || p.name) === pin.name);
        const localX = match ? (match.position?.x ?? match.x ?? 0) : 0;
        const localY = match ? (match.position?.y ?? match.y ?? 0) : 0;

        const pinMarker = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        pinMarker.setAttribute('class', 'interactive-pin-marker');
        pinMarker.setAttribute('data-pin-id', pin.id);
        pinMarker.style.cursor = 'pointer';

        // Glow circle for highlight and selection glow
        const glowCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        glowCircle.setAttribute('class', 'pin-glow');
        glowCircle.setAttribute('cx', localX.toString());
        glowCircle.setAttribute('cy', localY.toString());
        glowCircle.setAttribute('r', '7');
        glowCircle.setAttribute('fill', 'rgba(6, 180, 212, 0.35)');
        glowCircle.setAttribute('opacity', '0');
        glowCircle.style.transition = 'all 0.15s ease-in-out';
        pinMarker.appendChild(glowCircle);

        // Solid inner pin visual circle
        const innerCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        innerCircle.setAttribute('class', 'pin-head');
        innerCircle.setAttribute('cx', localX.toString());
        innerCircle.setAttribute('cy', localY.toString());
        innerCircle.setAttribute('r', '3.5');
        innerCircle.setAttribute('fill', '#0f172a');
        innerCircle.setAttribute('stroke', '#64748b');
        innerCircle.setAttribute('stroke-width', '1.5');
        innerCircle.style.transition = 'all 0.15s ease-in-out';
        pinMarker.appendChild(innerCircle);

        // Larger transparent target zone for easy clicks
        const triggerCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        triggerCircle.setAttribute('class', 'pin-trigger');
        triggerCircle.setAttribute('cx', localX.toString());
        triggerCircle.setAttribute('cy', localY.toString());
        triggerCircle.setAttribute('r', '9');
        triggerCircle.setAttribute('fill', 'transparent');
        triggerCircle.setAttribute('pointer-events', 'all');
        pinMarker.appendChild(triggerCircle);

        if (workspace) {
          triggerCircle.addEventListener('pointerenter', () => {
            workspace.hoverPin(pin, true);
          });

          triggerCircle.addEventListener('pointerleave', () => {
            workspace.hoverPin(pin, false);
          });
        }

        // Set cursor to crosshair for hover/precision as required in Task 2
        pinMarker.style.cursor = 'crosshair';

        // Display tooltip using standard SVG title
        const titleEl = document.createElementNS('http://www.w3.org/2000/svg', 'title');
        titleEl.textContent = `${this.component.name}.${pin.name}`;
        pinMarker.appendChild(titleEl);

        pinsGroup!.appendChild(pinMarker);
      });
    }

    // Reactively update styling
    this.component.pins.forEach(pin => {
      const pinMarker = pinsGroup!.querySelector(`[data-pin-id="${pin.id}"]`);
      if (pinMarker) {
        const glow = pinMarker.querySelector('.pin-glow') as SVGElement | null;
        const head = pinMarker.querySelector('.pin-head') as SVGElement | null;

        if (glow && head) {
          if (pin.isSelected) {
            glow.setAttribute('opacity', '0.85');
            glow.setAttribute('r', '8.5');
            glow.setAttribute('fill', 'rgba(245, 158, 11, 0.45)');
            glow.style.transform = 'scale(1.15)';
            glow.style.transformOrigin = `${glow.getAttribute('cx')}px ${glow.getAttribute('cy')}px`;

            head.setAttribute('fill', '#f59e0b');
            head.setAttribute('stroke', '#fbbf24');
            head.setAttribute('stroke-width', '2');
            head.setAttribute('r', '4.5');
          } else if (pin.isHovered) {
            glow.setAttribute('opacity', '0.65');
            glow.setAttribute('r', '7.5');
            glow.setAttribute('fill', 'rgba(6, 180, 212, 0.35)');
            glow.style.transform = 'scale(1.1)';
            glow.style.transformOrigin = `${glow.getAttribute('cx')}px ${glow.getAttribute('cy')}px`;

            head.setAttribute('fill', '#06b6d4');
            head.setAttribute('stroke', '#22d3ee');
            head.setAttribute('stroke-width', '2');
            head.setAttribute('r', '4');
          } else {
            glow.setAttribute('opacity', '0');
            glow.setAttribute('r', '6');
            glow.style.transform = 'none';

            head.setAttribute('fill', '#0f172a');
            head.setAttribute('stroke', pin.isConnected ? '#10b981' : '#64748b');
            head.setAttribute('stroke-width', '1.5');
            head.setAttribute('r', '3.5');
          }
        }
      }
    });

    // Toggle interactive pins pointer events (always active in Sprint M4.1)
    if (pinsGroup) {
      const peValue = 'auto';
      (pinsGroup as SVGElement).setAttribute('pointer-events', peValue);
      (pinsGroup as SVGElement).style.pointerEvents = peValue;
    }
  }

  private ensureHitBox(svg: SVGElement): void {
    let hitBox = svg.querySelector('.component-hit-box');
    if (!hitBox) {
      const viewBoxAttr = svg.getAttribute('viewBox');
      let minX = 0;
      let minY = 0;
      let w = 50;
      let h = 50;

      if (viewBoxAttr) {
        const parts = viewBoxAttr.trim().split(/\s+/).map(parseFloat);
        if (parts.length === 4 && parts.every(p => !isNaN(p))) {
          minX = parts[0];
          minY = parts[1];
          w = parts[2];
          h = parts[3];
        }
      } else {
        const widthAttr = svg.getAttribute('width');
        const heightAttr = svg.getAttribute('height');
        w = widthAttr ? parseFloat(widthAttr) || 50 : 50;
        h = heightAttr ? parseFloat(heightAttr) || 50 : 50;
      }
      
      hitBox = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      hitBox.setAttribute('class', 'component-hit-box');
      hitBox.setAttribute('x', minX.toString());
      hitBox.setAttribute('y', minY.toString());
      hitBox.setAttribute('width', w.toString());
      hitBox.setAttribute('height', h.toString());
      hitBox.setAttribute('fill', 'transparent');
      hitBox.setAttribute('pointer-events', 'all');
      
      svg.insertBefore(hitBox, svg.firstChild);
    }
  }

  public destroy(): void {
    if (this.svgElement && this.svgElement.parentNode) {
      this.svgElement.parentNode.removeChild(this.svgElement);
    }
    this.svgElement = null;
  }
}
