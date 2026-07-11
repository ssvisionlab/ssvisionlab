import { BaseArithmeticSimulationComponent } from './BaseArithmeticSimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class Multiplexer2to1SimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const i0 = this.resolveInput(this.getPinState(context, 'I0'));
    const i1 = this.resolveInput(this.getPinState(context, 'I1'));
    const s = this.resolveInput(this.getPinState(context, 'S'));

    let out: SignalState;
    if (s === SignalState.LOW) {
      out = i0;
    } else if (s === SignalState.HIGH) {
      out = i1;
    } else if (s === SignalState.CONFLICT) {
      out = SignalState.CONFLICT;
    } else {
      out = (i0 === i1) ? i0 : SignalState.UNKNOWN;
    }

    this.pendingOutputsMap['Y'] = out;
  }
}

export class Multiplexer4to1SimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const inputs = [
      this.resolveInput(this.getPinState(context, 'I0')),
      this.resolveInput(this.getPinState(context, 'I1')),
      this.resolveInput(this.getPinState(context, 'I2')),
      this.resolveInput(this.getPinState(context, 'I3'))
    ];

    const s0 = this.resolveInput(this.getPinState(context, 'S0'));
    const s1 = this.resolveInput(this.getPinState(context, 'S1'));

    let out: SignalState = SignalState.UNKNOWN;

    if (s0 === SignalState.CONFLICT || s1 === SignalState.CONFLICT) {
      out = SignalState.CONFLICT;
    } else if (s0 === SignalState.UNKNOWN || s1 === SignalState.UNKNOWN) {
      // If both possible branches are identical, we can resolve it
      out = SignalState.UNKNOWN;
    } else {
      const idx = (s1 === SignalState.HIGH ? 2 : 0) + (s0 === SignalState.HIGH ? 1 : 0);
      out = inputs[idx];
    }

    this.pendingOutputsMap['Y'] = out;
  }
}

export class Multiplexer8to1SimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const inputs = [
      this.resolveInput(this.getPinState(context, 'I0')),
      this.resolveInput(this.getPinState(context, 'I1')),
      this.resolveInput(this.getPinState(context, 'I2')),
      this.resolveInput(this.getPinState(context, 'I3')),
      this.resolveInput(this.getPinState(context, 'I4')),
      this.resolveInput(this.getPinState(context, 'I5')),
      this.resolveInput(this.getPinState(context, 'I6')),
      this.resolveInput(this.getPinState(context, 'I7'))
    ];

    const s0 = this.resolveInput(this.getPinState(context, 'S0'));
    const s1 = this.resolveInput(this.getPinState(context, 'S1'));
    const s2 = this.resolveInput(this.getPinState(context, 'S2'));

    let out: SignalState = SignalState.UNKNOWN;

    if (s0 === SignalState.CONFLICT || s1 === SignalState.CONFLICT || s2 === SignalState.CONFLICT) {
      out = SignalState.CONFLICT;
    } else if (s0 === SignalState.UNKNOWN || s1 === SignalState.UNKNOWN || s2 === SignalState.UNKNOWN) {
      out = SignalState.UNKNOWN;
    } else {
      const idx = (s2 === SignalState.HIGH ? 4 : 0) + (s1 === SignalState.HIGH ? 2 : 0) + (s0 === SignalState.HIGH ? 1 : 0);
      out = inputs[idx];
    }

    this.pendingOutputsMap['Y'] = out;
  }
}

export class Demultiplexer1to2SimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const i = this.resolveInput(this.getPinState(context, 'I'));
    const s = this.resolveInput(this.getPinState(context, 'S'));

    let y0: SignalState = SignalState.LOW;
    let y1: SignalState = SignalState.LOW;

    if (s === SignalState.LOW) {
      y0 = i;
    } else if (s === SignalState.HIGH) {
      y1 = i;
    } else if (s === SignalState.CONFLICT) {
      y0 = SignalState.CONFLICT;
      y1 = SignalState.CONFLICT;
    } else {
      y0 = SignalState.UNKNOWN;
      y1 = SignalState.UNKNOWN;
    }

    this.pendingOutputsMap['Y0'] = y0;
    this.pendingOutputsMap['Y1'] = y1;
  }
}

export class Demultiplexer1to4SimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const i = this.resolveInput(this.getPinState(context, 'I'));
    const s0 = this.resolveInput(this.getPinState(context, 'S0'));
    const s1 = this.resolveInput(this.getPinState(context, 'S1'));

    for (let j = 0; j < 4; j++) {
      this.pendingOutputsMap[`Y${j}`] = SignalState.LOW;
    }

    if (s0 === SignalState.CONFLICT || s1 === SignalState.CONFLICT) {
      for (let j = 0; j < 4; j++) this.pendingOutputsMap[`Y${j}`] = SignalState.CONFLICT;
    } else if (s0 === SignalState.UNKNOWN || s1 === SignalState.UNKNOWN) {
      for (let j = 0; j < 4; j++) this.pendingOutputsMap[`Y${j}`] = SignalState.UNKNOWN;
    } else {
      const idx = (s1 === SignalState.HIGH ? 2 : 0) + (s0 === SignalState.HIGH ? 1 : 0);
      this.pendingOutputsMap[`Y${idx}`] = i;
    }
  }
}

export class Demultiplexer1to8SimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const i = this.resolveInput(this.getPinState(context, 'I'));
    const s0 = this.resolveInput(this.getPinState(context, 'S0'));
    const s1 = this.resolveInput(this.getPinState(context, 'S1'));
    const s2 = this.resolveInput(this.getPinState(context, 'S2'));

    for (let j = 0; j < 8; j++) {
      this.pendingOutputsMap[`Y${j}`] = SignalState.LOW;
    }

    if (s0 === SignalState.CONFLICT || s1 === SignalState.CONFLICT || s2 === SignalState.CONFLICT) {
      for (let j = 0; j < 8; j++) this.pendingOutputsMap[`Y${j}`] = SignalState.CONFLICT;
    } else if (s0 === SignalState.UNKNOWN || s1 === SignalState.UNKNOWN || s2 === SignalState.UNKNOWN) {
      for (let j = 0; j < 8; j++) this.pendingOutputsMap[`Y${j}`] = SignalState.UNKNOWN;
    } else {
      const idx = (s2 === SignalState.HIGH ? 4 : 0) + (s1 === SignalState.HIGH ? 2 : 0) + (s0 === SignalState.HIGH ? 1 : 0);
      this.pendingOutputsMap[`Y${idx}`] = i;
    }
  }
}
