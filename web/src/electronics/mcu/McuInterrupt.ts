export enum InterruptSource {
  RESET = 'RESET',
  EXTINT0 = 'EXTINT0',
  EXTINT1 = 'EXTINT1',
  PCINT = 'PCINT', // Pin Change Interrupt
  TIMER0 = 'TIMER0',
  UART_RX = 'UART_RX',
  UART_TX = 'UART_TX',
  ADC = 'ADC',
  WDT = 'WDT' // Watchdog Timer
}

export enum InterruptTriggerType {
  LOW_LEVEL = 'LOW_LEVEL',
  RISING_EDGE = 'RISING_EDGE',
  FALLING_EDGE = 'FALLING_EDGE',
  ANY_EDGE = 'ANY_EDGE'
}

export interface InterruptDescriptor {
  source: InterruptSource;
  vectorAddress: number;
  priority: number; // Smaller number = higher priority
  enabled: boolean;
  pending: boolean;
}

export class InterruptController {
  private interrupts: Map<InterruptSource, InterruptDescriptor> = new Map();
  private extIntTrigger: Map<InterruptSource, InterruptTriggerType> = new Map([
    [InterruptSource.EXTINT0, InterruptTriggerType.RISING_EDGE],
    [InterruptSource.EXTINT1, InterruptTriggerType.RISING_EDGE]
  ]);
  
  private pcintMasks: Set<string> = new Set();
  private globalInterruptEnable: boolean = true;

  constructor() {
    this.initializeVectorTable();
  }

  private initializeVectorTable(): void {
    this.interrupts.set(InterruptSource.RESET, { source: InterruptSource.RESET, vectorAddress: 0x0000, priority: 0, enabled: true, pending: false });
    this.interrupts.set(InterruptSource.EXTINT0, { source: InterruptSource.EXTINT0, vectorAddress: 0x0002, priority: 1, enabled: false, pending: false });
    this.interrupts.set(InterruptSource.EXTINT1, { source: InterruptSource.EXTINT1, vectorAddress: 0x0004, priority: 2, enabled: false, pending: false });
    this.interrupts.set(InterruptSource.PCINT, { source: InterruptSource.PCINT, vectorAddress: 0x0006, priority: 3, enabled: false, pending: false });
    this.interrupts.set(InterruptSource.TIMER0, { source: InterruptSource.TIMER0, vectorAddress: 0x0008, priority: 4, enabled: false, pending: false });
    this.interrupts.set(InterruptSource.UART_RX, { source: InterruptSource.UART_RX, vectorAddress: 0x000A, priority: 5, enabled: false, pending: false });
    this.interrupts.set(InterruptSource.UART_TX, { source: InterruptSource.UART_TX, vectorAddress: 0x000C, priority: 6, enabled: false, pending: false });
    this.interrupts.set(InterruptSource.ADC, { source: InterruptSource.ADC, vectorAddress: 0x000E, priority: 7, enabled: false, pending: false });
    this.interrupts.set(InterruptSource.WDT, { source: InterruptSource.WDT, vectorAddress: 0x0010, priority: 8, enabled: false, pending: false });
  }

  public getGlobalInterruptEnable(): boolean {
    return this.globalInterruptEnable;
  }

  public setGlobalInterruptEnable(enabled: boolean): void {
    this.globalInterruptEnable = enabled;
  }

  public enableInterrupt(source: InterruptSource, enabled: boolean): void {
    const desc = this.interrupts.get(source);
    if (desc) {
      desc.enabled = enabled;
    }
  }

  public setPriority(source: InterruptSource, priority: number): void {
    const desc = this.interrupts.get(source);
    if (desc) {
      desc.priority = priority;
    }
  }

  public triggerInterrupt(source: InterruptSource): void {
    const desc = this.interrupts.get(source);
    if (desc) {
      desc.pending = true;
    }
  }

  public clearInterrupt(source: InterruptSource): void {
    const desc = this.interrupts.get(source);
    if (desc) {
      desc.pending = false;
    }
  }

  public getInterrupt(source: InterruptSource): InterruptDescriptor | undefined {
    return this.interrupts.get(source);
  }

  public getTriggerType(source: InterruptSource): InterruptTriggerType {
    return this.extIntTrigger.get(source) || InterruptTriggerType.RISING_EDGE;
  }

  public setTriggerType(source: InterruptSource, type: InterruptTriggerType): void {
    this.extIntTrigger.set(source, type);
  }

  public enablePcintForPin(pinId: string, enabled: boolean): void {
    if (enabled) {
      this.pcintMasks.add(pinId);
    } else {
      this.pcintMasks.delete(pinId);
    }
  }

  public isPcintEnabledForPin(pinId: string): boolean {
    return this.pcintMasks.has(pinId);
  }

  public getNextActiveInterrupt(): InterruptDescriptor | null {
    const resetDesc = this.interrupts.get(InterruptSource.RESET);
    if (resetDesc && resetDesc.pending) {
      return resetDesc;
    }

    if (!this.globalInterruptEnable) {
      return null;
    }

    let highest: InterruptDescriptor | null = null;
    for (const desc of this.interrupts.values()) {
      if (desc.pending && desc.enabled) {
        if (!highest || desc.priority < highest.priority) {
          highest = desc;
        }
      }
    }
    return highest;
  }

  public getAllInterrupts(): InterruptDescriptor[] {
    return Array.from(this.interrupts.values()).sort((a, b) => a.priority - b.priority);
  }
}
