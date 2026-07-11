import { BaseArithmeticSimulationComponent } from './BaseArithmeticSimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class HalfSubtractorSimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const a = this.resolveInput(this.getPinState(context, 'A'));
    const b = this.resolveInput(this.getPinState(context, 'B'));

    const diff = this.stateXor(a, b);
    const borrow = this.stateAnd(this.stateNot(a), b);

    this.pendingOutputsMap['DIFFERENCE'] = diff;
    this.pendingOutputsMap['BORROW'] = borrow;

    // Expose to debugger
    this.carry = SignalState.LOW;
    this.borrow = borrow;
    this.comparatorResult = 'N/A';
  }
}
