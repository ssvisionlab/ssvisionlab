import { create } from 'zustand';

export interface ProgrammingStage {
  name: string;
  label: string;
  status: 'idle' | 'running' | 'completed' | 'failed';
  progress: number;
  durationMs: number;
  timestamp?: string;
}

export interface BitstreamInfo {
  id: string;
  buildNumber: string;
  timestamp: string;
  board: string;
  device: string;
  hash: string;
  fileSize: number;
}

export interface HistoryEntry {
  timestamp: string;
  success: boolean;
  boardId: string;
  bitstreamId: string;
  durationMs: number;
}

export interface ProgrammingState {
  currentJobId: string | null;
  selectedBoardId: string;
  selectedProgrammer: string;
  availableBitstreams: BitstreamInfo[];
  stages: ProgrammingStage[];
  logs: string[];
  errors: string[];
  history: HistoryEntry[];
  isProgramming: boolean;

  setSelectedBoardId: (boardId: string) => void;
  setSelectedProgrammer: (programmer: string) => void;
  setJobId: (jobId: string | null) => void;
  updateStage: (stageName: string, updates: Partial<ProgrammingStage>) => void;
  resetStages: () => void;
  addLog: (log: string) => void;
  clearLogs: () => void;
  addError: (error: string) => void;
  clearErrors: () => void;
  addHistoryEntry: (entry: HistoryEntry) => void;
  setBitstreams: (bitstreams: BitstreamInfo[]) => void;
  setIsProgramming: (val: boolean) => void;
}

const DEFAULT_STAGES: ProgrammingStage[] = [
  { name: 'idle', label: 'Idle', status: 'idle', progress: 0, durationMs: 0 },
  { name: 'detect', label: 'Detect Programmer', status: 'idle', progress: 0, durationMs: 0 },
  { name: 'read_device', label: 'Read Device Signature', status: 'idle', progress: 0, durationMs: 0 },
  { name: 'load_bitstream', label: 'Load Bitstream Image', status: 'idle', progress: 0, durationMs: 0 },
  { name: 'erase', label: 'Erase Sectors', status: 'idle', progress: 0, durationMs: 0 },
  { name: 'program', label: 'Program Silicon', status: 'idle', progress: 0, durationMs: 0 },
  { name: 'verify', label: 'Verify Sectors', status: 'idle', progress: 0, durationMs: 0 },
  { name: 'readback', label: 'Readback Verification', status: 'idle', progress: 0, durationMs: 0 },
  { name: 'crc_verify', label: 'CRC Checksum Verify', status: 'idle', progress: 0, durationMs: 0 },
  { name: 'complete', label: 'Complete Flashing', status: 'idle', progress: 0, durationMs: 0 }
];

export const useProgrammingStore = create<ProgrammingState>((set) => ({
  currentJobId: null,
  selectedBoardId: 'basys3',
  selectedProgrammer: 'FT2232 JTAG',
  availableBitstreams: [
    {
      id: 'bit_build_105',
      buildNumber: '105',
      timestamp: '2026-07-12 14:32:01',
      board: 'basys3',
      device: 'xc7a35tcpg236-1',
      hash: 'sha256:8df512a819b5e3',
      fileSize: 1048576
    },
    {
      id: 'bit_build_104',
      buildNumber: '104',
      timestamp: '2026-07-12 12:15:32',
      board: 'basys3',
      device: 'xc7a35tcpg236-1',
      hash: 'sha256:4fe1b54a2a19ff',
      fileSize: 1048576
    }
  ],
  stages: DEFAULT_STAGES,
  logs: [],
  errors: [],
  history: [],
  isProgramming: false,

  setSelectedBoardId: (boardId) => set({ selectedBoardId: boardId }),
  setSelectedProgrammer: (programmer) => set({ selectedProgrammer: programmer }),
  setJobId: (jobId) => set({ currentJobId: jobId }),
  updateStage: (stageName, updates) => set((state) => ({
    stages: state.stages.map((stage) => 
      stage.name === stageName ? { ...stage, ...updates } : stage
    )
  })),
  resetStages: () => set({ stages: DEFAULT_STAGES.map(s => ({ ...s, status: 'idle', progress: 0, durationMs: 0 })) }),
  addLog: (log) => set((state) => ({ logs: [...state.logs, log] })),
  clearLogs: () => set({ logs: [] }),
  addError: (error) => set((state) => ({ errors: [...state.errors, error] })),
  clearErrors: () => set({ errors: [] }),
  addHistoryEntry: (entry) => set((state) => ({ history: [entry, ...state.history] })),
  setBitstreams: (bitstreams) => set({ availableBitstreams: bitstreams }),
  setIsProgramming: (val) => set({ isProgramming: val })
}));
