import { SignalState } from '../simulation/SignalState';

export interface McuPeripheral {
  id: string;
  name: string;
  reset(): void;
  update(ticks: number, cpuClockHz: number): void;
}

export class McuUart implements McuPeripheral {
  public readonly id = 'uart0';
  public readonly name = 'UART0';

  public baudRate: number = 9600;
  public txBuffer: string = '';
  public rxBuffer: string = '';
  
  public rxFifo: number[] = [];
  public txFifo: number[] = [];

  // Registers
  public udr: number = 0; // Data register
  public ucsrA = {
    rxne: false, // RX Complete / Not Empty
    txe: true,   // TX Buffer Empty
    fe: false,   // Frame Error
  };

  public reset(): void {
    this.txBuffer = '';
    this.rxBuffer = '';
    this.rxFifo = [];
    this.txFifo = [];
    this.ucsrA.rxne = false;
    this.ucsrA.txe = true;
  }

  public update(_ticks: number, _cpuClockHz: number): void {
    if (this.txFifo.length > 0) {
      const charCode = this.txFifo.shift()!;
      this.txBuffer += String.fromCharCode(charCode);
      this.ucsrA.txe = true;
    }
  }

  public writeTx(byte: number): void {
    this.txFifo.push(byte);
    this.ucsrA.txe = false;
  }

  public receiveRx(byte: number): boolean {
    if (this.rxFifo.length < 16) {
      this.rxFifo.push(byte);
      this.ucsrA.rxne = true;
      return true;
    }
    return false; // Overflow
  }

  public readRx(): number {
    if (this.rxFifo.length > 0) {
      const byte = this.rxFifo.shift()!;
      if (this.rxFifo.length === 0) {
        this.ucsrA.rxne = false;
      }
      return byte;
    }
    return 0;
  }
}

export class McuSpi implements McuPeripheral {
  public readonly id = 'spi0';
  public readonly name = 'SPI0';

  public baudRate: number = 1000000; // 1 MHz
  public txBuffer: number[] = [];
  public rxBuffer: number[] = [];
  public clockPhase: number = 0;
  public clockPolarity: number = 0;
  public isMaster: boolean = true;

  public reset(): void {
    this.txBuffer = [];
    this.rxBuffer = [];
  }

  public update(_ticks: number, _cpuClockHz: number): void {
  }

  public transfer(data: number): number {
    this.txBuffer.push(data);
    const response = (data + 1) & 0xFF;
    this.rxBuffer.push(response);
    return response;
  }
}

export class McuI2c implements McuPeripheral {
  public readonly id = 'i2c0';
  public readonly name = 'I2C0';

  public speedHz: number = 100000;
  public slaveAddress: number = 0x00;
  public isBusBusy: boolean = false;
  public buffer: number[] = [];
  public currentAddress: number = 0;

  public reset(): void {
    this.isBusBusy = false;
    this.buffer = [];
  }

  public update(_ticks: number, _cpuClockHz: number): void {
  }

  public startTransmission(address: number): void {
    this.currentAddress = address;
    this.isBusBusy = true;
    this.buffer = [];
  }

  public write(data: number): void {
    this.buffer.push(data);
  }

  public stopTransmission(): void {
    this.isBusBusy = false;
  }
}

export class McuPwm implements McuPeripheral {
  public readonly id = 'pwm0';
  public readonly name = 'PWM0';

  public frequency: number = 1000;
  public dutyCycle: number = 50;
  public active: boolean = false;

  public reset(): void {
    this.frequency = 1000;
    this.dutyCycle = 50;
    this.active = false;
  }

  public update(_ticks: number, _cpuClockHz: number): void {
  }

  public getSignalStateAtTick(currentTick: number): SignalState {
    if (!this.active) return SignalState.LOW;
    const periodInTicks = 1000000 / this.frequency;
    const phase = currentTick % periodInTicks;
    const threshold = (this.dutyCycle / 100) * periodInTicks;
    return phase < threshold ? SignalState.HIGH : SignalState.LOW;
  }
}

export class McuAdc implements McuPeripheral {
  public readonly id = 'adc0';
  public readonly name = 'ADC0';

  public resolutionBits: number = 10;
  public channel: number = 0;
  public converting: boolean = false;
  private conversionValue: number = 0;

  public reset(): void {
    this.converting = false;
    this.conversionValue = 0;
  }

  public update(_ticks: number, _cpuClockHz: number): void {
    if (this.converting) {
      this.converting = false;
    }
  }

  public startConversion(analogVoltage: number, referenceVoltage: number = 5.0): number {
    this.converting = true;
    const maxVal = Math.pow(2, this.resolutionBits) - 1;
    const clampedVoltage = Math.max(0, Math.min(referenceVoltage, analogVoltage));
    this.conversionValue = Math.round((clampedVoltage / referenceVoltage) * maxVal);
    return this.conversionValue;
  }

  public readResult(): number {
    return this.conversionValue;
  }
}

export class McuDac implements McuPeripheral {
  public readonly id = 'dac0';
  public readonly name = 'DAC0';

  public resolutionBits: number = 8;
  public digitalValue: number = 0;
  public referenceVoltage: number = 5.0;

  public reset(): void {
    this.digitalValue = 0;
  }

  public update(_ticks: number, _cpuClockHz: number): void {
  }

  public getAnalogOutput(): number {
    const maxVal = Math.pow(2, this.resolutionBits) - 1;
    const normalized = Math.max(0, Math.min(maxVal, this.digitalValue));
    return (normalized / maxVal) * this.referenceVoltage;
  }
}

export class McuTimer implements McuPeripheral {
  public readonly id: string;
  public readonly name: string;

  public counter: number = 0;
  public prescaler: number = 1;
  public autoReloadRegister: number = 65535;
  public captureCompareRegister: number = 0;
  public captureTriggered: boolean = false;
  public interruptOnOverflow: boolean = false;
  public interruptOnMatch: boolean = false;
  
  public overflowFlag: boolean = false;
  public matchFlag: boolean = false;

  private tickAccumulator: number = 0;

  constructor(id: string, name: string) {
    this.id = id;
    this.name = name;
  }

  public reset(): void {
    this.counter = 0;
    this.tickAccumulator = 0;
    this.overflowFlag = false;
    this.matchFlag = false;
  }

  public update(ticks: number, _cpuClockHz: number): void {
    this.tickAccumulator += ticks;
    if (this.tickAccumulator >= this.prescaler) {
      const counts = Math.floor(this.tickAccumulator / this.prescaler);
      this.tickAccumulator %= this.prescaler;

      for (let i = 0; i < counts; i++) {
        this.counter++;
        if (this.counter === this.captureCompareRegister) {
          this.matchFlag = true;
        }
        if (this.counter >= this.autoReloadRegister) {
          this.counter = 0;
          this.overflowFlag = true;
        }
      }
    }
  }

  public clearFlags(): void {
    this.overflowFlag = false;
    this.matchFlag = false;
  }
}

export class McuRtc implements McuPeripheral {
  public readonly id = 'rtc0';
  public readonly name = 'RTC0';

  public seconds: number = 0;
  public minutes: number = 0;
  public hours: number = 12;
  public day: number = 1;
  public month: number = 1;
  public year: number = 2026;

  private tickAccumulator: number = 0;

  public reset(): void {
    this.seconds = 0;
    this.minutes = 0;
    this.hours = 12;
    this.tickAccumulator = 0;
  }

  public update(ticks: number, cpuClockHz: number): void {
    const secondsElapsed = ticks / cpuClockHz;
    this.tickAccumulator += secondsElapsed;

    if (this.tickAccumulator >= 1.0) {
      const secs = Math.floor(this.tickAccumulator);
      this.tickAccumulator -= secs;

      this.seconds += secs;
      if (this.seconds >= 60) {
        this.minutes += Math.floor(this.seconds / 60);
        this.seconds %= 60;
      }
      if (this.minutes >= 60) {
        this.hours += Math.floor(this.minutes / 60);
        this.minutes %= 60;
      }
      if (this.hours >= 24) {
        this.day += Math.floor(this.hours / 24);
        this.hours %= 24;
      }
    }
  }
}

export class McuWatchdog implements McuPeripheral {
  public readonly id = 'wdt0';
  public readonly name = 'WDT0';

  public timeoutMs: number = 1000;
  public enabled: boolean = false;
  private currentMs: number = 0;
  public triggered: boolean = false;

  public reset(): void {
    this.currentMs = 0;
    this.triggered = false;
  }

  public kick(): void {
    this.currentMs = 0;
    this.triggered = false;
  }

  public update(ticks: number, cpuClockHz: number): void {
    if (!this.enabled) return;

    const secondsElapsed = ticks / cpuClockHz;
    this.currentMs += secondsElapsed * 1000;

    if (this.currentMs >= this.timeoutMs) {
      this.triggered = true;
    }
  }
}
