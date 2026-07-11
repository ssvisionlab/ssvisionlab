import { BaseArithmeticSimulationComponent } from './BaseArithmeticSimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class ComparatorSimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const a = this.resolveInput(this.getPinState(context, 'A'));
    const b = this.resolveInput(this.getPinState(context, 'B'));

    const gt = this.stateAnd(a, this.stateNot(b));
    const eq = this.stateNot(this.stateXor(a, b));
    const lt = this.stateAnd(this.stateNot(a), b);

    // Support multiple naming systems for pins
    this.pendingOutputsMap['A>B'] = gt;
    this.pendingOutputsMap['GT'] = gt;
    this.pendingOutputsMap['A_GT_B'] = gt;

    this.pendingOutputsMap['A=B'] = eq;
    this.pendingOutputsMap['EQ'] = eq;
    this.pendingOutputsMap['A_EQ_B'] = eq;

    this.pendingOutputsMap['A<B'] = lt;
    this.pendingOutputsMap['LT'] = lt;
    this.pendingOutputsMap['A_LT_B'] = lt;

    // Expose to debugger
    this.carry = SignalState.LOW;
    this.borrow = SignalState.LOW;
    
    if (a === SignalState.HIGH && b === SignalState.LOW) {
      this.comparatorResult = 'A > B';
    } else if (a === SignalState.LOW && b === SignalState.HIGH) {
      this.comparatorResult = 'A < B';
    } else if (a === SignalState.HIGH && b === SignalState.HIGH) {
      this.comparatorResult = 'A = B';
    } else if (a === SignalState.LOW && b === SignalState.LOW) {
      this.comparatorResult = 'A = B';
    } else if (a === SignalState.CONFLICT || b === SignalState.CONFLICT) {
      this.comparatorResult = 'CONFLICT';
    } else {
      this.comparatorResult = 'UNKNOWN';
    }
  }
}
