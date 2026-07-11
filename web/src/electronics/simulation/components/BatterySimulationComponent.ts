import { Component } from '../../component/Component';
import { SimulationComponent } from '../SimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class BatterySimulationComponent implements SimulationComponent {
  public readonly id: string;
  private component: Component;
  private pendingPositive: SignalState = SignalState.UNKNOWN;
  private pendingNegative: SignalState = SignalState.UNKNOWN;

  constructor(component: Component) {
    this.id = component.id;
    this.component = component;
  }

  public initialize(_context: SimulationContext): void {
    // Initialization logic
  }

  public evaluate(_context: SimulationContext): void {
    // Prepare HIGH output
    this.pendingPositive = SignalState.HIGH;
    this.pendingNegative = SignalState.LOW;
  }

  public commit(context: SimulationContext): void {
    // Drive HIGH onto the positive Net and LOW onto the negative Net if present
    const posPin = this.component.pins.find(p => {
      const pinId = p.definition?.id || '';
      const pinName = p.name || '';
      const lowerName = pinName.toLowerCase();
      return (
        pinId.endsWith('_positive') ||
        pinId.endsWith('_1') ||
        pinId.endsWith('_pos') ||
        lowerName === 'positive' ||
        lowerName === 'pos' ||
        lowerName === '1' ||
        lowerName === '+'
      );
    });
    const negPin = this.component.pins.find(p => {
      const pinId = p.definition?.id || '';
      const pinName = p.name || '';
      const lowerName = pinName.toLowerCase();
      return (
        pinId.endsWith('_negative') ||
        pinId.endsWith('_2') ||
        pinId.endsWith('_neg') ||
        lowerName === 'negative' ||
        lowerName === 'neg' ||
        lowerName === '2' ||
        lowerName === '-'
      );
    });

    if (posPin) {
      const posNet = context.netManager.getPinNet(`${this.id}_${posPin.name.toUpperCase()}`);
      if (posNet) {
        context.netStateManager.addDriver(posNet.id, {
          componentId: this.id,
          pinName: posPin.name,
          state: this.pendingPositive
        });
      }
    }

    if (negPin) {
      const negNet = context.netManager.getPinNet(`${this.id}_${negPin.name.toUpperCase()}`);
      if (negNet) {
        context.netStateManager.addDriver(negNet.id, {
          componentId: this.id,
          pinName: negPin.name,
          state: this.pendingNegative
        });
      }
    }
  }

  public reset(): void {
    this.pendingPositive = SignalState.UNKNOWN;
    this.pendingNegative = SignalState.UNKNOWN;
  }

  public cleanup(): void {
    // Cleanup
  }
}
