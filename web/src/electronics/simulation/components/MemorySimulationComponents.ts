import { BaseArithmeticSimulationComponent } from './BaseArithmeticSimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class RamSimulationComponent extends BaseArithmeticSimulationComponent {
  private lastClk: SignalState = SignalState.LOW;
  public memory: number[] = Array(16).fill(0);
  public currentValue: number = 0;
  public binaryRepresentation: string = '';

  public evaluate(context: SimulationContext): void {
    const clk = this.resolveInput(this.getPinState(context, 'CLK'));
    const we = this.resolveInput(this.getPinState(context, 'WE'));

    // Address Bus
    let addr = 0;
    let addrUnknown = false;
    for (let i = 0; i < 4; i++) {
      const pin = this.resolveInput(this.getPinState(context, `A${i}`));
      if (pin === SignalState.UNKNOWN || pin === SignalState.CONFLICT) addrUnknown = true;
      if (pin === SignalState.HIGH) addr |= (1 << i);
    }

    // Data Input Bus
    let dataIn = 0;
    let dataInUnknown = false;
    for (let i = 0; i < 4; i++) {
      const pin = this.resolveInput(this.getPinState(context, `D${i}`));
      if (pin === SignalState.UNKNOWN || pin === SignalState.CONFLICT) dataInUnknown = true;
      if (pin === SignalState.HIGH) dataIn |= (1 << i);
    }

    // Write on Clock Rising Edge
    const isRisingEdge = (this.lastClk === SignalState.LOW && clk === SignalState.HIGH);
    if (isRisingEdge && we === SignalState.HIGH && !addrUnknown) {
      this.memory[addr] = dataInUnknown ? 0 : dataIn;
    }

    this.lastClk = clk;

    // Asynchronous Read
    const readVal = (!addrUnknown) ? this.memory[addr] : 0;
    for (let i = 0; i < 4; i++) {
      this.pendingOutputsMap[`Q${i}`] = addrUnknown ? SignalState.UNKNOWN : ((readVal & (1 << i)) ? SignalState.HIGH : SignalState.LOW);
    }

    this.currentValue = readVal;
    this.binaryRepresentation = readVal.toString(2).padStart(4, '0');
  }
}

export class RomSimulationComponent extends BaseArithmeticSimulationComponent {
  public memory: number[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
  public currentValue: number = 0;
  public binaryRepresentation: string = '';

  public evaluate(context: SimulationContext): void {
    // Address Bus
    let addr = 0;
    let addrUnknown = false;
    for (let i = 0; i < 4; i++) {
      const pin = this.resolveInput(this.getPinState(context, `A${i}`));
      if (pin === SignalState.UNKNOWN || pin === SignalState.CONFLICT) addrUnknown = true;
      if (pin === SignalState.HIGH) addr |= (1 << i);
    }

    // Asynchronous Read
    const readVal = (!addrUnknown) ? this.memory[addr] : 0;
    for (let i = 0; i < 4; i++) {
      this.pendingOutputsMap[`Q${i}`] = addrUnknown ? SignalState.UNKNOWN : ((readVal & (1 << i)) ? SignalState.HIGH : SignalState.LOW);
    }

    this.currentValue = readVal;
    this.binaryRepresentation = readVal.toString(2).padStart(4, '0');
  }
}

export class EepromSimulationComponent extends BaseArithmeticSimulationComponent {
  private lastClk: SignalState = SignalState.LOW;
  public currentValue: number = 0;
  public binaryRepresentation: string = '';

  public evaluate(context: SimulationContext): void {
    const clk = this.resolveInput(this.getPinState(context, 'CLK'));
    const we = this.resolveInput(this.getPinState(context, 'WE'));

    // Initialize or load EEPROM data from component properties for persistent storage across editor loads/saves
    if (!this.component.properties.memoryData) {
      this.component.properties.memoryData = Array(16).fill(0);
    }
    const mem: number[] = this.component.properties.memoryData;

    // Address Bus
    let addr = 0;
    let addrUnknown = false;
    for (let i = 0; i < 4; i++) {
      const pin = this.resolveInput(this.getPinState(context, `A${i}`));
      if (pin === SignalState.UNKNOWN || pin === SignalState.CONFLICT) addrUnknown = true;
      if (pin === SignalState.HIGH) addr |= (1 << i);
    }

    // Data Input Bus
    let dataIn = 0;
    let dataInUnknown = false;
    for (let i = 0; i < 4; i++) {
      const pin = this.resolveInput(this.getPinState(context, `D${i}`));
      if (pin === SignalState.UNKNOWN || pin === SignalState.CONFLICT) dataInUnknown = true;
      if (pin === SignalState.HIGH) dataIn |= (1 << i);
    }

    // Write on Clock Rising Edge
    const isRisingEdge = (this.lastClk === SignalState.LOW && clk === SignalState.HIGH);
    if (isRisingEdge && we === SignalState.HIGH && !addrUnknown) {
      mem[addr] = dataInUnknown ? 0 : dataIn;
      this.component.properties.memoryData = [...mem]; // Trigger React re-render or save state changes
    }

    this.lastClk = clk;

    // Asynchronous Read
    const readVal = (!addrUnknown) ? mem[addr] : 0;
    for (let i = 0; i < 4; i++) {
      this.pendingOutputsMap[`Q${i}`] = addrUnknown ? SignalState.UNKNOWN : ((readVal & (1 << i)) ? SignalState.HIGH : SignalState.LOW);
    }

    this.currentValue = readVal;
    this.binaryRepresentation = readVal.toString(2).padStart(4, '0');
  }
}
