import { AppearanceProcessor } from '../AppearanceEngine';
import { ComponentInstance } from '../ComponentInstance';

/**
 * Updates the text inside the Port primitive SVG chevron dynamically from `properties.name`
 * (or fallback reference such as P1, P2) and keeps text upright when rotated 180°.
 */
export class PortProcessor implements AppearanceProcessor {
  public process(svg: SVGElement, component: ComponentInstance): void {
    const labelEl = (svg.querySelector('#port-label') || svg.querySelector('text')) as SVGTextElement | null;
    if (!labelEl) return;

    const propName =
      typeof component.properties?.name === 'string' ? component.properties.name.trim() : '';
    const refFallback =
      typeof component.properties?._resolvedPortRef === 'string'
        ? component.properties._resolvedPortRef.trim()
        : '';
    const compName =
      component.name && component.name.trim().toLowerCase() !== 'port'
        ? component.name.trim()
        : '';

    const rawText = propName || refFallback || compName || 'P1';
    const displayText = rawText.length > 7 ? rawText.slice(0, 7) : rawText;

    labelEl.textContent = displayText;
    labelEl.setAttribute('font-size', displayText.length >= 5 ? '7' : '8.5');

    const rot = ((Math.round(component.transform?.rotation || 0) % 360) + 360) % 360;
    if (rot === 180) {
      labelEl.setAttribute('transform', 'rotate(180, -10, 0)');
    } else {
      labelEl.removeAttribute('transform');
    }
  }
}
