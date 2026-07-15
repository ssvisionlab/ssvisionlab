export interface HDLFile {
  name: string;
  path: string;
  content: string;
  language: 'verilog' | 'systemverilog' | 'xdc' | 'pcf' | 'vcd' | 'log' | 'json';
  isTestbench?: boolean;
  isDirty?: boolean;
}

export interface FPGAProject {
  id: string;
  name: string;
  boardId: string;
  componentId: string; // link to schematic component
  files: Record<string, HDLFile>; // path -> HDLFile
  activeFilePath: string | null;
  openFilePaths: string[];
  recentProjects?: string[];
  topModule?: string;
  settings: {
    optimization: 'area' | 'speed' | 'balanced';
    timescale: string;
    maxDurationNs: number;
    frequencyHz: number;
  };
}

export interface FPGABoard {
  id: string;
  name: string;
  vendor: string;
  fpgaFamily: string;
  fpgaPart: string;
  clockPin: string;
  clockFreqHz: number;
  peripherals: Array<{
    id: string;
    name: string;
    type: 'input' | 'output';
    physicalPin: string;
    activeLevel: 'high' | 'low';
  }>;
}

export interface ConsoleLogEntry {
  timestamp: string;
  text: string;
  type: 'info' | 'warning' | 'error' | 'success';
}

export interface WaveformSignal {
  name: string;
  hierarchy: string;
  values: Array<{ time: number; val: string | number }>;
  expanded?: boolean;
}

export interface ResourceMetrics {
  lutsUsed: number;
  lutsTotal: number;
  ffsUsed: number;
  ffsTotal: number;
  bramsUsed: number;
  bramsTotal: number;
  dspsUsed: number;
  dspsTotal: number;
  ioUsed: number;
  ioTotal: number;
}
