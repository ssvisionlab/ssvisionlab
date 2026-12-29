import { AnalogContext } from './AnalogContext';
import { MnaMatrix, solveLinearSystem } from './AnalogSolver';
import { SignalState } from '../simulation/SignalState';
import { ElectricalConnectivityEngine } from '../electrical/ElectricalConnectivityEngine';
import { NetManager } from '../electrical/NetManager';
import {
  CircuitSimulationSummary,
  getRealWorldSpec,
  parseElectricalValue,
} from '../electrical/realWorldSpecs';
import { solveRealWorldCircuit } from '../simulation/RealWorldCircuitSolver';

export function parseValue(val: any): number {
  return parseElectricalValue(val, 0);
}

export function getPinNetRobust(pinKey: string, connectivityEngine: any, simulationContext?: any): any {
  try {
    const builder = connectivityEngine?.netBuilder;
    if (builder && typeof builder.getPinNet === 'function') {
      return builder.getPinNet(pinKey);
    }
  } catch (err) {
    console.warn("Error checking connectivityEngine.netBuilder in getPinNetRobust:", err);
  }

  try {
    if (connectivityEngine && typeof connectivityEngine.getPinNet === 'function') {
      return connectivityEngine.getPinNet(pinKey);
    }
  } catch (err) {
    console.warn("Error checking connectivityEngine.getPinNet in getPinNetRobust:", err);
  }

  try {
    const netMgr = simulationContext?.netManager;
    if (netMgr && typeof netMgr.getPinNet === 'function') {
      return netMgr.getPinNet(pinKey);
    }
  } catch (err) {
    console.warn("Error checking simulationContext.netManager in getPinNetRobust:", err);
  }

  try {
    const netManager = NetManager.getInstance();
    if (netManager && typeof netManager.getPinNet === 'function') {
      return netManager.getPinNet(pinKey);
    }
  } catch {}

  try {
    if (typeof window !== 'undefined') {
      const globalEngine = (window as any).__SSVisionLab_ConnectivityEngine;
      const builder = globalEngine?.netBuilder;
      if (builder && typeof builder.getPinNet === 'function') {
        return builder.getPinNet(pinKey);
      }
    }
  } catch (err) {
    console.warn("Error checking globalEngine.netBuilder in getPinNetRobust:", err);
  }

  try {
    if (typeof window !== 'undefined') {
      const globalNetManager = (window as any).__SSVisionLab_NetManager;
      if (globalNetManager && typeof globalNetManager.getPinNet === 'function') {
        return globalNetManager.getPinNet(pinKey);
      }
    }
  } catch (err) {
    console.warn("Error checking globalNetManager in getPinNetRobust:", err);
  }

  return undefined;
}

export class AnalogSimulationManager {
  private static instance: AnalogSimulationManager | null = null;
  public readonly context = new AnalogContext();
  public readonly realWorldHistory = new Map<string, number>();
  public stampedComponentsCount = 0;
  public lastSolveSuccess = false;
  public lastSummary: CircuitSimulationSummary | null = null;

  private constructor() {}

  public static getInstance(): AnalogSimulationManager {
    if (!AnalogSimulationManager.instance) {
      AnalogSimulationManager.instance = new AnalogSimulationManager();
    }
    return AnalogSimulationManager.instance;
  }

  public reset(): void {
    this.context.reset();
    this.realWorldHistory.clear();
    this.lastSummary = null;
    this.stampedComponentsCount = 0;
    this.lastSolveSuccess = false;
  }

  /**
   * Main entry point called during the deterministic scheduler tick.
   * Executes the unified RealWorldCircuitSolver for physical circuits and stamps advanced analog/mixed-signal devices.
   */
  public tick(simulationContext: any, deltaTimeNs: number): void {
    const getNormalizedId = (definitionId: string): string => {
      const id = definitionId.toLowerCase();
      if (id === 'resistor') {
        return 'resistor_analog';
      }
      if (id === 'capacitor') {
        return 'capacitor_analog';
      }
      if (id === 'inductor') {
        return 'inductor_analog';
      }
      if (id === 'potentiometer') {
        return 'potentiometer_analog';
      }
      if (id === 'diode') {
        return 'diode_analog';
      }
      if (id === 'led') {
        return 'led_analog';
      }
      if (id === 'zener_diode') {
        return 'zener_diode_analog';
      }
      if (id === 'spst_switch' || id === 'switch' || id === 'switch_spst' || id === 'push_button') {
        return 'ideal_switch_analog';
      }
      if (id === 'battery') {
        return 'dc_voltage';
      }
      if (id === 'fuse') {
        return 'resistor_analog';
      }
      if (id === 'schottky_diode_analog' || id === 'tunnel_diode_analog') {
        return 'diode_analog';
      }
      if (id === 'ac_current_source') {
        return 'current_source';
      }
      if (id === 'transformer_analog') {
        return 'inductor_analog';
      }
      if (id === 'instrumentation_amp_analog') {
        return 'opamp_analog';
      }
      if (id === 'voltage_reg_analog') {
        return 'voltage_ref_analog';
      }
      if (id === 'timer_555_analog') {
        return 'opamp_analog';
      }
      if (id === 'sample_hold_analog') {
        return 'capacitor_analog';
      }
      if (id === 'voltmeter_analog' || id === 'ammeter_analog' || id === 'frequency_counter_analog') {
        return 'multimeter_analog';
      }
      return id;
    };

    const workspace = simulationContext.workspace;
    const componentManager = workspace.componentManager;
    const connectivityEngine = workspace.connectivityEngine || ElectricalConnectivityEngine.getInstance();
    const allComponents = componentManager.getAllComponents();
    const allWires = workspace.wireManager ? workspace.wireManager.getWires() : [];

    // Execute physical RealWorldCircuitSolver if there are analog sources/components
    const hasAnalogSource = allComponents.some((comp: any) => {
      const fam = getRealWorldSpec(comp).family;
      return fam === 'source_dc' || fam === 'source_ac' || fam === 'source_current';
    });

    if (hasAnalogSource) {
      const kernelState = typeof window !== 'undefined' ? (window as any).__SSVisionLab_SimulationKernel?.getState() : 'RUNNING';
      const isRunning = kernelState === 'RUNNING' || kernelState === 'STEPPING' || this.lastSolveSuccess || deltaTimeNs > 0;
      const dtSeconds = Math.max(1e-6, deltaTimeNs / 1e9);
      const timeSeconds = (simulationContext.simulationTime || 0) / 1e9;
      const summary = solveRealWorldCircuit(allComponents, allWires, {
        dtSeconds,
        timeSeconds,
        isRunning,
        mutateComponents: true,
        preserveHistory: this.realWorldHistory,
      });
      this.lastSummary = summary;
      (workspace as any).simulationSummary = summary;
      this.stampedComponentsCount = allComponents.length;
      this.lastSolveSuccess = true;
    } else {
      this.lastSummary = null;
      (workspace as any).simulationSummary = null;
    }

    const getCompNode = (comp: any, pinName: string): number => {
      const aliases: Record<string, string[]> = {
        p1: ['p1', '1', 'a'],
        p2: ['p2', '2', 'b'],
        positive: ['positive', '1', 'pos', 'a', '+'],
        negative: ['negative', '2', 'neg', 'b', '-'],
        anode: ['anode', '1', 'a', 'pos'],
        cathode: ['cathode', '2', 'c', 'neg', 'k'],
        wiper: ['wiper', '3', 'w', 'wiper_position']
      };

      const list = aliases[pinName] || [pinName];
      for (const alias of list) {
        const pinKey = `${comp.id}_${alias.toUpperCase()}`;
        const net = getPinNetRobust(pinKey, connectivityEngine, simulationContext);
        if (net) {
          return this.context.getOrCreateNode(net.id);
        }
      }
      return this.context.getNodeOfPin(comp.id, pinName, simulationContext, connectivityEngine);
    };

    const getCompPinsToResolve = (id: string): string[] => {
      if (id === 'resistor_analog' || id === 'capacitor_analog' || id === 'inductor_analog' || id === 'ideal_switch_analog') {
        return ['p1', 'p2'];
      }
      if (id === 'potentiometer_analog') {
        return ['p1', 'p2', 'wiper'];
      }
      if (
        id === 'dc_voltage' ||
        id === 'ac_voltage' ||
        id === 'current_source' ||
        id === 'pulse_generator' ||
        id === 'sine_generator' ||
        id === 'triangle_generator' ||
        id === 'square_generator' ||
        id === 'voltage_ref_analog'
      ) {
        return ['positive', 'negative'];
      }
      if (id === 'diode_analog' || id === 'led_analog' || id === 'zener_diode_analog') {
        return ['anode', 'cathode'];
      }
      if (id === 'bjt_npn' || id === 'bjt_pnp') {
        return ['collector', 'base', 'emitter'];
      }
      if (id === 'mosfet_n' || id === 'mosfet_p' || id === 'jfet_n') {
        return ['drain', 'gate', 'source'];
      }
      if (id === 'opamp_analog' || id === 'comparator_analog') {
        return ['pos_input', 'neg_input', 'output'];
      }
      if (id === 'dac_bridge') {
        return ['out'];
      }
      if (id === 'function_generator_analog') {
        return ['out', 'gnd'];
      }
      if (id === 'dac_analog') {
        return ['vout', 'gnd'];
      }
      if (id === 'oscilloscope_analog') {
        return ['ch1', 'ch2'];
      }
      if (id === 'multimeter_analog') {
        return ['pos', 'neg'];
      }
      if (id === 'adc_bridge') {
        return ['in'];
      }
      if (id === 'comparator_bridge') {
        return ['in_plus', 'in_minus'];
      }
      if (id === 'adc_analog') {
        return ['vin'];
      }
      return [];
    };

    // 1. Filter only analog and mixed-signal components
    const analogComps = allComponents.filter((comp: any) => {
      const id = getNormalizedId(comp.definitionId);
      return (
        id.includes('analog') ||
        id.includes('voltage') ||
        id.includes('current_source') ||
        id.includes('pulse') ||
        id.includes('sine') ||
        id.includes('triangle') ||
        id.includes('square') ||
        id.startsWith('bjt_') ||
        id.startsWith('mosfet_') ||
        id.startsWith('jfet_') ||
        id.includes('bridge')
      );
    });

    this.stampedComponentsCount = analogComps.length;
    this.lastSolveSuccess = false;

    if (analogComps.length === 0) {
      return;
    }

    // Update simulation context time
    this.context.dt = Math.max(1e-6, deltaTimeNs / 1e9); // convert Ns to seconds, clamp min dt
    this.context.time += this.context.dt;

    // 2. Map connected Nets and All Pins (including floating) to Node Indexes
    this.context.netToNode.clear();
    this.context.nodeToNet.clear();
    this.context.numNodes = 1; // Node 0 is always GND

    // First map all connected nets
    analogComps.forEach((comp: any) => {
      comp.pins.forEach((pin: any) => {
        const pinKey = `${comp.id}_${pin.id.toUpperCase()}`;
        const net = getPinNetRobust(pinKey, connectivityEngine, simulationContext);
        if (net) {
          this.context.getOrCreateNode(net.id);
        }
      });
    });

    // Also pre-resolve all potential pins to make sure they are mapped before MnaMatrix creation
    analogComps.forEach((comp: any) => {
      const id = getNormalizedId(comp.definitionId);
      const pinsToResolve = getCompPinsToResolve(id);
      pinsToResolve.forEach((pinName) => {
        getCompNode(comp, pinName);
      });
      if (comp.pins && Array.isArray(comp.pins)) {
        comp.pins.forEach((pin: any) => {
          if (pin && pin.id) {
            getCompNode(comp, pin.id);
          }
        });
      }
    });

    // 3. Map Voltage Source branches (equations)
    this.context.voltSourceBranchMap.clear();
    this.context.numVoltSources = 0;

    analogComps.forEach((comp: any) => {
      const id = getNormalizedId(comp.definitionId);
      const hasVoltageSource =
        id.includes('voltage') ||
        id.includes('pulse') ||
        id.includes('sine_generator') ||
        id.includes('triangle_generator') ||
        id.includes('square_generator') ||
        id.includes('opamp_analog') ||
        id.includes('comparator_analog') ||
        id.includes('voltage_ref') ||
        id.includes('dac_bridge') ||
        id.includes('dac_analog') ||
        id.includes('function_generator_analog');

      if (hasVoltageSource) {
        this.context.voltSourceBranchMap.set(comp.id, this.context.numVoltSources++);
      }
    });

    // 4. Instantiate MNA Matrix
    const matrix = new MnaMatrix(this.context.numNodes, this.context.numVoltSources);

    // 5. Stamp Components
    analogComps.forEach((comp: any) => {
      const id = getNormalizedId(comp.definitionId);
      const props = comp.properties || {};

      const getNode = (pinName: string): number => getCompNode(comp, pinName);

      if (id === 'resistor_analog') {
        const rVal = props.resistance !== undefined ? props.resistance : (props.total_resistance !== undefined ? props.total_resistance : 1000);
        const r = Math.max(1e-3, parseValue(rVal) || 1000);
        matrix.stampConductance(getNode('p1'), getNode('p2'), 1 / r);

      } else if (id === 'capacitor_analog') {
        const cVal = props.capacitance !== undefined ? props.capacitance : 1e-5;
        const c = Math.max(1e-15, parseValue(cVal) || 1e-5);
        const p1 = getNode('p1');
        const p2 = getNode('p2');
        const vprevKey = `${comp.id}_vprev`;
        const vprev = this.context.history.get(vprevKey) || 0;

        const geq = c / this.context.dt;
        const ieq = geq * vprev;

        matrix.stampConductance(p1, p2, geq);
        matrix.stampCurrentSource(p1, p2, ieq);

      } else if (id === 'inductor_analog') {
        const lVal = props.inductance !== undefined ? props.inductance : 1e-3;
        const l = Math.max(1e-12, parseValue(lVal) || 1e-3);
        const p1 = getNode('p1');
        const p2 = getNode('p2');
        const iprevKey = `${comp.id}_iprev`;
        const iprev = this.context.history.get(iprevKey) || 0;

        const geq = this.context.dt / l;
        const ieq = iprev;

        matrix.stampConductance(p1, p2, geq);
        matrix.stampCurrentSource(p1, p2, ieq);

      } else if (id === 'potentiometer_analog') {
        const rVal = props.total_resistance !== undefined ? props.total_resistance : (props.resistance !== undefined ? props.resistance : 10000);
        const kWiper = props.wiper_position !== undefined ? props.wiper_position : (props.wiper !== undefined ? props.wiper : 0.5);

        const r = Math.max(1e-3, parseValue(rVal) || 10000);
        const k = Math.min(0.999, Math.max(0.001, parseValue(kWiper) || 0.5));
        const p1 = getNode('p1');
        const p2 = getNode('p2');
        const w = getNode('wiper');

        matrix.stampConductance(p1, w, 1 / (r * k));
        matrix.stampConductance(w, p2, 1 / (r * (1 - k)));

      } else if (id === 'dc_voltage') {
        const vVal = props.voltage !== undefined ? props.voltage : (props.voltage_value !== undefined ? props.voltage_value : 5.0);
        const v = parseValue(vVal) || 5.0;
        const branchIdx = this.context.voltSourceBranchMap.get(comp.id)!;
        matrix.stampVoltageSource(getNode('positive'), getNode('negative'), v, branchIdx);

      } else if (id === 'ac_voltage') {
        const amp = parseValue(props.amplitude) || 5.0;
        const freq = parseValue(props.frequency) || 1000.0;
        const phase = parseValue(props.phase) || 0.0;
        const v = amp * Math.sin(2 * Math.PI * freq * this.context.time + (phase * Math.PI) / 180);
        const branchIdx = this.context.voltSourceBranchMap.get(comp.id)!;
        matrix.stampVoltageSource(getNode('positive'), getNode('negative'), v, branchIdx);

      } else if (id === 'current_source') {
        const i = parseValue(props.current) || 0.001;
        matrix.stampCurrentSource(getNode('positive'), getNode('negative'), i);

      } else if (id === 'pulse_generator') {
        const v1 = parseValue(props.v1) || 0;
        const v2 = parseValue(props.v2) || 5;
        const delay = parseValue(props.delay) || 0;
        const rise = Math.max(1e-12, parseValue(props.rise) || 1e-6);
        const fall = Math.max(1e-12, parseValue(props.fall) || 1e-6);
        const width = parseValue(props.width) || 0.001;
        const period = parseValue(props.period) || 0.002;

        const tPeriod = this.context.time % period;
        let v = v1;
        if (tPeriod < delay) {
          v = v1;
        } else if (tPeriod < delay + rise) {
          v = v1 + ((v2 - v1) * (tPeriod - delay)) / rise;
        } else if (tPeriod < delay + rise + width) {
          v = v2;
        } else if (tPeriod < delay + rise + width + fall) {
          v = v2 - ((v2 - v1) * (tPeriod - delay - rise - width)) / fall;
        } else {
          v = v1;
        }

        const branchIdx = this.context.voltSourceBranchMap.get(comp.id)!;
        matrix.stampVoltageSource(getNode('positive'), getNode('negative'), v, branchIdx);

      } else if (id === 'sine_generator') {
        const amp = parseValue(props.amplitude) || 5.0;
        const freq = parseValue(props.frequency) || 1000.0;
        const offset = parseValue(props.offset) || 0.0;
        const v = offset + amp * Math.sin(2 * Math.PI * freq * this.context.time);
        const branchIdx = this.context.voltSourceBranchMap.get(comp.id)!;
        matrix.stampVoltageSource(getNode('positive'), getNode('negative'), v, branchIdx);

      } else if (id === 'triangle_generator') {
        const amp = parseValue(props.amplitude) || 5.0;
        const freq = parseValue(props.frequency) || 1000.0;
        const offset = parseValue(props.offset) || 0.0;
        const period = 1 / freq;
        const tVal = this.context.time % period;
        const ratio = tVal / period; // 0 to 1
        let v = 0;
        if (ratio < 0.25) {
          v = ratio * 4;
        } else if (ratio < 0.75) {
          v = 2 - ratio * 4;
        } else {
          v = ratio * 4 - 4;
        }
        const finalV = offset + amp * v;
        const branchIdx = this.context.voltSourceBranchMap.get(comp.id)!;
        matrix.stampVoltageSource(getNode('positive'), getNode('negative'), finalV, branchIdx);

      } else if (id === 'square_generator') {
        const amp = parseValue(props.amplitude) || 5.0;
        const freq = parseValue(props.frequency) || 1000.0;
        const offset = parseValue(props.offset) || 0.0;
        const v = offset + amp * (Math.sin(2 * Math.PI * freq * this.context.time) >= 0 ? 1 : -1);
        const branchIdx = this.context.voltSourceBranchMap.get(comp.id)!;
        matrix.stampVoltageSource(getNode('positive'), getNode('negative'), v, branchIdx);

      } else if (id === 'diode_analog' || id === 'led_analog' || id === 'zener_diode_analog') {
        const anode = getNode('anode');
        const cathode = getNode('cathode');
        const vanode = this.context.getVoltage(anode);
        const vcathode = this.context.getVoltage(cathode);
        const vd = vanode - vcathode;

        const vf = id === 'led_analog' ? (parseValue(props.v_forward) || 1.8) : (parseValue(props.v_forward) || 0.7);

        if (id === 'zener_diode_analog') {
          const vz = parseValue(props.v_zener) || 5.1;
          if (vd >= vf) {
            // Forward biased
            matrix.stampConductance(anode, cathode, 0.1);
            matrix.stampCurrentSource(anode, cathode, -vf * 0.1);
          } else if (vd <= -vz) {
            // Reverse breakdown
            matrix.stampConductance(anode, cathode, 0.1);
            matrix.stampCurrentSource(anode, cathode, vz * 0.1);
          } else {
            // OFF
            matrix.stampConductance(anode, cathode, 1e-7);
          }
        } else {
          // Standard/LED Diode piecewise model
          const kernelState = typeof window !== 'undefined' ? (window as any).__SSVisionLab_SimulationKernel?.getState() : 'STOPPED';
          const isRunning = kernelState === 'RUNNING' || kernelState === 'STEPPING';
          if (vd >= vf && isRunning) {
            // ON
            matrix.stampConductance(anode, cathode, 0.1);
            matrix.stampCurrentSource(anode, cathode, -vf * 0.1);
            if (id === 'led_analog') comp.properties.on = true;
          } else {
            // OFF
            matrix.stampConductance(anode, cathode, 1e-7);
            if (id === 'led_analog') comp.properties.on = false;
          }
        }

      } else if (id === 'ideal_switch_analog') {
        const closed = props.closed === true || props.closed === 'true' || props.state === 'closed';
        matrix.stampConductance(getNode('p1'), getNode('p2'), closed ? 1000 : 1e-8);

      } else if (id === 'bjt_npn') {
        const c = getNode('collector');
        const b = getNode('base');
        const e = getNode('emitter');
        const vbe = this.context.getVoltage(b) - this.context.getVoltage(e);
        const betaVal = parseValue(props.beta) || 100;

        if (vbe >= 0.7) {
          // Base-emitter ON
          matrix.stampConductance(b, e, 1e-3);
          matrix.stampCurrentSource(b, e, -0.7e-3);

          // Collector-Emitter controlled current: Ic = beta * Ib
          const ib = (vbe - 0.7) / 1000;
          const ic = Math.max(0, betaVal * ib);
          matrix.stampCurrentSource(c, e, ic);
        } else {
          // OFF
          matrix.stampConductance(b, e, 1e-7);
          matrix.stampConductance(c, e, 1e-7);
        }

      } else if (id === 'bjt_pnp') {
        const c = getNode('collector');
        const b = getNode('base');
        const e = getNode('emitter');
        const veb = this.context.getVoltage(e) - this.context.getVoltage(b);
        const betaVal = parseValue(props.beta) || 100;

        if (veb >= 0.7) {
          matrix.stampConductance(e, b, 1e-3);
          matrix.stampCurrentSource(e, b, -0.7e-3);

          const ib = (veb - 0.7) / 1000;
          const ic = Math.max(0, betaVal * ib);
          matrix.stampCurrentSource(e, c, ic);
        } else {
          matrix.stampConductance(e, b, 1e-7);
          matrix.stampConductance(c, e, 1e-7);
        }

      } else if (id === 'mosfet_n') {
        const d = getNode('drain');
        const g = getNode('gate');
        const s = getNode('source');
        const vgs = this.context.getVoltage(g) - this.context.getVoltage(s);
        const vt = parseValue(props.threshold) || 2.0;
        const betaVal = parseValue(props.beta) || 0.02;

        matrix.stampConductance(g, s, 1e-8); // Gate isolation

        if (vgs >= vt) {
          const gds = Math.min(10, betaVal * (vgs - vt));
          matrix.stampConductance(d, s, gds);
        } else {
          matrix.stampConductance(d, s, 1e-7);
        }

      } else if (id === 'mosfet_p') {
        const d = getNode('drain');
        const g = getNode('gate');
        const s = getNode('source');
        const vsg = this.context.getVoltage(s) - this.context.getVoltage(g);
        const vt = Math.abs(parseValue(props.threshold) || 2.0);
        const betaVal = parseValue(props.beta) || 0.02;

        matrix.stampConductance(s, g, 1e-8);

        if (vsg >= vt) {
          const gds = Math.min(10, betaVal * (vsg - vt));
          matrix.stampConductance(s, d, gds);
        } else {
          matrix.stampConductance(s, d, 1e-7);
        }

      } else if (id === 'jfet_n') {
        const d = getNode('drain');
        const g = getNode('gate');
        const s = getNode('source');
        const vgs = this.context.getVoltage(g) - this.context.getVoltage(s);
        const vc = parseValue(props.cutoff) || -2.0;
        const betaVal = parseValue(props.beta) || 0.002;

        matrix.stampConductance(g, s, 1e-8);

        if (vgs > vc) {
          const gds = Math.min(10, betaVal * (vgs - vc) * (vgs - vc));
          matrix.stampConductance(d, s, gds);
        } else {
          matrix.stampConductance(d, s, 1e-7);
        }

      } else if (id === 'opamp_analog') {
        const pos = getNode('pos_input');
        const neg = getNode('neg_input');
        const out = getNode('output');
        const gain = parseValue(props.gain) || 100000.0;
        const vmax = parseValue(props.v_max) || 15.0;
        const vmin = parseValue(props.v_min) || -15.0;

        const branchIdx = this.context.voltSourceBranchMap.get(comp.id)!;
        const vdiff = this.context.getVoltage(pos) - this.context.getVoltage(neg);
        const idealOut = gain * vdiff;

        if (idealOut > vmax) {
          matrix.stampVoltageSource(out, 0, vmax, branchIdx);
        } else if (idealOut < vmin) {
          matrix.stampVoltageSource(out, 0, vmin, branchIdx);
        } else {
          matrix.stampVCVS(out, 0, pos, neg, gain, branchIdx);
        }

      } else if (id === 'comparator_analog') {
        const pos = getNode('pos_input');
        const neg = getNode('neg_input');
        const out = getNode('output');
        const vh = parseValue(props.v_high) || 5.0;
        const vl = parseValue(props.v_low) || 0.0;

        const branchIdx = this.context.voltSourceBranchMap.get(comp.id)!;
        const vdiff = this.context.getVoltage(pos) - this.context.getVoltage(neg);

        matrix.stampVoltageSource(out, 0, vdiff >= 0 ? vh : vl, branchIdx);

      } else if (id === 'voltage_ref_analog') {
        const vref = parseValue(props.v_ref) || 2.5;
        const branchIdx = this.context.voltSourceBranchMap.get(comp.id)!;
        matrix.stampVoltageSource(getNode('positive'), getNode('negative'), vref, branchIdx);

      } else if (id === 'dac_bridge') {
        const pinKey = `${comp.id}_IN`;
        const net = getPinNetRobust(pinKey, connectivityEngine, simulationContext);
        const state = net ? simulationContext.netStateManager.getState(net.id) : SignalState.LOW;

        const vh = parseValue(props.v_high) || 5.0;
        const vl = parseValue(props.v_low) || 0.0;
        const v = state === SignalState.HIGH ? vh : vl;

        const branchIdx = this.context.voltSourceBranchMap.get(comp.id)!;
        matrix.stampVoltageSource(getNode('out'), 0, v, branchIdx);

      } else if (id === 'function_generator_analog') {
        const shape = props.shape || 'sine';
        const amp = parseValue(props.amplitude) || 5.0;
        const freq = parseValue(props.frequency) || 1000.0;
        const offset = parseValue(props.offset) || 0.0;

        let v = 0;
        const tVal = this.context.time;
        if (shape === 'sine') {
          v = amp * Math.sin(2 * Math.PI * freq * tVal);
        } else if (shape === 'triangle') {
          const period = 1 / freq;
          const r = (tVal % period) / period;
          v = amp * (r < 0.25 ? r * 4 : r < 0.75 ? 2 - r * 4 : r * 4 - 4);
        } else if (shape === 'square') {
          v = amp * (Math.sin(2 * Math.PI * freq * tVal) >= 0 ? 1 : -1);
        }
        const branchIdx = this.context.voltSourceBranchMap.get(comp.id)!;
        matrix.stampVoltageSource(getNode('out'), getNode('gnd'), offset + v, branchIdx);

      } else if (id === 'dac_analog') {
        // Read 8 digital output pins
        let code = 0;
        for (let i = 0; i < 8; i++) {
          const pinKey = `${comp.id}_D${i}`;
          const net = getPinNetRobust(pinKey, connectivityEngine, simulationContext);
          const state = net ? simulationContext.netStateManager.getState(net.id) : SignalState.LOW;
          if (state === SignalState.HIGH) {
            code += Math.pow(2, i);
          }
        }
        const vref = parseValue(props.vref) || 5.0;
        const vout = vref * (code / 255);

        const branchIdx = this.context.voltSourceBranchMap.get(comp.id)!;
        matrix.stampVoltageSource(getNode('vout'), getNode('gnd'), vout, branchIdx);
      }
    });

    // 6. Solve matrix equations
    let solution: number[] = [];
    try {
      solution = solveLinearSystem(matrix.A, matrix.B);
      this.lastSolveSuccess = true;
    } catch (err) {
      console.error('Error in linear nodal matrix solver:', err);
      solution = Array.from({ length: matrix.size }, () => 0);
      this.lastSolveSuccess = false;
    }

    // 7. Store solved potentials and branch currents
    const numN = this.context.numNodes;
    this.context.nodeVoltages = Array.from({ length: numN }, () => 0);
    for (let i = 1; i < numN; i++) {
      this.context.nodeVoltages[i] = solution[i - 1] || 0;
    }

    this.context.branchCurrents = Array.from({ length: this.context.numVoltSources }, () => 0);
    for (let i = 0; i < this.context.numVoltSources; i++) {
      this.context.branchCurrents[i] = solution[(numN - 1) + i] || 0;
    }

    // 8. Commit history updates for next transient step
    analogComps.forEach((comp: any) => {
      const id = getNormalizedId(comp.definitionId);
      const getNode = (pinName: string) => getCompNode(comp, pinName);

      if (id === 'capacitor_analog') {
        const v = this.context.getVoltage(getNode('p1')) - this.context.getVoltage(getNode('p2'));
        this.context.history.set(`${comp.id}_vprev`, v);

      } else if (id === 'inductor_analog') {
        // We need the branch current through the inductor.
        // For simplicity under companion model: Stamp current is updated as iprev + dt/L * V
        const l = Math.max(1e-12, parseValue(comp.properties?.inductance) || 1e-3);
        const v = this.context.getVoltage(getNode('p1')) - this.context.getVoltage(getNode('p2'));
        const iprevKey = `${comp.id}_iprev`;
        const iprev = this.context.history.get(iprevKey) || 0;
        this.context.history.set(iprevKey, iprev + (this.context.dt / l) * v);

      } else if (id === 'oscilloscope_analog') {
        const ch1V = this.context.getVoltage(getNode('ch1'));
        const ch2V = this.context.getVoltage(getNode('ch2'));
        const waveKey = `${comp.id}_wave`;
        if (!this.context.history.has(waveKey)) {
          this.context.history.set(waveKey, []);
        }
        const wave = this.context.history.get(waveKey);
        wave.push({ time: this.context.time, ch1: ch1V, ch2: ch2V });
        if (wave.length > 150) {
          wave.shift();
        }

      } else if (id === 'multimeter_analog') {
        const v = this.context.getVoltage(getNode('pos')) - this.context.getVoltage(getNode('neg'));
        comp.properties.lastReading = v;
      }
    });

    // 9. Sync Mixed-Signal Outputs to Digital Nets (Bridges and ADC)
    analogComps.forEach((comp: any) => {
      const id = getNormalizedId(comp.definitionId);
      const props = comp.properties || {};
      const getNode = (pinName: string) => getCompNode(comp, pinName);

      if (id === 'adc_bridge') {
        const v = this.context.getVoltage(getNode('in'));
        const th = parseValue(props.threshold) || 2.5;
        const driveState = v >= th ? SignalState.HIGH : SignalState.LOW;

        const outPinKey = `${comp.id}_OUT`;
        const net = getPinNetRobust(outPinKey, connectivityEngine, simulationContext);
        if (net) {
          simulationContext.netStateManager.addDriver(net.id, {
            componentId: comp.id,
            pinName: 'OUT',
            state: driveState
          });
        }

      } else if (id === 'comparator_bridge') {
        const vp = this.context.getVoltage(getNode('in_plus'));
        const vn = this.context.getVoltage(getNode('in_minus'));
        const driveState = vp >= vn ? SignalState.HIGH : SignalState.LOW;

        const outPinKey = `${comp.id}_Y`;
        const net = getPinNetRobust(outPinKey, connectivityEngine, simulationContext);
        if (net) {
          simulationContext.netStateManager.addDriver(net.id, {
            componentId: comp.id,
            pinName: 'Y',
            state: driveState
          });
        }

      } else if (id === 'adc_analog') {
        const vin = this.context.getVoltage(getNode('vin'));
        const vref = parseValue(props.vref) || 5.0;
        const code = Math.max(0, Math.min(255, Math.floor((vin / vref) * 255)));

        for (let i = 0; i < 8; i++) {
          const bitVal = (code >> i) & 1;
          const outPinKey = `${comp.id}_D${i}`;
          const net = getPinNetRobust(outPinKey, connectivityEngine, simulationContext);
          if (net) {
            simulationContext.netStateManager.addDriver(net.id, {
              componentId: comp.id,
              pinName: `D${i}`,
              state: bitVal === 1 ? SignalState.HIGH : SignalState.LOW
            });
          }
        }
      }
    });
  }
}
