import { ERCEngine } from './ERCEngine';
import { ERCViolation } from './ERCViolation';
import { NetManager } from './NetManager';

export class ERCManager {
  private static instance: ERCManager | null = null;
  private readonly engine = new ERCEngine();
  private lastViolations: ERCViolation[] = [];

  private constructor() {}

  public static getInstance(): ERCManager {
    if (!ERCManager.instance) {
      ERCManager.instance = new ERCManager();
    }
    return ERCManager.instance;
  }

  public getEngine(): ERCEngine {
    return this.engine;
  }

  public runChecks(components: any[], wires: any[]): ERCViolation[] {
    const netManager = NetManager.getInstance();
    const nets = netManager.rebuild(components, wires);
    this.lastViolations = this.engine.run(nets, components);
    return this.lastViolations;
  }

  public getLastViolations(): ERCViolation[] {
    return this.lastViolations;
  }
}
