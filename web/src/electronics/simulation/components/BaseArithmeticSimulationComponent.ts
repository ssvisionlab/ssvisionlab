import { Component } from '../../component/Component';
import { SimulationComponent } from '../SimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export abstract class BaseArithmeticSimulationComponent implements SimulationComponent {
  public readonly id: string;
  protected component: Component;

  // Debugger properties & map of pending outputs
  public pendingOutputsMap: Record<string, SignalState> = {};
  public carry: SignalState = SignalState.LOW;
  public borrow: SignalState = SignalState.LOW;
  public comparatorResult: string = 'UNKNOWN';
  public currentTick: number = 0;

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

  // Boolean helper operations preserving SignalState behaviors
  protected stateAnd(x: SignalState, y: SignalState): SignalState {
    if (x === SignalState.CONFLICT || y === SignalState.CONFLICT) return SignalState.CONFLICT;
    if (x === SignalState.LOW || y === SignalState.LOW) return SignalState.LOW;
    if (x === SignalState.HIGH && y === SignalState.HIGH) return SignalState.HIGH;
    return SignalState.UNKNOWN;
  }

  protected stateOr(x: SignalState, y: SignalState): SignalState {
    if (x === SignalState.CONFLICT || y === SignalState.CONFLICT) return SignalState.CONFLICT;
    if (x === SignalState.HIGH || y === SignalState.HIGH) return SignalState.HIGH;
    if (x === SignalState.LOW && y === SignalState.LOW) return SignalState.LOW;
    return SignalState.UNKNOWN;
  }

  protected stateNot(x: SignalState): SignalState {
    if (x === SignalState.CONFLICT) return SignalState.CONFLICT;
    if (x === SignalState.HIGH) return SignalState.LOW;
    if (x === SignalState.LOW) return SignalState.HIGH;
    return SignalState.UNKNOWN;
  }

  protected stateXor(x: SignalState, y: SignalState): SignalState {
    if (x === SignalState.CONFLICT || y === SignalState.CONFLICT) return SignalState.CONFLICT;
    if (x === SignalState.UNKNOWN || y === SignalState.UNKNOWN) return SignalState.UNKNOWN;
    if (x === SignalState.HIGH) {
      return y === SignalState.HIGH ? SignalState.LOW : SignalState.HIGH;
    } else {
      return y === SignalState.HIGH ? SignalState.HIGH : SignalState.LOW;
    }
  }

  public commit(context: SimulationContext): void {
    this.currentTick = context.tickCounter;

    for (const pin of this.component.pins) {
      const isOutput = pin.definition.electricalType === 'output' || 
                       ['SUM', 'CARRY', 'COUT', 'DIFFERENCE', 'DIFF', 'BORROW', 'BOUT', 'A>B', 'A=B', 'A<B', 'GT', 'EQ', 'LT'].includes(pin.name.toUpperCase()) ||
                       ['SUM', 'CARRY', 'COUT', 'DIFFERENCE', 'DIFF', 'BORROW', 'BOUT', 'A>B', 'A=B', 'A<B', 'GT', 'EQ', 'LT'].includes(pin.definition.id.toUpperCase());

      if (isOutput) {
        let state = this.pendingOutputsMap[pin.name];
        if (state === undefined) {
          state = this.pendingOutputsMap[pin.definition.id];
        }
        if (state === undefined) {
          const key = Object.keys(this.pendingOutputsMap).find(k => k.toUpperCase() === pin.name.toUpperCase() || k.toUpperCase() === pin.definition.id.toUpperCase());
          if (key) {
            state = this.pendingOutputsMap[key];
          }
        }

        if (state !== undefined) {
          const outNet = context.netManager.getPinNet(`${this.id}_${pin.name.toUpperCase()}`);
          if (outNet) {
            context.netStateManager.addDriver(outNet.id, {
              componentId: this.id,
              pinName: pin.name,
              state: state
            });
          }
        }
      }
    }
  }

  public reset(): void {
    this.pendingOutputsMap = {};
    this.carry = SignalState.LOW;
    this.borrow = SignalState.LOW;
    this.comparatorResult = 'UNKNOWN';
    this.currentTick = 0;
  }

  public cleanup(): void {
    // Default cleanup
  }
}
