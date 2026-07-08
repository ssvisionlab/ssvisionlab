import { Pin } from '../../electronics/component/Pin';

/**
 * SelectionManager holds active selections for pins, components, and other editor elements.
 * Adheres to Task 3: PIN SELECTION.
 */
export class SelectionManager {
  private static instance: SelectionManager | null = null;
  private selectedPin: Pin | null = null;
  private selectedPins: Pin[] = [];

  private constructor() {}

  public static getInstance(): SelectionManager {
    if (!SelectionManager.instance) {
      SelectionManager.instance = new SelectionManager();
    }
    return SelectionManager.instance;
  }

  public selectPin(pin: Pin): void {
    this.selectedPin = pin;
    if (!this.selectedPins.includes(pin)) {
      this.selectedPins.push(pin);
    }
  }

  public deselectPin(pin: Pin): void {
    if (this.selectedPin === pin) {
      this.selectedPin = null;
    }
    this.selectedPins = this.selectedPins.filter(p => p !== pin);
  }

  public getSelectedPin(): Pin | null {
    return this.selectedPin;
  }

  public getSelectedPins(): Pin[] {
    return this.selectedPins;
  }

  public clearPinSelection(): void {
    this.selectedPin = null;
    this.selectedPins = [];
  }
}
