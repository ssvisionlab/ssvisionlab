import { AppearanceProcessor } from '../AppearanceEngine';
import { ComponentInstance } from '../ComponentInstance';

/**
 * PotentiometerProcessor handles updating the potentiometer's visual resistance label 
 * and rotating the wiper knob arrow based on wiperPosition.
 */
export class PotentiometerProcessor implements AppearanceProcessor {
  public process(svg: SVGElement, component: ComponentInstance): void {
    const resistance = component.properties.total_resistance !== undefined 
      ? component.properties.total_resistance 
      : (component.properties.resistance !== undefined ? component.properties.resistance : '10k');
    const rawWiper = component.properties.wiper_position !== undefined 
      ? component.properties.wiper_position 
      : (component.properties.wiperPosition !== undefined ? component.properties.wiperPosition : 0.5);
    const wiperPosition = typeof rawWiper === 'string' ? parseFloat(rawWiper) : (typeof rawWiper === 'number' ? rawWiper : 0.5);
    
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
      label.setAttribute('y', '-12'); // Positioned clearly above the potentiometer body to avoid overlap
      svg.appendChild(label);
    }
    
    if (label) {
      label.textContent = String(resistance);
    }

    // Rotate the wiper arrow based on wiperPosition (0 to 1 mapping to -135deg to +135deg)
    const wiperArrow = svg.querySelector('#wiper_arrow') as SVGElement | null;
    if (wiperArrow) {
      const angle = (wiperPosition * 270) - 135;
      wiperArrow.setAttribute('transform', `rotate(${angle})`);
    }
  }
}
