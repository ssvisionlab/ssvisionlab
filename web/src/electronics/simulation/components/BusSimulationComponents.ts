import { BaseArithmeticSimulationComponent } from './BaseArithmeticSimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class TriStateBufferSimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const a = this.resolveInput(this.getPinState(context, 'A'));
    const oe = this.resolveInput(this.getPinState(context, 'OE'));

    let y: SignalState = SignalState.HIGH_IMPEDANCE;

    if (oe === SignalState.HIGH) {
      y = a;
    } else if (oe === SignalState.LOW) {
      y = SignalState.HIGH_IMPEDANCE;
    } else if (oe === SignalState.CONFLICT) {
      y = SignalState.CONFLICT;
    } else {
      y = SignalState.UNKNOWN;
    }

    this.pendingOutputsMap['Y'] = y;
  }
}

export class BusTransceiverSimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const oe = this.resolveInput(this.getPinState(context, 'OE'));
    const dir = this.resolveInput(this.getPinState(context, 'DIR'));

    const aStates: SignalState[] = [];
    const bStates: SignalState[] = [];

    for (let i = 0; i < 4; i++) {
      aStates.push(this.resolveInput(this.getPinState(context, `A${i}`)));
      bStates.push(this.resolveInput(this.getPinState(context, `B${i}`)));
    }

    // Clear previous outputs
    for (let i = 0; i < 4; i++) {
      delete this.pendingOutputsMap[`A${i}`];
      delete this.pendingOutputsMap[`B${i}`];
    }

    if (oe === SignalState.LOW) {
      // Disabled: both sides high impedance
      for (let i = 0; i < 4; i++) {
        this.pendingOutputsMap[`A${i}`] = SignalState.HIGH_IMPEDANCE;
        this.pendingOutputsMap[`B${i}`] = SignalState.HIGH_IMPEDANCE;
      }
    } else if (oe === SignalState.CONFLICT || dir === SignalState.CONFLICT) {
      for (let i = 0; i < 4; i++) {
        this.pendingOutputsMap[`A${i}`] = SignalState.CONFLICT;
        this.pendingOutputsMap[`B${i}`] = SignalState.CONFLICT;
      }
    } else if (oe === SignalState.UNKNOWN || dir === SignalState.UNKNOWN) {
      for (let i = 0; i < 4; i++) {
        this.pendingOutputsMap[`A${i}`] = SignalState.UNKNOWN;
        this.pendingOutputsMap[`B${i}`] = SignalState.UNKNOWN;
      }
    } else {
      if (dir === SignalState.HIGH) {
        // Transmit A -> B (B are outputs)
        for (let i = 0; i < 4; i++) {
          this.pendingOutputsMap[`B${i}`] = aStates[i];
          this.pendingOutputsMap[`A${i}`] = SignalState.HIGH_IMPEDANCE; // Set A as high impedance input
        }
      } else {
        // Transmit B -> A (A are outputs)
        for (let i = 0; i < 4; i++) {
          this.pendingOutputsMap[`A${i}`] = bStates[i];
          this.pendingOutputsMap[`B${i}`] = SignalState.HIGH_IMPEDANCE; // Set B as high impedance input
        }
      }
    }
  }

  // Override commit to handle bidirectional pins dynamically
  public commit(context: SimulationContext): void {
    this.currentTick = context.tickCounter;

    for (const pin of this.component.pins) {
      // In transceiver, we drive pins based on what is populated in pendingOutputsMap
      const state = this.pendingOutputsMap[pin.name] ?? this.pendingOutputsMap[pin.definition.id];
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

export class BusSplitterSimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    for (let i = 0; i < 4; i++) {
      const pinVal = this.resolveInput(this.getPinState(context, `IN${i}`));
      this.pendingOutputsMap[`Y${i}`] = pinVal;
    }
  }
}

export class BusJoinerSimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    for (let i = 0; i < 4; i++) {
      const pinVal = this.resolveInput(this.getPinState(context, `A${i}`));
      this.pendingOutputsMap[`OUT${i}`] = pinVal;
    }
  }
}
