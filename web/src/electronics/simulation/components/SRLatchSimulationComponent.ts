import { BaseSequentialSimulationComponent } from './BaseSequentialSimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class SRLatchSimulationComponent extends BaseSequentialSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const s = this.resolveInput(this.getPinState(context, 'S'));
    const r = this.resolveInput(this.getPinState(context, 'R'));

    if (s === SignalState.CONFLICT || r === SignalState.CONFLICT) {
      this.pendingState = SignalState.CONFLICT;
      this.pendingQNState = SignalState.CONFLICT;
    } else if (s === SignalState.HIGH && r === SignalState.HIGH) {
      this.pendingState = SignalState.CONFLICT;
      this.pendingQNState = SignalState.CONFLICT;
    } else if (s === SignalState.HIGH && r === SignalState.LOW) {
      this.pendingState = SignalState.HIGH;
      this.pendingQNState = SignalState.LOW;
    } else if (s === SignalState.LOW && r === SignalState.HIGH) {
      this.pendingState = SignalState.LOW;
      this.pendingQNState = SignalState.HIGH;
    } else if (s === SignalState.LOW && r === SignalState.LOW) {
      this.pendingState = this.currentState;
      this.pendingQNState = this.currentQNState;
    } else {
      this.pendingState = SignalState.UNKNOWN;
      this.pendingQNState = SignalState.UNKNOWN;
    }
  }
}
