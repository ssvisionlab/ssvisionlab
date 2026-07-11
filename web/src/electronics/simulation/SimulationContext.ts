import { Workspace } from '../../editor/workspace/Workspace';
import { NetManager } from '../electrical/NetManager';
import { ComponentRegistry } from '../component/ComponentRegistry';
import { Component } from '../../electronics/component/Component';
import { Wire } from '../../types';
import { NetStateManager } from './NetStateManager';
import { SimulationRegistry } from './SimulationRegistry';

export class SimulationContext {
  private _workspace: Workspace;
  private _netManager: NetManager | null = null;
  private _componentRegistry: ComponentRegistry | null = null;
  private _propertyManager: any = null;
  private _simulationTime: number = 0; // Simulation time in nanoseconds
  private _tickCounter: number = 0;
  private _eventQueue: any[] = [];
  private _components: Component[] = [];
  private _wires: Wire[] = [];
  private _netStateManager: NetStateManager | null = null;
  private _simulationRegistry: SimulationRegistry | null = null;

  constructor(
    workspace: Workspace,
    componentsOrNetManager?: Component[] | NetManager,
    wiresOrRegistry?: Wire[] | ComponentRegistry,
    propertyManager?: any
  ) {
    this._workspace = workspace;
    
    // Check types to support both old and new signatures!
    if (componentsOrNetManager instanceof NetManager) {
      this._netManager = componentsOrNetManager;
    } else if (Array.isArray(componentsOrNetManager)) {
      this._components = componentsOrNetManager;
    }

    if (wiresOrRegistry instanceof ComponentRegistry) {
      this._componentRegistry = wiresOrRegistry;
    } else if (Array.isArray(wiresOrRegistry)) {
      this._wires = wiresOrRegistry;
    }

    this._propertyManager = propertyManager || null;
  }

  public get workspace(): Workspace {
    return this._workspace;
  }

  public setWorkspace(workspace: Workspace): void {
    this._workspace = workspace;
  }

  public get netManager(): NetManager {
    if (!this._netManager) {
      this._netManager = NetManager.getInstance();
    }
    return this._netManager;
  }

  public setNetManager(netManager: NetManager): void {
    this._netManager = netManager;
  }

  public get componentRegistry(): ComponentRegistry {
    if (!this._componentRegistry) {
      this._componentRegistry = this._workspace.componentManager.getRegistry();
    }
    return this._componentRegistry;
  }

  public setComponentRegistry(registry: ComponentRegistry): void {
    this._componentRegistry = registry;
  }

  public get propertyManager(): any {
    return this._propertyManager;
  }

  public setPropertyManager(manager: any): void {
    this._propertyManager = manager;
  }

  public get simulationTime(): number {
    return this._simulationTime;
  }

  public set simulationTime(time: number) {
    this._simulationTime = time;
  }

  public get tickCounter(): number {
    return this._tickCounter;
  }

  public set tickCounter(counter: number) {
    this._tickCounter = counter;
  }

  public get eventQueue(): any[] {
    return this._eventQueue;
  }

  public set eventQueue(queue: any[]) {
    this._eventQueue = queue;
  }

  // Backwards compatibility with SimulationEngine
  public get components(): Component[] {
    return this._components.length > 0 ? this._components : this._workspace.componentManager.getAllComponents();
  }

  public setComponents(components: Component[]): void {
    this._components = components;
  }

  public get wires(): Wire[] {
    return this._wires;
  }

  public setWires(wires: Wire[]): void {
    this._wires = wires;
  }

  public get netStateManager(): NetStateManager {
    if (!this._netStateManager) {
      this._netStateManager = new NetStateManager();
    }
    return this._netStateManager;
  }

  public setNetStateManager(manager: NetStateManager): void {
    this._netStateManager = manager;
  }

  public get simulationRegistry(): SimulationRegistry {
    if (!this._simulationRegistry) {
      this._simulationRegistry = new SimulationRegistry();
    }
    return this._simulationRegistry;
  }

  public setSimulationRegistry(registry: SimulationRegistry): void {
    this._simulationRegistry = registry;
  }
}
