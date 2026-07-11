import { SimulationComponent } from './SimulationComponent';
import { SimulationContext } from './SimulationContext';
import { SimulationComponentFactory } from './SimulationComponentFactory';

export interface ISimulationRegistry {
  register(component: SimulationComponent): void;
  unregister(componentId: string): void;
  clear(): void;
  rebuild(context: SimulationContext): void;
  getAllComponents(): SimulationComponent[];
  getComponent(componentId: string): SimulationComponent | undefined;
}

export class SimulationRegistry implements ISimulationRegistry {
  private activeComponents = new Map<string, SimulationComponent>();

  /**
   * Registers a simulation component.
   */
  public register(component: SimulationComponent): void {
    this.activeComponents.set(component.id, component);
  }

  /**
   * Unregisters a simulation component by ID, running its cleanup.
   */
  public unregister(componentId: string): void {
    const comp = this.activeComponents.get(componentId);
    if (comp) {
      try {
        comp.cleanup();
      } catch (err) {
        console.error(`Error cleaning up simulation component "${componentId}":`, err);
      }
      this.activeComponents.delete(componentId);
    }
  }

  /**
   * Clears and cleans up all active simulation components.
   */
  public clear(): void {
    for (const comp of this.activeComponents.values()) {
      try {
        comp.cleanup();
      } catch (err) {
        console.error(`Error cleaning up simulation component "${comp.id}":`, err);
      }
    }
    this.activeComponents.clear();
  }

  /**
   * Rebuilds simulation components based on placed workspace components.
   * Runs the initialize lifecycle on each newly created simulation component.
   */
  public rebuild(context: SimulationContext): void {
    this.clear();
    const workspaceComponents = context.workspace.componentManager.getAllComponents();
    for (const comp of workspaceComponents) {
      try {
        const simComp = SimulationComponentFactory.create(comp);
        simComp.initialize(context);
        this.register(simComp);
      } catch (err) {
        console.error(`Error instantiating/initializing simulation component for "${comp.id}":`, err);
      }
    }
  }

  /**
   * Gets all active simulation components.
   */
  public getAllComponents(): SimulationComponent[] {
    return Array.from(this.activeComponents.values());
  }

  /**
   * Gets a registered simulation component by its component ID.
   */
  public getComponent(componentId: string): SimulationComponent | undefined {
    return this.activeComponents.get(componentId);
  }
}
