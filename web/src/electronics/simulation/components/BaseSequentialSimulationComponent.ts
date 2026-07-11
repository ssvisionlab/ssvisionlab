import { Component } from '../../component/Component';
import { SimulationComponent } from '../SimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export abstract class BaseSequentialSimulationComponent implements SimulationComponent {
  public readonly id: string;
  protected component: Component;

  // Debugger & State Model properties
  public currentState: SignalState = SignalState.LOW;
  public currentQNState: SignalState = SignalState.HIGH;
  
  public previousClock: SignalState = SignalState.UNKNOWN;
  
  public pendingState: SignalState = SignalState.LOW;
  public pendingQNState: SignalState = SignalState.HIGH;
  
  public clockEdge: 'RISING_EDGE' | 'FALLING_EDGE' | 'NONE' = 'NONE';
  public lastTick: number = 0;

  protected pendingClockVal: SignalState = SignalState.UNKNOWN;

  constructor(component: Component) {
    this.id = component.id;
    this.component = component;
  }

  public initialize(_context: SimulationContext): void {
    this.reset();
  }

  public abstract evaluate(context: SimulationContext): void;

  protected resolveInput(state: SignalState): SignalState {
    if (state === SignalState.HIGH_IMPEDANCE) {
      return SignalState.UNKNOWN;
    }
    return state;
  }

  protected getPinState(context: SimulationContext, pinName: string): SignalState {
    const net = context.netManager.getPinNet(`${this.id}_${pinName.toUpperCase()}`);
    return net ? context.netStateManager.getState(net.id) : SignalState.UNKNOWN;
  }

  protected detectClockEdge(context: SimulationContext, clkPinName: string = 'CLK'): void {
    const clkVal = this.resolveInput(this.getPinState(context, clkPinName));
    this.pendingClockVal = clkVal;

    if (this.previousClock === SignalState.LOW && clkVal === SignalState.HIGH) {
      this.clockEdge = 'RISING_EDGE';
    } else if (this.previousClock === SignalState.HIGH && clkVal === SignalState.LOW) {
      this.clockEdge = 'FALLING_EDGE';
    } else {
      this.clockEdge = 'NONE';
    }
  }

  public commit(context: SimulationContext): void {
    // 1. Update state memory
    this.currentState = this.pendingState;
    this.currentQNState = this.pendingQNState;
    this.previousClock = this.pendingClockVal;
    this.lastTick = context.tickCounter;

    // 2. Drive the Q output pin
    const qPin = this.component.pins.find(p => p.name === 'Q' || p.definition.id === 'Q');
    if (qPin) {
      const qNet = context.netManager.getPinNet(`${this.id}_${qPin.name.toUpperCase()}`);
      if (qNet) {
        context.netStateManager.addDriver(qNet.id, {
          componentId: this.id,
          pinName: qPin.name,
          state: this.currentState
        });
      }
    }

    // 3. Drive the QN output pin
    const qnPin = this.component.pins.find(p => p.name === 'QN' || p.definition.id === 'QN' || p.name === 'Q_BAR' || p.definition.id === 'Q_BAR');
    if (qnPin) {
      const qnNet = context.netManager.getPinNet(`${this.id}_${qnPin.name.toUpperCase()}`);
      if (qnNet) {
        context.netStateManager.addDriver(qnNet.id, {
          componentId: this.id,
          pinName: qnPin.name,
          state: this.currentQNState
        });
      }
    }
  }

  public reset(): void {
    this.currentState = SignalState.LOW;
    this.currentQNState = SignalState.HIGH;
    this.previousClock = SignalState.UNKNOWN;
    this.pendingState = SignalState.LOW;
    this.pendingQNState = SignalState.HIGH;
    this.clockEdge = 'NONE';
    this.pendingClockVal = SignalState.UNKNOWN;
    this.lastTick = 0;
  }

  public cleanup(): void {
    // Default cleanup
  }
}
