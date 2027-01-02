import { BaseLogicGateSimulationComponent } from './BaseLogicGateSimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class LogicToggleSimulationComponent extends BaseLogicGateSimulationComponent {
  public evaluate(_context: SimulationContext): void {
    this.pendingOutput = Number(this.component.properties?.logicState ?? 0)
      ? SignalState.HIGH
      : SignalState.LOW;
  }
}
