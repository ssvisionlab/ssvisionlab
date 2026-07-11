import { AppearanceProcessor } from '../AppearanceEngine';
import { ComponentInstance } from '../ComponentInstance';

/**
 * ZenerDiodeProcessor handles updating the zener diode's visual label representation
 * when the zenerVoltage property is modified.
 */
export class ZenerDiodeProcessor implements AppearanceProcessor {
  public process(svg: SVGElement, component: ComponentInstance): void {
    let voltageStr = '5.1V';
    if (component.properties.zenerVoltage !== undefined) {
      const val = component.properties.zenerVoltage;
      if (typeof val === 'number') {
        voltageStr = `${val}V`;
      } else {
        const trimmed = String(val).trim();
        if (/^\d+(\.\d+)?$/.test(trimmed)) {
          voltageStr = `${trimmed}V`;
        } else {
          // Standardize cases like '5.1 v', '5.1  V' to '5.1V'
          voltageStr = trimmed.replace(/\s*[vV]$/, 'V');
        }
      }
    }
    
    // Manage dynamic label using stable SVG ID "#value-label"
    let label = svg.querySelector('#value-label') as SVGTextElement | null;
    if (!label && typeof document !== 'undefined') {
      label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      label.setAttribute('id', 'value-label');
      label.setAttribute('fill', 'currentColor');
      label.setAttribute('font-size', '6');
      label.setAttribute('font-family', 'monospace');
      label.setAttribute('font-weight', 'bold');
      label.setAttribute('text-anchor', 'middle');
      label.setAttribute('x', '0');
      label.setAttribute('y', '-12'); // Positioned clearly above the zener diode body to avoid overlap
      svg.appendChild(label);
    }
    
    if (label) {
      label.textContent = voltageStr;
    }
  }
}
