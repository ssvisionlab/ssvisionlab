import { Component } from '../../component/Component';
import { SimulationComponent } from '../SimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export abstract class BaseLogicGateSimulationComponent implements SimulationComponent {
  public readonly id: string;
  protected component: Component;
  public pendingOutput: SignalState = SignalState.UNKNOWN;

  constructor(component: Component) {
    this.id = component.id;
    this.component = component;
  }

  public initialize(_context: SimulationContext): void {
    // Default initialization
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

  protected getInputs(context: SimulationContext): { a: SignalState; b: SignalState } {
    const pinA = this.component.pins.find(p => p.definition.id === 'A' || p.definition.id === 'in1' || p.name === 'A' || p.name === '1');
    const pinB = this.component.pins.find(p => p.definition.id === 'B' || p.definition.id === 'in2' || p.name === 'B' || p.name === '2');

    const stateA = pinA ? this.getPinState(context, pinA.name) : SignalState.UNKNOWN;
    const stateB = pinB ? this.getPinState(context, pinB.name) : SignalState.UNKNOWN;

    return {
      a: this.resolveInput(stateA),
      b: this.resolveInput(stateB)
    };
  }

  protected getInput(context: SimulationContext): SignalState {
    const pinA = this.component.pins.find(p => p.definition.id === 'A' || p.definition.id === 'in' || p.name === 'A' || p.name === 'in' || p.name === '1');
    const stateA = pinA ? this.getPinState(context, pinA.name) : SignalState.UNKNOWN;
    return this.resolveInput(stateA);
  }

  public commit(context: SimulationContext): void {
    const outPin = this.component.pins.find(p => 
      p.definition.id === 'Y' || 
      p.definition.id === 'out' || 
      p.name === 'Y' || 
      p.name === 'out' || 
      p.definition.electricalType === 'output'
    );

    if (outPin) {
      const outNet = context.netManager.getPinNet(`${this.id}_${outPin.name.toUpperCase()}`);
      if (outNet) {
        context.netStateManager.addDriver(outNet.id, {
          componentId: this.id,
          pinName: outPin.name,
          state: this.pendingOutput
        });
      }
    }
  }

  public reset(): void {
    this.pendingOutput = SignalState.UNKNOWN;
  }

  public cleanup(): void {
    // Default cleanup
  }
}
