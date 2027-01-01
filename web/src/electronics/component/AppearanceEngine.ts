import { ComponentInstance } from './ComponentInstance';
import { ResistorProcessor } from './processors/ResistorProcessor';
import { LedProcessor } from './processors/LedProcessor';
import { SwitchProcessor } from './processors/SwitchProcessor';
import { BatteryProcessor } from './processors/BatteryProcessor';
import { CapacitorProcessor } from './processors/CapacitorProcessor';
import { DiodeProcessor } from './processors/DiodeProcessor';
import { ZenerDiodeProcessor } from './processors/ZenerDiodeProcessor';
import { GroundProcessor } from './processors/GroundProcessor';
import { FuseProcessor } from './processors/FuseProcessor';
import { PotentiometerProcessor } from './processors/PotentiometerProcessor';
import { PortProcessor } from './processors/PortProcessor';

/**
 * Interface representing the Strategy Pattern for component dynamic appearances.
 * Separates Layer 1 (Geometry) from Layer 2 (Appearance) manipulations.
 */
export interface AppearanceProcessor {
  /**
   * Processes and mutates the component's SVG representation dynamically.
   * 
   * @param svg The parsed root SVG DOM element.
   * @param component The ComponentInstance state source.
   */
  process(svg: SVGElement, component: ComponentInstance): void;
}

/**
 * Singleton/Central registry managing dynamic appearance strategies for all component definitions.
 */
export class ComponentAppearanceEngine {
  private static instance: ComponentAppearanceEngine | null = null;
  private readonly processors = new Map<string, AppearanceProcessor>();

  private constructor() {
    // Automatically register standard default processors
    this.registerProcessor('resistor', new ResistorProcessor());
    this.registerProcessor('led', new LedProcessor());
    const switchProcessor = new SwitchProcessor();
    this.registerProcessor('switch', switchProcessor);
    this.registerProcessor('switch_spst', switchProcessor);
    this.registerProcessor('spst_switch', switchProcessor);
    this.registerProcessor('push_button', switchProcessor);
    this.registerProcessor('logic_toggle', switchProcessor);
    this.registerProcessor('spdt_switch', switchProcessor);
    this.registerProcessor('battery', new BatteryProcessor());
    this.registerProcessor('capacitor', new CapacitorProcessor());
    this.registerProcessor('diode', new DiodeProcessor());
    this.registerProcessor('zener_diode', new ZenerDiodeProcessor());
    this.registerProcessor('ground', new GroundProcessor());
    this.registerProcessor('fuse', new FuseProcessor());
    this.registerProcessor('potentiometer', new PotentiometerProcessor());
    this.registerProcessor('port', new PortProcessor());
  }

  /**
   * Returns the global ComponentAppearanceEngine instance.
   */
  public static getInstance(): ComponentAppearanceEngine {
    if (!this.instance) {
      this.instance = new ComponentAppearanceEngine();
    }
    return this.instance;
  }

  /**
   * Registers a visual appearance strategy for a specific component definition.
   * 
   * @param definitionId The ID of the component (e.g., "resistor", "led").
   * @param processor The strategy instance.
   */
  public registerProcessor(definitionId: string, processor: AppearanceProcessor): void {
    this.processors.set(definitionId, processor);
  }

  /**
   * Checks if a processor exists for a component definition.
   */
  public hasProcessor(definitionId: string): boolean {
    return this.processors.has(definitionId) || this.processors.has((definitionId || '').toLowerCase());
  }

  /**
   * Delegates the visual processing of an SVG node to the registered strategy.
   * 
   * @param component The component instance.
   * @param svg The root SVGElement to mutate.
   */
  public process(component: ComponentInstance, svg: SVGElement): void {
    const processor =
      this.processors.get(component.definitionId) ||
      this.processors.get((component.definitionId || '').toLowerCase());
    if (processor) {
      try {
        processor.process(svg, component);
      } catch (error) {
        console.error(`AppearanceEngine failed to execute processor for component "${component.id}" (${component.definitionId}):`, error);
      }
    }
  }
}
