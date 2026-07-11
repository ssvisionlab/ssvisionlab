import { BaseSequentialSimulationComponent } from './BaseSequentialSimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class DFlipFlopSimulationComponent extends BaseSequentialSimulationComponent {
  public evaluate(context: SimulationContext): void {
    this.detectClockEdge(context, 'CLK');

    if (this.clockEdge === 'RISING_EDGE') {
      const d = this.resolveInput(this.getPinState(context, 'D'));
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
    } else {
      this.pendingState = this.currentState;
      this.pendingQNState = this.currentQNState;
    }
  }
}
