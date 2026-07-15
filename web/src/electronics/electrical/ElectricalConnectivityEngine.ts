import { Component, Wire } from '../../types';
import { NetBuilder } from './NetBuilder';
import { ConnectivityAnalyzer } from './ConnectivityAnalyzer';
import { DRC, DRCViolation } from './DRC';
import { ConnectivityEventEmitter } from '../../core/events/ConnectivityEvents';
import { ElectricalNet } from './ElectricalNet';

export class ElectricalConnectivityEngine {
  private static instance: ElectricalConnectivityEngine | null = null;

  public readonly netBuilder = new NetBuilder();
  public readonly analyzer: ConnectivityAnalyzer;
  public readonly drc: DRC;
  public readonly events = new ConnectivityEventEmitter();

  private _lastNets: ElectricalNet[] = [];
  private _lastDRCViolations: DRCViolation[] = [];

  constructor() {
    this.analyzer = new ConnectivityAnalyzer(this.netBuilder);
    this.drc = new DRC(this.netBuilder);

    // Register on window for dynamic browser console debug query accessibility
    if (typeof window !== 'undefined') {
      (window as any).__SSVisionLab_ConnectivityEngine = this;
    }
  }

  public static getInstance(): ElectricalConnectivityEngine {
    if (!ElectricalConnectivityEngine.instance) {
      ElectricalConnectivityEngine.instance = new ElectricalConnectivityEngine();
    }
    return ElectricalConnectivityEngine.instance;
  }

  /**
   * Main entry point to run the connectivity build and DRC checks.
   * Typically called whenever wires or components are modified.
   */
  public rebuild(components: Component[], wires: Wire[]): ElectricalNet[] {
    // 1. Run BFS solver on the current schematic state
    this._lastNets = this.netBuilder.rebuild(components, wires);

    // 2. Perform design rule compliance check
    this._lastDRCViolations = this.drc.runChecks();

    // 3. Emit events
    this.events.emit('rebuild', this._lastNets);
    if (this._lastDRCViolations.length > 0) {
      this.events.emit('drc', this._lastNets, { violations: this._lastDRCViolations });
    }

    return this._lastNets;
  }

  public get nets(): ElectricalNet[] {
    return this._lastNets;
  }

  public get drcViolations(): DRCViolation[] {
    return this._lastDRCViolations;
  }

  /**
   * Support displaying debugging logs of Net IDs, Connected pins, and Connected wires.
   */
  public getDebugDump() {
    return {
      totalNets: this._lastNets.length,
      nets: this._lastNets.map(n => n.getDebugInfo()),
      drcViolations: this._lastDRCViolations
    };
  }

  /**
   * Simple print function callable from any part of the app or from the browser dev tools.
   */
  public logDebugState(): void {
    if (process.env.NODE_ENV === 'production') return;
    console.group('=== [SSVisionLab] Electrical Connectivity Engine Debug ===');
    console.log(`Discovered ${this._lastNets.length} unique electrical networks (Nets)`);
    
    this._lastNets.forEach(net => {
      console.group(`Net: ${net.id} | Pins: ${net.pins.length} | Wires: ${net.wires.length}`);
      console.log('Connected Pins:', net.pins.map(p => p.pinKey).join(', '));
      console.log('Connected Wires:', net.wires.map(w => `${w.id} (${w.from}:${w.fromPin} <-> ${w.to}:${w.toPin})`));
      console.groupEnd();
    });

    if (this._lastDRCViolations.length > 0) {
      console.group(`DRC Violations (${this._lastDRCViolations.length})`);
      this._lastDRCViolations.forEach(v => {
        console.warn(`[DRC - ${v.type.toUpperCase()}] (${v.severity}) ${v.message}`);
      });
      console.groupEnd();
    } else {
      console.log('DRC: No violations found. Electrical integrity is green.');
    }
    console.groupEnd();
  }
}
