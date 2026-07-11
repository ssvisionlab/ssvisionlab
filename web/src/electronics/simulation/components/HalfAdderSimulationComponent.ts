import { BaseArithmeticSimulationComponent } from './BaseArithmeticSimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class HalfAdderSimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const a = this.resolveInput(this.getPinState(context, 'A'));
    const b = this.resolveInput(this.getPinState(context, 'B'));

    const sum = this.stateXor(a, b);
    const carry = this.stateAnd(a, b);

    this.pendingOutputsMap['SUM'] = sum;
    this.pendingOutputsMap['CARRY'] = carry;

    // Expose to debugger
    this.carry = carry;
    this.borrow = SignalState.LOW;
    this.comparatorResult = 'N/A';
  }
}
