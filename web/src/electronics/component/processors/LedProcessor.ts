import { AppearanceProcessor } from '../AppearanceEngine';
import { ComponentInstance } from '../ComponentInstance';

/**
 * LedProcessor handles Layer 2 (Appearance) styling of the LED dome housing, bottom collar,
 * and internal die based on Layer 3 (Properties) color choices and Layer 5 (Simulation) power states.
 */
export class LedProcessor implements AppearanceProcessor {
  public process(svg: SVGElement, component: ComponentInstance): void {
    const isOn = !!component.properties.on;
    const color = component.properties.color || '#ef4444';

    const dome = svg.querySelector('#led-dome') as SVGElement | null;
    const collar = svg.querySelector('#led-collar') as SVGElement | null;
    const die = svg.querySelector('#led-die') as SVGElement | null;
    const highlight = svg.querySelector('#led-highlight') as SVGElement | null;

    const strokeColor = isOn ? color : '#1E293B';
    const domeOpacity = isOn ? '0.75' : '0.25';
    const collarOpacity = isOn ? '0.90' : '0.40';

    if (dome) {
      dome.setAttribute('fill', color);
      dome.setAttribute('fill-opacity', domeOpacity);
      dome.setAttribute('stroke', '#1E293B');
    }

    if (collar) {
      collar.setAttribute('fill', color);
      collar.setAttribute('fill-opacity', collarOpacity);
      collar.setAttribute('stroke', '#1E293B');
    }

    if (die) {
      die.setAttribute('fill', color);
      die.setAttribute('stroke', isOn ? '#FFFFFF' : '#1E293B');
    }

    if (highlight) {
      highlight.setAttribute('stroke', isOn ? '#FFFFFF' : '#E2E8F0');
      highlight.setAttribute('opacity', isOn ? '0.8' : '0.6');
    }

    if (!dome && !collar) {
      const paths = svg.querySelectorAll('path');
      paths.forEach(path => {
        const fill = path.getAttribute('fill');
        if (fill && fill !== 'none' && fill !== 'transparent' && fill !== '#1E293B' && fill !== '#1e293b') {
          path.setAttribute('fill', color);
          const fillOpacity = path.getAttribute('d')?.includes('C -10 -26.5') ? domeOpacity : collarOpacity;
          path.setAttribute('fill-opacity', fillOpacity);
        }

        const stroke = path.getAttribute('stroke');
        if (stroke && stroke !== '#94A3B8' && stroke !== '#94a3b8' && stroke !== '#E2E8F0' && stroke !== '#64748b' && stroke !== 'none') {
          path.setAttribute('stroke', strokeColor);
        }
      });

      const rects = svg.querySelectorAll('rect');
      rects.forEach(rect => {
        const fill = rect.getAttribute('fill');
        if (fill === '#EF4444' || fill === '#ef4444') {
          rect.setAttribute('fill', color);
          rect.setAttribute('stroke', isOn ? '#FFFFFF' : '#1E293B');
        }
      });
    }

    svg.style.filter = isOn ? `drop-shadow(0px 0px 8px ${color})` : 'none';
    svg.style.transition = 'filter 150ms cubic-bezier(0.4, 0, 0.2, 1)';
  }
}
