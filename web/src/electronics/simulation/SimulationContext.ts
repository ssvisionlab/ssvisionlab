import { Workspace } from '../../editor/workspace/Workspace';
import { Component } from '../../electronics/component/Component';
import { Wire } from '../../types';

export class SimulationContext {
  constructor(
    private _workspace: Workspace,
    private _components: Component[] = [],
    private _wires: Wire[] = []
  ) {}

  public get workspace(): Workspace {
    return this._workspace;
  }

  public setWorkspace(workspace: Workspace): void {
    this._workspace = workspace;
  }

  public get components(): Component[] {
    return this._components;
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
}
