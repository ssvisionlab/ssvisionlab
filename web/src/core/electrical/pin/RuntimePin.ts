import { SignalState } from '../../../types';

export class RuntimePin {
  public readonly pinKey: string;
  private _netId: string | null = null;
  private _voltage: number = 0;
  private _state: SignalState = 'High-Z';

  constructor(
    public readonly componentId: string,
    public readonly pinName: string,
    public readonly pinType: 'input' | 'output' | 'io' | 'power' | 'clock' | 'reset'
  ) {
    this.pinKey = `${componentId}_${pinName.toUpperCase()}`;
  }

  public get netId(): string | null {
    return this._netId;
  }

  public setNetId(id: string | null): void {
    this._netId = id;
  }

  public get voltage(): number {
    return this._voltage;
  }

  public setVoltage(v: number): void {
    this._voltage = v;
  }

  public get state(): SignalState {
    return this._state;
  }

  public setState(s: SignalState): void {
    this._state = s;
  }

  public serialize() {
    return {
      pinKey: this.pinKey,
      componentId: this.componentId,
      pinName: this.pinName,
      pinType: this.pinType,
      netId: this._netId,
      voltage: this._voltage,
      state: this._state
    };
  }
}
