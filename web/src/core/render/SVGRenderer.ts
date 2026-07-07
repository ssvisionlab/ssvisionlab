import { Renderer } from './Renderer';
import { RenderContext } from './RenderContext';
import { Component } from '../component/Component';
import { SVGParser } from './SVGParser';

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
      // Find element matching 'pin-<pin_name>' (e.g. 'pin-anode')
      const pinName = pin.name; // e.g. 'anode'
      const pinNode = svg.querySelector(`#pin-${pinName}`);
      if (pinNode instanceof SVGElement) {
        // Drive electrical status colors on the SVG pin node representation
        pinNode.setAttribute('stroke', pin.isConnected ? '#22c55e' : '#94a3b8');
      }
    });

    // 1. Dynamic Switch Lever Rendering
    if (this.component.definitionId === 'switch') {
      const isClosed = !!this.component.properties.closed;
      const lever = svg.querySelector('.switch-lever');
      if (lever instanceof SVGElement) {
        lever.setAttribute('d', isClosed ? 'M 35 20 L 65 20' : 'M 35 20 L 60 5');
      }
    }

    // 2. Dynamic LED Indicator Rendering
    if (this.component.definitionId === 'led') {
      const isOn = !!this.component.properties.on;
      const color = this.component.properties.color || '#ef4444';
      const ledColor = isOn ? color : '#475569';
      const fillColor = isOn ? color : '#1e293b';

      const elements = svg.querySelectorAll('path, circle, rect');
      elements.forEach(el => {
        // Update stroke
        const stroke = el.getAttribute('stroke');
        if (stroke && stroke !== '#00d8f6' && stroke !== '#475569' && stroke !== '#94a3b8') {
          el.setAttribute('stroke', ledColor);
        }
        // Update fill
        const fill = el.getAttribute('fill');
        if (fill && fill !== 'none' && fill !== '#0f1319' && fill !== '#1e293b') {
          el.setAttribute('fill', fillColor);
        }
      });
    }

    // Attach SVG node to the corresponding layer container
    const targetLayer = context.layering.getLayerContainer('components');
    if (targetLayer && svg.parentNode !== targetLayer) {
      targetLayer.appendChild(svg);
    }
  }

  private ensureSelectionAndHoverGroups(svg: SVGElement): void {
    const widthAttr = svg.getAttribute('width') || svg.getAttribute('viewBox')?.split(' ')[2] || '50';
    const heightAttr = svg.getAttribute('height') || svg.getAttribute('viewBox')?.split(' ')[3] || '50';
    const w = parseFloat(widthAttr) || 50;
    const h = parseFloat(heightAttr) || 50;

    let selectionGroup = svg.querySelector('#selection-group');
    if (!selectionGroup) {
      selectionGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      selectionGroup.setAttribute('id', 'selection-group');
      selectionGroup.setAttribute('opacity', '0');
      
      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', '-2');
      rect.setAttribute('y', '-2');
      rect.setAttribute('width', (w + 4).toString());
      rect.setAttribute('height', (h + 4).toString());
      rect.setAttribute('fill', 'rgba(56, 189, 248, 0.08)');
      rect.setAttribute('stroke', '#38bdf8');
      rect.setAttribute('stroke-width', '1.5');
      rect.setAttribute('rx', '4');
      
      selectionGroup.appendChild(rect);
      svg.appendChild(selectionGroup);
    }

    let hoverGroup = svg.querySelector('#hover-group');
    if (!hoverGroup) {
      hoverGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      hoverGroup.setAttribute('id', 'hover-group');
      hoverGroup.setAttribute('opacity', '0');
      
      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', '-2');
      rect.setAttribute('y', '-2');
      rect.setAttribute('width', (w + 4).toString());
      rect.setAttribute('height', (h + 4).toString());
      rect.setAttribute('fill', 'none');
      rect.setAttribute('stroke', '#22c55e');
      rect.setAttribute('stroke-width', '1.5');
      rect.setAttribute('stroke-dasharray', '3,3');
      rect.setAttribute('rx', '4');
      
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
        const match = this.component.assetReference?.pins.find(p => p.id === pin.name);
        const localX = match ? match.x : pin.position.x;
        const localY = match ? match.y : pin.position.y;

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
        pinMarker.appendChild(triggerCircle);

        if (workspace) {
          triggerCircle.addEventListener('pointerdown', (e) => {
            if ((workspace as any).currentTool === 'wire') {
              e.stopPropagation();
              e.preventDefault();
              workspace.selectPin(pin);
            }
          });

          triggerCircle.addEventListener('pointerenter', () => {
            if ((workspace as any).currentTool === 'wire') {
              workspace.hoverPin(pin, true);
            }
          });

          triggerCircle.addEventListener('pointerleave', () => {
            if ((workspace as any).currentTool === 'wire') {
              workspace.hoverPin(pin, false);
            }
          });
        }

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

    // Toggle interactive pins pointer events based on active tool
    const isWireTool = workspace && (workspace as any).currentTool === 'wire';
    if (pinsGroup) {
      (pinsGroup as SVGElement).style.pointerEvents = isWireTool ? 'auto' : 'none';
    }
  }

  private ensureHitBox(svg: SVGElement): void {
    let hitBox = svg.querySelector('.component-hit-box');
    if (!hitBox) {
      const widthAttr = svg.getAttribute('width') || svg.getAttribute('viewBox')?.split(' ')[2] || '50';
      const heightAttr = svg.getAttribute('height') || svg.getAttribute('viewBox')?.split(' ')[3] || '50';
      
      hitBox = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      hitBox.setAttribute('class', 'component-hit-box');
      hitBox.setAttribute('x', '0');
      hitBox.setAttribute('y', '0');
      hitBox.setAttribute('width', widthAttr);
      hitBox.setAttribute('height', heightAttr);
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
