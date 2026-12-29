import { Component } from '../../component/Component';
import { SimulationComponent } from '../SimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

/**
 * Propagates electrical signal states across passive 2-terminal resistors without latching.
 */
export class ResistorSimulationComponent implements SimulationComponent {
  public readonly id: string;
  private component: Component;
  private pendingOut1: SignalState = SignalState.HIGH_IMPEDANCE;
  private pendingOut2: SignalState = SignalState.HIGH_IMPEDANCE;
  private lastDirection: '1->2' | '2->1' | null = null;

  constructor(component: Component) {
    this.id = component.id;
    this.component = component;
  }

  public initialize(_context: SimulationContext): void {}

  public evaluate(context: SimulationContext): void {
    const pin1 = this.component.pins[0];
    const pin2 = this.component.pins[1];
    if (!pin1 || !pin2) {
      this.pendingOut1 = SignalState.HIGH_IMPEDANCE;
      this.pendingOut2 = SignalState.HIGH_IMPEDANCE;
      this.lastDirection = null;
      return;
    }

    const net1 = context.netManager.getPinNet(`${this.id}_${pin1.name.toUpperCase()}`);
    const net2 = context.netManager.getPinNet(`${this.id}_${pin2.name.toUpperCase()}`);

    const state1 = net1 ? context.netStateManager.getState(net1.id) : SignalState.UNKNOWN;
    const state2 = net2 ? context.netStateManager.getState(net2.id) : SignalState.UNKNOWN;

    const isActive = (s: SignalState) =>
      s !== SignalState.UNKNOWN && s !== SignalState.HIGH_IMPEDANCE && s !== SignalState.CONFLICT;

    this.pendingOut1 = SignalState.HIGH_IMPEDANCE;
    this.pendingOut2 = SignalState.HIGH_IMPEDANCE;

    if (isActive(state1) && (!isActive(state2) || this.lastDirection === '1->2')) {
      this.pendingOut2 = state1;
      this.lastDirection = '1->2';
    } else if (isActive(state2) && (!isActive(state1) || this.lastDirection === '2->1')) {
      this.pendingOut1 = state2;
      this.lastDirection = '2->1';
    } else {
      this.lastDirection = null;
    }
  }

  public commit(context: SimulationContext): void {
    const pin1 = this.component.pins[0];
    const pin2 = this.component.pins[1];

    if (pin1 && this.pendingOut1 !== SignalState.HIGH_IMPEDANCE) {
      const net1 = context.netManager.getPinNet(`${this.id}_${pin1.name.toUpperCase()}`);
      if (net1) {
        context.netStateManager.addDriver(net1.id, {
          componentId: this.id,
          pinName: pin1.name,
          state: this.pendingOut1,
        });
      }
    }

    if (pin2 && this.pendingOut2 !== SignalState.HIGH_IMPEDANCE) {
      const net2 = context.netManager.getPinNet(`${this.id}_${pin2.name.toUpperCase()}`);
      if (net2) {
        context.netStateManager.addDriver(net2.id, {
          componentId: this.id,
          pinName: pin2.name,
          state: this.pendingOut2,
        });
      }
    }
  }

  public reset(): void {
    this.pendingOut1 = SignalState.HIGH_IMPEDANCE;
    this.pendingOut2 = SignalState.HIGH_IMPEDANCE;
    this.lastDirection = null;
  }

  public cleanup(): void {}
}
