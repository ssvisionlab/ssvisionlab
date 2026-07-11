import { BaseSequentialSimulationComponent } from './BaseSequentialSimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class DLatchSimulationComponent extends BaseSequentialSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const d = this.resolveInput(this.getPinState(context, 'D'));
    
    let e = this.resolveInput(this.getPinState(context, 'E'));
    if (e === SignalState.UNKNOWN) {
      e = this.resolveInput(this.getPinState(context, 'EN'));
    }
    if (e === SignalState.UNKNOWN) {
      e = this.resolveInput(this.getPinState(context, 'CLK'));
    }
    if (e === SignalState.UNKNOWN) {
      e = this.resolveInput(this.getPinState(context, 'G'));
    }

    if (e === SignalState.HIGH) {
      if (d === SignalState.HIGH) {
        this.pendingState = SignalState.HIGH;
        this.pendingQNState = SignalState.LOW;
      } else if (d === SignalState.LOW) {
        this.pendingState = SignalState.LOW;
        this.pendingQNState = SignalState.HIGH;
      } else {
        this.pendingState = d;
        this.pendingQNState = d;
      }
    } else if (e === SignalState.LOW) {
      this.pendingState = this.currentState;
      this.pendingQNState = this.currentQNState;
    } else {
      if (d === this.currentState) {
        this.pendingState = this.currentState;
        this.pendingQNState = this.currentQNState;
      } else {
        this.pendingState = SignalState.UNKNOWN;
        this.pendingQNState = SignalState.UNKNOWN;
      }
    }
  }
}
