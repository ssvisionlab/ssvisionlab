import { GpioManager } from './McuPin';
import { McuClockTree } from './McuClock';
import { InterruptController, InterruptSource } from './McuInterrupt';
import { McuMemoryMap } from './McuMemory';
import {
  McuUart, McuSpi, McuI2c, McuPwm, McuAdc, McuDac, McuTimer, McuRtc, McuWatchdog, McuPeripheral
} from './McuPeripheral';
import { FirmwareImage, ProgramMemoryLoader } from './McuFirmware';

export abstract class McuSimulationBase {
  public readonly gpio: GpioManager = new GpioManager();
  public readonly clocks: McuClockTree = new McuClockTree();
  public readonly nvic: InterruptController = new InterruptController();
  public readonly memory: McuMemoryMap = new McuMemoryMap();

  // Peripherals
  public readonly uart: McuUart = new McuUart();
  public readonly spi: McuSpi = new McuSpi();
  public readonly i2c: McuI2c = new McuI2c();
  public readonly pwm: McuPwm = new McuPwm();
  public readonly adc: McuAdc = new McuAdc();
  public readonly dac: McuDac = new McuDac();
  public readonly timer0: McuTimer = new McuTimer('timer0', 'Timer 0');
  public readonly rtc: McuRtc = new McuRtc();
  public readonly wdt: McuWatchdog = new McuWatchdog();

  // CPU Core registers
  public pc: number = 0x00000000;
  public sp: number = 0x20001FFF; // End of SRAM (8KB above 0x20000000)
  public r: number[] = Array(16).fill(0);
  public flags = {
    zero: false,
    carry: false,
    negative: false,
    interruptsEnabled: true
  };

  // DMA Controller Abstraction
  public dma = {
    enabled: false,
    sourceAddress: 0,
    destinationAddress: 0,
    transferSize: 0,
    active: false,
    currentOffset: 0
  };

  private peripherals: McuPeripheral[] = [];
  public currentFirmwareName: string = 'None';
  public currentSymbols: Map<string, number> = new Map();

  constructor() {
    this.registerPeripherals();
    this.setupPins();
  }

  private registerPeripherals(): void {
    this.peripherals = [
      this.uart,
      this.spi,
      this.i2c,
      this.pwm,
      this.adc,
      this.dac,
      this.timer0,
      this.rtc,
      this.wdt
    ];
  }

  protected abstract setupPins(): void;

  public loadFirmware(image: FirmwareImage): void {
    ProgramMemoryLoader.flashImage(this.memory, image);
    this.currentFirmwareName = image.name;
    this.currentSymbols = image.symbols;
    this.reset();
  }

  public reset(): void {
    this.pc = this.memory.getAllRegions().find(r => r.name === 'FLASH')?.startAddress || 0;
    this.sp = 0x20000000 + 8192 - 1;
    this.r.fill(0);
    this.flags.zero = false;
    this.flags.carry = false;
    this.flags.negative = false;
    this.flags.interruptsEnabled = true;

    for (const p of this.peripherals) {
      p.reset();
    }
    this.memory.reset();
    this.nvic.clearInterrupt(InterruptSource.RESET);
    this.dma.active = false;
  }

  public triggerDmaTransfer(src: number, dest: number, size: number): void {
    this.dma.sourceAddress = src;
    this.dma.destinationAddress = dest;
    this.dma.transferSize = size;
    this.dma.enabled = true;
    this.dma.active = true;
    this.dma.currentOffset = 0;
  }

  public step(ticks: number): void {
    const sysHz = this.clocks.sysclkHz;

    // 1. Tick clock tree and peripherals
    for (const p of this.peripherals) {
      p.update(ticks, sysHz);
    }

    // 2. Peripheral interrupts mappings
    this.scheduleInterrupts();

    // 3. Process DMA transfers
    this.scheduleDma(ticks);

    // 4. Simulate instruction fetch & execution pipelines
    this.executeCpuInstructions(ticks);

    // 5. Dispatch pending interrupts
    this.dispatchInterrupts();
  }

  private scheduleInterrupts(): void {
    if (this.timer0.overflowFlag) {
      if (this.timer0.interruptOnOverflow) {
        this.nvic.triggerInterrupt(InterruptSource.TIMER0);
      }
      this.timer0.overflowFlag = false;
    }

    if (this.uart.ucsrA.rxne) {
      this.nvic.triggerInterrupt(InterruptSource.UART_RX);
    }

    if (this.wdt.triggered) {
      this.nvic.triggerInterrupt(InterruptSource.WDT);
      this.reset();
    }
  }

  private scheduleDma(ticks: number): void {
    if (!this.dma.active) return;

    const bytesToTransfer = Math.min(
      ticks,
      this.dma.transferSize - this.dma.currentOffset
    );

    for (let i = 0; i < bytesToTransfer; i++) {
      const byte = this.memory.readByte(this.dma.sourceAddress + this.dma.currentOffset);
      this.memory.writeByte(this.dma.destinationAddress + this.dma.currentOffset, byte);
      this.dma.currentOffset++;
    }

    if (this.dma.currentOffset >= this.dma.transferSize) {
      this.dma.active = false;
      this.nvic.triggerInterrupt(InterruptSource.PCINT);
    }
  }

  private executeCpuInstructions(ticks: number): void {
    for (let i = 0; i < ticks; i++) {
      const instruction = this.memory.readByte(this.pc);
      
      if (instruction === 0x01) { // NOP
        this.pc++;
      } else if (instruction === 0x02) { // JUMP <address16>
        const addr = this.memory.readWord16(this.pc + 1);
        this.pc = addr;
      } else if (instruction === 0x03) { // CALL <address16>
        const addr = this.memory.readWord16(this.pc + 1);
        const retAddr = this.pc + 3;
        this.memory.writeByte(this.sp--, retAddr & 0xFF);
        this.memory.writeByte(this.sp--, (retAddr >> 8) & 0xFF);
        this.pc = addr;
      } else if (instruction === 0x04) { // RET
        const h = this.memory.readByte(++this.sp);
        const l = this.memory.readByte(++this.sp);
        this.pc = (h << 8) | l;
      } else if (instruction === 0x05) { // LDI Reg, Val
        const regIdx = this.memory.readByte(this.pc + 1) % 16;
        const val = this.memory.readByte(this.pc + 2);
        this.r[regIdx] = val;
        this.pc += 3;
      } else {
        this.pc++;
        if (this.pc >= 32768) {
          this.pc = 0x0000;
        }
      }
    }
  }

  private dispatchInterrupts(): void {
    const activeInt = this.nvic.getNextActiveInterrupt();
    if (activeInt && activeInt.enabled && activeInt.pending) {
      this.memory.writeByte(this.sp--, this.pc & 0xFF);
      this.memory.writeByte(this.sp--, (this.pc >> 8) & 0xFF);
      this.pc = activeInt.vectorAddress;
      this.nvic.clearInterrupt(activeInt.source);
      this.flags.interruptsEnabled = false;
      this.nvic.setGlobalInterruptEnable(false);
    }
  }
}
