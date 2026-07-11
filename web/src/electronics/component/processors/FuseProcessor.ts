import { AppearanceProcessor } from '../AppearanceEngine';
import { ComponentInstance } from '../ComponentInstance';

/**
 * FuseProcessor handles rendering the fuse filament curve as intact or broken
 * depending on whether the fuse is blown.
 */
export class FuseProcessor implements AppearanceProcessor {
  public process(svg: SVGElement, component: ComponentInstance): void {
    const isBlown = !!component.properties.blown;
    
    const filament = svg.querySelector('#filament') as SVGPathElement | null;
    if (filament) {
      if (isBlown) {
        // Broken curve with a gap and shifted coordinates, with grey/burnt styling
        filament.setAttribute('d', 'M -6.5 0 C -5 -1, -4.5 -1, -3 -0.8 M 3 0.8 C 4.5 1, 5 1, 6.5 0');
        filament.setAttribute('stroke', '#64748B');
        filament.setAttribute('opacity', '0.5');
      } else {
        // Continuous smooth standard s-curve, with amber styling
        filament.setAttribute('d', 'M -6.5 0 C -3 -2.5, -3 2.5, 0 0 C 3 -2.5, 3 2.5, 6.5 0');
        filament.setAttribute('stroke', '#D97706');
        filament.setAttribute('opacity', '1.0');
      }
    }
  }
}
