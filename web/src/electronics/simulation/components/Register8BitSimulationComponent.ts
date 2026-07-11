import { BaseSequentialSimulationComponent } from './BaseSequentialSimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class Register8BitSimulationComponent extends BaseSequentialSimulationComponent {
  public currentStates: SignalState[] = Array(8).fill(SignalState.LOW);
  public pendingStates: SignalState[] = Array(8).fill(SignalState.LOW);

  // Debugger fields
  public currentValue: number | string = 0;
  public binaryRepresentation: string = '00000000';
  public overflow: string = 'N/A';
  public tick: number = 0;

  public evaluate(context: SimulationContext): void {
    this.detectClockEdge(context, 'CLK');

    const enVal = this.getPinState(context, 'EN');
    const isEnabled = enVal !== SignalState.LOW; // Default to true if not explicitly LOW

    if (this.clockEdge === 'RISING_EDGE' && isEnabled) {
      for (let i = 0; i < 8; i++) {
        const dState = this.resolveInput(this.getPinState(context, `D${i}`));
        this.pendingStates[i] = dState;
      }
    } else {
      // Hold states
      for (let i = 0; i < 8; i++) {
        this.pendingStates[i] = this.currentStates[i];
      }
    }
  }

  public override commit(context: SimulationContext): void {
    this.currentStates = [...this.pendingStates];
    this.previousClock = this.pendingClockVal;
    this.lastTick = context.tickCounter;
    this.tick = context.tickCounter;

    // Drive outputs Q0...Q7
    for (let i = 0; i < 8; i++) {
      const qPin = this.component.pins.find(
        p => p.name.toUpperCase() === `Q${i}` || 
             p.name.toUpperCase() === `Q_${i}` || 
             p.definition.id.toUpperCase() === `Q${i}` || 
             p.definition.id.toUpperCase() === `Q_${i}`
      );
      if (qPin) {
        const qNet = context.netManager.getPinNet(`${this.id}_${qPin.name.toUpperCase()}`);
        if (qNet) {
          context.netStateManager.addDriver(qNet.id, {
            componentId: this.id,
            pinName: qPin.name,
            state: this.currentStates[i]
          });
        }
      }
    }

    // Compute debugger representation
    let binaryStr = '';
    let isAllResolved = true;
    let numericValue = 0;
    for (let i = 7; i >= 0; i--) {
      const s = this.currentStates[i];
      if (s === SignalState.HIGH) {
        binaryStr += '1';
        numericValue += Math.pow(2, i);
      } else if (s === SignalState.LOW) {
        binaryStr += '0';
      } else {
        binaryStr += '?';
        isAllResolved = false;
      }
    }
    this.binaryRepresentation = binaryStr;
    this.currentValue = isAllResolved ? numericValue : 'Invalid';
  }

  public override reset(): void {
    super.reset();
    this.currentStates = Array(8).fill(SignalState.LOW);
    this.pendingStates = Array(8).fill(SignalState.LOW);
    this.currentValue = 0;
    this.binaryRepresentation = '00000000';
    this.overflow = 'N/A';
    this.tick = 0;
  }
}
