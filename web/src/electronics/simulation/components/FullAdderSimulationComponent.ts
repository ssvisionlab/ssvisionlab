import { BaseArithmeticSimulationComponent } from './BaseArithmeticSimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class FullAdderSimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const a = this.resolveInput(this.getPinState(context, 'A'));
    const b = this.resolveInput(this.getPinState(context, 'B'));
    
    let cin = this.getPinState(context, 'CIN');
    if (cin === SignalState.UNKNOWN) {
      cin = this.getPinState(context, 'CIN_PIN');
    }
    if (cin === SignalState.UNKNOWN) {
      cin = this.getPinState(context, 'C_IN');
    }
    cin = this.resolveInput(cin);

    const sum = this.stateXor(this.stateXor(a, b), cin);
    const cout = this.stateOr(this.stateAnd(a, b), this.stateAnd(cin, this.stateXor(a, b)));

    this.pendingOutputsMap['SUM'] = sum;
    this.pendingOutputsMap['COUT'] = cout;
    this.pendingOutputsMap['C_OUT'] = cout;

    // Expose to debugger
    this.carry = cout;
    this.borrow = SignalState.LOW;
    this.comparatorResult = 'N/A';
  }
}
