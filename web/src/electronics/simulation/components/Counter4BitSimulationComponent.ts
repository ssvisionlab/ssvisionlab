import { BaseSequentialSimulationComponent } from './BaseSequentialSimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class Counter4BitSimulationComponent extends BaseSequentialSimulationComponent {
  public currentStates: SignalState[] = [SignalState.LOW, SignalState.LOW, SignalState.LOW, SignalState.LOW];
  public pendingStates: SignalState[] = [SignalState.LOW, SignalState.LOW, SignalState.LOW, SignalState.LOW];

  // Debugger fields
  public currentValue: number | string = 0;
  public binaryRepresentation: string = '0000';
  public overflow: string = 'No';
  public tick: number = 0;

  private getNumericValue(states: SignalState[]): number {
    let val = 0;
    for (let i = 0; i < states.length; i++) {
      if (states[i] === SignalState.HIGH) {
        val += Math.pow(2, i);
      } else if (states[i] !== SignalState.LOW) {
        return NaN; // Return NaN if any bit is unresolved
      }
    }
    return val;
  }

  private setNumericValue(val: number, states: SignalState[]): void {
    for (let i = 0; i < 4; i++) {
      states[i] = (val & (1 << i)) ? SignalState.HIGH : SignalState.LOW;
    }
  }

  private checkReset(context: SimulationContext): boolean {
    let rstVal = this.getPinState(context, 'RESET');
    if (rstVal === SignalState.UNKNOWN) {
      rstVal = this.getPinState(context, 'RST');
    }
    return rstVal === SignalState.HIGH;
  }

  private checkEnable(context: SimulationContext): boolean {
    let enVal = this.getPinState(context, 'ENABLE');
    if (enVal === SignalState.UNKNOWN) {
      enVal = this.getPinState(context, 'EN');
    }
    return enVal !== SignalState.LOW; // Default to enabled if not explicitly LOW
  }

  public evaluate(context: SimulationContext): void {
    this.detectClockEdge(context, 'CLK');

    const isReset = this.checkReset(context);
    const isEnabled = this.checkEnable(context);

    if (isReset) {
      // Synchronous/Asynchronous active-high reset
      this.pendingStates = [SignalState.LOW, SignalState.LOW, SignalState.LOW, SignalState.LOW];
    } else if (this.clockEdge === 'RISING_EDGE') {
      if (isEnabled) {
        let currentValNum = this.getNumericValue(this.currentStates);
        if (isNaN(currentValNum)) {
          currentValNum = 0; // Default to 0 if state is invalid
        }
        const nextVal = (currentValNum + 1) % 16;
        this.setNumericValue(nextVal, this.pendingStates);
      } else {
        // Hold state
        this.pendingStates = [...this.currentStates];
      }
    } else {
      // Hold state
      this.pendingStates = [...this.currentStates];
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

    // Determine Overflow
    const currentValNum = this.getNumericValue(this.currentStates);
    const isEnabled = this.checkEnable(context);
    const hasOverflow = currentValNum === 15 && isEnabled;
    const overflowState = hasOverflow ? SignalState.HIGH : SignalState.LOW;

    // Drive OVERFLOW output pin if present
    const ovfPin = this.component.pins.find(
      p => p.name.toUpperCase() === 'OVERFLOW' || 
           p.name.toUpperCase() === 'OVF' || 
           p.name.toUpperCase() === 'COUT' || 
           p.name.toUpperCase() === 'C_OUT' ||
           p.definition.id.toUpperCase() === 'OVERFLOW' ||
           p.definition.id.toUpperCase() === 'OVF'
    );
    if (ovfPin) {
      const ovfNet = context.netManager.getPinNet(`${this.id}_${ovfPin.name.toUpperCase()}`);
      if (ovfNet) {
        context.netStateManager.addDriver(ovfNet.id, {
          componentId: this.id,
          pinName: ovfPin.name,
          state: overflowState
        });
      }
    }

    // Compute debugger representation (MSB on left: Q3 Q2 Q1 Q0)
    let binaryStr = '';
    let isAllResolved = true;
    for (let i = 3; i >= 0; i--) {
      const s = this.currentStates[i];
      if (s === SignalState.HIGH) {
        binaryStr += '1';
      } else if (s === SignalState.LOW) {
        binaryStr += '0';
      } else {
        binaryStr += '?';
        isAllResolved = false;
      }
    }
    this.binaryRepresentation = binaryStr;
    this.currentValue = isAllResolved ? currentValNum : 'Invalid';
    this.overflow = hasOverflow ? 'Yes' : 'No';
  }

  public override reset(): void {
    super.reset();
    this.currentStates = [SignalState.LOW, SignalState.LOW, SignalState.LOW, SignalState.LOW];
    this.pendingStates = [SignalState.LOW, SignalState.LOW, SignalState.LOW, SignalState.LOW];
    this.currentValue = 0;
    this.binaryRepresentation = '0000';
    this.overflow = 'No';
    this.tick = 0;
  }
}
