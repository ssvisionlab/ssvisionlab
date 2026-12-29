import { AppearanceProcessor } from '../AppearanceEngine';
import { ComponentInstance } from '../ComponentInstance';

/**
 * ResistorProcessor handles the Layer 2 (Appearance) rendering of color bands
 * on the resistor's Layer 1 (Geometry), mapping from Layer 3 (Properties) resistance values.
 */
export class ResistorProcessor implements AppearanceProcessor {
  public process(svg: SVGElement, component: ComponentInstance): void {
    const resistanceProp = component.properties.resistance;
    const toleranceProp = component.properties.tolerance || '5%';

    const ohms = this.parseResistance(resistanceProp);
    const { band1, band2, band3 } = this.getResistorBands(ohms);
    const band4 = this.getToleranceColor(toleranceProp);

    const bodyColor =
      typeof component.properties.color === 'string' && component.properties.color.trim().length > 0
        ? component.properties.color.trim()
        : null;

    if (bodyColor) {
      const explicitBody = svg.querySelector('#resistor-body') as SVGElement | null;
      if (explicitBody) {
        explicitBody.setAttribute('fill', bodyColor);
      } else {
        const zigzag = svg.querySelector('polyline');
        if (zigzag) {
          zigzag.setAttribute('stroke', bodyColor);
        }
      }
    }

    const band1Rect = svg.querySelector('#resistor-band-1') as SVGRectElement | null;
    const band2Rect = svg.querySelector('#resistor-band-2') as SVGRectElement | null;
    const band3Rect = svg.querySelector('#resistor-band-3') as SVGRectElement | null;
    const band4Rect = svg.querySelector('#resistor-band-4') as SVGRectElement | null;

    if (band1Rect || band2Rect || band3Rect || band4Rect) {
      if (band1Rect) band1Rect.setAttribute('fill', band1);
      if (band2Rect) band2Rect.setAttribute('fill', band2);
      if (band3Rect) band3Rect.setAttribute('fill', band3);
      if (band4Rect) band4Rect.setAttribute('fill', band4);
      return;
    }

    const bandRects = Array.from(svg.querySelectorAll('rect')).filter(rect => {
      const fill = rect.getAttribute('fill');
      const width = parseFloat(rect.getAttribute('width') || '0');
      return fill !== 'transparent' && fill !== '#F3E8D5' && width > 0 && width <= 4;
    });

    if (bandRects.length >= 4) {
      bandRects[0].setAttribute('fill', band1);
      bandRects[1].setAttribute('fill', band2);
      bandRects[2].setAttribute('fill', band3);
      bandRects[3].setAttribute('fill', band4);
    }
  }

  /**
   * Robust parser that converts standard engineering notations like "4k7", "1.2M", "220" into numeric values.
   */
  private parseResistance(str: any): number {
    if (str === undefined || str === null) return 10000;
    
    let clean = str.toString().trim().toLowerCase().replace(/ohm|[\sΩ]/gi, '');
    
    if (clean.includes('k')) {
      const parts = clean.split('k');
      const major = parseFloat(parts[0]) || 0;
      const minor = parts[1] ? parseFloat('.' + parts[1]) || 0 : 0;
      return (major + minor) * 1000;
    }
    
    if (clean.includes('m')) {
      const parts = clean.split('m');
      const major = parseFloat(parts[0]) || 0;
      const minor = parts[1] ? parseFloat('.' + parts[1]) || 0 : 0;
      return (major + minor) * 1000000;
    }
    
    const val = parseFloat(clean);
    return isNaN(val) ? 10000 : val;
  }

  /**
   * Converts ohms to 4-band color codes.
   */
  private getResistorBands(val: number): { band1: string; band2: string; band3: string } {
    if (val <= 0) {
      return { band1: '#1E293B', band2: '#1E293B', band3: '#1E293B' };
    }

    const exp = Math.floor(Math.log10(val));
    let digits = Math.round(val / Math.pow(10, exp - 1));
    let multiplier = exp - 1;

    if (digits >= 100) {
      digits = 10;
      multiplier++;
    } else if (digits < 10) {
      digits *= 10;
      multiplier--;
    }

    const d1 = Math.floor(digits / 10);
    const d2 = digits % 10;

    const colorCodes = [
      '#1E293B', // 0: Black
      '#B45309', // 1: Brown
      '#EF4444', // 2: Red
      '#F97316', // 3: Orange
      '#EAB308', // 4: Yellow
      '#22C55E', // 5: Green
      '#3B82F6', // 6: Blue
      '#A855F7', // 7: Violet
      '#6B7280', // 8: Grey
      '#F8FAFC'  // 9: White
    ];

    const b1 = colorCodes[d1] || '#1E293B';
    const b2 = colorCodes[d2] || '#1E293B';
    
    let b3 = '#1E293B';
    if (multiplier === -1) {
      b3 = '#D97706'; // Gold multiplier (0.1)
    } else if (multiplier === -2) {
      b3 = '#94A3B8'; // Silver multiplier (0.01)
    } else if (multiplier >= 0 && multiplier <= 9) {
      b3 = colorCodes[multiplier];
    }

    return { band1: b1, band2: b2, band3: b3 };
  }

  /**
   * Resolves resistor tolerance color code.
   */
  private getToleranceColor(tolerance: string): string {
    const clean = tolerance.toString().trim().replace(/%/g, '');
    switch (clean) {
      case '1':
        return '#B45309'; // Brown (1%)
      case '2':
        return '#EF4444'; // Red (2%)
      case '10':
        return '#94A3B8'; // Silver (10%)
      case '5':
      default:
        return '#D97706'; // Gold (5%)
    }
  }
}
