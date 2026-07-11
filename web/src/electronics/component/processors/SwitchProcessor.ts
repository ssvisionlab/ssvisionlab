import { AppearanceProcessor } from '../AppearanceEngine';
import { ComponentInstance } from '../ComponentInstance';

/**
 * SwitchProcessor handles Layer 2 (Appearance) styling of SPST switch levers,
 * dynamically opening or closing the terminal path based on Layer 5 (Simulation) state.
 */
export class SwitchProcessor implements AppearanceProcessor {
  public process(svg: SVGElement, component: ComponentInstance): void {
    const state = component.properties.state;
    const isClosed = state !== undefined
      ? (state === true || state === 'on' || state === 'closed')
      : !!component.properties.closed;

    const lever = svg.querySelector('.switch-lever') || svg.querySelector('#lever');
    if (lever instanceof SVGElement) {
      lever.setAttribute('d', isClosed ? 'M -10 0 L 10 0' : 'M -10 0 L 8 -8');
    }
  }
}
