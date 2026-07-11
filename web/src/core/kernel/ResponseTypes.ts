import { ConsoleLogEntry, WaveformSignal, ResourceMetrics } from '../../ui/panels/FPGAPlatform/types';
import { EmbeddedConsoleLogEntry } from '../../ui/panels/EmbeddedPlatform/types';

export type JobStatus = 'Queued' | 'Running' | 'Completed' | 'Failed' | 'Cancelled';

export interface EngineeringJobResponse<T = any> {
  jobId: string;
  progress: number;
  status: JobStatus;
  logs: Array<ConsoleLogEntry | EmbeddedConsoleLogEntry>;
  result?: T;
  error?: string;
}

export interface CompileRTLResult {
  success: boolean;
  logs: ConsoleLogEntry[];
  errors: ConsoleLogEntry[];
  diagnostics?: any[];
}

export interface SimulateRTLResult {
  success: boolean;
  logs: ConsoleLogEntry[];
  vcdContent: string;
  signals: WaveformSignal[];
}

export interface SynthesisResult {
  success: boolean;
  logs: ConsoleLogEntry[];
  metrics: ResourceMetrics;
}

export interface PNRResult {
  success: boolean;
  logs: ConsoleLogEntry[];
  metrics: ResourceMetrics;
}

export interface ProgrammingResult {
  success: boolean;
  logs: ConsoleLogEntry[];
}

export interface EmbeddedBuildResult {
  success: boolean;
  logs: EmbeddedConsoleLogEntry[];
  binarySize: number;
  flashPercentage: number;
}

export interface EmbeddedFlashResult {
  success: boolean;
  logs: EmbeddedConsoleLogEntry[];
}
