import { AppearanceProcessor } from '../AppearanceEngine';
import { ComponentInstance } from '../ComponentInstance';

/**
 * DiodeProcessor handles orientation shifting of the cathode band
 * and optional highlighting when properties change.
 */
export class DiodeProcessor implements AppearanceProcessor {
  public process(svg: SVGElement, component: ComponentInstance): void {
    const orientation = component.properties.orientation || 'normal';
    const cathodeHighlight = !!component.properties.cathodeHighlight;
    
    const cathodeBand = svg.querySelector('#cathode_band') as SVGRectElement | null;
    if (cathodeBand) {
      if (orientation === 'reversed') {
        cathodeBand.setAttribute('x', '-7.5');
      } else {
        cathodeBand.setAttribute('x', '4.5');
      }
      
      if (cathodeHighlight) {
        cathodeBand.setAttribute('fill', '#EF4444'); // Highlight cathode in red/active color
      } else {
        cathodeBand.setAttribute('fill', '#94A3B8'); // Standard slate band
      }
    }
  }
}
