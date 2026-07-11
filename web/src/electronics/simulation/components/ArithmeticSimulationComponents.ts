import { BaseArithmeticSimulationComponent } from './BaseArithmeticSimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class CarryLookaheadAdderSimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const cin = this.resolveInput(this.getPinState(context, 'CIN')) === SignalState.HIGH;

    const a: boolean[] = [];
    const b: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      a.push(this.resolveInput(this.getPinState(context, `A${i}`)) === SignalState.HIGH);
      b.push(this.resolveInput(this.getPinState(context, `B${i}`)) === SignalState.HIGH);
    }

    // Carry Lookahead Logic
    // Generate: G_i = A_i & B_i
    // Propagate: P_i = A_i ^ B_i
    const g = [a[0] && b[0], a[1] && b[1], a[2] && b[2], a[3] && b[3]];
    const p = [a[0] !== b[0], a[1] !== b[1], a[2] !== b[2], a[3] !== b[3]];

    const c: boolean[] = [];
    c[0] = cin;
    c[1] = g[0] || (p[0] && c[0]);
    c[2] = g[1] || (p[1] && g[0]) || (p[1] && p[0] && c[0]);
    c[3] = g[2] || (p[2] && g[1]) || (p[2] && p[1] && g[0]) || (p[2] && p[1] && p[0] && c[0]);
    const cout = g[3] || (p[3] && g[2]) || (p[3] && p[2] && g[1]) || (p[3] && p[2] && p[1] && g[0]) || (p[3] && p[2] && p[1] && p[0] && c[0]);

    const s = [
      p[0] !== c[0],
      p[1] !== c[1],
      p[2] !== c[2],
      p[3] !== c[3]
    ];

    for (let i = 0; i < 4; i++) {
      this.pendingOutputsMap[`S${i}`] = s[i] ? SignalState.HIGH : SignalState.LOW;
    }
    this.pendingOutputsMap['COUT'] = cout ? SignalState.HIGH : SignalState.LOW;
  }
}

export class BarrelShifterSimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const inVals: SignalState[] = [];
    for (let i = 0; i < 4; i++) {
      inVals.push(this.resolveInput(this.getPinState(context, `IN${i}`)));
    }

    const s0 = this.resolveInput(this.getPinState(context, 'S0'));
    const s1 = this.resolveInput(this.getPinState(context, 'S1'));
    const dir = this.resolveInput(this.getPinState(context, 'DIR')); // HIGH = Left, LOW = Right

    let shift = 0;
    if (s0 === SignalState.HIGH) shift |= 1;
    if (s1 === SignalState.HIGH) shift |= 2;

    const out = Array(4).fill(SignalState.LOW);

    if (s0 === SignalState.CONFLICT || s1 === SignalState.CONFLICT || dir === SignalState.CONFLICT) {
      for (let i = 0; i < 4; i++) this.pendingOutputsMap[`Y${i}`] = SignalState.CONFLICT;
      return;
    }

    if (s0 === SignalState.UNKNOWN || s1 === SignalState.UNKNOWN || dir === SignalState.UNKNOWN) {
      for (let i = 0; i < 4; i++) this.pendingOutputsMap[`Y${i}`] = SignalState.UNKNOWN;
      return;
    }

    if (dir === SignalState.HIGH) {
      // Shift Left (Logical)
      for (let i = 0; i < 4; i++) {
        const srcIdx = i - shift;
        out[i] = (srcIdx >= 0) ? inVals[srcIdx] : SignalState.LOW;
      }
    } else {
      // Shift Right (Logical)
      for (let i = 0; i < 4; i++) {
        const srcIdx = i + shift;
        out[i] = (srcIdx < 4) ? inVals[srcIdx] : SignalState.LOW;
      }
    }

    for (let i = 0; i < 4; i++) {
      this.pendingOutputsMap[`Y${i}`] = out[i];
    }
  }
}

export class ArithmeticShiftUnitSimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const inVals: SignalState[] = [];
    for (let i = 0; i < 4; i++) {
      inVals.push(this.resolveInput(this.getPinState(context, `IN${i}`)));
    }

    const s0 = this.resolveInput(this.getPinState(context, 'S0'));
    const s1 = this.resolveInput(this.getPinState(context, 'S1'));
    const dir = this.resolveInput(this.getPinState(context, 'DIR')); // HIGH = Left, LOW = Right

    let shift = 0;
    if (s0 === SignalState.HIGH) shift |= 1;
    if (s1 === SignalState.HIGH) shift |= 2;

    const out = Array(4).fill(SignalState.LOW);

    if (s0 === SignalState.CONFLICT || s1 === SignalState.CONFLICT || dir === SignalState.CONFLICT) {
      for (let i = 0; i < 4; i++) this.pendingOutputsMap[`Y${i}`] = SignalState.CONFLICT;
      return;
    }

    if (s0 === SignalState.UNKNOWN || s1 === SignalState.UNKNOWN || dir === SignalState.UNKNOWN) {
      for (let i = 0; i < 4; i++) this.pendingOutputsMap[`Y${i}`] = SignalState.UNKNOWN;
      return;
    }

    if (dir === SignalState.HIGH) {
      // Arithmetic Shift Left (Same as Logical Shift Left)
      for (let i = 0; i < 4; i++) {
        const srcIdx = i - shift;
        out[i] = (srcIdx >= 0) ? inVals[srcIdx] : SignalState.LOW;
      }
    } else {
      // Arithmetic Shift Right (Preserves sign bit IN3!)
      const signBit = inVals[3];
      for (let i = 0; i < 4; i++) {
        const srcIdx = i + shift;
        out[i] = (srcIdx < 4) ? inVals[srcIdx] : signBit;
      }
    }

    for (let i = 0; i < 4; i++) {
      this.pendingOutputsMap[`Y${i}`] = out[i];
    }
  }
}

export class Comparator4BitSimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    let valA = 0;
    let valB = 0;
    let unknown = false;

    for (let i = 0; i < 4; i++) {
      const pinA = this.resolveInput(this.getPinState(context, `A${i}`));
      const pinB = this.resolveInput(this.getPinState(context, `B${i}`));
      if (pinA === SignalState.UNKNOWN || pinB === SignalState.UNKNOWN) unknown = true;
      if (pinA === SignalState.HIGH) valA |= (1 << i);
      if (pinB === SignalState.HIGH) valB |= (1 << i);
    }

    let gt = SignalState.LOW;
    let eq = SignalState.LOW;
    let lt = SignalState.LOW;

    if (unknown) {
      gt = eq = lt = SignalState.UNKNOWN;
    } else {
      if (valA > valB) gt = SignalState.HIGH;
      else if (valA === valB) eq = SignalState.HIGH;
      else lt = SignalState.HIGH;
    }

    this.pendingOutputsMap['GT'] = gt;
    this.pendingOutputsMap['EQ'] = eq;
    this.pendingOutputsMap['LT'] = lt;
  }
}

export class Comparator8BitSimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    let valA = 0;
    let valB = 0;
    let unknown = false;

    for (let i = 0; i < 8; i++) {
      const pinA = this.resolveInput(this.getPinState(context, `A${i}`));
      const pinB = this.resolveInput(this.getPinState(context, `B${i}`));
      if (pinA === SignalState.UNKNOWN || pinB === SignalState.UNKNOWN) unknown = true;
      if (pinA === SignalState.HIGH) valA |= (1 << i);
      if (pinB === SignalState.HIGH) valB |= (1 << i);
    }

    let gt = SignalState.LOW;
    let eq = SignalState.LOW;
    let lt = SignalState.LOW;

    if (unknown) {
      gt = eq = lt = SignalState.UNKNOWN;
    } else {
      if (valA > valB) gt = SignalState.HIGH;
      else if (valA === valB) eq = SignalState.HIGH;
      else lt = SignalState.HIGH;
    }

    this.pendingOutputsMap['GT'] = gt;
    this.pendingOutputsMap['EQ'] = eq;
    this.pendingOutputsMap['LT'] = lt;
  }
}

export class Alu4BitSimulationComponent extends BaseArithmeticSimulationComponent {
  public currentValue: number = 0;
  public binaryRepresentation: string = '';

  public evaluate(context: SimulationContext): void {
    const s0 = this.resolveInput(this.getPinState(context, 'S0'));
    const s1 = this.resolveInput(this.getPinState(context, 'S1'));
    const s2 = this.resolveInput(this.getPinState(context, 'S2'));
    const s3 = this.resolveInput(this.getPinState(context, 'S3'));
    const cin = this.resolveInput(this.getPinState(context, 'CIN')) === SignalState.HIGH;

    let op = 0;
    if (s0 === SignalState.HIGH) op |= 1;
    if (s1 === SignalState.HIGH) op |= 2;
    if (s2 === SignalState.HIGH) op |= 4;
    if (s3 === SignalState.HIGH) op |= 8;

    let valA = 0;
    let valB = 0;
    let unknown = false;

    for (let i = 0; i < 4; i++) {
      const pinA = this.resolveInput(this.getPinState(context, `A${i}`));
      const pinB = this.resolveInput(this.getPinState(context, `B${i}`));
      if (pinA === SignalState.UNKNOWN || pinB === SignalState.UNKNOWN) unknown = true;
      if (pinA === SignalState.HIGH) valA |= (1 << i);
      if (pinB === SignalState.HIGH) valB |= (1 << i);
    }

    let res = 0;
    let carryOut = false;
    let overflow = false;

    if (!unknown) {
      switch (op) {
        case 0: // ADD
          res = valA + valB + (cin ? 1 : 0);
          carryOut = res > 15;
          // Overflow: (A^res) & (B^res) & sign bit
          const aSign = (valA & 8) !== 0;
          const bSign = (valB & 8) !== 0;
          const rSign = (res & 8) !== 0;
          overflow = (aSign === bSign) && (rSign !== aSign);
          res = res & 15;
          break;
        case 1: // SUB
          res = valA - valB - (cin ? 1 : 0);
          carryOut = res < 0;
          const subSign = (res & 8) !== 0;
          const aSubSign = (valA & 8) !== 0;
          const bSubSign = (valB & 8) !== 0;
          overflow = (aSubSign !== bSubSign) && (subSign !== aSubSign);
          res = (res + 16) & 15;
          break;
        case 2: // AND
          res = valA & valB;
          break;
        case 3: // OR
          res = valA | valB;
          break;
        case 4: // XOR
          res = valA ^ valB;
          break;
        case 5: // NOT
          res = (~valA) & 15;
          break;
        case 6: // SHIFT LEFT
          res = (valA << 1);
          carryOut = res > 15;
          res = res & 15;
          break;
        case 7: // SHIFT RIGHT
          res = valA >> 1;
          carryOut = (valA & 1) !== 0;
          break;
        case 8: // PASS
        default:
          res = valA;
          break;
      }
    }

    const zero = res === 0;
    const negative = (res & 8) !== 0;

    for (let i = 0; i < 4; i++) {
      this.pendingOutputsMap[`Y${i}`] = unknown ? SignalState.UNKNOWN : ((res & (1 << i)) ? SignalState.HIGH : SignalState.LOW);
    }

    this.pendingOutputsMap['C'] = unknown ? SignalState.UNKNOWN : (carryOut ? SignalState.HIGH : SignalState.LOW);
    this.pendingOutputsMap['Z'] = unknown ? SignalState.UNKNOWN : (zero ? SignalState.HIGH : SignalState.LOW);
    this.pendingOutputsMap['N'] = unknown ? SignalState.UNKNOWN : (negative ? SignalState.HIGH : SignalState.LOW);
    this.pendingOutputsMap['O'] = unknown ? SignalState.UNKNOWN : (overflow ? SignalState.HIGH : SignalState.LOW);

    this.currentValue = res;
    this.binaryRepresentation = res.toString(2).padStart(4, '0');
  }
}

export class Alu8BitSimulationComponent extends BaseArithmeticSimulationComponent {
  public currentValue: number = 0;
  public binaryRepresentation: string = '';

  public evaluate(context: SimulationContext): void {
    const s0 = this.resolveInput(this.getPinState(context, 'S0'));
    const s1 = this.resolveInput(this.getPinState(context, 'S1'));
    const s2 = this.resolveInput(this.getPinState(context, 'S2'));
    const s3 = this.resolveInput(this.getPinState(context, 'S3'));
    const cin = this.resolveInput(this.getPinState(context, 'CIN')) === SignalState.HIGH;

    let op = 0;
    if (s0 === SignalState.HIGH) op |= 1;
    if (s1 === SignalState.HIGH) op |= 2;
    if (s2 === SignalState.HIGH) op |= 4;
    if (s3 === SignalState.HIGH) op |= 8;

    let valA = 0;
    let valB = 0;
    let unknown = false;

    for (let i = 0; i < 8; i++) {
      const pinA = this.resolveInput(this.getPinState(context, `A${i}`));
      const pinB = this.resolveInput(this.getPinState(context, `B${i}`));
      if (pinA === SignalState.UNKNOWN || pinB === SignalState.UNKNOWN) unknown = true;
      if (pinA === SignalState.HIGH) valA |= (1 << i);
      if (pinB === SignalState.HIGH) valB |= (1 << i);
    }

    let res = 0;
    let carryOut = false;
    let overflow = false;

    if (!unknown) {
      switch (op) {
        case 0: // ADD
          res = valA + valB + (cin ? 1 : 0);
          carryOut = res > 255;
          const aSign = (valA & 128) !== 0;
          const bSign = (valB & 128) !== 0;
          const rSign = (res & 128) !== 0;
          overflow = (aSign === bSign) && (rSign !== aSign);
          res = res & 255;
          break;
        case 1: // SUB
          res = valA - valB - (cin ? 1 : 0);
          carryOut = res < 0;
          const subSign = (res & 128) !== 0;
          const aSubSign = (valA & 128) !== 0;
          const bSubSign = (valB & 128) !== 0;
          overflow = (aSubSign !== bSubSign) && (subSign !== aSubSign);
          res = (res + 256) & 255;
          break;
        case 2: // AND
          res = valA & valB;
          break;
        case 3: // OR
          res = valA | valB;
          break;
        case 4: // XOR
          res = valA ^ valB;
          break;
        case 5: // NOT
          res = (~valA) & 255;
          break;
        case 6: // SHIFT LEFT
          res = (valA << 1);
          carryOut = res > 255;
          res = res & 255;
          break;
        case 7: // SHIFT RIGHT
          res = valA >> 1;
          carryOut = (valA & 1) !== 0;
          break;
        case 8: // PASS
        default:
          res = valA;
          break;
      }
    }

    const zero = res === 0;
    const negative = (res & 128) !== 0;

    for (let i = 0; i < 8; i++) {
      this.pendingOutputsMap[`Y${i}`] = unknown ? SignalState.UNKNOWN : ((res & (1 << i)) ? SignalState.HIGH : SignalState.LOW);
    }

    this.pendingOutputsMap['C'] = unknown ? SignalState.UNKNOWN : (carryOut ? SignalState.HIGH : SignalState.LOW);
    this.pendingOutputsMap['Z'] = unknown ? SignalState.UNKNOWN : (zero ? SignalState.HIGH : SignalState.LOW);
    this.pendingOutputsMap['N'] = unknown ? SignalState.UNKNOWN : (negative ? SignalState.HIGH : SignalState.LOW);
    this.pendingOutputsMap['O'] = unknown ? SignalState.UNKNOWN : (overflow ? SignalState.HIGH : SignalState.LOW);

    this.currentValue = res;
    this.binaryRepresentation = res.toString(2).padStart(8, '0');
  }
}
