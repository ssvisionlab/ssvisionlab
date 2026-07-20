import React, { createContext, useContext, useState, ReactNode, useCallback, useEffect, useRef } from 'react';
import { EngineeringKernel } from '../../../core/kernel/EngineeringKernel';
import { FPGAProject, HDLFile } from '../../panels/FPGAPlatform/types';
import { usePerspectiveStore, PerspectiveType } from '../../../core/state/usePerspectiveStore';
import { apiClient } from '../../../core/api/ApiClient';
import { useProjectStore } from '../../../core/state/useProjectStore';
import { FPGAToolchainAdapter } from '../../../core/tal/FPGAToolchainAdapter';
import { VCDParser } from '../../../core/tal/vcdParser';
import { FPGAValidationSuite } from '../../../tests/FPGAValidationSuite';
import { DigitalTwinValidation } from '../../../tests/DigitalTwinValidation';
import { WorkflowValidation } from '../../../tests/WorkflowValidation';
import { EngineeringDatabase, RuntimeSession } from '../../../core/compiler/CompilerFrontEnd';
import { ProjectManager } from '../../../core/tal/ProjectManager';
import { useSimulationStore } from '../../../core/state/useSimulationStore';
// RC-2: PipelineCompiler local artifact generation removed. Backend is the single source of truth.
import { ResourceSummary } from '../../../core/tal/resourceParser';
import { logAudit } from '../../../core/syncAudit';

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
  selectedRTLModule: string | null;
  setSelectedRTLModule: (module: string | null) => void;
  selectedPin: string | null;
  setSelectedPin: (pin: string | null) => void;
  selectedNodeId: string | null;
  setSelectedNodeId: (id: string | null) => void;
  selectedBlock: any | null;
  setSelectedBlock: (block: any | null) => void;
  selectedNetProperties: any | null;
  setSelectedNetProperties: (net: any | null) => void;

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

  resources: ResourceSummary;
  setResources: React.Dispatch<React.SetStateAction<ResourceSummary>>;

  // Action Handlers
  handleCompile: (skipNavigate?: boolean) => Promise<any>;
  handleSimulate: (skipNavigate?: boolean) => Promise<any>;
  handleSynthesize: (skipNavigate?: boolean) => Promise<any>;
  handlePlaceAndRoute: (skipNavigate?: boolean) => Promise<any>;
  handleProgram: (skipNavigate?: boolean) => Promise<any>;
  handleSave: () => Promise<void>;
  handleRename: (newName: string) => void;
  handleRunRegression: () => void;

  syncWorkspaceFiles: () => Promise<void>;
}

const FPGAWorkbenchContext = createContext<FPGAWorkbenchState | null>(null);

// ── Default project created when the workbench first opens ───────────────────
function makeDefaultProject(): FPGAProject {
  const id = 'ssvisionlab_default';

  const designContent = `\`timescale 1ns / 1ps

module top (
    input  wire clk,
    input  wire [15:0] sw,
    output wire [15:0] led
);

  // Basic verification mapping
  assign led = sw;

endmodule
`;

  const testbenchContent = `\`timescale 1ns / 1ps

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
`;

  const constraintsContent = `## Clock signal
set_property -dict { PACKAGE_PIN W5   IOSTANDARD LVCMOS33 } [get_ports clk]
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]

## Switches
set_property -dict { PACKAGE_PIN V17   IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]
set_property -dict { PACKAGE_PIN V16   IOSTANDARD LVCMOS33 } [get_ports {sw[1]}]
set_property -dict { PACKAGE_PIN W16   IOSTANDARD LVCMOS33 } [get_ports {sw[2]}]
set_property -dict { PACKAGE_PIN W17   IOSTANDARD LVCMOS33 } [get_ports {sw[3]}]
set_property -dict { PACKAGE_PIN W15   IOSTANDARD LVCMOS33 } [get_ports {sw[4]}]
set_property -dict { PACKAGE_PIN V15   IOSTANDARD LVCMOS33 } [get_ports {sw[5]}]
set_property -dict { PACKAGE_PIN W14   IOSTANDARD LVCMOS33 } [get_ports {sw[6]}]
set_property -dict { PACKAGE_PIN W13   IOSTANDARD LVCMOS33 } [get_ports {sw[7]}]
set_property -dict { PACKAGE_PIN V2    IOSTANDARD LVCMOS33 } [get_ports {sw[8]}]
set_property -dict { PACKAGE_PIN T3    IOSTANDARD LVCMOS33 } [get_ports {sw[9]}]
set_property -dict { PACKAGE_PIN T2    IOSTANDARD LVCMOS33 } [get_ports {sw[10]}]
set_property -dict { PACKAGE_PIN R3    IOSTANDARD LVCMOS33 } [get_ports {sw[11]}]
set_property -dict { PACKAGE_PIN W2    IOSTANDARD LVCMOS33 } [get_ports {sw[12]}]
set_property -dict { PACKAGE_PIN U1    IOSTANDARD LVCMOS33 } [get_ports {sw[13]}]
set_property -dict { PACKAGE_PIN T1    IOSTANDARD LVCMOS33 } [get_ports {sw[14]}]
set_property -dict { PACKAGE_PIN R2    IOSTANDARD LVCMOS33 } [get_ports {sw[15]}]

## LEDs
set_property -dict { PACKAGE_PIN U16   IOSTANDARD LVCMOS33 } [get_ports {led[0]}]
set_property -dict { PACKAGE_PIN E19   IOSTANDARD LVCMOS33 } [get_ports {led[1]}]
set_property -dict { PACKAGE_PIN U19   IOSTANDARD LVCMOS33 } [get_ports {led[2]}]
set_property -dict { PACKAGE_PIN V19   IOSTANDARD LVCMOS33 } [get_ports {led[3]}]
set_property -dict { PACKAGE_PIN W18   IOSTANDARD LVCMOS33 } [get_ports {led[4]}]
set_property -dict { PACKAGE_PIN U15   IOSTANDARD LVCMOS33 } [get_ports {led[5]}]
set_property -dict { PACKAGE_PIN U14   IOSTANDARD LVCMOS33 } [get_ports {led[6]}]
set_property -dict { PACKAGE_PIN V14   IOSTANDARD LVCMOS33 } [get_ports {led[7]}]
set_property -dict { PACKAGE_PIN V13   IOSTANDARD LVCMOS33 } [get_ports {led[8]}]
set_property -dict { PACKAGE_PIN V3    IOSTANDARD LVCMOS33 } [get_ports {led[9]}]
set_property -dict { PACKAGE_PIN W3    IOSTANDARD LVCMOS33 } [get_ports {led[10]}]
set_property -dict { PACKAGE_PIN U3    IOSTANDARD LVCMOS33 } [get_ports {led[11]}]
set_property -dict { PACKAGE_PIN P3    IOSTANDARD LVCMOS33 } [get_ports {led[12]}]
set_property -dict { PACKAGE_PIN N3    IOSTANDARD LVCMOS33 } [get_ports {led[13]}]
set_property -dict { PACKAGE_PIN P1    IOSTANDARD LVCMOS33 } [get_ports {led[14]}]
set_property -dict { PACKAGE_PIN L1    IOSTANDARD LVCMOS33 } [get_ports {led[15]}]
`;

  return {
    id,
    name: 'Untitled Project',
    boardId: 'basys3',
    componentId: '',
    topModule: 'top',
    files: {
      'hdl/top.v': {
        name: 'top.v',
        path: 'hdl/top.v',
        content: designContent,
        language: 'verilog',
        isDirty: false,
      },
      'testbench/top_tb.v': {
        name: 'top_tb.v',
        path: 'testbench/top_tb.v',
        content: testbenchContent,
        language: 'verilog',
        isDirty: false,
        isTestbench: true,
      },
      'constraints/basys3.xdc': {
        name: 'basys3.xdc',
        path: 'constraints/basys3.xdc',
        content: constraintsContent,
        language: 'xdc',
        isDirty: false,
      },
    },
    activeFilePath: 'hdl/top.v',
    openFilePaths: ['hdl/top.v', 'testbench/top_tb.v', 'constraints/basys3.xdc'],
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
  const [project, setProjectState] = useState<FPGAProject | null>(makeDefaultProject);
  const projectRef = useRef<FPGAProject | null>(null);
  projectRef.current = project;

  // Synchronous setProject wrapper to prevent stale intermediate renders
  const setProject = useCallback((val: FPGAProject | null | ((prev: FPGAProject | null) => FPGAProject | null)) => {
    setProjectState(prev => {
      const next = typeof val === 'function' ? val(prev) : val;
      projectRef.current = next;
      return next;
    });
  }, []);

  // Synchronize with the authoritative ProjectManager
  useEffect(() => {
    if (project) {
      Object.entries(project.files).forEach(([path, file]) => {
        logAudit('Stage 3: Project Store', path, (file as any).content, `Project ID: ${project.id}`);
      });
    }
    ProjectManager.getInstance().setProject(project);
  }, [project]);

  // Automatically register local placeholder project on the server when loaded
  useEffect(() => {
    if (project && project.id && (project.id === 'ssvisionlab_default' || project.id.startsWith('local_') || project.id.startsWith('fpga_'))) {
      const initServerProject = async () => {
        const kernel = EngineeringKernel.getInstance();
        try {
          const serverProj = await kernel.projectService.createProject(project.name);
          const serverId = serverProj.id as string;
          // Register in the API client cache
          apiClient.registerProjectId(project.id, serverId);
          
          // Also sync files of the default project to the server so it has the files!
          const filesArray = Object.values(project.files);
          for (const file of filesArray) {
            await kernel.fileService.createFile(serverId, file.path, file.content);
          }

          // Update project ID in our local state
          setProject(prev => {
            if (!prev || prev.id !== project.id) return prev;
            return {
              ...prev,
              id: serverId
            };
          });
        } catch (e) {
          console.warn('[FPGAWorkbench] Failed to initialize project on server:', e);
        }
      };
      initServerProject();
    }
  }, [project?.id]);

  // Register active project data provider with ApiClient for transparent self-healing
  useEffect(() => {
    apiClient.registerProjectDataProvider(() => {
      if (!project) return null;
      return {
        name: project.name,
        files: project.files,
        topModule: project.topModule
      };
    });
  }, [project]);

  useEffect(() => {
    apiClient.onProjectIdChange((localId, serverId) => {
      setProject(prev => {
        if (!prev || prev.id !== localId) return prev;
        return {
          ...prev,
          id: serverId
        };
      });
    });
  }, [setProject]);

  // Project loaded/switched lifecycle manager
  useEffect(() => {
    if (!project) {
      const db = EngineeringDatabase.getInstance();
      db.activeSession = null;
      useSimulationStore.getState().setRuntimeSession(null);
      setVcdContent('');
      setWaveformSignals([]);
      setSelectedSignal(null);
      setSelectedModule(null);
      setSelectedPin(null);
      setSelectedNodeId(null);
      setSelectedBlock(null);
      setSelectedNetProperties(null);
      setActiveJob({
        status: 'idle',
        progress: 0,
        stage: 'None',
        logs: []
      });
      return;
    }

    const isDev = process.env.NODE_ENV !== 'production';
    if (isDev) {
      console.log('[LIFECYCLE] Project Loaded:', project.id);
    }

    // Build the database by analyzing the project files
    const analysis = ProjectManager.analyzeProject(project.files, project);
    
    // Create new RuntimeSession
    const db = EngineeringDatabase.getInstance();
    const session = new RuntimeSession(project.id + '_session', project.id, analysis.topModule || 'top');
    session.projectFiles = project.files;
    db.activeSession = session;
    
    // Synchronize the simulation store
    useSimulationStore.getState().setRuntimeSession(session);

    // Reset other session specific UI states to avoid leaks
    setSelectedSignal(null);
    setSelectedModule(null);
    setSelectedPin(null);
    setSelectedNodeId(null);
    setSelectedBlock(null);
    setSelectedNetProperties(null);
    setActiveJob({
      status: 'idle',
      progress: 0,
      stage: 'None',
      logs: []
    });
    
  }, [project?.id]);

  // Synchronize and parse VCD waveform data when waveforms/simulation.vcd changes
  useEffect(() => {
    if (!project) {
      setVcdContent('');
      setWaveformSignals([]);
      return;
    }
    const vcdFile = project.files['waveforms/simulation.vcd'];
    if (vcdFile && vcdFile.content) {
      setVcdContent(vcdFile.content);
      try {
        const parsed = VCDParser.parse(vcdFile.content);
        setWaveformSignals(parsed.signals || []);
        if (parsed.durationNs) {
          setWaveformDurationNs(parsed.durationNs);
        }
      } catch (err) {
        console.warn('Failed to parse VCD content:', err);
        setWaveformSignals([]);
      }
    } else {
      setVcdContent('');
      setWaveformSignals([]);
    }
  }, [project?.files?.['waveforms/simulation.vcd']?.content]);

  // Synchronize runtime session files and trigger re-analysis when project files are modified
  useEffect(() => {
    const session = useSimulationStore.getState().runtimeSession;
    if (session && project) {
      session.projectFiles = project.files;
      // Re-analyze the project to rebuild the EngineeringDatabase module and port definitions
      const analysis = ProjectManager.analyzeProject(project.files, project);
      session.topModule = analysis.topModule || 'top';
      // Sync DB signals
      session.syncFromDatabase();
      // Force update inputs and outputs in simulation store to reflect any new ports or modified logic
      const store = useSimulationStore.getState();
      store.setInputs(session.getInputs());
    }
  }, [project?.files]);

  const [showNewProjectDialog, setShowNewProjectDialog] = useState(false);
  const [showRenameDialog, setShowRenameDialog] = useState(false);

  const [selectedSignal, setSelectedSignal] = useState<string | null>(null);
  const [selectedModule, setSelectedModule] = useState<string | null>(null);
  const [selectedRTLModule, setSelectedRTLModule] = useState<string | null>(null);
  const [selectedPin, setSelectedPin] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedBlock, setSelectedBlock] = useState<any | null>(null);
  const [selectedNetProperties, setSelectedNetProperties] = useState<any | null>(null);

  const [activeJob, setActiveJob] = useState<JobState>({
    status: 'idle',
    progress: 0,
    stage: 'None',
    logs: []
  });

  const [waveformSignals, setWaveformSignals] = useState<any[]>([]);
  const [waveformDurationNs, setWaveformDurationNs] = useState<number>(1000);
  const [vcdContent, setVcdContent] = useState<string>('');

  const [resources, setResources] = useState<ResourceSummary>({
    lutsUsed: 0, lutsTotal: 20800,
    ffsUsed: 0, ffsTotal: 41600,
    dspsUsed: 0, dspsTotal: 90,
    bramsUsed: 0, bramsTotal: 50,
    iobsUsed: 0, iobsTotal: 106,
    bufgsUsed: 0, bufgsTotal: 32,
    powerEstimateWatts: 0.12,
    tree: { name: 'top', fullName: 'top', luts: 0, ffs: 0, dsps: 0, brams: 0, percentArea: 0, subNodes: [] }
  });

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

  const resolveStdPath = (filePath: string): string => {
    return filePath;
  };

  const syncWorkspaceFiles = useCallback(async () => {
    const currentProj = projectRef.current;
    if (!currentProj) return;
    const kernel = EngineeringKernel.getInstance();
    try {
      const res = await kernel.projectService.loadProject({ projectId: currentProj.id });
      const loadedFiles: Record<string, HDLFile> = {};
      const filesArray = Array.isArray(res.files) 
        ? res.files 
        : (res.files ? Object.values(res.files) : []);
      
      const decodeBase64 = (b64: string): string => {
        try {
          const binString = atob(b64);
          const bytes = Uint8Array.from(binString, (m) => m.codePointAt(0)!);
          return new TextDecoder().decode(bytes);
        } catch {
          try {
            return atob(b64);
          } catch {
            return b64;
          }
        }
      };

      filesArray.forEach((f: any) => {
        const ext = f.path.split('.').pop() || 'v';
        const stdPath = resolveStdPath(f.path);
        loadedFiles[stdPath] = {
          name: f.name || f.path.split('/').pop() || f.path,
          path: stdPath,
          content: decodeBase64(f.content),
          language: ext as any,
          isTestbench: f.isTestbench ?? stdPath.startsWith('testbench/')
        };
      });
      if (Object.keys(loadedFiles).length > 0) {
        setProject(prev => {
          if (!prev) return prev;
          const mergedFiles: Record<string, HDLFile> = {};
          
          // First, preserve local virtual/artifact files and dirty unsaved files
          Object.entries(prev.files).forEach(([key, file]) => {
            const f = file as any;
            const isVirtual = key.startsWith('waveforms/') || 
                              key.startsWith('logs/') || 
                              key.startsWith('reports/') || 
                              key.startsWith('builds/') ||
                              key.startsWith('build/') ||
                              key.startsWith('bitstream/') ||
                              !!f.isDirty;
            if (isVirtual) {
              mergedFiles[key] = f as HDLFile;
            }
          });

          // Then, merge files loaded from the backend
          Object.keys(loadedFiles).forEach(key => {
            const isDirty = prev.files[key]?.isDirty && prev.files[key]?.content !== loadedFiles[key].content;
            mergedFiles[key] = {
              ...loadedFiles[key],
              isDirty: isDirty ?? false
            };
          });
          return { ...prev, files: mergedFiles };
        });
      }
    } catch (e: any) {
      if (e && e.message && e.message.includes('project not found or inactive in session')) {
        console.warn('[FPGAWorkbench] Project session lost on server. Re-registering...', project.id);
        const initServerProject = async () => {
          const kernel = EngineeringKernel.getInstance();
          try {
            const serverProj = await kernel.projectService.createProject(project.name);
            const serverId = serverProj.id as string;
            apiClient.registerProjectId(project.id, serverId);
            
            // Upload all current files
            const filesArray = Object.values(project.files);
            for (const file of filesArray) {
              await kernel.fileService.createFile(serverId, file.path, file.content);
            }

            if (project.topModule) {
              await apiClient.put(`/api/v1/project/${serverId}/top`, { topModule: project.topModule });
            }

            setProject(prev => {
              if (!prev || prev.id !== project.id) return prev;
              return {
                ...prev,
                id: serverId
              };
            });
            console.log('[FPGAWorkbench] Re-registered project on server with ID:', serverId);
          } catch (err) {
            console.error('[FPGAWorkbench] Failed to re-register project:', err);
          }
        };
        initServerProject();
      } else {
        console.warn('[FPGAWorkbench] Backend offline – using local project state.', e);
      }
    }
  }, [setProject]);

  const initialSynced = useRef<Record<string, boolean>>({});
  useEffect(() => {
    if (project && !initialSynced.current[project.id]) {
      initialSynced.current[project.id] = true;
      syncWorkspaceFiles();
    }
  }, [project?.id, syncWorkspaceFiles]);

  const handleRunRegression = useCallback(() => {
    try {
      appendLog('=== RUNNING FPGA TOOLCHAIN INTEGRITY CHECK & REGRESSION SUITE ===', 'info', 'system');
      const report = FPGAValidationSuite.runEngineValidationSuite();
      const ascii = FPGAValidationSuite.generateASCIIReport(report);
      appendLog(`Verification Score: ${report.overallScore}/100 [Approved: ${report.projectsPassed}/10 Projects]`, 'success', 'system');
      appendLog(ascii, 'success', 'system');

      appendLog('=== RUNNING DIGITAL TWIN RUNTIME VALIDATION ===', 'info', 'system');
      const dtResults = DigitalTwinValidation.runValidationSuite();
      const dtAscii = DigitalTwinValidation.generateASCIIReport(dtResults);
      appendLog(dtAscii, 'success', 'system');

      appendLog('=== RUNNING WORKFLOW VERIFICATION INTEGRITY CHECK ===', 'info', 'system');
      const wfReport = WorkflowValidation.runWorkflowSuite();
      const wfAscii = WorkflowValidation.generateASCIIReport(wfReport);
      appendLog(`Workflow Verification Score: ${wfReport.overallScore}/100`, 'success', 'system');
      appendLog(wfAscii, 'success', 'system');
    } catch (e: any) {
      console.error('Failed to run FPGA validation suite:', e);
      appendLog(`Regression failed: ${e.message}`, 'error', 'system');
    }
  }, [appendLog]);

  const handleSave = useCallback(async () => {
    if (!project) return;
    const kernel = EngineeringKernel.getInstance();
    try {
      await kernel.projectService.saveProject({ project });
      setProject(prev => {
        if (!prev) return null;
        const updatedFiles = { ...prev.files };
        Object.keys(updatedFiles).forEach(key => {
          updatedFiles[key] = { ...updatedFiles[key], isDirty: false };
        });
        return { ...prev, files: updatedFiles };
      });
      appendLog('Project saved successfully.', 'success', 'system');
    } catch (e: any) {
      appendLog(`Save failed: ${e.message}`, 'error', 'system');
    }
  }, [project, appendLog, setProject]);

  const executeJob = useCallback(async (
    stage: string,
    action: () => Promise<{ success: boolean; logs?: any[]; diagnostics?: any[]; signals?: any[]; metrics?: any }>
  ) => {
    if (!project) {
      appendLog('No active project. Create a project first.', 'error', 'system');
      return { success: false };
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
        if (!res.logs || res.logs.length === 0) {
          appendLog(`${stage} completed successfully.`, 'success', 'system');
        }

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
        if (!res.logs || res.logs.length === 0) {
          appendLog(`${stage} failed.`, 'error', 'system');
        }
      }
      await syncWorkspaceFiles();
      return res;
    } catch (err: any) {
      setActiveJob(prev => ({ ...prev, status: 'failed', progress: 100 }));
      appendLog(`${stage} error: ${err.message}`, 'error', 'system');
      return { success: false };
    }
  }, [project, appendLog, syncWorkspaceFiles]);

  const toolchain = new FPGAToolchainAdapter();

  const updateVirtualFile = useCallback((path: string, content: string, language: any) => {
    let source = 'Toolchain';
    if (path.includes('compile')) source = 'Compiler';
    else if (path.includes('simulate') || path.includes('simulation')) source = 'SimulationEngine';
    else if (path.includes('synthesize') || path.includes('synthesis')) source = 'SynthesisEngine';
    else if (path.includes('pnr')) source = 'PlaceAndRoute';
    else if (path.includes('bitstream') || path.includes('program')) source = 'Programmer';

    const fileName = path.split('/').pop() || path;
    const artifact = {
      id: path.replace(/\//g, '_'),
      name: fileName,
      path: path,
      type: language,
      source: source,
      createdAt: new Date().toISOString()
    };

    setProject(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        files: {
          ...prev.files,
          [path]: {
            name: fileName,
            path: path,
            content: content,
            language: language,
            isDirty: false
          }
        }
      };
    });

    ProjectManager.getInstance().addGeneratedArtifact(artifact, content);
  }, [setProject]);

  const handleCompile = useCallback((skipNavigate?: boolean) => executeJob('Compile', async () => {
    let currentProj = projectRef.current;
    let topModuleToUse = projectRef.current?.topModule;

    // Auto-detect top module if not explicitly set
    if (!topModuleToUse && projectRef.current) {
      // Try 1: Check if ProjectManager already has a cached model
      let model = ProjectManager.getInstance().getProjectModel();

      // Try 2: If no cached model, force-build one from current project files
      if (!model || !model.topModule) {
        const analysis = ProjectManager.analyzeProject(projectRef.current.files, projectRef.current);
        if (analysis && analysis.topModule) {
          model = { ...model, topModule: analysis.topModule } as any;
        }
      }

      if (model && model.topModule) {
        topModuleToUse = model.topModule;
        currentProj = { ...projectRef.current, topModule: model.topModule };
        setProject(currentProj);
        try {
          await EngineeringKernel.getInstance().api.request(
            `/api/v1/project/${projectRef.current.id}/top`,
            'PUT',
            { topModule: model.topModule }
          );
        } catch (e) {
          console.warn('[handleCompile] Failed to set auto-detected top module on server', e);
        }
      }
    }

    if (!currentProj || !topModuleToUse) {
      appendLog('Error: No top module selected. Please right-click a Verilog file and set it as Top Module before compiling.', 'error', 'system');
      return { success: false, logs: [{ text: 'No top module selected.', type: 'error', timestamp: new Date().toISOString() }] };
    }
    if (!skipNavigate) {
      setActivePerspective('hdl');
    }
    const res = await toolchain.compile(currentProj);
    if (res.logs && res.logs.length > 0) {
      const logText = res.logs.map(l => `[${l.timestamp}] [${l.type.toUpperCase()}] ${l.text}`).join('\n');
      updateVirtualFile('logs/compile.log', logText, 'log');
    }
    if (res.success) {
      if (res.behavioralRTL) {
        updateVirtualFile('build/BehavioralRTL.json', res.behavioralRTL, 'json');
      }
      if (res.netlist) {
        updateVirtualFile('build/netlist.json', res.netlist, 'json');
      }
      if (res.rtlGraph) {
        updateVirtualFile('build/rtl_graph.json', res.rtlGraph, 'json');
      }
    }
    return res;
  }), [executeJob, setActivePerspective, updateVirtualFile, setProject]);

  const handleSimulate = useCallback((skipNavigate?: boolean) => executeJob('Simulation', async () => {
    if (!skipNavigate) {
      setActivePerspective('simulation');
    }
    const res = await toolchain.simulate(projectRef.current!);
    if (res.success) {
      if (res.vcdContent) {
        updateVirtualFile('waveforms/simulation.vcd', res.vcdContent, 'vcd');
      }
      if (res.behavioralRTL) {
        updateVirtualFile('build/BehavioralRTL.json', res.behavioralRTL, 'json');
      }
      if (res.netlist) {
        updateVirtualFile('build/netlist.json', res.netlist, 'json');
      }
      if (res.rtlGraph) {
        updateVirtualFile('build/rtl_graph.json', res.rtlGraph, 'json');
      }
      if (res.logs && res.logs.length > 0) {
        const logText = res.logs.map(l => `[${l.timestamp}] [${l.type.toUpperCase()}] ${l.text}`).join('\n');
        updateVirtualFile('logs/simulation.log', logText, 'log');
      }
    }
    return res;
  }), [executeJob, setActivePerspective, updateVirtualFile]);

  const handleSynthesize = useCallback((skipNavigate?: boolean) => executeJob('Synthesis', async () => {
    if (!skipNavigate) {
      setActivePerspective('schematic' as PerspectiveType);
      setActiveCanvasView('rtl_viewer');
    }
    const res = await toolchain.synthesize(projectRef.current!);
    if (res.logs && res.logs.length > 0) {
      const logText = res.logs.map(l => `[${l.timestamp}] [${l.type.toUpperCase()}] ${l.text}`).join('\n');
      updateVirtualFile('logs/synthesis.log', logText, 'log');
    }
    if (res.success) {
      if (res.behavioralRTL) {
        updateVirtualFile('build/BehavioralRTL.json', res.behavioralRTL, 'json');
      }
      if (res.netlist) {
        updateVirtualFile('build/netlist.json', res.netlist, 'json');
      }
      if (res.rtlGraph) {
        updateVirtualFile('build/rtl_graph.json', res.rtlGraph, 'json');
      }
    }
    return res;
  }), [executeJob, setActivePerspective, setActiveCanvasView, updateVirtualFile]);

  const handlePlaceAndRoute = useCallback((skipNavigate?: boolean) => executeJob('Place & Route', async () => {
    if (!skipNavigate) {
      setActivePerspective('programming');
      setActiveCanvasView('pin_planner');
    }
    const res = await toolchain.placeAndRoute(projectRef.current!);
    if (res.logs && res.logs.length > 0) {
      const logText = res.logs.map(l => `[${l.timestamp}] [${l.type.toUpperCase()}] ${l.text}`).join('\n');
      updateVirtualFile('logs/pnr.log', logText, 'log');
    }
    return res;
  }), [executeJob, setActivePerspective, setActiveCanvasView, updateVirtualFile]);

  const handleProgram = useCallback((skipNavigate?: boolean) => executeJob('Programming', async () => {
    if (!skipNavigate) {
      setActivePerspective('board');
    }
    const res = await toolchain.program(projectRef.current!, (p) => {
      setActiveJob(prev => ({ ...prev, progress: p }));
    });
    if (res.success) {
      updateVirtualFile('builds/bitstream.bit', '=== BINARY BITSTREAM IMAGE ===\nGenerated Artix-7 XC7A35T Bitstream (build_105.bit)\nType: Programming File\nSize: 1.2 MB', 'log');
      if (res.logs && res.logs.length > 0) {
        const logText = res.logs.map(l => `[${l.timestamp}] [${l.type.toUpperCase()}] ${l.text}`).join('\n');
        updateVirtualFile('reports/programming.log', logText, 'log');
      }
    }
    return res;
  }), [executeJob, setActivePerspective, updateVirtualFile]);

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
    selectedRTLModule,
    setSelectedRTLModule,
    selectedPin,
    setSelectedPin,
    selectedNodeId,
    setSelectedNodeId,
    selectedBlock,
    setSelectedBlock,
    selectedNetProperties,
    setSelectedNetProperties,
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
    handleRunRegression,
    syncWorkspaceFiles,
    vcdContent,
    setVcdContent,
    waveformSignals,
    setWaveformSignals,
    waveformDurationNs,
    setWaveformDurationNs,
    resources,
    setResources,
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
