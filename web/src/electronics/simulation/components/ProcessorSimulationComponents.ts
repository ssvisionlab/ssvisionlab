import { BaseArithmeticSimulationComponent } from './BaseArithmeticSimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class FsmBaseSimulationComponent extends BaseArithmeticSimulationComponent {
  private lastClk: SignalState = SignalState.LOW;
  public stateIndex: number = 0; // 0 = S0, 1 = S1, 2 = S2, 3 = S3

  public evaluate(context: SimulationContext): void {
    const clk = this.resolveInput(this.getPinState(context, 'CLK'));
    const reset = this.resolveInput(this.getPinState(context, 'RESET'));
    const inVal = this.resolveInput(this.getPinState(context, 'IN'));

    if (reset === SignalState.HIGH) {
      this.stateIndex = 0;
    } else {
      const isRisingEdge = (this.lastClk === SignalState.LOW && clk === SignalState.HIGH);
      if (isRisingEdge) {
        if (inVal === SignalState.HIGH) {
          this.stateIndex = (this.stateIndex + 1) % 4;
        } else {
          this.stateIndex = (this.stateIndex - 1 + 4) % 4;
        }
      }
    }

    this.lastClk = clk;

    // Output mapping based on State
    const out0 = (this.stateIndex & 1) ? SignalState.HIGH : SignalState.LOW;
    const out1 = (this.stateIndex & 2) ? SignalState.HIGH : SignalState.LOW;

    this.pendingOutputsMap['OUT0'] = out0;
    this.pendingOutputsMap['OUT1'] = out1;
    this.component.properties.currentState = `S${this.stateIndex}`;
  }
}

export class ProgramCounterSimulationComponent extends BaseArithmeticSimulationComponent {
  private lastClk: SignalState = SignalState.LOW;
  public address: number = 0;
  public currentValue: number = 0;
  public binaryRepresentation: string = '';

  public evaluate(context: SimulationContext): void {
    const clk = this.resolveInput(this.getPinState(context, 'CLK'));
    const load = this.resolveInput(this.getPinState(context, 'LOAD'));
    const reset = this.resolveInput(this.getPinState(context, 'RESET'));
    const en = this.resolveInput(this.getPinState(context, 'EN'));

    const inVals: SignalState[] = [];
    for (let i = 0; i < 4; i++) {
      inVals.push(this.resolveInput(this.getPinState(context, `IN${i}`)));
    }

    if (reset === SignalState.HIGH) {
      this.address = 0;
    } else {
      const isRisingEdge = (this.lastClk === SignalState.LOW && clk === SignalState.HIGH);
      if (isRisingEdge) {
        if (load === SignalState.HIGH) {
          let val = 0;
          for (let i = 0; i < 4; i++) {
            if (inVals[i] === SignalState.HIGH) val |= (1 << i);
          }
          this.address = val;
        } else if (en === SignalState.HIGH) {
          this.address = (this.address + 1) % 16;
        }
      }
    }

    this.lastClk = clk;

    for (let i = 0; i < 4; i++) {
      this.pendingOutputsMap[`OUT${i}`] = (this.address & (1 << i)) ? SignalState.HIGH : SignalState.LOW;
    }
    this.pendingOutputsMap['OVF'] = (this.address === 15 && en === SignalState.HIGH) ? SignalState.HIGH : SignalState.LOW;

    this.currentValue = this.address;
    this.binaryRepresentation = this.address.toString(2).padStart(4, '0');
  }
}

export class InstructionRegisterSimulationComponent extends BaseArithmeticSimulationComponent {
  private lastClk: SignalState = SignalState.LOW;
  public value: number = 0;
  public currentValue: number = 0;
  public binaryRepresentation: string = '';

  public evaluate(context: SimulationContext): void {
    const clk = this.resolveInput(this.getPinState(context, 'CLK'));
    const fetch = this.resolveInput(this.getPinState(context, 'FETCH'));
    const reset = this.resolveInput(this.getPinState(context, 'RESET'));

    const inVals: SignalState[] = [];
    for (let i = 0; i < 4; i++) {
      inVals.push(this.resolveInput(this.getPinState(context, `IN${i}`)));
    }

    if (reset === SignalState.HIGH) {
      this.value = 0;
    } else {
      const isRisingEdge = (this.lastClk === SignalState.LOW && clk === SignalState.HIGH);
      if (isRisingEdge && fetch === SignalState.HIGH) {
        let val = 0;
        for (let i = 0; i < 4; i++) {
          if (inVals[i] === SignalState.HIGH) val |= (1 << i);
        }
        this.value = val;
      }
    }

    this.lastClk = clk;

    for (let i = 0; i < 4; i++) {
      this.pendingOutputsMap[`OP${i}`] = (this.value & (1 << i)) ? SignalState.HIGH : SignalState.LOW;
    }

    this.currentValue = this.value;
    this.binaryRepresentation = this.value.toString(2).padStart(4, '0');
  }
}

export class AccumulatorRegisterSimulationComponent extends BaseArithmeticSimulationComponent {
  private lastClk: SignalState = SignalState.LOW;
  public value: number = 0;
  public currentValue: number = 0;
  public binaryRepresentation: string = '';

  public evaluate(context: SimulationContext): void {
    const clk = this.resolveInput(this.getPinState(context, 'CLK'));
    const en = this.resolveInput(this.getPinState(context, 'EN'));
    const reset = this.resolveInput(this.getPinState(context, 'RESET'));

    const inVals: SignalState[] = [];
    for (let i = 0; i < 4; i++) {
      inVals.push(this.resolveInput(this.getPinState(context, `IN${i}`)));
    }

    if (reset === SignalState.HIGH) {
      this.value = 0;
    } else {
      const isRisingEdge = (this.lastClk === SignalState.LOW && clk === SignalState.HIGH);
      if (isRisingEdge && en === SignalState.HIGH) {
        let val = 0;
        for (let i = 0; i < 4; i++) {
          if (inVals[i] === SignalState.HIGH) val |= (1 << i);
        }
        this.value = val;
      }
    }

    this.lastClk = clk;

    for (let i = 0; i < 4; i++) {
      this.pendingOutputsMap[`OUT${i}`] = (this.value & (1 << i)) ? SignalState.HIGH : SignalState.LOW;
    }

    this.currentValue = this.value;
    this.binaryRepresentation = this.value.toString(2).padStart(4, '0');
  }
}

export class StatusRegisterSimulationComponent extends BaseArithmeticSimulationComponent {
  private lastClk: SignalState = SignalState.LOW;
  public cState: SignalState = SignalState.LOW;
  public zState: SignalState = SignalState.LOW;
  public nState: SignalState = SignalState.LOW;
  public oState: SignalState = SignalState.LOW;

  public evaluate(context: SimulationContext): void {
    const clk = this.resolveInput(this.getPinState(context, 'CLK'));
    const en = this.resolveInput(this.getPinState(context, 'EN'));
    const reset = this.resolveInput(this.getPinState(context, 'RESET'));

    const cIn = this.resolveInput(this.getPinState(context, 'C_IN'));
    const zIn = this.resolveInput(this.getPinState(context, 'Z_IN'));
    const nIn = this.resolveInput(this.getPinState(context, 'N_IN'));
    const oIn = this.resolveInput(this.getPinState(context, 'O_IN'));

    if (reset === SignalState.HIGH) {
      this.cState = SignalState.LOW;
      this.zState = SignalState.LOW;
      this.nState = SignalState.LOW;
      this.oState = SignalState.LOW;
    } else {
      const isRisingEdge = (this.lastClk === SignalState.LOW && clk === SignalState.HIGH);
      if (isRisingEdge && en === SignalState.HIGH) {
        this.cState = cIn;
        this.zState = zIn;
        this.nState = nIn;
        this.oState = oIn;
      }
    }

    this.lastClk = clk;

    this.pendingOutputsMap['C'] = this.cState;
    this.pendingOutputsMap['Z'] = this.zState;
    this.pendingOutputsMap['N'] = this.nState;
    this.pendingOutputsMap['O'] = this.oState;
  }
}
