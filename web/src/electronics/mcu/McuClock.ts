export enum ClockSource {
  INTERNAL_RC = 'INTERNAL_RC',
  EXTERNAL_XTAL = 'EXTERNAL_XTAL',
  PLL = 'PLL'
}

export class McuClockTree {
  private _source: ClockSource = ClockSource.INTERNAL_RC;
  private _internalRcHz: number = 16000000; // 16 MHz default
  private _externalXtalHz: number = 12000000; // 12 MHz default
  
  // PLL configurations
  private _pllEnabled: boolean = false;
  private _pllMultiplier: number = 8;
  private _pllDivider: number = 2;

  // Clock prescalers / dividers
  private _dividers: Map<string, number> = new Map([
    ['sys', 1],
    ['cpu', 1],
    ['peripheral', 2],
    ['timer', 1],
    ['adc', 8]
  ]);

  public get source(): ClockSource {
    return this._source;
  }

  public set source(src: ClockSource) {
    this._source = src;
  }

  public get internalRcHz(): number {
    return this._internalRcHz;
  }

  public set internalRcHz(hz: number) {
    this._internalRcHz = hz;
  }

  public get externalXtalHz(): number {
    return this._externalXtalHz;
  }

  public set externalXtalHz(hz: number) {
    this._externalXtalHz = hz;
  }

  public get pllEnabled(): boolean {
    return this._pllEnabled;
  }

  public set pllEnabled(enabled: boolean) {
    this._pllEnabled = enabled;
  }

  public get pllMultiplier(): number {
    return this._pllMultiplier;
  }

  public set pllMultiplier(m: number) {
    this._pllMultiplier = m;
  }

  public get pllDivider(): number {
    return this._pllDivider;
  }

  public set pllDivider(d: number) {
    this._pllDivider = d;
  }

  public get sysclkHz(): number {
    let baseHz = 0;
    if (this._source === ClockSource.EXTERNAL_XTAL) {
      baseHz = this._externalXtalHz;
    } else {
      baseHz = this._internalRcHz;
    }

    if (this._pllEnabled) {
      return (baseHz * this._pllMultiplier) / this._pllDivider;
    }
    return baseHz;
  }

  public getDivider(domain: string): number {
    return this._dividers.get(domain) || 1;
  }

  public setDivider(domain: string, value: number): void {
    if (value <= 0) return;
    this._dividers.set(domain, value);
  }

  public getClockHz(domain: string): number {
    const divider = this.getDivider(domain);
    return this.sysclkHz / divider;
  }
}
