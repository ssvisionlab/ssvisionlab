/**
 * Base abstract class representing any workspace entity (e.g., Device, Connection, Annotation).
 * All items rendered on or tracked by the workspace inherit from this base class.
 */
export abstract class Entity {
  protected _isSelected: boolean = false;
  protected _visibility: boolean = true;
  protected _locked: boolean = false;
  protected readonly _metadata: Record<string, any> = {};

  constructor(
    public readonly id: string,
    public name: string
  ) {}

  public setName(value: string): void {
    this.name = value;
  }

  public get isSelected(): boolean {
    return this._isSelected;
  }

  public setSelected(value: boolean): void {
    this._isSelected = value;
  }

  public get visibility(): boolean {
    return this._visibility;
  }

  public setVisibility(value: boolean): void {
    this._visibility = value;
  }

  public get isVisible(): boolean {
    return this._visibility;
  }

  public setVisible(value: boolean): void {
    this._visibility = value;
  }

  public get locked(): boolean {
    return this._locked;
  }

  public setLocked(value: boolean): void {
    this._locked = value;
  }

  public get isLocked(): boolean {
    return this._locked;
  }

  public setIsLocked(value: boolean): void {
    this._locked = value;
  }

  public get metadata(): Record<string, any> {
    return this._metadata;
  }

  /**
   * Serializes the entity state. Must be implemented by derived classes.
   */
  public abstract serialize(): any;
}
