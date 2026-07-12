import { create } from 'zustand';

interface SimulationState {
  isSimulating: boolean;
  activeSimulationId: string | null;
  waveformData: any | null; // Placeholder for VCD or waveform json
  time: number;
  inputs: Record<string, number>;
  outputs: Record<string, number>;
  
  setIsSimulating: (simulating: boolean) => void;
  setActiveSimulationId: (id: string | null) => void;
  setWaveformData: (data: any) => void;
  setTime: (time: number) => void;
  setInputs: (inputs: Record<string, number>) => void;
  setOutputs: (outputs: Record<string, number>) => void;
}

export const useSimulationStore = create<SimulationState>((set) => ({
  isSimulating: false,
  activeSimulationId: null,
  waveformData: null,
  time: 0,
  inputs: {},
  outputs: {},

  setIsSimulating: (simulating) => set({ isSimulating: simulating }),
  setActiveSimulationId: (id) => set({ activeSimulationId: id }),
  setWaveformData: (data) => set({ waveformData: data }),
  setTime: (time) => set({ time }),
  setInputs: (inputs) => set({ inputs }),
  setOutputs: (outputs) => set({ outputs }),
}));
