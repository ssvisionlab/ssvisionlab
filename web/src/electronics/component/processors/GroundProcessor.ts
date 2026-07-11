import { AppearanceProcessor } from '../AppearanceEngine';
import { ComponentInstance } from '../ComponentInstance';

/**
 * GroundProcessor handles modifying the ground plates' SVG attributes to show
 * different standard symbol variations (standard, chassis, digital/triangle).
 */
export class GroundProcessor implements AppearanceProcessor {
  public process(svg: SVGElement, component: ComponentInstance): void {
    const groundType = component.properties.groundType || 'standard';
    
    const plate1 = svg.querySelector('#plate_1') as SVGLineElement | null;
    const plate2 = svg.querySelector('#plate_2') as SVGLineElement | null;
    const plate3 = svg.querySelector('#plate_3') as SVGLineElement | null;
    
    if (!plate1 || !plate2 || !plate3) return;
    
    if (groundType === 'digital' || groundType === 'triangle') {
      // Form a clean triangle pointing down using the three lines
      // Plate 1: top horizontal bar
      plate1.setAttribute('x1', '-10');
      plate1.setAttribute('y1', '-5');
      plate1.setAttribute('x2', '10');
      plate1.setAttribute('y2', '-5');
      
      // Plate 2: left side slant
      plate2.setAttribute('x1', '-10');
      plate2.setAttribute('y1', '-5');
      plate2.setAttribute('x2', '0');
      plate2.setAttribute('y2', '5');
      
      // Plate 3: right side slant
      plate3.setAttribute('x1', '10');
      plate3.setAttribute('y1', '-5');
      plate3.setAttribute('x2', '0');
      plate3.setAttribute('y2', '5');
    } else if (groundType === 'chassis') {
      // Form a chassis symbol (diagonal hash ticks pointing down-left from a main line)
      // Plate 1: main top horizontal line
      plate1.setAttribute('x1', '-12');
      plate1.setAttribute('y1', '-5');
      plate1.setAttribute('x2', '12');
      plate1.setAttribute('y2', '-5');
      
      // Plate 2: left hash line
      plate2.setAttribute('x1', '-6');
      plate2.setAttribute('y1', '-5');
      plate2.setAttribute('x2', '-10');
      plate2.setAttribute('y2', '1');
      
      // Plate 3: right hash line
      plate3.setAttribute('x1', '6');
      plate3.setAttribute('y1', '-5');
      plate3.setAttribute('x2', '2');
      plate3.setAttribute('y2', '1');
    } else {
      // Standard ground (three parallel horizontal lines of decreasing lengths)
      plate1.setAttribute('x1', '-12');
      plate1.setAttribute('y1', '-5');
      plate1.setAttribute('x2', '12');
      plate1.setAttribute('y2', '-5');
      
      plate2.setAttribute('x1', '-7');
      plate2.setAttribute('y1', '0');
      plate2.setAttribute('x2', '7');
      plate2.setAttribute('y2', '0');
      
      plate3.setAttribute('x1', '-2');
      plate3.setAttribute('y1', '5');
      plate3.setAttribute('x2', '2');
      plate3.setAttribute('y2', '5');
    }
  }
}
