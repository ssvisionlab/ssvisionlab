import React, { createContext, useContext, useState, ReactNode, useCallback } from 'react';
import { EngineeringKernel } from '../../../core/kernel/EngineeringKernel';
import { FPGAProject, HDLFile } from '../../panels/FPGAPlatform/types';
import { usePerspectiveStore } from '../../../core/state/usePerspectiveStore';
import { useProjectStore } from '../../../core/state/useProjectStore';
import { FPGAToolchainAdapter } from '../../../core/tal/FPGAToolchainAdapter';
import { VCDParser } from '../../../core/tal/vcdParser';

export interface JobState {
  status: 'idle' | 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  stage: string;
  logs: Array<{ timestamp: string; type: 'info' | 'warning' | 'error' | 'success'; text: string; tabId?: string }>;
}

export interface FPGAWorkbenchState {
  // Shared Project State
  project: FPGAProject | null;
  setProject: React.Dispatch<React.SetStateAction<FPGAProject | null>>;

  // Project dialog controls (for toolbar)
  showNewProjectDialog: boolean;
  openNewProjectDialog: () => void;
  closeNewProjectDialog: () => void;

  showRenameDialog: boolean;
  openRenameDialog: () => void;
  closeRenameDialog: () => void;

  // Selection State
  selectedSignal: string | null;
  setSelectedSignal: (signal: string | null) => void;
  selectedModule: string | null;
  setSelectedModule: (module: string | null) => void;
  selectedPin: string | null;
  setSelectedPin: (pin: string | null) => void;

  // Job Monitor State
  activeJob: JobState;
  setActiveJob: React.Dispatch<React.SetStateAction<JobState>>;
  appendLog: (text: string, type?: 'info'|'warning'|'error'|'success', tabId?: string) => void;

  // Waveform State
  waveformSignals: any[];
  setWaveformSignals: React.Dispatch<React.SetStateAction<any[]>>;
  waveformDurationNs: number;
  setWaveformDurationNs: React.Dispatch<React.SetStateAction<number>>;
  vcdContent: string;
  setVcdContent: React.Dispatch<React.SetStateAction<string>>;

  // Action Handlers
  handleCompile: () => Promise<void>;
  handleSimulate: () => Promise<void>;
  handleSynthesize: () => Promise<void>;
  handlePlaceAndRoute: () => Promise<void>;
  handleProgram: () => Promise<void>;
  handleSave: () => Promise<void>;
  handleRename: (newName: string) => void;

  syncWorkspaceFiles: () => Promise<void>;
}

const FPGAWorkbenchContext = createContext<FPGAWorkbenchState | null>(null);

// ── Default project created when the workbench first opens ───────────────────
function makeDefaultProject(): FPGAProject {
  const id = `fpga_${Date.now()}`;
  return {
    id,
    name: 'Untitled Project',
    boardId: 'basys3',
    componentId: '',
    files: {
      'hdl/top.v': {
        name: 'top.v',
        path: 'hdl/top.v',
        content: `\`timescale 1ns / 1ps

module top (
    input  wire clk,
    input  wire [15:0] sw,
    output wire [15:0] led
);

  // TODO: Implement your design here
  assign led = sw;

endmodule
`,
        language: 'verilog',
        isDirty: false,
      } as HDLFile,
      'hdl/top_tb.v': {
        name: 'top_tb.v',
        path: 'hdl/top_tb.v',
        content: `\`timescale 1ns / 1ps

module top_tb;
  reg  clk = 0;
  reg  [15:0] sw = 0;
  wire [15:0] led;

  top uut (
    .clk (clk),
    .sw  (sw),
    .led (led)
  );

  always #5 clk = ~clk;  // 100 MHz

  initial begin
    $dumpfile("simulation.vcd");
    $dumpvars(0, top_tb);
    #10  sw = 16'hABCD;
    #100 sw = 16'h0000;
    #50  $finish;
  end
endmodule
`,
        language: 'verilog',
        isDirty: false,
        isTestbench: true,
      } as HDLFile,
    },
    activeFilePath: 'hdl/top.v',
    openFilePaths: ['hdl/top.v', 'hdl/top_tb.v'],
    settings: {
      optimization: 'balanced',
      timescale: '1ns/1ps',
      maxDurationNs: 1000,
      frequencyHz: 100_000_000,
    },
  };
}

export const FPGAWorkbenchProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // Start with a default project so the workbench is never empty
  const [project, setProject] = useState<FPGAProject | null>(makeDefaultProject);

  const [showNewProjectDialog, setShowNewProjectDialog] = useState(false);
  const [showRenameDialog, setShowRenameDialog] = useState(false);

  const [selectedSignal, setSelectedSignal] = useState<string | null>(null);
  const [selectedModule, setSelectedModule] = useState<string | null>(null);
  const [selectedPin, setSelectedPin] = useState<string | null>(null);

  const [activeJob, setActiveJob] = useState<JobState>({
    status: 'idle',
    progress: 0,
    stage: 'None',
    logs: []
  });

  const [waveformSignals, setWaveformSignals] = useState<any[]>([]);
  const [waveformDurationNs, setWaveformDurationNs] = useState<number>(1000);
  const [vcdContent, setVcdContent] = useState<string>('');

  const setProjectName = useProjectStore(state => state.setProjectName);

  const appendLog = useCallback((
    text: string,
    type: 'info'|'warning'|'error'|'success' = 'info',
    tabId: string = 'system'
  ) => {
    setActiveJob(prev => ({
      ...prev,
      logs: [...prev.logs, { timestamp: new Date().toISOString(), type, text, tabId }]
    }));
  }, []);

  const openNewProjectDialog = useCallback(() => setShowNewProjectDialog(true), []);
  const closeNewProjectDialog = useCallback(() => setShowNewProjectDialog(false), []);
  const openRenameDialog = useCallback(() => setShowRenameDialog(true), []);
  const closeRenameDialog = useCallback(() => setShowRenameDialog(false), []);

  const handleRename = useCallback((newName: string) => {
    if (!newName.trim()) return;
    setProject(prev => prev ? { ...prev, name: newName.trim() } : prev);
    setProjectName(newName.trim());
  }, [setProjectName]);

  const { setActivePerspective, setActiveCanvasView } = usePerspectiveStore();

  const syncWorkspaceFiles = useCallback(async () => {
    if (!project) return;
    const kernel = EngineeringKernel.getInstance();
    try {
      const res = await kernel.projectService.loadProject({ projectId: project.id });
      const loadedFiles: Record<string, HDLFile> = {};
      (res.files || []).forEach((f: any) => {
        const ext = f.path.split('.').pop() || 'v';
        loadedFiles[f.path] = {
          name: f.path.split('/').pop() || f.path,
          path: f.path,
          content: f.content,
          language: ext as any
        };
      });
      setProject(prev => {
        if (!prev) return prev;
        return { ...prev, files: { ...prev.files, ...loadedFiles } };
      });
    } catch (e) {
      console.warn('[FPGAWorkbench] Backend offline – using local project state.', e);
    }
  }, [project]);

  const handleSave = useCallback(async () => {
    if (!project) return;
    const kernel = EngineeringKernel.getInstance();
    try {
      await kernel.projectService.saveProject({ project });
      appendLog('Project saved.', 'success', 'system');
    } catch (e: any) {
      appendLog(`Save failed: ${e.message}`, 'error', 'system');
    }
  }, [project, appendLog]);

  const executeJob = useCallback(async (
    stage: string,
    action: () => Promise<{ success: boolean; logs?: any[]; diagnostics?: any[]; signals?: any[]; metrics?: any }>
  ) => {
    if (!project) {
      appendLog('No active project. Create a project first.', 'error', 'system');
      return;
    }
    setActiveJob(prev => ({ ...prev, status: 'running', stage, progress: 10 }));
    appendLog(`Starting ${stage}...`, 'info', 'system');

    try {
      const res = await action();
      if (res.logs) {
        res.logs.forEach(l => appendLog(l.text, l.type, stage.toLowerCase()));
      }

      if (res.success) {
        setActiveJob(prev => ({ ...prev, status: 'completed', progress: 100 }));
        appendLog(`${stage} completed successfully.`, 'success', 'system');

        if (stage === 'Simulation' && 'signals' in res) {
          const simRes = res as any;
          setWaveformSignals(simRes.signals || []);
          if (simRes.vcdContent) {
            setVcdContent(simRes.vcdContent);
            const parsed = VCDParser.parse(simRes.vcdContent);
            setWaveformDurationNs(parsed.durationNs);
          }
        }
      } else {
        setActiveJob(prev => ({ ...prev, status: 'failed', progress: 100 }));
        appendLog(`${stage} failed.`, 'error', 'system');
      }
      await syncWorkspaceFiles();
    } catch (err: any) {
      setActiveJob(prev => ({ ...prev, status: 'failed', progress: 100 }));
      appendLog(`${stage} error: ${err.message}`, 'error', 'system');
    }
  }, [project, appendLog, syncWorkspaceFiles]);

  const toolchain = new FPGAToolchainAdapter();

  const handleCompile = useCallback(() => executeJob('Compile', async () => {
    setActivePerspective('hdl');
    return await toolchain.compile(project!);
  }), [project, executeJob, setActivePerspective]);

  const handleSimulate = useCallback(() => executeJob('Simulation', async () => {
    setActivePerspective('simulation');
    return await toolchain.simulate(project!);
  }), [project, executeJob, setActivePerspective]);

  const handleSynthesize = useCallback(() => executeJob('Synthesis', async () => {
    setActivePerspective('timing');
    setActiveCanvasView('rtl_viewer');
    return await toolchain.synthesize(project!);
  }), [project, executeJob, setActivePerspective, setActiveCanvasView]);

  const handlePlaceAndRoute = useCallback(() => executeJob('Place & Route', async () => {
    setActivePerspective('programming');
    setActiveCanvasView('pin_planner');
    return await toolchain.placeAndRoute(project!);
  }), [project, executeJob, setActivePerspective, setActiveCanvasView]);

  const handleProgram = useCallback(() => executeJob('Programming', async () => {
    setActivePerspective('board');
    return await toolchain.program(project!, (p) => {
      setActiveJob(prev => ({ ...prev, progress: p }));
    });
  }), [project, executeJob, setActivePerspective]);

  const value: FPGAWorkbenchState = {
    project,
    setProject,
    showNewProjectDialog,
    openNewProjectDialog,
    closeNewProjectDialog,
    showRenameDialog,
    openRenameDialog,
    closeRenameDialog,
    selectedSignal,
    setSelectedSignal,
    selectedModule,
    setSelectedModule,
    selectedPin,
    setSelectedPin,
    activeJob,
    setActiveJob,
    appendLog,
    handleCompile,
    handleSimulate,
    handleSynthesize,
    handlePlaceAndRoute,
    handleProgram,
    handleSave,
    handleRename,
    syncWorkspaceFiles,
    vcdContent,
    setVcdContent,
    waveformSignals,
    setWaveformSignals,
    waveformDurationNs,
    setWaveformDurationNs,

  };

  return (
    <FPGAWorkbenchContext.Provider value={value}>
      {children}
    </FPGAWorkbenchContext.Provider>
  );
};

export const useFPGAContext = () => {
  const context = useContext(FPGAWorkbenchContext);
  if (!context) {
    throw new Error('useFPGAContext must be used within an FPGAWorkbenchProvider');
  }
  return context;
};

/** Safe variant — returns null when called outside FPGAWorkbenchProvider (e.g. shell SideBar) */
export const useFPGAContextSafe = (): FPGAWorkbenchState | null => {
  return useContext(FPGAWorkbenchContext);
};
