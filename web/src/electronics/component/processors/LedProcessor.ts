import { AppearanceProcessor } from '../AppearanceEngine';
import { ComponentInstance } from '../ComponentInstance';

/**
 * LedProcessor handles Layer 2 (Appearance) styling of the LED dome housing, bottom collar,
 * and internal die based on Layer 3 (Properties) color choices and Layer 5 (Simulation) power states.
 */
export class LedProcessor implements AppearanceProcessor {
  public process(svg: SVGElement, component: ComponentInstance): void {
    const isOn = !!component.properties.on;
    const color = component.properties.ledColor || component.properties.color || '#ef4444';

    const dome = svg.querySelector('#led-dome') as SVGElement | null;
    const collar = svg.querySelector('#led-collar') as SVGElement | null;
    const die = svg.querySelector('#led-die') as SVGElement | null;
    const highlight = svg.querySelector('#led-highlight') as SVGElement | null;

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
      // Schematic LED styling!
      // When powered, color the diode polygon, vertical bar line, lead lines, arrows, and circles
      const polygon = svg.querySelector('polygon');
      if (polygon) {
        polygon.setAttribute('stroke', isOn ? color : 'currentColor');
        polygon.setAttribute('fill', isOn ? color : 'none');
        polygon.setAttribute('fill-opacity', isOn ? '0.35' : '0');
      }

      const paths = svg.querySelectorAll('path');
      paths.forEach(path => {
        path.setAttribute('stroke', isOn ? color : 'currentColor');
      });

      const lines = svg.querySelectorAll('line');
      lines.forEach(line => {
        line.setAttribute('stroke', isOn ? color : 'currentColor');
      });

      const circles = svg.querySelectorAll('circle');
      circles.forEach(circle => {
        circle.setAttribute('stroke', isOn ? color : 'currentColor');
      });
    }

    svg.style.filter = isOn ? `drop-shadow(0px 0px 8px ${color})` : 'none';
    svg.style.transition = 'filter 150ms cubic-bezier(0.4, 0, 0.2, 1)';
  }
}
