import { AppearanceProcessor } from '../AppearanceEngine';
import { ComponentInstance } from '../ComponentInstance';

/**
 * CapacitorProcessor handles updating the capacitor's visual label representation
 * when the capacitance property is modified.
 */
export class CapacitorProcessor implements AppearanceProcessor {
  public process(svg: SVGElement, component: ComponentInstance): void {
    const capacitance = component.properties.capacitance !== undefined ? component.properties.capacitance : '100nF';
    
    // Manage dynamic label using stable SVG ID "#value-label"
    let label = svg.querySelector('#value-label') as SVGTextElement | null;
    if (!label && typeof document !== 'undefined') {
      label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      label.setAttribute('id', 'value-label');
      label.setAttribute('fill', 'currentColor');
      label.setAttribute('font-size', '6.5');
      label.setAttribute('font-family', 'monospace');
      label.setAttribute('font-weight', 'bold');
      label.setAttribute('text-anchor', 'middle');
      label.setAttribute('x', '0');
      label.setAttribute('y', '14');
      svg.appendChild(label);
    }
    
    if (label) {
      label.textContent = String(capacitance);
    }
  }
}
