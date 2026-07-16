import { create } from 'zustand';
import { RuntimeSession } from '../compiler/CompilerFrontEnd';
import { evaluateVerilogLogic } from '../tal/VerilogEvaluator';
import { ProjectManager } from '../tal/ProjectManager';
import { GenericMcuSimulation } from '../../electronics/mcu/McuComponent';
import { HexLoader } from '../../electronics/mcu/McuFirmware';
import { SignalState } from '../../electronics/simulation/SignalState';
import { McuPinMode } from '../../electronics/mcu/McuPin';

interface SimulationStoreState {
  isSimulating: boolean;
  activeSimulationId: string | null;
  waveformData: any | null; // Placeholder for VCD or waveform json
  time: number;
  inputs: Record<string, number>;
  outputs: Record<string, number>;
  runtimeSession: RuntimeSession | null;
  
  setIsSimulating: (simulating: boolean) => void;
  setActiveSimulationId: (id: string | null) => void;
  setWaveformData: (data: any) => void;
  setTime: (time: number) => void;
  setInputs: (inputs: Record<string, number>) => void;
  setOutputs: (outputs: Record<string, number>) => void;
  setRuntimeSession: (session: RuntimeSession | null) => void;
}

function shallowEqual(objA: any, objB: any) {
  if (objA === objB) return true;
  if (!objA || !objB) return false;
  const keysA = Object.keys(objA);
  const keysB = Object.keys(objB);
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i++) {
    const key = keysA[i];
    if (objA[key] !== objB[key]) return false;
  }
  return true;
}

function runEvaluation(
  session: RuntimeSession,
  inputs: Record<string, number>,
  isClkEdge: boolean
): Record<string, number> {
  const isDev = process.env.NODE_ENV !== 'production';
  const start = Date.now();
  if (isDev) {
    console.log('Simulation Started');
  }

  let code = '';
  if (session.projectFiles) {
    const topFile = Object.values(session.projectFiles).find((f: any) => f.path?.endsWith('top.v') || f.name === 'top.v');
    code = topFile?.content || '';
  } else {
    const model = ProjectManager.getInstance().getProjectModel();
    if (model) {
      let topFile = model.hdlFiles.find(f => f.name === 'top.v' || f.path.endsWith('top.v'));
      if (model.topModule) {
        const topModuleFile = model.hdlFiles.find(f => f.content.includes(`module ${model.topModule}`));
        if (topModuleFile) {
          topFile = topModuleFile;
        }
      }
      code = topFile?.content || '';
    }
  }

  const evaluated = evaluateVerilogLogic(code, inputs, isClkEdge, session.projectFiles);

  const elapsed = Date.now() - start;
  const signalCount = Object.keys(inputs).length + Object.keys(evaluated).length;

  if (isDev) {
    console.log('Simulation Completed');
    console.log('Outputs Updated');
    console.log('Evaluation Time: ' + elapsed + 'ms');
  }

  return evaluated;
}

function findSessionSignal(pinName: string, signalsMap: Record<string, number>) {
  const lowerPin = pinName.toLowerCase();
  
  // Check direct match
  if (lowerPin in Object.keys(signalsMap).reduce((acc, k) => ({ ...acc, [k.toLowerCase()]: k }), {})) {
    return Object.keys(signalsMap).find(k => k.toLowerCase() === lowerPin);
  }

  // Check bus pattern (e.g. SW3 -> sw[3])
  const match = lowerPin.match(/^([a-z]+)(\d+)$/);
  if (match) {
    const prefix = match[1]; // e.g. "sw" or "ld"
    const index = match[2];  // e.g. "3"
    
    const normalizedPrefix = prefix === 'ld' ? 'led' : prefix; // handle LD -> led mapping

    // Look for bus notation like normalizedPrefix[index]
    const keys = Object.keys(signalsMap);
    const foundKey = keys.find(k => {
      const lk = k.toLowerCase();
      return lk === `${normalizedPrefix}[${index}]` || 
             lk === `${prefix}[${index}]` ||
             lk === `${normalizedPrefix}${index}` ||
             lk === `${prefix}${index}`;
    });
    if (foundKey) return foundKey;
  }
  return null;
}

export const useSimulationStore = create<SimulationStoreState>((set) => ({
  isSimulating: false,
  activeSimulationId: null,
  waveformData: null,
  time: 0,
  inputs: {},
  outputs: {},
  runtimeSession: null,

  setIsSimulating: (simulating) => set({ isSimulating: simulating }),
  setActiveSimulationId: (id) => set({ activeSimulationId: id }),
  setWaveformData: (data) => set({ waveformData: data }),
  setTime: (time) => set((state) => {
    const session = state.runtimeSession;
    if (session) {
      session.incrementTime(time - state.time);
      return { time: session.time };
    }
    return { time };
  }),
  setInputs: (inputs) => set((state) => {
    const session = state.runtimeSession;
    if (session) {
      const isDev = process.env.NODE_ENV !== 'production';
      if (isDev) {
        console.log('Input Changed');
      }

      const sortedInputs = Object.entries(inputs).sort(([a], [b]) => {
        const aIsBus = a.includes('[');
        const bIsBus = b.includes('[');
        if (aIsBus && !bIsBus) return 1;
        if (!aIsBus && bIsBus) return -1;
        return 0;
      });

      sortedInputs.forEach(([name, val]) => {
        session.setSignalValue(name, val);
      });

      const currentInputs = session.getInputs();
      const prevClk = state.inputs['clk'] ?? 0;
      const nextClk = currentInputs['clk'] ?? 0;
      const isClkEdge = (prevClk === 0 && nextClk === 1);

      const evaluatedOutputs = runEvaluation(session, currentInputs, isClkEdge);

      const sortedOutputs = Object.entries(evaluatedOutputs).sort(([a], [b]) => {
        const aIsBus = a.includes('[');
        const bIsBus = b.includes('[');
        if (aIsBus && !bIsBus) return 1;
        if (!aIsBus && bIsBus) return -1;
        return 0;
      });

      sortedOutputs.forEach(([name, val]) => {
        session.setSignalValue(name, val);
      });

      const nextInputs = session.getInputs();
      const nextOutputs = session.getOutputs();

      return { 
        inputs: nextInputs,
        outputs: nextOutputs,
        time: session.time
      };
    }
    const inputsChanged = !shallowEqual(state.inputs, inputs);
    return inputsChanged ? { inputs } : {};
  }),
  setOutputs: (outputs) => set((state) => {
    const session = state.runtimeSession;
    if (session) {
      const sortedOutputs = Object.entries(outputs).sort(([a], [b]) => {
        const aIsBus = a.includes('[');
        const bIsBus = b.includes('[');
        if (aIsBus && !bIsBus) return 1;
        if (!aIsBus && bIsBus) return -1;
        return 0;
      });

      sortedOutputs.forEach(([name, val]) => {
        session.setSignalValue(name, val);
      });
      const nextInputs = session.getInputs();
      const nextOutputs = session.getOutputs();
      return { 
        inputs: nextInputs,
        outputs: nextOutputs,
        time: session.time
      };
    }
    const outputsChanged = !shallowEqual(state.outputs, outputs);
    return outputsChanged ? { outputs } : {};
  }),
  setRuntimeSession: (session) => set((state) => {
    // Clear any previous interval if exists
    if ((window as any).__ss_clock_interval) {
      clearInterval((window as any).__ss_clock_interval);
      (window as any).__ss_clock_interval = null;
    }
    if ((window as any).__ss_mcu_interval) {
      clearInterval((window as any).__ss_mcu_interval);
      (window as any).__ss_mcu_interval = null;
    }

    if (session) {
      // 1. Setup Clock Ticker for Sequential Logic (FPGA)
      let hasClk = false;
      const model = ProjectManager.getInstance().getProjectModel();
      if (model) {
        let topFile = model.hdlFiles.find(f => f.name === 'top.v' || f.path.endsWith('top.v'));
        if (model.topModule) {
          const topModuleFile = model.hdlFiles.find(f => f.content.includes(`module ${model.topModule}`));
          if (topModuleFile) {
            topFile = topModuleFile;
          }
        }
        if (topFile?.content?.includes('posedge')) {
          hasClk = true;
        }
      } else if (session.projectFiles) {
        const topFile = Object.values(session.projectFiles).find((f: any) => f.path?.endsWith('top.v') || f.name === 'top.v');
        if (topFile?.content?.includes('posedge')) {
          hasClk = true;
        }
      }

      if (hasClk) {
        const interval = setInterval(() => {
          const store = useSimulationStore.getState();
          const currentSession = store.runtimeSession;
          if (currentSession) {
            currentSession.incrementTime(5); // time step 5ns
            const currentInputs = currentSession.getInputs();
            const prevClk = currentInputs['clk'] ?? 0;
            const nextClk = prevClk === 1 ? 0 : 1;
            
            store.setInputs({ ...currentInputs, clk: nextClk });
          }
        }, 50);
        (window as any).__ss_clock_interval = interval;
      }

      // 2. Setup MCU Hex Simulation Ticker (Microcontroller)
      let hexFile = null;
      if (model) {
        hexFile = model.buildOutputs.find(f => f.name === 'app.hex' || f.path.endsWith('.hex'));
      } else if (session.projectFiles) {
        hexFile = Object.values(session.projectFiles).find((f: any) => f.name === 'app.hex' || f.path?.endsWith('.hex'));
      }
      if (hexFile && hexFile.content) {
        try {
          const fwImage = HexLoader.loadHex(hexFile.content);
          const sim = new GenericMcuSimulation();
          sim.loadFirmware(fwImage);
          
          const mcuInterval = setInterval(() => {
            const store = useSimulationStore.getState();
            const currentInputs = store.inputs;
            
            sim.gpio.getAllPins().forEach(pin => {
              const signalKey = findSessionSignal(pin.name, currentInputs);
              const inputVal = signalKey ? currentInputs[signalKey] : 0;
              pin.inputValue = inputVal === 1 ? SignalState.HIGH : SignalState.LOW;
            });

            sim.step(50);

            const currentOutputs = { ...store.outputs };
            let changed = false;

            sim.gpio.getAllPins().forEach(pin => {
              if (pin.mode === McuPinMode.OUTPUT) {
                const pinVal = pin.outputValue === SignalState.HIGH ? 1 : 0;
                if (currentOutputs[pin.name] !== pinVal) {
                  currentOutputs[pin.name] = pinVal;
                  changed = true;
                }
              }
            });

            if (changed) {
              store.setOutputs(currentOutputs);
            }
          }, 50);
          (window as any).__ss_mcu_interval = mcuInterval;
        } catch (err) {
          console.error('[useSimulationStore] Failed to setup MCU simulation:', err);
        }
      }

      return {
        runtimeSession: session,
        inputs: session.getInputs(),
        outputs: session.getOutputs(),
        time: session.time,
        waveformData: null
      };
    } else {
      return {
        runtimeSession: null,
        inputs: {},
        outputs: {},
        time: 0,
        waveformData: null
      };
    }
  }),
}));
