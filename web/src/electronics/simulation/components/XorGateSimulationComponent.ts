import { BaseLogicGateSimulationComponent } from './BaseLogicGateSimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class XorGateSimulationComponent extends BaseLogicGateSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const { a, b } = this.getInputs(context);

    if (a === SignalState.CONFLICT || b === SignalState.CONFLICT) {
      this.pendingOutput = SignalState.CONFLICT;
    } else if (
      (a === SignalState.HIGH && b === SignalState.HIGH) ||
      (a === SignalState.LOW && b === SignalState.LOW)
    ) {
      this.pendingOutput = SignalState.LOW;
    } else if (
      (a === SignalState.HIGH && b === SignalState.LOW) ||
      (a === SignalState.LOW && b === SignalState.HIGH)
    ) {
      this.pendingOutput = SignalState.HIGH;
    } else {
      this.pendingOutput = SignalState.UNKNOWN;
    }
  }
}
