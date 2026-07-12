import { create } from 'zustand';

interface SimulationState {
  isSimulating: boolean;
  activeSimulationId: string | null;
  waveformData: any | null; // Placeholder for VCD or waveform json
  time: number;
  
  setIsSimulating: (simulating: boolean) => void;
  setActiveSimulationId: (id: string | null) => void;
  setWaveformData: (data: any) => void;
  setTime: (time: number) => void;
}

export const useSimulationStore = create<SimulationState>((set) => ({
  isSimulating: false,
  activeSimulationId: null,
  waveformData: null,
  time: 0,

  setIsSimulating: (simulating) => set({ isSimulating: simulating }),
  setActiveSimulationId: (id) => set({ activeSimulationId: id }),
  setWaveformData: (data) => set({ waveformData: data }),
  setTime: (time) => set({ time }),
}));
