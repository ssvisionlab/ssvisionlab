import React, { useState, useEffect, useMemo } from 'react';
import { WorkspaceContextData } from '../../core/workspace/WorkspaceRegistry';
import { ProjectTree } from '../panels/FPGAPlatform/ProjectTree';
import { HDLEditor } from '../panels/FPGAPlatform/HDLEditor';
import { ConsolePanel } from '../panels/FPGAPlatform/ConsolePanel';
import { WaveformViewer } from '../panels/FPGAPlatform/WaveformViewer';
import { SynthesisDashboard } from '../panels/FPGAPlatform/SynthesisDashboard';
import { PlaceAndRoutePanel } from '../panels/FPGAPlatform/PlaceAndRoutePanel';
import { ProgrammingPanel } from '../panels/FPGAPlatform/ProgrammingPanel';
import { FPGAProject, ConsoleLogEntry, WaveformSignal, ResourceMetrics, HDLFile } from '../panels/FPGAPlatform/types';
import { FPGAToolchainAdapter } from '../../core/tal/FPGAToolchainAdapter';
import { EngineeringKernel } from '../../core/kernel/EngineeringKernel';
import { FolderTree, Code, Sliders, BarChart2, Compass, Usb, RotateCw, Play, Edit2, Trash2, Plus, RefreshCw, Download, Upload, Save } from 'lucide-react';

const INITIAL_FILES: Record<string, HDLFile> = {
  'hdl/top.v': {
    name: 'top.v',
    path: 'hdl/top.v',
    language: 'verilog',
    content: `// FPGA Top-Level Module: 2-Bit Logical Adder with Clock Registers
module top (
    input wire clk,
    input wire rst,
    input wire [1:0] sw,
    output reg [1:0] led
);

    reg [3:0] count;

    // Simple behavioral divider synchronous registers (100MHz to 1Hz approx simulation)
    always @(posedge clk or posedge rst) begin
        if (rst) begin
            count <= 4'b0000;
            led   <= 2'b00;
        end else begin
            count <= count + 1'b1;
            // Map logical logic values directly
            led[0] <= sw[0] ^ sw[1]; // XOR logic (Sum)
            led[1] <= sw[0] & sw[1]; // AND logic (Carry)
        end
    end

endmodule
`
  },
  'constraints/basys3.xdc': {
    name: 'basys3.xdc',
    path: 'constraints/basys3.xdc',
    language: 'xdc',
    content: `# Digilent Basys 3 Pin Constraints File (.xdc)
# System Clock oscillator
set_property -dict { PACKAGE_PIN W5   IOSTANDARD LVCMOS33 } [get_ports clk]
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]

# Slide Switches
set_property -dict { PACKAGE_PIN V17  IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]
set_property -dict { PACKAGE_PIN V16  IOSTANDARD LVCMOS33 } [get_ports {sw[1]}]

# Onboard Green LEDs
set_property -dict { PACKAGE_PIN U16  IOSTANDARD LVCMOS33 } [get_ports {led[0]}]
set_property -dict { PACKAGE_PIN E19  IOSTANDARD LVCMOS33 } [get_ports {led[1]}]
`
  }
};

const initialProjectState = (componentId: string, name: string): FPGAProject => ({
  id: `fpga_project_${componentId}`,
  name: name,
  boardId: 'basys3',
  componentId: componentId,
  files: { ...INITIAL_FILES },
  activeFilePath: 'hdl/top.v',
  openFilePaths: ['hdl/top.v', 'constraints/basys3.xdc'],
  settings: {
    optimization: 'balanced',
    timescale: '1ns/1ps',
    maxDurationNs: 1000,
    frequencyHz: 100000000
  }
});

export const FPGAWorkspace: React.FC<WorkspaceContextData> = ({
  workspace,
  triggerUpdate
}) => {
  const [toasts, setToasts] = useState<Array<{ id: string, message: string, type: 'info' | 'warning' | 'error' | 'success' }>>([]);
  const [cursorPosition, setCursorPosition] = useState({ line: 1, column: 1 });

  const showToast = (message: string, type: 'info' | 'warning' | 'error' | 'success' = 'info') => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 3000);
  };
  // Try to find any active Basys3 board or FPGA component on the canvas
  const canvasFPGA = useMemo(() => {
    return workspace.componentManager.getAllComponents().find(
      c => c.definitionId === 'basys3' || c.id.toLowerCase().includes('fpga') || c.id.toLowerCase().includes('basys')
    );
  }, [workspace, triggerUpdate]);

  const [project, setProject] = useState<FPGAProject>(() => {
    const compId = canvasFPGA ? canvasFPGA.id : 'virtual_basys3';
    const compName = canvasFPGA ? canvasFPGA.name : 'Virtual Basys3 Board';
    return initialProjectState(compId, compName);
  });

  const [diagnostics, setDiagnostics] = useState<any[]>([]);

  // Load project from backend on mount or when canvasFPGA changes
  useEffect(() => {
    const loadProjectFromBackend = async () => {
      const compId = canvasFPGA ? canvasFPGA.id : 'virtual_basys3';
      const compName = canvasFPGA ? canvasFPGA.name : 'Virtual Basys3 Board';
      const kernel = EngineeringKernel.getInstance();

      appendLog('toolchain', 'Contacting Engineering Kernel for project context...', 'info');

      try {
        const list = await kernel.api.listProjects();
        let targetProj = list.find((p: any) => p.name === compName || p.id === compId);

        if (!targetProj && list.length > 0) {
          targetProj = list[0];
        }

        if (!targetProj) {
          appendLog('toolchain', `No existing project found. Creating new project "${compName}" on backend...`, 'info');
          targetProj = await kernel.api.createProject(compName);
          
          const defaultProject = initialProjectState(targetProj.id, targetProj.name);
          await kernel.projectService.saveProject({ project: defaultProject });
          setProject(defaultProject);
          appendLog('toolchain', `Project "${compName}" created and initialized on backend.`, 'success');
        } else {
          appendLog('toolchain', `Found project "${targetProj.name}" on backend. Opening...`, 'info');
          const res = await kernel.projectService.loadProject({ projectId: targetProj.id });
          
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

          const finalFiles = Object.keys(loadedFiles).length > 0 ? loadedFiles : { ...INITIAL_FILES };

          setProject({
            id: res.project.id,
            name: res.project.name,
            boardId: 'basys3',
            componentId: compId,
            files: finalFiles,
            activeFilePath: Object.keys(finalFiles).includes('hdl/top.v') ? 'hdl/top.v' : Object.keys(finalFiles)[0] || null,
            openFilePaths: Object.keys(finalFiles).slice(0, 2),
            settings: {
              optimization: 'balanced',
              timescale: '1ns/1ps',
              maxDurationNs: 1000,
              frequencyHz: 100000000
            }
          });
          appendLog('toolchain', `Project "${targetProj.name}" loaded successfully from backend.`, 'success');
        }
      } catch (err: any) {
        appendLog('toolchain', `Failed to coordinate project with backend: ${err.message}. Using offline fallback.`, 'error');
      }
    };

    loadProjectFromBackend();
  }, [canvasFPGA]);

  const handleSaveProject = async () => {
    const kernel = EngineeringKernel.getInstance();
    appendLog('toolchain', 'Saving project workspace to backend...', 'info');
    showToast('Saving project to backend...', 'info');
    try {
      await kernel.projectService.saveProject({ project });
      setProject(prev => {
        const updatedFiles = { ...prev.files };
        Object.keys(updatedFiles).forEach(k => {
          updatedFiles[k] = { ...updatedFiles[k], isDirty: false };
        });
        return { ...prev, files: updatedFiles };
      });
      appendLog('toolchain', 'Project saved successfully to backend.', 'success');
      showToast('Project saved successfully', 'success');
    } catch (err: any) {
      appendLog('toolchain', `Failed to save project: ${err.message}`, 'error');
      showToast('Failed to save project: ' + err.message, 'error');
    }
  };

  // Keyboard shortcut Ctrl+S
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        handleSaveProject();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [project]);

  const [showArtifacts, setShowArtifacts] = useState(false);

  const syncWorkspaceFiles = async () => {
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

      setProject(prev => ({
        ...prev,
        files: { ...prev.files, ...loadedFiles }
      }));
    } catch (e) {
      console.warn('Failed to sync files from backend:', e);
    }
  };

  const downloadFile = (path: string, defaultName: string) => {
    const file = project.files[path];
    if (!file || !file.content) {
      appendLog('toolchain', `Artifact "${defaultName}" is not available yet. Run the corresponding toolchain stage first.`, 'warning');
      return;
    }
    const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = defaultName;
    link.click();
    URL.revokeObjectURL(url);
    appendLog('toolchain', `Downloaded ${defaultName} from backend workspace.`, 'success');
  };

  const [currentTab, setCurrentTab] = useState<'editor' | 'wave' | 'synth' | 'pnr' | 'program'>('editor');

  // Console Log States
  const [consoleLogs, setConsoleLogs] = useState<Record<string, ConsoleLogEntry[]>>({
    compile: [],
    simulation: [],
    programming: [],
    toolchain: [],
    error: []
  });

  // Action status indicators
  const [isCompiling, setIsCompiling] = useState(false);
  const [isCompiled, setIsCompiled] = useState(false);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [isSynthesized, setIsSynthesized] = useState(false);
  const [isRouting, setIsRouting] = useState(false);
  const [isRouted, setIsRouted] = useState(false);
  const [isProgramming, setIsProgramming] = useState(false);
  const [isProgrammed, setIsProgrammed] = useState(false);

  const [resourceMetrics, setResourceMetrics] = useState<ResourceMetrics | null>(null);
  const [vcdSignals, setVcdSignals] = useState<WaveformSignal[]>([]);

  const toolchain = useMemo(() => new FPGAToolchainAdapter(), []);

  const [isKernelConnected, setIsKernelConnected] = useState(false);

  const appendLog = (tabId: string, text: string, type: 'info' | 'warning' | 'error' | 'success' = 'info') => {
    const entry: ConsoleLogEntry = {
      timestamp: new Date().toLocaleTimeString() + '.' + String(Date.now() % 1000).padStart(3, '0'),
      text,
      type
    };
    setConsoleLogs(prev => {
      const updated = { ...prev };
      updated[tabId] = [...(updated[tabId] || []), entry];
      if (type === 'error' || type === 'warning') {
        updated['error'] = [...(updated['error'] || []), entry];
      }
      return updated;
    });
  };

  // Set initial logs on mount
  useEffect(() => {
    appendLog('compile', 'FPGA Developer Workspace Loaded successfully.', 'success');
    appendLog('compile', 'Double-click design files inside the Tree panel to edit or construct Verilog modules.', 'info');
  }, []);

  // Subscribe to websocket kernel status & logging
  useEffect(() => {
    const kernel = EngineeringKernel.getInstance();
    setIsKernelConnected(kernel.isConnected());

    const onStatusChange = (data: any) => {
      if (data && typeof data.connected === 'boolean') {
        setIsKernelConnected(data.connected);
      }
    };

    const onLog = (data: any) => {
      if (data && typeof data.text === 'string') {
        const tabId = data.tabId || 'toolchain';
        const type = data.type || 'info';
        appendLog(tabId, data.text, type);
      }
    };

    const onProgress = (data: any) => {
      if (data && typeof data.progress === 'number') {
        appendLog('toolchain', `Progress: ${data.progress}%`, 'info');
      }
    };

    const onError = (data: any) => {
      if (data && typeof data.text === 'string') {
        appendLog('error', data.text, 'error');
      }
    };

    kernel.subscribe('statusChange', onStatusChange);
    kernel.subscribe('log', onLog);
    kernel.subscribe('progress', onProgress);
    kernel.subscribe('error', onError);

    return () => {
      kernel.unsubscribe('statusChange', onStatusChange);
      kernel.unsubscribe('log', onLog);
      kernel.unsubscribe('progress', onProgress);
      kernel.unsubscribe('error', onError);
    };
  }, []);

  // Compile Trigger
  const handleCompile = async () => {
    setIsCompiling(true);
    setDiagnostics([]);
    appendLog('compile', 'Initiating RTL design compilation...', 'info');
    showToast('Initiating RTL compilation...', 'info');
    
    try {
      const res = await toolchain.compile(project);
      
      // Feed log lists back to consoles
      res.logs.forEach(l => appendLog('compile', l.text, l.type));
      res.logs.forEach(l => appendLog('toolchain', `[iverilog] ${l.text}`, l.type));

      if (res.diagnostics && res.diagnostics.length > 0) {
        setDiagnostics(res.diagnostics);
        appendLog('compile', `Compilation failed with ${res.diagnostics.length} diagnostic error(s).`, 'error');
        showToast('Compilation failed with diagnostic errors.', 'error');
      } else if (res.success) {
        appendLog('compile', 'RTL compilation successful. Design unit compiled.', 'success');
        showToast('RTL compilation successful', 'success');
      }

      setIsCompiled(res.success);
      await syncWorkspaceFiles();
    } catch (err: any) {
      appendLog('compile', `Compilation threw critical exception: ${err.message}`, 'error');
      showToast('Compilation crashed: ' + err.message, 'error');
    } finally {
      setIsCompiling(false);
    }
  };

  // Simulation Trigger
  const handleSimulation = async () => {
    appendLog('simulation', 'Spawning VCD logic simulation testbench...', 'info');
    showToast('Spawning VCD simulation testbench...', 'info');
    setCurrentTab('wave'); // auto switch to waveform viewer!
    
    try {
      const res = await toolchain.simulate(project);
      res.logs.forEach(l => appendLog('simulation', l.text, l.type));
      res.logs.forEach(l => appendLog('toolchain', `[vvp] ${l.text}`, l.type));

      if (res.success) {
        setVcdSignals(res.signals);
        appendLog('simulation', 'Waveform simulation trace parsed successfully. Visualizer loaded.', 'success');
        showToast('Simulation completed successfully', 'success');
      } else {
        appendLog('simulation', 'Simulation execution failed.', 'error');
        showToast('Simulation execution failed.', 'error');
      }
      await syncWorkspaceFiles();
    } catch (err: any) {
      appendLog('simulation', `Simulation crashed: ${err.message}`, 'error');
      showToast('Simulation crashed: ' + err.message, 'error');
    }
  };

  // Synthesis Trigger
  const handleSynthesis = async () => {
    setIsSynthesizing(true);
    setCurrentTab('synth');
    appendLog('compile', 'Initiating technology logic synthesis...', 'info');
    showToast('Initiating technology logic synthesis...', 'info');

    try {
      const res = await toolchain.synthesize(project);
      res.logs.forEach(l => appendLog('compile', l.text, l.type));
      res.logs.forEach(l => appendLog('toolchain', `[yosys] ${l.text}`, l.type));
      
      if (res.success) {
        setResourceMetrics(res.metrics);
        setIsSynthesized(true);
        showToast('Yosys synthesis completed successfully', 'success');
      } else {
        showToast('Yosys synthesis failed.', 'error');
      }
      await syncWorkspaceFiles();
    } catch (err: any) {
      appendLog('compile', `Yosys synthesis failed: ${err.message}`, 'error');
      showToast('Yosys synthesis failed: ' + err.message, 'error');
    } finally {
      setIsSynthesizing(false);
    }
  };

  // Place and Route Trigger
  const handlePNR = async () => {
    if (!isSynthesized) {
      appendLog('compile', 'Error: Synthesis must run before Place & Route layout solver.', 'error');
      showToast('Error: Run Synthesis first!', 'error');
      setCurrentTab('synth');
      return;
    }

    setIsRouting(true);
    setCurrentTab('pnr');
    appendLog('compile', 'Initiating nextpnr layout router solver...', 'info');
    showToast('Initiating nextpnr layout routing...', 'info');

    try {
      const res = await toolchain.placeAndRoute(project);
      res.logs.forEach(l => appendLog('compile', l.text, l.type));
      res.logs.forEach(l => appendLog('toolchain', `[nextpnr] ${l.text}`, l.type));

      if (res.success) {
        setIsRouted(true);
        showToast('nextpnr routing completed successfully', 'success');
      } else {
        showToast('nextpnr routing failed.', 'error');
      }
      await syncWorkspaceFiles();
    } catch (err: any) {
      appendLog('compile', `Place & Route aborted: ${err.message}`, 'error');
      showToast('Place & Route aborted: ' + err.message, 'error');
    } finally {
      setIsRouting(false);
    }
  };

  // Programming JTAG Board Trigger
  const handleProgramBoard = async (progressCallback: (p: number) => void) => {
    if (!isRouted) {
      appendLog('programming', 'Programming aborted: Layout routed design bitstream top.bit not found.', 'error');
      showToast('Error: Synthesize and Route the design first!', 'error');
      return;
    }

    setIsProgramming(true);
    setIsProgrammed(false);
    appendLog('programming', 'Connecting JTAG USB programmer...', 'info');
    showToast('Connecting JTAG USB programmer...', 'info');

    try {
      const res = await toolchain.program(project, progressCallback);
      res.logs.forEach(l => appendLog('programming', l.text, l.type));
      res.logs.forEach(l => appendLog('toolchain', `[openFPGALoader] ${l.text}`, l.type));

      setIsProgrammed(res.success);
      if (res.success) {
        showToast('Programming completed successfully. Twin running.', 'success');
      } else {
        showToast('Programming failed.', 'error');
      }
      await syncWorkspaceFiles();
    } catch (err: any) {
      appendLog('programming', `Programming flash failed: ${err.message}`, 'error');
      showToast('Programming failed: ' + err.message, 'error');
    } finally {
      setIsProgramming(false);
    }
  };

  // Clear Logs
  const handleClearLogs = (type: string) => {
    setConsoleLogs(prev => ({ ...prev, [type]: [] }));
  };

  // Select File to view
  const handleSelectFile = (path: string) => {
    setProject(prev => {
      const open = prev.openFilePaths.includes(path) 
        ? prev.openFilePaths 
        : [...prev.openFilePaths, path];
      return {
        ...prev,
        openFilePaths: open,
        activeFilePath: path
      };
    });
    setCurrentTab('editor'); // switch back to code tab
  };

  // Close open tab
  const handleCloseFile = (path: string) => {
    setProject(prev => {
      const open = prev.openFilePaths.filter(p => p !== path);
      let active = prev.activeFilePath;
      if (active === path) {
        active = open.length > 0 ? open[open.length - 1] : null;
      }
      return {
        ...prev,
        openFilePaths: open,
        activeFilePath: active
      };
    });
  };

  // Create physical file inside project
  const handleCreateFile = (path: string, content: string, isTestbench = false) => {
    const name = path.split('/').pop() || 'file.v';
    const ext = name.split('.').pop() || 'v';
    const file: HDLFile = {
      name,
      path,
      content,
      language: ext as any,
      isTestbench
    };
    setProject(prev => {
      const open = prev.openFilePaths.includes(path) ? prev.openFilePaths : [...prev.openFilePaths, path];
      return {
        ...prev,
        files: { ...prev.files, [path]: file },
        openFilePaths: open,
        activeFilePath: path
      };
    });
    appendLog('compile', `File created successfully: ${path}`, 'success');
  };

  // Delete file from project tree
  const handleDeleteFile = (path: string) => {
    setProject(prev => {
      const updatedFiles = { ...prev.files };
      delete updatedFiles[path];
      const open = prev.openFilePaths.filter(p => p !== path);
      let active = prev.activeFilePath;
      if (active === path) {
        active = open.length > 0 ? open[open.length - 1] : null;
      }
      return {
        ...prev,
        files: updatedFiles,
        openFilePaths: open,
        activeFilePath: active
      };
    });
    appendLog('compile', `File deleted: ${path}`, 'warning');
  };

  // Edit file contents
  const handleUpdateFile = (path: string, content: string) => {
    setProject(prev => {
      const file = prev.files[path];
      if (!file) return prev;
      return {
        ...prev,
        files: {
          ...prev.files,
          [path]: { ...file, content }
        }
      };
    });
    // Mark as dirty/uncompiled on any code edits
    if (path.endsWith('.v')) {
      setIsCompiled(false);
      setIsSynthesized(false);
      setIsRouted(false);
      setIsProgrammed(false);
    }
  };

  // Rename Project (F02)
  const handleRenameProject = () => {
    const newName = prompt('Enter new project name:', project.name);
    if (newName && newName.trim()) {
      setProject(prev => ({ ...prev, name: newName.trim() }));
      appendLog('compile', `Project renamed to: ${newName.trim()}`, 'info');
    }
  };

  // Reload / Reset Project (F02)
  const handleReloadProject = () => {
    if (confirm('Are you sure you want to reload/reset this project? This will restore all default files and discard unsaved edits.')) {
      const compId = canvasFPGA ? canvasFPGA.id : 'virtual_basys3';
      const compName = canvasFPGA ? canvasFPGA.name : 'Virtual Basys3 Board';
      const fresh = initialProjectState(compId, compName);
      setProject(fresh);
      appendLog('compile', 'Project reloaded to default template files.', 'warning');
    }
  };

  // Create / New Project (F02)
  const handleCreateProject = () => {
    const name = prompt('Enter name for the new FPGA project:', 'New FPGA Project');
    if (name && name.trim()) {
      const compId = canvasFPGA ? canvasFPGA.id : 'virtual_basys3';
      const fresh = initialProjectState(compId, name.trim());
      setProject(fresh);
      appendLog('compile', `Created new FPGA Project: ${name.trim()}`, 'success');
    }
  };

  // Delete Project (F02)
  const handleDeleteProject = () => {
    if (confirm('Are you sure you want to delete this project? This will reset all files and clear saved project data.')) {
      const compId = canvasFPGA ? canvasFPGA.id : 'virtual_basys3';
      const compName = canvasFPGA ? canvasFPGA.name : 'Virtual Basys3 Board';
      localStorage.removeItem(`ssvisionlab_fpga_project_${compId}`);
      const fresh = initialProjectState(compId, compName);
      setProject(fresh);
      appendLog('compile', 'Project deleted and reset to initial state.', 'error');
    }
  };

  // Export Workspace to JSON package (F15)
  const handleExportWorkspace = () => {
    try {
      const jsonStr = JSON.stringify(project, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `fpga_workspace_${project.name.toLowerCase().replace(/\s+/g, '_')}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      appendLog('compile', 'Workspace project files exported successfully.', 'success');
    } catch (e: any) {
      appendLog('compile', `Export failed: ${e.message}`, 'error');
    }
  };

  // Import Workspace from JSON package (F15)
  const handleImportWorkspace = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const imported = JSON.parse(event.target?.result as string);
        if (imported && imported.id && imported.files && imported.name) {
          // Keep componentId matched to prevent canvas mismatch
          const compId = canvasFPGA ? canvasFPGA.id : 'virtual_basys3';
          imported.componentId = compId;
          imported.id = `fpga_project_${compId}`;
          setProject(imported);
          appendLog('compile', `Workspace successfully imported: ${imported.name}`, 'success');
        } else {
          appendLog('compile', 'Invalid project schema: Missing required fields (id, name, files).', 'error');
        }
      } catch (err: any) {
        appendLog('compile', `Import failed: ${err.message}`, 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden text-slate-100 bg-[#02050a]" id="fpga-workspace-root">
      
      {/* Dynamic Build Controls & Settings panel header */}
      <div className="h-12 bg-[#050912] border-b border-slate-800 flex items-center justify-between px-4 shrink-0 select-none">
        
        {/* Linked component state badge */}
        <div className="flex items-center gap-3">
          <FolderTree className="text-sky-400" size={16} />
          <div className="flex flex-col gap-0.5">
            <h1 className="text-xs font-black text-white flex items-center gap-1.5 leading-none">
              FPGA PRO STUDIO
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-400 font-bold border border-sky-400/20 uppercase tracking-widest">
                Target: {project.name}
              </span>
            </h1>
            <span className="text-[9px] text-slate-500 font-bold font-mono">Xilinx Artix-7 RTL Compiler Host</span>
          </div>
          
          {/* Project Studio Management controls (F02, F15) */}
          <div className="flex items-center gap-1 ml-2 border-l border-slate-800 pl-3">
            <button 
              onClick={handleRenameProject}
              className="p-1 hover:bg-slate-800 text-slate-500 hover:text-sky-400 rounded border border-slate-800 bg-transparent cursor-pointer"
              title="Rename Project"
            >
              <Edit2 size={10} />
            </button>
            <button 
              onClick={handleCreateProject}
              className="p-1 hover:bg-slate-800 text-slate-500 hover:text-emerald-400 rounded border border-slate-800 bg-transparent cursor-pointer"
              title="Create New Project"
            >
              <Plus size={10} />
            </button>
            <button 
              onClick={handleReloadProject}
              className="p-1 hover:bg-slate-800 text-slate-500 hover:text-amber-400 rounded border border-slate-800 bg-transparent cursor-pointer"
              title="Reload/Reset default files"
            >
              <RefreshCw size={10} />
            </button>
            <button 
              onClick={handleDeleteProject}
              className="p-1 hover:bg-slate-800 text-slate-500 hover:text-rose-400 rounded border border-slate-800 bg-transparent cursor-pointer"
              title="Delete project state"
            >
              <Trash2 size={10} />
            </button>
            <div className="h-3 w-[1px] bg-slate-800 mx-1"></div>
            <button 
              onClick={handleSaveProject}
              className="p-1 hover:bg-slate-800 text-slate-500 hover:text-emerald-400 rounded border border-slate-850 bg-[#10b981]/15 text-emerald-400 cursor-pointer flex items-center gap-1 px-2 shrink-0"
              title="Save Project to Backend (Ctrl+S)"
            >
              <Save size={11} />
              <span className="text-[9px] uppercase font-black tracking-wider">Save</span>
            </button>
            <div className="h-3 w-[1px] bg-slate-800 mx-1"></div>
            <button 
              onClick={handleExportWorkspace}
              className="p-1 hover:bg-slate-800 text-slate-500 hover:text-sky-400 rounded border border-slate-800 bg-transparent cursor-pointer"
              title="Export Workspace package to JSON"
            >
              <Download size={10} />
            </button>
            <label className="p-1 hover:bg-slate-800 text-slate-500 hover:text-emerald-400 rounded border border-slate-800 bg-transparent cursor-pointer flex items-center justify-center mr-1">
              <Upload size={10} />
              <input 
                type="file" 
                accept=".json" 
                onChange={handleImportWorkspace} 
                className="hidden" 
              />
            </label>
            <div className="h-3 w-[1px] bg-slate-800 mx-1"></div>
            <div className="relative">
              <button 
                onClick={() => setShowArtifacts(!showArtifacts)}
                className={`p-1 rounded border border-slate-800 cursor-pointer flex items-center gap-1 px-2 shrink-0 transition-all ${showArtifacts ? 'bg-sky-500/10 text-sky-400 border-sky-500/20' : 'bg-transparent text-slate-500 hover:bg-slate-800 hover:text-sky-400'}`}
                title="Download compilation and toolchain artifacts"
              >
                <Download size={11} />
                <span className="text-[9px] uppercase font-black tracking-wider">Artifacts</span>
              </button>
              
              {showArtifacts && (
                <div className="absolute right-0 top-full mt-1.5 w-48 bg-[#050912] border border-slate-800 rounded-md shadow-2xl p-1 z-55 flex flex-col gap-0.5">
                  <div className="text-[8px] uppercase tracking-wider text-slate-500 font-black px-2 py-1 border-b border-slate-850 mb-1 font-sans">Available Outputs</div>
                  
                  <button 
                    onClick={() => { downloadFile('compile.log', 'compile.log'); setShowArtifacts(false); }}
                    className="w-full text-left px-2 py-1.5 hover:bg-slate-800/60 rounded text-[10px] font-mono text-slate-350 hover:text-white flex justify-between items-center bg-transparent border-none cursor-pointer"
                  >
                    <span>compile.log</span>
                    <span className="text-[8px] px-1 bg-slate-800 text-slate-500 rounded">Log</span>
                  </button>

                  <button 
                    onClick={() => { downloadFile('dump.vcd', 'dump.vcd'); setShowArtifacts(false); }}
                    className="w-full text-left px-2 py-1.5 hover:bg-slate-800/60 rounded text-[10px] font-mono text-slate-350 hover:text-white flex justify-between items-center bg-transparent border-none cursor-pointer"
                  >
                    <span>dump.vcd</span>
                    <span className="text-[8px] px-1 bg-amber-500/10 text-amber-400 rounded border border-amber-500/20">VCD</span>
                  </button>

                  <button 
                    onClick={() => { downloadFile('yosys.log', 'yosys.log'); setShowArtifacts(false); }}
                    className="w-full text-left px-2 py-1.5 hover:bg-slate-800/60 rounded text-[10px] font-mono text-slate-350 hover:text-white flex justify-between items-center bg-transparent border-none cursor-pointer"
                  >
                    <span>yosys.log</span>
                    <span className="text-[8px] px-1 bg-slate-800 text-slate-500 rounded">Log</span>
                  </button>

                  <button 
                    onClick={() => { downloadFile('netlist.json', 'netlist.json'); setShowArtifacts(false); }}
                    className="w-full text-left px-2 py-1.5 hover:bg-slate-800/60 rounded text-[10px] font-mono text-slate-350 hover:text-white flex justify-between items-center bg-transparent border-none cursor-pointer"
                  >
                    <span>netlist.json</span>
                    <span className="text-[8px] px-1 bg-purple-500/10 text-purple-400 rounded border border-purple-500/20">JSON</span>
                  </button>

                  <button 
                    onClick={() => { downloadFile('nextpnr.log', 'nextpnr.log'); setShowArtifacts(false); }}
                    className="w-full text-left px-2 py-1.5 hover:bg-slate-800/60 rounded text-[10px] font-mono text-slate-350 hover:text-white flex justify-between items-center bg-transparent border-none cursor-pointer"
                  >
                    <span>nextpnr.log</span>
                    <span className="text-[8px] px-1 bg-slate-800 text-slate-500 rounded">Log</span>
                  </button>

                  <button 
                    onClick={() => { downloadFile('pnr.asc', 'top.asc'); setShowArtifacts(false); }}
                    className="w-full text-left px-2 py-1.5 hover:bg-slate-800/60 rounded text-[10px] font-mono text-slate-350 hover:text-white flex justify-between items-center bg-transparent border-none cursor-pointer"
                  >
                    <span>top.asc</span>
                    <span className="text-[8px] px-1 bg-teal-500/10 text-teal-400 rounded border border-teal-500/20">ASC</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Action Controls for Compiler Toolchain */}
        <div className="flex items-center gap-2 font-bold">
          <button
            onClick={handleCompile}
            disabled={isCompiling}
            className={`px-3 py-1.5 rounded text-[10px] uppercase font-black tracking-wider transition-all flex items-center gap-1.5 cursor-pointer border-none ${isCompiled ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-slate-850 hover:bg-slate-800 text-slate-200 border border-slate-700'}`}
          >
            <RotateCw size={11} className={isCompiling ? 'animate-spin' : ''} />
            {isCompiling ? 'Compiling RTL...' : isCompiled ? 'RTL Compiled' : 'Compile RTL'}
          </button>

          <button
            onClick={handleSimulation}
            disabled={!isCompiled}
            className={`px-3 py-1.5 rounded text-[10px] uppercase font-black tracking-wider transition-all flex items-center gap-1.5 border-none ${!isCompiled ? 'bg-slate-800/40 text-slate-550 cursor-not-allowed border border-slate-800' : 'bg-amber-600 hover:bg-amber-500 text-white cursor-pointer'}`}
            title="Launch behavioral logic testbench simulation and load waveforms"
          >
            <Play size={11} />
            Simulate
          </button>

          <button
            onClick={handleSynthesis}
            disabled={!isCompiled || isSynthesizing}
            className={`px-3 py-1.5 rounded text-[10px] uppercase font-black tracking-wider transition-all flex items-center gap-1.5 border-none ${!isCompiled ? 'bg-slate-800/40 text-slate-550 cursor-not-allowed border border-slate-800' : isSynthesized ? 'bg-purple-500/10 text-purple-400 border border-purple-500/20 cursor-pointer' : 'bg-sky-600 hover:bg-sky-500 text-white cursor-pointer'}`}
          >
            <BarChart2 size={11} className={isSynthesizing ? 'animate-spin' : ''} />
            {isSynthesizing ? 'Synthesizing...' : isSynthesized ? 'Synthesized' : 'Synthesize'}
          </button>

          <button
            onClick={handlePNR}
            disabled={!isCompiled || !isSynthesized || isRouting}
            className={`px-3 py-1.5 rounded text-[10px] uppercase font-black tracking-wider transition-all flex items-center gap-1.5 border-none ${(!isCompiled || !isSynthesized) ? 'bg-slate-800/40 text-slate-550 cursor-not-allowed border border-slate-800' : isRouted ? 'bg-teal-500/10 text-teal-400 border border-teal-500/20 cursor-pointer' : 'bg-[#7c3aed] hover:bg-[#6d28d9] text-white cursor-pointer'}`}
          >
            <Compass size={11} className={isRouting ? 'animate-spin' : ''} />
            {isRouting ? 'Routing CLBs...' : isRouted ? 'Routed Layout' : 'Place & Route'}
          </button>
        </div>

      </div>

      {!isKernelConnected && (
        <div className="bg-amber-950/40 border-b border-amber-900/60 px-4 py-2 flex items-center justify-between text-amber-400 text-xs font-bold font-sans">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0" />
            <span>WebSocket Offline (REST API Fallback Active)</span>
          </div>
          <button
            onClick={async () => {
              appendLog('toolchain', 'Attempting to reconnect to Engineering Kernel WebSocket...', 'info');
              try {
                await EngineeringKernel.getInstance().connect();
                const connected = EngineeringKernel.getInstance().isConnected();
                setIsKernelConnected(connected);
                if (connected) {
                  appendLog('toolchain', 'Successfully connected to Engineering Kernel!', 'success');
                } else {
                  appendLog('toolchain', 'Could not establish connection to Engineering Kernel.', 'error');
                }
              } catch (err: any) {
                appendLog('toolchain', `Reconnection attempt failed: ${err.message}`, 'error');
              }
            }}
            className="px-2 py-0.5 rounded bg-rose-500/10 hover:bg-rose-500/25 border border-rose-500/20 text-rose-400 text-[10px] font-bold uppercase cursor-pointer transition-all"
          >
            Reconnect
          </button>
        </div>
      )}

      {/* Main split work panes */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* Left Side: Standard project tree structure */}
        <ProjectTree
          project={project}
          onSelectFile={handleSelectFile}
          onCreateFile={handleCreateFile}
          onDeleteFile={handleDeleteFile}
        />

        {/* Center/Right panes */}
        <div className="flex-1 flex flex-col overflow-hidden">
          
          {/* Middle Tabs Bar (Views picker) */}
          <div className="h-9 bg-[#04060b] border-b border-slate-800 flex items-center px-4 shrink-0 select-none">
            <div className="flex gap-4 h-full">
              
              <button
                onClick={() => setCurrentTab('editor')}
                className={`h-full px-2 text-[11px] font-bold border-none bg-transparent transition-all cursor-pointer flex items-center gap-1.5 ${currentTab === 'editor' ? 'text-sky-400 border-b-2 border-b-sky-500' : 'text-slate-500 hover:text-slate-300'}`}
              >
                <Code size={12} />
                <span>HDL Code Tabs</span>
              </button>

              <button
                onClick={() => isCompiled && setCurrentTab('wave')}
                disabled={!isCompiled}
                className={`h-full px-2 text-[11px] font-bold border-none bg-transparent transition-all flex items-center gap-1.5 ${!isCompiled ? 'text-slate-700 cursor-not-allowed' : 'cursor-pointer'} ${currentTab === 'wave' ? 'text-sky-400 border-b-2 border-b-sky-500' : 'text-slate-500 hover:text-slate-300'}`}
              >
                <Sliders size={12} />
                <span>Simulation Waveforms</span>
              </button>

              <button
                onClick={() => isCompiled && setCurrentTab('synth')}
                disabled={!isCompiled}
                className={`h-full px-2 text-[11px] font-bold border-none bg-transparent transition-all flex items-center gap-1.5 ${!isCompiled ? 'text-slate-700 cursor-not-allowed' : 'cursor-pointer'} ${currentTab === 'synth' ? 'text-sky-400 border-b-2 border-b-sky-500' : 'text-slate-500 hover:text-slate-300'}`}
              >
                <BarChart2 size={12} />
                <span>Yosys Synthesis</span>
              </button>

              <button
                onClick={() => isCompiled && isSynthesized && setCurrentTab('pnr')}
                disabled={!isCompiled || !isSynthesized}
                className={`h-full px-2 text-[11px] font-bold border-none bg-transparent transition-all flex items-center gap-1.5 ${(!isCompiled || !isSynthesized) ? 'text-slate-700 cursor-not-allowed' : 'cursor-pointer'} ${currentTab === 'pnr' ? 'text-sky-400 border-b-2 border-b-sky-500' : 'text-slate-500 hover:text-slate-300'}`}
              >
                <Compass size={12} />
                <span>nextpnr Place &amp; Route</span>
              </button>

              <button
                onClick={() => isCompiled && isSynthesized && isRouted && setCurrentTab('program')}
                disabled={!isCompiled || !isSynthesized || !isRouted}
                className={`h-full px-2 text-[11px] font-bold border-none bg-transparent transition-all flex items-center gap-1.5 ${(!isCompiled || !isSynthesized || !isRouted) ? 'text-slate-700 cursor-not-allowed' : 'cursor-pointer'} ${currentTab === 'program' ? 'text-sky-400 border-b-2 border-b-sky-500' : 'text-slate-500 hover:text-slate-300'}`}
              >
                <Usb size={12} />
                <span>Hardware Board Programmer</span>
              </button>

            </div>
          </div>

          {/* Core Panel Content renderer */}
          <div className="flex-1 overflow-hidden relative">
            {currentTab === 'editor' && (
              <HDLEditor
                project={project}
                diagnostics={diagnostics}
                onUpdateFile={handleUpdateFile}
                onCloseFile={handleCloseFile}
                onSelectFile={handleSelectFile}
                onCreateFile={handleCreateFile}
                onCursorPositionChange={(line, column) => setCursorPosition({ line, column })}
              />
            )}

            {currentTab === 'wave' && (
              <WaveformViewer
                signals={vcdSignals}
                durationNs={project.settings.maxDurationNs}
              />
            )}

            {currentTab === 'synth' && (
              <SynthesisDashboard
                isSynthesizing={isSynthesizing}
                isSynthesized={isSynthesized}
                metrics={resourceMetrics}
                onRunSynthesis={handleSynthesis}
                logs={consoleLogs.toolchain.map(l => l.text)}
              />
            )}

            {currentTab === 'pnr' && (
              <PlaceAndRoutePanel
                isRouting={isRouting}
                isRouted={isRouted}
                onRunPNR={handlePNR}
                logs={consoleLogs.toolchain.map(l => l.text)}
                constraintsFile="constraints/basys3.xdc"
              />
            )}

            {currentTab === 'program' && (
              <ProgrammingPanel
                isProgramming={isProgramming}
                isProgrammed={isProgrammed}
                onProgramBoard={handleProgramBoard}
                logs={consoleLogs.programming.map(l => l.text)}
                workspace={workspace}
                project={project}
                vcdSignals={vcdSignals}
                onVcdUpdate={setVcdSignals}
              />
            )}
          </div>

          {/* Bottom Console Panel logs engine */}
          <ConsolePanel
            logs={consoleLogs}
            onClearLogs={handleClearLogs}
          />

          {/* Sleek bottom status bar (F81) */}
          <div className="h-6 bg-[#03060a] border-t border-slate-900 flex items-center justify-between px-3 text-[10px] text-slate-500 font-mono select-none shrink-0 font-bold">
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1.5">
                <span className={`w-1.5 h-1.5 rounded-full ${isKernelConnected ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`} />
                KERNEL: {isKernelConnected ? 'CONNECTED' : 'DISCONNECTED'}
              </span>
              <span>|</span>
              <span>BOARD: {project.boardId.toUpperCase()}</span>
              <span>|</span>
              <span>TOOLCHAIN: iverilog + yosys + nextpnr</span>
            </div>
            
            <div className="flex items-center gap-3">
              {project.activeFilePath && (
                <>
                  <span className="text-sky-400">FILE: {project.activeFilePath}</span>
                  <span>|</span>
                  <span className="text-amber-400">LN {cursorPosition.line}, COL {cursorPosition.column}</span>
                  <span>|</span>
                </>
              )}
              <span>ENCODING: UTF-8</span>
              <span>|</span>
              <span>LF</span>
            </div>
          </div>

          {/* Toast notifications float list (F82) */}
          <div className="absolute top-12 right-6 flex flex-col gap-2 z-50 pointer-events-none">
            {toasts.map(t => (
              <div
                key={t.id}
                className={`px-4 py-2.5 rounded-lg shadow-2xl border text-xs font-semibold flex items-center gap-2 pointer-events-auto animate-slide-in transition-all ${
                  t.type === 'success' ? 'bg-emerald-950/90 text-emerald-400 border-emerald-800' :
                  t.type === 'error' ? 'bg-rose-955/90 text-rose-450 border-rose-800' :
                  t.type === 'warning' ? 'bg-amber-955/90 text-amber-450 border-amber-800' :
                  'bg-slate-900/90 text-sky-400 border-slate-800'
                }`}
              >
                <span>{t.message}</span>
              </div>
            ))}
          </div>

        </div>
      </div>
    </div>
  );
};
