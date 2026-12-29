import { AppearanceProcessor } from '../AppearanceEngine';
import { ComponentInstance } from '../ComponentInstance';

/**
 * LedProcessor handles Layer 2 (Appearance) styling of the LED dome housing, bottom collar,
 * and internal die based on Layer 3 (Properties) color choices and Layer 5 (Simulation) power/fault states.
 */
export class LedProcessor implements AppearanceProcessor {
  public process(svg: SVGElement, component: ComponentInstance): void {
    const isOn = !!component.properties.on;
    const isBroken = !!component.properties.broken;
    const isSpark = !!component.properties.spark;
    const isOverheated = !!component.properties.overheated;
    const rawBrightness = Number(component.properties.brightness);
    const brightness = Number.isFinite(rawBrightness) ? Math.min(1, Math.max(0.15, rawBrightness)) : 1;
    const baseColor = component.properties.ledColor || component.properties.color || '#ef4444';
    const color = isBroken ? '#334155' : baseColor;

    const dome = svg.querySelector('#led-dome') as SVGElement | null;
    const collar = svg.querySelector('#led-collar') as SVGElement | null;
    const die = svg.querySelector('#led-die') as SVGElement | null;
    const highlight = svg.querySelector('#led-highlight') as SVGElement | null;

    const domeOpacity = isBroken ? '0.45' : isOn ? String(0.35 + brightness * 0.5) : '0.25';
    const collarOpacity = isBroken ? '0.55' : isOn ? '0.90' : '0.40';

    if (dome) {
      dome.setAttribute('fill', color);
      dome.setAttribute('fill-opacity', domeOpacity);
      dome.setAttribute('stroke', isBroken ? '#ef4444' : '#1E293B');
    }

    if (collar) {
      collar.setAttribute('fill', color);
      collar.setAttribute('fill-opacity', collarOpacity);
      collar.setAttribute('stroke', isBroken ? '#ef4444' : '#1E293B');
    }

    if (die) {
      die.setAttribute('fill', isBroken ? '#0f172a' : color);
      die.setAttribute('stroke', isBroken ? '#7f1d1d' : isOn ? '#FFFFFF' : '#1E293B');
    }

    if (highlight) {
      highlight.setAttribute('stroke', isBroken ? '#475569' : isOn ? '#FFFFFF' : '#E2E8F0');
      highlight.setAttribute('opacity', isBroken ? '0.2' : isOn ? String(0.5 + brightness * 0.45) : '0.6');
    }

    if (!dome && !collar) {
      const polygon = svg.querySelector('polygon');
      if (polygon) {
        polygon.setAttribute('stroke', isBroken ? '#ef4444' : isOn ? baseColor : 'currentColor');
        polygon.setAttribute('fill', isBroken ? '#1f2937' : isOn ? baseColor : 'none');
        polygon.setAttribute('fill-opacity', isBroken ? '0.6' : isOn ? String(0.18 + brightness * 0.35) : '0');
      }

      const paths = svg.querySelectorAll('path');
      paths.forEach(path => {
        path.setAttribute('stroke', isBroken ? '#ef4444' : isOn ? baseColor : 'currentColor');
      });

      const lines = svg.querySelectorAll('line');
      lines.forEach(line => {
        line.setAttribute('stroke', isBroken ? '#ef4444' : isOn ? baseColor : 'currentColor');
      });

      const circles = svg.querySelectorAll('circle');
      circles.forEach(circle => {
        circle.setAttribute('stroke', isBroken ? '#ef4444' : isOn ? baseColor : 'currentColor');
      });
    }

    if (isSpark && isBroken) {
      svg.style.filter = 'drop-shadow(0px 0px 10px #f97316)';
    } else if (isBroken) {
      svg.style.filter = 'grayscale(0.7) brightness(0.75)';
    } else if (isOverheated && isOn) {
      svg.style.filter = `drop-shadow(0px 0px ${Math.round(8 + brightness * 8)}px #f59e0b)`;
    } else if (isOn) {
      const blur = Math.round(4 + brightness * 10);
      svg.style.filter = `drop-shadow(0px 0px ${blur}px ${baseColor})`;
    } else {
      svg.style.filter = 'none';
    }
    svg.style.transition = 'filter 150ms cubic-bezier(0.4, 0, 0.2, 1)';
  }
}
