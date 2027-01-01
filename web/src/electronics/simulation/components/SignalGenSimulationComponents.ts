import { BaseArithmeticSimulationComponent } from './BaseArithmeticSimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';
import { normalizeDutyCyclePercent } from '../../electrical/realWorldSpecs';

export class ClockGeneratorSimulationComponent extends BaseArithmeticSimulationComponent {
  private currentClockState: SignalState = SignalState.LOW;
  private phaseResetTime: number = 0;

  public evaluate(context: SimulationContext): void {
    const freq = Number(this.component.properties.frequency ?? 1);
    const duty = normalizeDutyCyclePercent(
      this.component.properties.dutyCyclePct ?? this.component.properties.dutyCycle ?? 50
    );
    const propPaused = this.component.properties.paused === true || this.component.properties.paused === 'true';

    // Inputs
    const pausePin = this.resolveInput(this.getPinState(context, 'PAUSE'));
    const resetPin = this.resolveInput(this.getPinState(context, 'RESET'));

    const isPaused = propPaused || (pausePin === SignalState.HIGH);
    const isReset = resetPin === SignalState.HIGH;

    if (isReset) {
      this.currentClockState = SignalState.LOW;
      this.phaseResetTime = context.simulationTime;
    } else if (isPaused) {
      // Keep previous state
    } else {
      // Calculate output using simulationTime or fall back to tickCounter
      if (context.simulationTime > 0) {
        const elapsed = context.simulationTime - this.phaseResetTime;
        const periodNs = 1_000_000_000 / freq;
        const timeInPeriod = elapsed % periodNs;
        const highTimeNs = periodNs * (duty / 100);
        this.currentClockState = (timeInPeriod < highTimeNs) ? SignalState.HIGH : SignalState.LOW;
      } else {
        // Fallback to tickCounter-based division
        const ticksPerPeriod = Math.max(2, Math.round(10 / freq));
        const ticksHigh = Math.round(ticksPerPeriod * (duty / 100));
        const timeInPeriod = context.tickCounter % ticksPerPeriod;
        this.currentClockState = (timeInPeriod < ticksHigh) ? SignalState.HIGH : SignalState.LOW;
      }
    }

    this.pendingOutputsMap['CLK'] = this.currentClockState;
    this.pendingOutputsMap['Y'] = this.currentClockState;
  }
}

export class PulseGeneratorSimulationComponent extends BaseArithmeticSimulationComponent {
  private lastTrigState: SignalState = SignalState.LOW;
  private pulseEndTimeNs: number = 0;
  private pulseEndTick: number = 0;
  private active: boolean = false;

  public evaluate(context: SimulationContext): void {
    const trig = this.resolveInput(this.getPinState(context, 'TRIG'));
    const pulseWidthTicks = Number(this.component.properties.pulseWidth ?? 5);

    // Detect Rising Edge on TRIG
    const isRisingEdge = (this.lastTrigState === SignalState.LOW && trig === SignalState.HIGH);
    this.lastTrigState = trig;

    if (isRisingEdge) {
      this.active = true;
      if (context.simulationTime > 0) {
        this.pulseEndTimeNs = context.simulationTime + (pulseWidthTicks * 100_000_000); // 100ms per "width" unit
      } else {
        this.pulseEndTick = context.tickCounter + pulseWidthTicks;
      }
    }

    // Determine output
    let outputState = SignalState.LOW;
    if (this.active) {
      if (context.simulationTime > 0) {
        if (context.simulationTime < this.pulseEndTimeNs) {
          outputState = SignalState.HIGH;
        } else {
          this.active = false;
        }
      } else {
        if (context.tickCounter < this.pulseEndTick) {
          outputState = SignalState.HIGH;
        } else {
          this.active = false;
        }
      }
    }

    this.pendingOutputsMap['Y'] = outputState;
  }
}

export class FrequencyDividerSimulationComponent extends BaseArithmeticSimulationComponent {
  private lastClkIn: SignalState = SignalState.LOW;
  private currentCount: number = 0;
  private clkOutState: SignalState = SignalState.LOW;

  public evaluate(context: SimulationContext): void {
    const clkIn = this.resolveInput(this.getPinState(context, 'CLK_IN'));
    const reset = this.resolveInput(this.getPinState(context, 'RESET'));
    const divisor = Math.max(2, Number(this.component.properties.divisor ?? 2));

    if (reset === SignalState.HIGH) {
      this.currentCount = 0;
      this.clkOutState = SignalState.LOW;
    } else {
      const isRisingEdge = (this.lastClkIn === SignalState.LOW && clkIn === SignalState.HIGH);
      if (isRisingEdge) {
        this.currentCount++;
        if (this.currentCount >= divisor) {
          this.currentCount = 0;
        }
        // Toggles at half divisor
        this.clkOutState = (this.currentCount < divisor / 2) ? SignalState.LOW : SignalState.HIGH;
      }
    }

    this.lastClkIn = clkIn;
    this.pendingOutputsMap['CLK_OUT'] = this.clkOutState;
  }
}

export class MonostableSimulationComponent extends BaseArithmeticSimulationComponent {
  private lastTrig: SignalState = SignalState.LOW;
  private endTick: number = 0;
  private active: boolean = false;

  public evaluate(context: SimulationContext): void {
    const trig = this.resolveInput(this.getPinState(context, 'TRIG'));
    const duration = Math.max(1, Number(this.component.properties.duration ?? 10));

    const isRisingEdge = (this.lastTrig === SignalState.LOW && trig === SignalState.HIGH);
    this.lastTrig = trig;

    if (isRisingEdge && !this.active) {
      this.active = true;
      this.endTick = context.tickCounter + duration;
    }

    if (this.active && context.tickCounter >= this.endTick) {
      this.active = false;
    }

    const q = this.active ? SignalState.HIGH : SignalState.LOW;
    this.pendingOutputsMap['Q'] = q;
    this.pendingOutputsMap['_Q'] = q === SignalState.HIGH ? SignalState.LOW : SignalState.HIGH;
    this.pendingOutputsMap['QN'] = q === SignalState.HIGH ? SignalState.LOW : SignalState.HIGH;
  }
}

export class AstableSimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const highDur = Math.max(1, Number(this.component.properties.highDuration ?? 5));
    const lowDur = Math.max(1, Number(this.component.properties.lowDuration ?? 5));
    const period = highDur + lowDur;

    const timeInPeriod = context.tickCounter % period;
    const q = (timeInPeriod < highDur) ? SignalState.HIGH : SignalState.LOW;

    this.pendingOutputsMap['Q'] = q;
    this.pendingOutputsMap['_Q'] = q === SignalState.HIGH ? SignalState.LOW : SignalState.HIGH;
    this.pendingOutputsMap['QN'] = q === SignalState.HIGH ? SignalState.LOW : SignalState.HIGH;
  }
}

export class RingOscillatorSimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const enable = this.resolveInput(this.getPinState(context, 'ENABLE'));
    const stages = Math.max(3, Number(this.component.properties.stages ?? 3));
    const delay = Math.max(1, Number(this.component.properties.delayPerStage ?? 1));

    if (enable === SignalState.LOW) {
      this.pendingOutputsMap['OUT'] = SignalState.LOW;
      return;
    }

    // A ring oscillator of N stages toggles every N * delay ticks
    const period = 2 * stages * delay;
    const timeInPeriod = context.tickCounter % period;
    const out = (timeInPeriod < stages * delay) ? SignalState.HIGH : SignalState.LOW;

    this.pendingOutputsMap['OUT'] = out;
  }
}

export class PllAbstractionSimulationComponent extends BaseArithmeticSimulationComponent {
  public evaluate(context: SimulationContext): void {
    const refClk = this.resolveInput(this.getPinState(context, 'REF_CLK'));
    const mult = Math.max(1, Number(this.component.properties.multiplier ?? 1));

    // Simple locked emulation: locks if refClk is active (not unknown or conflict)
    const isLocked = refClk !== SignalState.UNKNOWN && refClk !== SignalState.CONFLICT;

    this.pendingOutputsMap['LOCK'] = isLocked ? SignalState.HIGH : SignalState.LOW;

    if (isLocked) {
      // Scaled output clock
      const ticksPerPeriod = Math.max(2, Math.round(10 / mult));
      const out = (Math.floor(context.tickCounter / (ticksPerPeriod / 2)) % 2 === 0) ? SignalState.HIGH : SignalState.LOW;
      this.pendingOutputsMap['OUT_CLK'] = out;
    } else {
      this.pendingOutputsMap['OUT_CLK'] = SignalState.LOW;
    }
  }
}
