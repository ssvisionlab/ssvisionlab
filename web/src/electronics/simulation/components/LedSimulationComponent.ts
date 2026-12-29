import { Component } from '../../component/Component';
import { SimulationComponent } from '../SimulationComponent';
import { SimulationContext } from '../SimulationContext';
import { SignalState } from '../SignalState';

export class LedSimulationComponent implements SimulationComponent {
  public readonly id: string;
  private component: Component;

  constructor(component: Component) {
    this.id = component.id;
    this.component = component;
  }

  public initialize(_context: SimulationContext): void {
    // Initialization logic
  }

  public evaluate(context: SimulationContext): void {
    const anodePin = this.component.pins.find(p => {
      const pinId = p.definition?.id || '';
      const pinName = p.name || '';
      const lowerName = pinName.toLowerCase();
      return (
        pinId.endsWith('_anode') ||
        pinId.endsWith('_1') ||
        pinId.endsWith('_a') ||
        lowerName === 'anode' ||
        lowerName === 'a' ||
        lowerName === '1'
      );
    });
    const cathodePin = this.component.pins.find(p => {
      const pinId = p.definition?.id || '';
      const pinName = p.name || '';
      const lowerName = pinName.toLowerCase();
      return (
        pinId.endsWith('_cathode') ||
        pinId.endsWith('_2') ||
        pinId.endsWith('_k') ||
        lowerName === 'cathode' ||
        lowerName === 'k' ||
        lowerName === '2'
      );
    });

    if (!anodePin || !cathodePin) {
      this.component.properties.on = false;
      return;
    }

    const kernelState = typeof window !== 'undefined' ? (window as any).__SSVisionLab_SimulationKernel?.getState() : 'STOPPED';
    const isRunning = kernelState === 'RUNNING' || kernelState === 'STEPPING';

    if (!isRunning) {
      this.component.properties.on = false;
      return;
    }

    const anodeNet = context.netManager.getPinNet(`${this.id}_${anodePin.name.toUpperCase()}`);
    const cathodeNet = context.netManager.getPinNet(`${this.id}_${cathodePin.name.toUpperCase()}`);

    if (!anodeNet || !cathodeNet) {
      this.component.properties.on = false;
      return;
    }

    const hasBatteryDriver = context.workspace.componentManager.getAllComponents().some(comp =>
      comp.definitionId === 'battery' || comp.definitionId === 'power_source' || comp.definitionId === 'signal_gen'
    );

    if (!hasBatteryDriver) {
      this.component.properties.on = false;
      return;
    }

    const anodeState = context.netStateManager.getState(anodeNet.id);
    const cathodeState = context.netStateManager.getState(cathodeNet.id);

    if (anodeState === SignalState.UNKNOWN || cathodeState === SignalState.UNKNOWN) {
      this.component.properties.on = false;
      return;
    }

    // Evaluate ground connection on cathode Net for robust return path detection
    let isCathodeConnectedToGround = false;
    for (const pinKey of cathodeNet.connectedPins) {
      const compId = pinKey.split('_')[0];
      const otherComp = context.workspace.componentManager.getComponent(compId);
      if (otherComp && otherComp.definitionId === 'ground') {
        isCathodeConnectedToGround = true;
        break;
      }
    }

    // Also check if cathode is connected directly to the battery's negative terminal
    let isCathodeConnectedToBatteryNeg = false;
    for (const pinKey of cathodeNet.connectedPins) {
      const compId = pinKey.split('_')[0];
      const otherComp = context.workspace.componentManager.getComponent(compId);
      if (otherComp && otherComp.definitionId === 'battery') {
        const pinName = pinKey.split('_')[1];
        if (pinName === 'NEG' || pinName === '-' || pinName === '2') {
          isCathodeConnectedToBatteryNeg = true;
          break;
        }
      }
    }

    const isAnodeHigh = anodeState === SignalState.HIGH;
    const isCathodeLow = cathodeState === SignalState.LOW || isCathodeConnectedToGround || isCathodeConnectedToBatteryNeg;

    const shouldIlluminate = isAnodeHigh && isCathodeLow;

    if (this.component.properties?.broken) {
      this.component.properties.on = false;
      this.component.properties.brightness = 0;
      return;
    }

    // Write to component properties so that the Appearance Engine (LedProcessor) picks up the visual illumination
    this.component.properties.on = shouldIlluminate;
    this.component.properties.brightness = shouldIlluminate ? 1 : 0;
  }

  public commit(_context: SimulationContext): void {
    // LEDs do not drive output signals on nets, so commit is empty.
  }

  public reset(): void {
    this.component.properties.on = false;
    this.component.properties.brightness = 0;
    this.component.properties.broken = false;
    this.component.properties.spark = false;
    this.component.properties.faultCode = undefined;
    this.component.properties.faultMessage = undefined;
    this.component.properties._sim = undefined;
  }

  public cleanup(): void {
    this.component.properties.on = false;
    this.component.properties.brightness = 0;
  }
}
