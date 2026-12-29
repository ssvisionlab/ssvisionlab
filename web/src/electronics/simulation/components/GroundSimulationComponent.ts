import { Component } from '../../component/Component';
import { SimulationComponent } from '../SimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

/**
 * Drives LOW (0V reference) onto the net connected to a Ground symbol.
 */
export class GroundSimulationComponent implements SimulationComponent {
  public readonly id: string;
  private component: Component;

  constructor(component: Component) {
    this.id = component.id;
    this.component = component;
  }

  public initialize(_context: SimulationContext): void {}

  public evaluate(_context: SimulationContext): void {}

  public commit(context: SimulationContext): void {
    const pin = this.component.pins[0];
    if (!pin) return;
    const net = context.netManager.getPinNet(`${this.id}_${pin.name.toUpperCase()}`);
    if (net) {
      context.netStateManager.addDriver(net.id, {
        componentId: this.id,
        pinName: pin.name,
        state: SignalState.LOW,
      });
    }
  }

  public reset(): void {}

  public cleanup(): void {}
}
