import { Component } from '../../component/Component';
import { SimulationComponent } from '../SimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class SwitchSimulationComponent implements SimulationComponent {
  public readonly id: string;
  private component: Component;
  private pendingOut1: SignalState = SignalState.UNKNOWN;
  private pendingOut2: SignalState = SignalState.UNKNOWN;

  constructor(component: Component) {
    this.id = component.id;
    this.component = component;
  }

  public initialize(_context: SimulationContext): void {
    // Initialization logic
  }

  public evaluate(context: SimulationContext): void {
    const pin1 = this.component.pins.find(p => p.definition.id === 'p1' || p.name === '1' || p.name.toLowerCase() === 'p1');
    const pin2 = this.component.pins.find(p => p.definition.id === 'p2' || p.name === '2' || p.name.toLowerCase() === 'p2');

    if (!pin1 || !pin2) {
      this.pendingOut1 = SignalState.HIGH_IMPEDANCE;
      this.pendingOut2 = SignalState.HIGH_IMPEDANCE;
      return;
    }

    const net1 = context.netManager.getPinNet(`${this.id}_${pin1.name.toUpperCase()}`);
    const net2 = context.netManager.getPinNet(`${this.id}_${pin2.name.toUpperCase()}`);

    const state1 = net1 ? context.netStateManager.getState(net1.id) : SignalState.UNKNOWN;
    const state2 = net2 ? context.netStateManager.getState(net2.id) : SignalState.UNKNOWN;

    const isClosed = this.component.properties.state === true || 
                     this.component.properties.state === 'on' || 
                     this.component.properties.state === 'closed' || 
                     !!this.component.properties.closed;

    if (isClosed) {
      // closed: propagate the input state bi-directionally
      if (state1 !== SignalState.HIGH_IMPEDANCE && state1 !== SignalState.UNKNOWN) {
        this.pendingOut2 = state1;
      } else {
        this.pendingOut2 = SignalState.HIGH_IMPEDANCE;
      }

      if (state2 !== SignalState.HIGH_IMPEDANCE && state2 !== SignalState.UNKNOWN) {
        this.pendingOut1 = state2;
      } else {
        this.pendingOut1 = SignalState.HIGH_IMPEDANCE;
      }
    } else {
      // open: drive HIGH_IMPEDANCE
      this.pendingOut1 = SignalState.HIGH_IMPEDANCE;
      this.pendingOut2 = SignalState.HIGH_IMPEDANCE;
    }
  }

  public commit(context: SimulationContext): void {
    const pin1 = this.component.pins.find(p => p.definition.id === 'p1' || p.name === '1' || p.name.toLowerCase() === 'p1');
    const pin2 = this.component.pins.find(p => p.definition.id === 'p2' || p.name === '2' || p.name.toLowerCase() === 'p2');

    if (pin1) {
      const net1 = context.netManager.getPinNet(`${this.id}_${pin1.name.toUpperCase()}`);
      if (net1) {
        context.netStateManager.addDriver(net1.id, {
          componentId: this.id,
          pinName: pin1.name,
          state: this.pendingOut1
        });
      }
    }

    if (pin2) {
      const net2 = context.netManager.getPinNet(`${this.id}_${pin2.name.toUpperCase()}`);
      if (net2) {
        context.netStateManager.addDriver(net2.id, {
          componentId: this.id,
          pinName: pin2.name,
          state: this.pendingOut2
        });
      }
    }
  }

  public reset(): void {
    this.pendingOut1 = SignalState.UNKNOWN;
    this.pendingOut2 = SignalState.UNKNOWN;
  }

  public cleanup(): void {
    // Cleanup
  }
}
