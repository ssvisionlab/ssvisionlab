import { BaseArithmeticSimulationComponent } from './BaseArithmeticSimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class FullSubtractorSimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const a = this.resolveInput(this.getPinState(context, 'A'));
    const b = this.resolveInput(this.getPinState(context, 'B'));
    
    let bin = this.getPinState(context, 'BIN');
    if (bin === SignalState.UNKNOWN) {
      bin = this.getPinState(context, 'BIN_PIN');
    }
    if (bin === SignalState.UNKNOWN) {
      bin = this.getPinState(context, 'B_IN');
    }
    bin = this.resolveInput(bin);

    const diff = this.stateXor(this.stateXor(a, b), bin);
    const bout = this.stateOr(this.stateAnd(this.stateNot(a), b), this.stateAnd(this.stateNot(this.stateXor(a, b)), bin));

    this.pendingOutputsMap['DIFFERENCE'] = diff;
    this.pendingOutputsMap['BOUT'] = bout;
    this.pendingOutputsMap['B_OUT'] = bout;

    // Expose to debugger
    this.carry = SignalState.LOW;
    this.borrow = bout;
    this.comparatorResult = 'N/A';
  }
}
