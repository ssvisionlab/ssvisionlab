import { FPGAProject } from '../../ui/panels/FPGAPlatform/types';
import { EmbeddedProject, DeviceConfig, ProgrammerConfig } from '../../ui/panels/EmbeddedPlatform/types';

export interface CompileRTLRequest {
  project: FPGAProject;
}

export interface SimulateRTLRequest {
  project: FPGAProject;
}

export interface RunLogicRequest {
  projectId: string;
  components: any[];
  wires: any[];
  signals?: Record<string, any>;
}

export interface ProgramBoardRequest {
  project: FPGAProject;
  boardId: string;
}

export interface CompileFirmwareRequest {
  project: EmbeddedProject;
  device: DeviceConfig;
  programmer: ProgrammerConfig;
}

export interface FlashFirmwareRequest {
  project: EmbeddedProject;
  device: DeviceConfig;
  programmer: ProgrammerConfig;
}

export interface LoadProjectRequest {
  projectId: string;
}

export interface SaveProjectRequest {
  project: any;
}

export interface RequestWaveformRequest {
  jobId: string;
}
