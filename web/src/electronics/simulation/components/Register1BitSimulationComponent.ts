import { BaseSequentialSimulationComponent } from './BaseSequentialSimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class Register1BitSimulationComponent extends BaseSequentialSimulationComponent {
  // Debugger fields
  public currentValue: number | string = 0;
  public binaryRepresentation: string = '0';
  public overflow: string = 'N/A';
  public tick: number = 0;

  public evaluate(context: SimulationContext): void {
    this.detectClockEdge(context, 'CLK');

    const enVal = this.getPinState(context, 'EN');
    const isEnabled = enVal !== SignalState.LOW; // Default to true if not explicitly LOW

    if (this.clockEdge === 'RISING_EDGE' && isEnabled) {
      const d = this.resolveInput(this.getPinState(context, 'D'));
      this.pendingState = d;
      if (d === SignalState.HIGH) {
        this.pendingQNState = SignalState.LOW;
      } else if (d === SignalState.LOW) {
        this.pendingQNState = SignalState.HIGH;
      } else {
        this.pendingQNState = d;
      }
    } else {
      // Hold state
      this.pendingState = this.currentState;
      this.pendingQNState = this.currentQNState;
    }
  }

  public override commit(context: SimulationContext): void {
    super.commit(context);
    
    this.tick = context.tickCounter;

    if (this.currentState === SignalState.HIGH) {
      this.currentValue = 1;
      this.binaryRepresentation = '1';
    } else if (this.currentState === SignalState.LOW) {
      this.currentValue = 0;
      this.binaryRepresentation = '0';
    } else {
      this.currentValue = 'Invalid';
      this.binaryRepresentation = '?';
    }
  }

  public override reset(): void {
    super.reset();
    this.currentValue = 0;
    this.binaryRepresentation = '0';
    this.overflow = 'N/A';
    this.tick = 0;
  }
}
