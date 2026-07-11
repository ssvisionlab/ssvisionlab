import { BaseSequentialSimulationComponent } from './BaseSequentialSimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class Register4BitSimulationComponent extends BaseSequentialSimulationComponent {
  public currentStates: SignalState[] = [SignalState.LOW, SignalState.LOW, SignalState.LOW, SignalState.LOW];
  public pendingStates: SignalState[] = [SignalState.LOW, SignalState.LOW, SignalState.LOW, SignalState.LOW];

  // Debugger fields
  public currentValue: number | string = 0;
  public binaryRepresentation: string = '0000';
  public overflow: string = 'N/A';
  public tick: number = 0;

  public evaluate(context: SimulationContext): void {
    this.detectClockEdge(context, 'CLK');

    const enVal = this.getPinState(context, 'EN');
    const isEnabled = enVal !== SignalState.LOW; // Default to true if not explicitly LOW

    if (this.clockEdge === 'RISING_EDGE' && isEnabled) {
      for (let i = 0; i < 4; i++) {
        const dState = this.resolveInput(this.getPinState(context, `D${i}`));
        this.pendingStates[i] = dState;
      }
    } else {
      // Hold states
      for (let i = 0; i < 4; i++) {
        this.pendingStates[i] = this.currentStates[i];
      }
    }
  }

  public override commit(context: SimulationContext): void {
    this.currentStates = [...this.pendingStates];
    this.previousClock = this.pendingClockVal;
    this.lastTick = context.tickCounter;
    this.tick = context.tickCounter;

    // Drive outputs Q0...Q3
    for (let i = 0; i < 4; i++) {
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
    for (let i = 3; i >= 0; i--) {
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
    this.currentStates = [SignalState.LOW, SignalState.LOW, SignalState.LOW, SignalState.LOW];
    this.pendingStates = [SignalState.LOW, SignalState.LOW, SignalState.LOW, SignalState.LOW];
    this.currentValue = 0;
    this.binaryRepresentation = '0000';
    this.overflow = 'N/A';
    this.tick = 0;
  }
}
