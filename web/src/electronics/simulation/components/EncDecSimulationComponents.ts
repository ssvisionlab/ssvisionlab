import { BaseArithmeticSimulationComponent } from './BaseArithmeticSimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class PriorityEncoderSimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const inputs: SignalState[] = [];
    for (let i = 0; i < 8; i++) {
      inputs.push(this.resolveInput(this.getPinState(context, `I${i}`)));
    }

    let highestActive = -1;
    let hasConflict = false;
    let hasUnknown = false;

    for (let i = 7; i >= 0; i--) {
      if (inputs[i] === SignalState.HIGH) {
        highestActive = i;
        break;
      } else if (inputs[i] === SignalState.CONFLICT) {
        hasConflict = true;
      } else if (inputs[i] === SignalState.UNKNOWN) {
        hasUnknown = true;
      }
    }

    let y0: SignalState = SignalState.LOW;
    let y1: SignalState = SignalState.LOW;
    let y2: SignalState = SignalState.LOW;
    let v: SignalState = SignalState.LOW;

    if (highestActive !== -1) {
      y0 = (highestActive & 1) ? SignalState.HIGH : SignalState.LOW;
      y1 = (highestActive & 2) ? SignalState.HIGH : SignalState.LOW;
      y2 = (highestActive & 4) ? SignalState.HIGH : SignalState.LOW;
      v = SignalState.HIGH;
    } else if (hasConflict) {
      y0 = y1 = y2 = v = SignalState.CONFLICT;
    } else if (hasUnknown) {
      y0 = y1 = y2 = v = SignalState.UNKNOWN;
    } else {
      y0 = y1 = y2 = SignalState.LOW;
      v = SignalState.LOW;
    }

    this.pendingOutputsMap['Y0'] = y0;
    this.pendingOutputsMap['Y1'] = y1;
    this.pendingOutputsMap['Y2'] = y2;
    this.pendingOutputsMap['V'] = v;
  }
}

export class BinaryEncoderSimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const inputs: SignalState[] = [];
    for (let i = 0; i < 8; i++) {
      inputs.push(this.resolveInput(this.getPinState(context, `I${i}`)));
    }

    let activeIndex = -1;
    let multipleActive = false;
    let hasConflict = false;
    let hasUnknown = false;

    for (let i = 0; i < 8; i++) {
      if (inputs[i] === SignalState.HIGH) {
        if (activeIndex !== -1) {
          multipleActive = true;
        }
        activeIndex = i;
      } else if (inputs[i] === SignalState.CONFLICT) {
        hasConflict = true;
      } else if (inputs[i] === SignalState.UNKNOWN) {
        hasUnknown = true;
      }
    }

    let y0: SignalState = SignalState.LOW;
    let y1: SignalState = SignalState.LOW;
    let y2: SignalState = SignalState.LOW;

    if (multipleActive) {
      y0 = y1 = y2 = SignalState.CONFLICT;
    } else if (activeIndex !== -1) {
      y0 = (activeIndex & 1) ? SignalState.HIGH : SignalState.LOW;
      y1 = (activeIndex & 2) ? SignalState.HIGH : SignalState.LOW;
      y2 = (activeIndex & 4) ? SignalState.HIGH : SignalState.LOW;
    } else if (hasConflict) {
      y0 = y1 = y2 = SignalState.CONFLICT;
    } else if (hasUnknown) {
      y0 = y1 = y2 = SignalState.UNKNOWN;
    } else {
      y0 = y1 = y2 = SignalState.LOW;
    }

    this.pendingOutputsMap['Y0'] = y0;
    this.pendingOutputsMap['Y1'] = y1;
    this.pendingOutputsMap['Y2'] = y2;
  }
}

export class BinaryDecoderSimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const a0 = this.resolveInput(this.getPinState(context, 'A0'));
    const a1 = this.resolveInput(this.getPinState(context, 'A1'));
    const a2 = this.resolveInput(this.getPinState(context, 'A2'));
    const en = this.resolveInput(this.getPinState(context, 'EN'));

    for (let i = 0; i < 8; i++) {
      this.pendingOutputsMap[`Y${i}`] = SignalState.LOW;
    }

    if (en === SignalState.LOW) {
      // Disabled, all outputs low
      return;
    }

    if (en === SignalState.CONFLICT || a0 === SignalState.CONFLICT || a1 === SignalState.CONFLICT || a2 === SignalState.CONFLICT) {
      for (let i = 0; i < 8; i++) this.pendingOutputsMap[`Y${i}`] = SignalState.CONFLICT;
    } else if (en === SignalState.UNKNOWN || a0 === SignalState.UNKNOWN || a1 === SignalState.UNKNOWN || a2 === SignalState.UNKNOWN) {
      for (let i = 0; i < 8; i++) this.pendingOutputsMap[`Y${i}`] = SignalState.UNKNOWN;
    } else {
      const idx = (a2 === SignalState.HIGH ? 4 : 0) + (a1 === SignalState.HIGH ? 2 : 0) + (a0 === SignalState.HIGH ? 1 : 0);
      this.pendingOutputsMap[`Y${idx}`] = SignalState.HIGH;
    }
  }
}

export class BcdToSevenSegmentSimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const a = this.resolveInput(this.getPinState(context, 'A')); // LSB
    const b = this.resolveInput(this.getPinState(context, 'B'));
    const c = this.resolveInput(this.getPinState(context, 'C'));
    const d = this.resolveInput(this.getPinState(context, 'D')); // MSB

    const outputs = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    for (const out of outputs) {
      this.pendingOutputsMap[out] = SignalState.LOW;
    }

    if (a === SignalState.CONFLICT || b === SignalState.CONFLICT || c === SignalState.CONFLICT || d === SignalState.CONFLICT) {
      for (const out of outputs) this.pendingOutputsMap[out] = SignalState.CONFLICT;
      return;
    }

    if (a === SignalState.UNKNOWN || b === SignalState.UNKNOWN || c === SignalState.UNKNOWN || d === SignalState.UNKNOWN) {
      for (const out of outputs) this.pendingOutputsMap[out] = SignalState.UNKNOWN;
      return;
    }

    const val = (d === SignalState.HIGH ? 8 : 0) +
                (c === SignalState.HIGH ? 4 : 0) +
                (b === SignalState.HIGH ? 2 : 0) +
                (a === SignalState.HIGH ? 1 : 0);

    // Standard Active-High 7-Segment Decoding Table (0-9)
    const segments: Record<number, boolean[]> = {
      //          a      b      c      d      e      f      g
      0: [true,  true,  true,  true,  true,  true,  false],
      1: [false, true,  true,  false, false, false, false],
      2: [true,  true,  false, true,  true,  false, true],
      3: [true,  true,  true,  true,  false, false, true],
      4: [false, true,  true,  false, false, true,  true],
      5: [true,  false, true,  true,  false, true,  true],
      6: [true,  false, true,  true,  true,  true,  true],
      7: [true,  true,  true,  false, false, false, false],
      8: [true,  true,  true,  true,  true,  true,  true],
      9: [true,  true,  true,  true,  false, true,  true]
    };

    const decoded = segments[val];
    if (decoded) {
      for (let i = 0; i < 7; i++) {
        this.pendingOutputsMap[outputs[i]] = decoded[i] ? SignalState.HIGH : SignalState.LOW;
      }
    } else {
      // Decode hex digits A-F if value is 10-15
      const hexSegments: Record<number, boolean[]> = {
        10: [true,  true,  true,  false, true,  true,  true],  // A
        11: [false, false, true,  true,  true,  true,  true],  // b
        12: [true,  false, false, true,  true,  true,  false], // C
        13: [false, true,  true,  true,  true,  false, true],  // d
        14: [true,  false, false, true,  true,  true,  true],  // E
        15: [true,  false, false, false, true,  true,  true]   // F
      };
      const hexDecoded = hexSegments[val];
      if (hexDecoded) {
        for (let i = 0; i < 7; i++) {
          this.pendingOutputsMap[outputs[i]] = hexDecoded[i] ? SignalState.HIGH : SignalState.LOW;
        }
      }
    }
  }
}
