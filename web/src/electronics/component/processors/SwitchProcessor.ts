import { AppearanceProcessor } from '../AppearanceEngine';
import { ComponentInstance } from '../ComponentInstance';
import { isSwitchClosed } from '../../electrical/realWorldSpecs';

/**
 * SwitchProcessor handles Layer 2 (Appearance) styling of interactive switches
 * (SPST, push button, SPDT, and logic toggle), dynamically reflecting state changes
 * on schematic SVG elements.
 */
export class SwitchProcessor implements AppearanceProcessor {
  public process(svg: SVGElement, component: ComponentInstance): void {
    const defId = String(component.definitionId || '').toLowerCase();
    const props = component.properties || {};

    if (defId === 'logic_toggle') {
      const isHigh = Number(props.logicState ?? 0) === 1;
      const box = svg.querySelector('.logic-toggle-box') || svg.querySelector('rect:not(.component-hit-box)');
      const label = svg.querySelector('.logic-toggle-text') || svg.querySelector('text');
      const lead = svg.querySelector('line');
      if (box instanceof SVGElement) {
        box.setAttribute('stroke', isHigh ? '#34D399' : '#CBD5E1');
        box.setAttribute('fill', isHigh ? '#064E3B' : '#0B1120');
      }
      if (label instanceof SVGElement) {
        label.textContent = isHigh ? '1' : '0';
        label.setAttribute('fill', isHigh ? '#34D399' : '#38BDF8');
      }
      if (lead instanceof SVGElement) {
        lead.setAttribute('stroke', isHigh ? '#34D399' : '#CBD5E1');
      }
      return;
    }

    if (defId === 'spdt_switch') {
      const isThrowB = String(props.activeThrow || 'A').toUpperCase() === 'B';
      const lever = svg.querySelector('.spdt-lever') || svg.querySelector('.switch-lever') || svg.querySelector('line:nth-of-type(4)');
      if (lever instanceof SVGElement) {
        const targetY = isThrowB ? '17' : '-17';
        if (lever.tagName.toLowerCase() === 'path') {
          lever.setAttribute('d', `M -12 0 L 14 ${targetY}`);
        } else {
          lever.setAttribute('x1', '-12');
          lever.setAttribute('y1', '0');
          lever.setAttribute('x2', '14');
          lever.setAttribute('y2', targetY);
        }
        lever.setAttribute('stroke', isThrowB ? '#F59E0B' : '#38BDF8');
      }
      return;
    }

    const isClosed = isSwitchClosed(component);
    const lever = svg.querySelector('.switch-lever') || svg.querySelector('#lever');
    if (lever instanceof SVGElement) {
      if (lever.tagName.toLowerCase() === 'path') {
        lever.setAttribute('d', isClosed ? 'M -14 0 L 14 0' : 'M -14 0 L 11 -13');
      } else {
        lever.setAttribute('x1', '-14');
        lever.setAttribute('y1', '0');
        lever.setAttribute('x2', isClosed ? '14' : '11');
        lever.setAttribute('y2', isClosed ? '0' : '-13');
      }
      lever.setAttribute('stroke', isClosed ? '#34D399' : '#38BDF8');
    }
  }
}
