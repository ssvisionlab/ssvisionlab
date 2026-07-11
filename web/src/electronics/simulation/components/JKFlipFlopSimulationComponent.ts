import { BaseSequentialSimulationComponent } from './BaseSequentialSimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class JKFlipFlopSimulationComponent extends BaseSequentialSimulationComponent {
  public evaluate(context: SimulationContext): void {
    this.detectClockEdge(context, 'CLK');

    if (this.clockEdge === 'RISING_EDGE') {
      const j = this.resolveInput(this.getPinState(context, 'J'));
      const k = this.resolveInput(this.getPinState(context, 'K'));

      if (j === SignalState.CONFLICT || k === SignalState.CONFLICT) {
        this.pendingState = SignalState.CONFLICT;
        this.pendingQNState = SignalState.CONFLICT;
      } else if (j === SignalState.LOW && k === SignalState.LOW) {
        this.pendingState = this.currentState;
        this.pendingQNState = this.currentQNState;
      } else if (j === SignalState.HIGH && k === SignalState.LOW) {
        this.pendingState = SignalState.HIGH;
        this.pendingQNState = SignalState.LOW;
      } else if (j === SignalState.LOW && k === SignalState.HIGH) {
        this.pendingState = SignalState.LOW;
        this.pendingQNState = SignalState.HIGH;
      } else if (j === SignalState.HIGH && k === SignalState.HIGH) {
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
