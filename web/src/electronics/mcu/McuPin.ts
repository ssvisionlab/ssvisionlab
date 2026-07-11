import { SignalState } from '../simulation/SignalState';

export enum McuPinMode {
  INPUT = 'INPUT',
  OUTPUT = 'OUTPUT',
  TRISTATE = 'TRISTATE'
}

export enum McuPullMode {
  NONE = 'NONE',
  PULLUP = 'PULLUP',
  PULLDOWN = 'PULLDOWN'
}

export interface McuPinConfig {
  id: string;
  name: string;
  mode?: McuPinMode;
  pull?: McuPullMode;
  isAnalog?: boolean;
}

export class McuPinModel {
  public readonly id: string;
  public readonly name: string;
  public mode: McuPinMode;
  public pull: McuPullMode;
  public isAnalog: boolean;

  private _inputValue: SignalState = SignalState.UNKNOWN;
  private _outputValue: SignalState = SignalState.HIGH_IMPEDANCE;
  private _analogValue: number = 0.0;

  constructor(config: McuPinConfig) {
    this.id = config.id;
    this.name = config.name;
    this.mode = config.mode || McuPinMode.INPUT;
    this.pull = config.pull || McuPullMode.NONE;
    this.isAnalog = config.isAnalog || false;
  }

  public get inputValue(): SignalState {
    if (this.mode === McuPinMode.INPUT) {
      if (this._inputValue === SignalState.UNKNOWN || this._inputValue === SignalState.HIGH_IMPEDANCE) {
        if (this.pull === McuPullMode.PULLUP) return SignalState.HIGH;
        if (this.pull === McuPullMode.PULLDOWN) return SignalState.LOW;
      }
      return this._inputValue;
    }
    return this._outputValue;
  }

  public set inputValue(state: SignalState) {
    this._inputValue = state;
  }

  public get outputValue(): SignalState {
    if (this.mode === McuPinMode.INPUT) {
      return SignalState.HIGH_IMPEDANCE;
    }
    if (this.mode === McuPinMode.TRISTATE) {
      return SignalState.HIGH_IMPEDANCE;
    }
    return this._outputValue;
  }

  public set outputValue(state: SignalState) {
    this._outputValue = state;
  }

  public get analogValue(): number {
    if (this.isAnalog) {
      return this._analogValue;
    }
    return this.inputValue === SignalState.HIGH ? 5.0 : 0.0;
  }

  public set analogValue(val: number) {
    this._analogValue = val;
  }
}

export class GpioManager {
  private pins: Map<string, McuPinModel> = new Map();

  public registerPin(pin: McuPinModel): void {
    this.pins.set(pin.id, pin);
  }

  public getPin(pinId: string): McuPinModel | undefined {
    return this.pins.get(pinId);
  }

  public getAllPins(): McuPinModel[] {
    return Array.from(this.pins.values());
  }

  public configurePin(pinId: string, mode: McuPinMode, pull: McuPullMode = McuPullMode.NONE): void {
    const pin = this.pins.get(pinId);
    if (pin) {
      pin.mode = mode;
      pin.pull = pull;
    }
  }

  public readPin(pinId: string): SignalState {
    const pin = this.pins.get(pinId);
    return pin ? pin.inputValue : SignalState.UNKNOWN;
  }

  public writePin(pinId: string, state: SignalState): void {
    const pin = this.pins.get(pinId);
    if (pin) {
      pin.outputValue = state;
    }
  }
}
