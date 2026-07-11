import { BaseArithmeticSimulationComponent } from '../simulation/components/BaseArithmeticSimulationComponent';
import { SimulationContext } from '../simulation/SimulationContext';
import { SignalState } from '../simulation/SignalState';
import { Component } from '../component/Component';
import { McuSimulationBase } from './McuBase';
import { McuPinModel, McuPinMode } from './McuPin';
import { FirmwareImage } from './McuFirmware';
import { InterruptSource } from './McuInterrupt';

export class GenericMcuSimulation extends McuSimulationBase {
  protected setupPins(): void {
    // 14 I/O Pins mapped as a typical embedded microchip layout:
    this.gpio.registerPin(new McuPinModel({ id: 'PA0', name: 'PA0', isAnalog: true }));
    this.gpio.registerPin(new McuPinModel({ id: 'PA1', name: 'PA1', isAnalog: true }));
    this.gpio.registerPin(new McuPinModel({ id: 'PA2', name: 'PA2', isAnalog: true }));
    this.gpio.registerPin(new McuPinModel({ id: 'PA3', name: 'PA3' }));

    this.gpio.registerPin(new McuPinModel({ id: 'PB0', name: 'PB0' }));
    this.gpio.registerPin(new McuPinModel({ id: 'PB1', name: 'PB1' }));
    this.gpio.registerPin(new McuPinModel({ id: 'PB2', name: 'PB2' }));
    this.gpio.registerPin(new McuPinModel({ id: 'PB3', name: 'PB3' }));

    this.gpio.registerPin(new McuPinModel({ id: 'PC0', name: 'PC0' }));
    this.gpio.registerPin(new McuPinModel({ id: 'PC1', name: 'PC1' }));
    this.gpio.registerPin(new McuPinModel({ id: 'PC2', name: 'PC2' }));
    this.gpio.registerPin(new McuPinModel({ id: 'PC3', name: 'PC3' }));
  }

  public loadDefaultFirmware(): void {
    const fw = new FirmwareImage('Demo OS');
    fw.symbols.set('setup', 0x00000000);
    fw.symbols.set('main_loop', 0x00000120);
    fw.symbols.set('adc_isr', 0x00000240);
    fw.symbols.set('timer_isr', 0x00000300);

    const code = new Uint8Array(2048);
    // NOP sequence to simulate CPU instruction execution pipelines
    code.fill(0x01); 
    // JUMP to 0x0005
    code[0] = 0x02; code[1] = 0x05; code[2] = 0x00; 

    fw.sections.push({
      address: 0x00000000,
      data: code
    });

    this.loadFirmware(fw);
  }
}

export class McuComponent extends BaseArithmeticSimulationComponent {
  public mcu: GenericMcuSimulation;
  private ticker: number = 0;
  private demoCharIndex: number = 0;
  private demoMessage: string = 'SSVisionLab MCU Framework Online!\nPC0 Heartbeat toggling...\nADC0 input reading: ';

  constructor(component: Component) {
    super(component);
    this.mcu = new GenericMcuSimulation();
    this.mcu.reset();
    this.mcu.loadDefaultFirmware();
  }

  public reset(): void {
    super.reset();
    this.mcu.reset();
    this.mcu.loadDefaultFirmware();
    this.ticker = 0;
    this.demoCharIndex = 0;
  }

  public evaluate(context: SimulationContext): void {
    this.ticker++;

    // 1. Synchronize physical circuit state to MCU internal pins
    for (const pin of this.component.pins) {
      const netKey = `${this.id}_${pin.name.toUpperCase()}`;
      const pinNet = context.netManager.getPinNet(netKey);
      const netState = pinNet ? context.netStateManager.getState(pinNet.id) : SignalState.UNKNOWN;

      const mcuPin = this.mcu.gpio.getPin(pin.name);
      if (mcuPin) {
        mcuPin.inputValue = netState;
      }
    }

    // 2. Perform peripheral activity simulations
    this.runDemoPeripheralBehavior();

    // 3. Step virtual register machine
    this.mcu.step(1);

    // 4. Map virtual pins to the simulator's output queues
    for (const pin of this.component.pins) {
      const mcuPin = this.mcu.gpio.getPin(pin.name);
      if (mcuPin) {
        if (mcuPin.mode === McuPinMode.OUTPUT) {
          this.pendingOutputsMap[pin.name] = mcuPin.outputValue;
        } else {
          this.pendingOutputsMap[pin.name] = SignalState.HIGH_IMPEDANCE;
        }
      }
    }

    // Keep properties in sync with registry values
    this.component.properties.currentFirmware = this.mcu.currentFirmwareName;
    this.component.properties.programCounter = `0x${this.mcu.pc.toString(16).toUpperCase().padStart(4, '0')}`;
    this.component.properties.stackPointer = `0x${this.mcu.sp.toString(16).toUpperCase().padStart(4, '0')}`;
  }

  private runDemoPeripheralBehavior(): void {
    this.mcu.timer0.interruptOnOverflow = true;
    this.mcu.nvic.enableInterrupt(InterruptSource.TIMER0, true);
    this.mcu.wdt.enabled = true;

    // DAC output (dynamic sine representation)
    const dacVal = Math.round((Math.sin(this.ticker * 0.1) + 1.0) * 127);
    this.mcu.dac.digitalValue = dacVal;
    const mcuDacPin = this.mcu.gpio.getPin('PA2');
    if (mcuDacPin) {
      mcuDacPin.mode = McuPinMode.OUTPUT;
      mcuDacPin.outputValue = dacVal > 127 ? SignalState.HIGH : SignalState.LOW;
    }

    // PWM output
    const pwmState = this.mcu.pwm.getSignalStateAtTick(this.ticker);
    const mcuPwmPin = this.mcu.gpio.getPin('PA3');
    if (mcuPwmPin) {
      this.mcu.pwm.active = true;
      this.mcu.pwm.dutyCycle = 45;
      mcuPwmPin.mode = McuPinMode.OUTPUT;
      mcuPwmPin.outputValue = pwmState;
    }

    // Blinking Led on PC0
    const mcuPc0 = this.mcu.gpio.getPin('PC0');
    if (mcuPc0) {
      mcuPc0.mode = McuPinMode.OUTPUT;
      if (this.ticker % 20 < 10) {
        mcuPc0.outputValue = SignalState.HIGH;
      } else {
        mcuPc0.outputValue = SignalState.LOW;
      }
    }

    // SPI simulation
    if (this.ticker % 30 === 0) {
      this.mcu.spi.transfer(0x55);
    }

    // I2C activity simulation
    if (this.ticker % 45 === 0) {
      this.mcu.i2c.startTransmission(0x27);
      this.mcu.i2c.write(0xA0);
      this.mcu.i2c.stopTransmission();
    }

    // Periodic UART character transmission
    if (this.ticker % 50 === 0) {
      const char = this.demoMessage[this.demoCharIndex];
      this.mcu.uart.writeTx(char.charCodeAt(0));
      this.demoCharIndex = (this.demoCharIndex + 1) % this.demoMessage.length;

      if (this.demoCharIndex === 0) {
        const mcuAdcPin = this.mcu.gpio.getPin('PA0');
        const analogIn = mcuAdcPin ? (mcuAdcPin.inputValue === SignalState.HIGH ? 5.0 : 0.0) : 1.8;
        const adcVal = this.mcu.adc.startConversion(analogIn);
        this.demoMessage = `SSVisionLab MCU Framework Online!\nPC0 Heartbeat toggling...\nADC0 input reading: ${adcVal}\n`;
      }
    }
  }

  public commit(context: SimulationContext): void {
    this.currentTick = context.tickCounter;

    for (const pin of this.component.pins) {
      const mcuPin = this.mcu.gpio.getPin(pin.name);
      if (mcuPin && mcuPin.mode === McuPinMode.OUTPUT) {
        const state = this.pendingOutputsMap[pin.name];
        if (state !== undefined && state !== SignalState.HIGH_IMPEDANCE) {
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
}
