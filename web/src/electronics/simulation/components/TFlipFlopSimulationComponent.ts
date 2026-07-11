import { BaseSequentialSimulationComponent } from './BaseSequentialSimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class TFlipFlopSimulationComponent extends BaseSequentialSimulationComponent {
  public evaluate(context: SimulationContext): void {
    this.detectClockEdge(context, 'CLK');

    if (this.clockEdge === 'RISING_EDGE') {
      const t = this.resolveInput(this.getPinState(context, 'T'));

      if (t === SignalState.HIGH) {
        // Toggle behavior
        if (this.currentState === SignalState.HIGH) {
          this.pendingState = SignalState.LOW;
          this.pendingQNState = SignalState.HIGH;
        } else if (this.currentState === SignalState.LOW) {
          this.pendingState = SignalState.HIGH;
          this.pendingQNState = SignalState.LOW;
        } else {
          this.pendingState = SignalState.UNKNOWN;
          this.pendingQNState = SignalState.UNKNOWN;
        }
      } else if (t === SignalState.LOW) {
        this.pendingState = this.currentState;
        this.pendingQNState = this.currentQNState;
      } else {
        this.pendingState = SignalState.UNKNOWN;
        this.pendingQNState = SignalState.UNKNOWN;
      }
    } else {
      this.pendingState = this.currentState;
      this.pendingQNState = this.currentQNState;
    }
  }
}
