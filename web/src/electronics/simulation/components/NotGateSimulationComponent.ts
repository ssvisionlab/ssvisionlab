import { BaseLogicGateSimulationComponent } from './BaseLogicGateSimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class NotGateSimulationComponent extends BaseLogicGateSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const input = this.getInput(context);

    if (input === SignalState.CONFLICT) {
      this.pendingOutput = SignalState.CONFLICT;
    } else if (input === SignalState.HIGH) {
      this.pendingOutput = SignalState.LOW;
    } else if (input === SignalState.LOW) {
      this.pendingOutput = SignalState.HIGH;
    } else {
      this.pendingOutput = SignalState.UNKNOWN;
    }
  }
}
