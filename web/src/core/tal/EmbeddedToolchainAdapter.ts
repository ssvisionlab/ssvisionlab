import { 
  EmbeddedProject, 
  EmbeddedConsoleLogEntry, 
  DeviceConfig, 
  ProgrammerConfig 
} from '../../ui/panels/EmbeddedPlatform/types';
import { EngineeringKernel } from '../kernel/EngineeringKernel';
import { SimulationEngine } from '../../electronics/simulation/SimulationEngine';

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

export interface EmbeddedEraseResult {
  success: boolean;
  logs: EmbeddedConsoleLogEntry[];
}

export interface EmbeddedResetResult {
  success: boolean;
  logs: EmbeddedConsoleLogEntry[];
}

/**
 * Interface representing the Toolchain Abstraction Layer for Embedded systems.
 */
export interface IEmbeddedToolchainAdapter {
  build(project: EmbeddedProject, device: DeviceConfig, programmer: ProgrammerConfig): Promise<EmbeddedBuildResult>;
  flash(project: EmbeddedProject, device: DeviceConfig, programmer: ProgrammerConfig, progressCallback: (p: number) => void): Promise<EmbeddedFlashResult>;
  erase(project: EmbeddedProject, device: DeviceConfig, programmer: ProgrammerConfig): Promise<EmbeddedEraseResult>;
  reset(project: EmbeddedProject, device: DeviceConfig, programmer: ProgrammerConfig): Promise<EmbeddedResetResult>;
}

export class EmbeddedToolchainAdapter implements IEmbeddedToolchainAdapter {
  
  private handleOfflineError(err: any): void {
    if (err.message === 'Engineering Kernel Offline' || err.message?.includes('Offline')) {
      try {
        const ws = SimulationEngine.getInstance().getContext()?.workspace;
        if (ws) {
          if (typeof (ws as any).showToast === 'function') {
            (ws as any).showToast('Engineering Kernel Offline', 'error');
          } else if (typeof ws.emit === 'function') {
            ws.emit('showToast' as any, { message: 'Engineering Kernel Offline', type: 'error' });
          }
        }
      } catch (e) {
        console.warn('Could not trigger toast for offline kernel:', e);
      }
    }
  }

  /**
   * Compiles the source files using the device and programmer configurations.
   */
  public async build(
    project: EmbeddedProject, 
    device: DeviceConfig, 
    programmer: ProgrammerConfig
  ): Promise<EmbeddedBuildResult> {
    try {
      const kernel = EngineeringKernel.getInstance();
      const res = await kernel.embeddedService.compileFirmware({ project, device, programmer });
      return {
        success: res.status === 'Completed',
        logs: (res.logs || []) as EmbeddedConsoleLogEntry[],
        binarySize: res.result?.binarySize || 0,
        flashPercentage: res.result?.flashPercentage || 0
      };
    } catch (err: any) {
      this.handleOfflineError(err);
      return {
        success: false,
        logs: [{
          timestamp: new Date().toLocaleTimeString() + '.' + String(Date.now() % 1000).padStart(3, '0'),
          text: `[ERROR] ${err.message || 'Engineering Kernel Offline'}`,
          type: 'error'
        }],
        binarySize: 0,
        flashPercentage: 0
      };
    }
  }

  /**
   * Flashes the compiled binary to the device using the selected programmer.
   */
  public async flash(
    project: EmbeddedProject,
    device: DeviceConfig,
    programmer: ProgrammerConfig,
    progressCallback: (p: number) => void
  ): Promise<EmbeddedFlashResult> {
    try {
      const kernel = EngineeringKernel.getInstance();
      
      const onProgress = (data: any) => {
        if (data && typeof data.progress === 'number') {
          progressCallback(data.progress);
        }
      };
      
      kernel.subscribe('progress', onProgress);
      
      const res = await kernel.embeddedService.flashFirmware({ project, device, programmer });
      
      kernel.unsubscribe('progress', onProgress);
      
      return {
        success: res.status === 'Completed',
        logs: (res.logs || []) as EmbeddedConsoleLogEntry[]
      };
    } catch (err: any) {
      this.handleOfflineError(err);
      return {
        success: false,
        logs: [{
          timestamp: new Date().toLocaleTimeString() + '.' + String(Date.now() % 1000).padStart(3, '0'),
          text: `[ERROR] ${err.message || 'Engineering Kernel Offline'}`,
          type: 'error'
        }]
      };
    }
  }

  /**
   * Erases the flash of the target device.
   */
  public async erase(
    project: EmbeddedProject,
    device: DeviceConfig,
    programmer: ProgrammerConfig
  ): Promise<EmbeddedEraseResult> {
    try {
      const kernel = EngineeringKernel.getInstance();
      const res = await kernel.embeddedService.erase(project, device, programmer);
      return {
        success: res.status === 'Completed',
        logs: (res.logs || []) as EmbeddedConsoleLogEntry[]
      };
    } catch (err: any) {
      this.handleOfflineError(err);
      return {
        success: false,
        logs: [{
          timestamp: new Date().toLocaleTimeString() + '.' + String(Date.now() % 1000).padStart(3, '0'),
          text: `[ERROR] ${err.message || 'Engineering Kernel Offline'}`,
          type: 'error'
        }]
      };
    }
  }

  /**
   * Resets the target device.
   */
  public async reset(
    project: EmbeddedProject,
    device: DeviceConfig,
    programmer: ProgrammerConfig
  ): Promise<EmbeddedResetResult> {
    try {
      const kernel = EngineeringKernel.getInstance();
      const res = await kernel.embeddedService.reset(project, device, programmer);
      return {
        success: res.status === 'Completed',
        logs: (res.logs || []) as EmbeddedConsoleLogEntry[]
      };
    } catch (err: any) {
      this.handleOfflineError(err);
      return {
        success: false,
        logs: [{
          timestamp: new Date().toLocaleTimeString() + '.' + String(Date.now() % 1000).padStart(3, '0'),
          text: `[ERROR] ${err.message || 'Engineering Kernel Offline'}`,
          type: 'error'
        }]
      };
    }
  }
}
