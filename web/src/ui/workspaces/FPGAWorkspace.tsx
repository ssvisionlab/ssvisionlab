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
import { FolderTree, Code, Sliders, BarChart2, Compass, Usb, RotateCw, Play, Edit2, Trash2, Plus, RefreshCw, Download, Upload } from 'lucide-react';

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
  },
  'waveforms/top_behavioral.vcd': {
    name: 'top_behavioral.vcd',
    path: 'waveforms/top_behavioral.vcd',
    language: 'vcd',
    content: '$date Jul 10, 2026 $end\n$version vvp $end\n$timescale 1ns $end\n$scope module top_tb $end\n$var wire 1 ! clk $end\n$var wire 1 " rst $end\n$upscope $end\n$enddefinitions $end\n#0\n0!\n1"\n#5\n1!\n'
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
  // Try to find any active Basys3 board or FPGA component on the canvas
  const canvasFPGA = useMemo(() => {
    return workspace.componentManager.getAllComponents().find(
      c => c.definitionId === 'basys3' || c.id.toLowerCase().includes('fpga') || c.id.toLowerCase().includes('basys')
    );
  }, [workspace, triggerUpdate]);

  const [project, setProject] = useState<FPGAProject>(() => {
    const compId = canvasFPGA ? canvasFPGA.id : 'virtual_basys3';
    const compName = canvasFPGA ? canvasFPGA.name : 'Virtual Basys3 Board';
    try {
      const saved = localStorage.getItem(`ssvisionlab_fpga_project_${compId}`);
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (e) {
      console.warn('Storage read blocked:', e);
    }
    return initialProjectState(compId, compName);
  });

  // Keep project synced if a board is selected on canvas
  useEffect(() => {
    if (canvasFPGA) {
      setProject(prev => {
        if (prev.componentId === canvasFPGA.id) return prev;
        try {
          const saved = localStorage.getItem(`ssvisionlab_fpga_project_${canvasFPGA.id}`);
          if (saved) {
            return JSON.parse(saved);
          }
        } catch (e) {
          console.warn('Storage read blocked:', e);
        }
        return initialProjectState(canvasFPGA.id, canvasFPGA.name);
      });
    }
  }, [canvasFPGA]);

  // Persist project changes to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(`ssvisionlab_fpga_project_${project.componentId}`, JSON.stringify(project));
    } catch (e) {
      console.warn('Storage write blocked:', e);
    }
  }, [project]);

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
    appendLog('compile', 'Initiating RTL design compilation...', 'info');
    
    try {
      const res = await toolchain.compile(project);
      
      // Feed log lists back to consoles
      res.logs.forEach(l => appendLog('compile', l.text, l.type));
      res.logs.forEach(l => appendLog('toolchain', `[iverilog] ${l.text}`, l.type));

      setIsCompiled(res.success);
    } catch (err: any) {
      appendLog('compile', `Compilation threw critical exception: ${err.message}`, 'error');
    } finally {
      setIsCompiling(false);
    }
  };

  // Simulation Trigger
  const handleSimulation = async () => {
    if (!isCompiled) {
      setIsCompiling(true);
      const compileRes = await toolchain.compile(project);
      compileRes.logs.forEach(l => appendLog('compile', l.text, l.type));
      setIsCompiled(compileRes.success);
      setIsCompiling(false);
      if (!compileRes.success) {
        appendLog('simulation', 'Simulation aborted: Compilation errors present.', 'error');
        return;
      }
    }

    appendLog('simulation', 'Spawning VCD logic simulation testbench...', 'info');
    setCurrentTab('wave'); // auto switch to waveform viewer!
    
    try {
      const res = await toolchain.simulate(project);
      res.logs.forEach(l => appendLog('simulation', l.text, l.type));
      res.logs.forEach(l => appendLog('toolchain', `[vvp] ${l.text}`, l.type));

      if (res.success) {
        setVcdSignals(res.signals);
        appendLog('simulation', 'Waveform simulation trace parsed successfully. Visualizer loaded.', 'success');
      }
    } catch (err: any) {
      appendLog('simulation', `Simulation crashed: ${err.message}`, 'error');
    }
  };

  // Synthesis Trigger
  const handleSynthesis = async () => {
    setIsSynthesizing(true);
    setCurrentTab('synth');
    appendLog('compile', 'Initiating technology logic synthesis...', 'info');

    try {
      const res = await toolchain.synthesize(project);
      res.logs.forEach(l => appendLog('compile', l.text, l.type));
      res.logs.forEach(l => appendLog('toolchain', `[yosys] ${l.text}`, l.type));
      
      if (res.success) {
        setResourceMetrics(res.metrics);
        setIsSynthesized(true);
      }
    } catch (err: any) {
      appendLog('compile', `Yosys synthesis failed: ${err.message}`, 'error');
    } finally {
      setIsSynthesizing(false);
    }
  };

  // Place and Route Trigger
  const handlePNR = async () => {
    if (!isSynthesized) {
      appendLog('compile', 'Error: Synthesis must run before Place & Route layout solver.', 'error');
      setCurrentTab('synth');
      return;
    }

    setIsRouting(true);
    setCurrentTab('pnr');
    appendLog('compile', 'Initiating nextpnr layout router solver...', 'info');

    try {
      const res = await toolchain.placeAndRoute(project);
      res.logs.forEach(l => appendLog('compile', l.text, l.type));
      res.logs.forEach(l => appendLog('toolchain', `[nextpnr] ${l.text}`, l.type));

      if (res.success) {
        setIsRouted(true);
      }
    } catch (err: any) {
      appendLog('compile', `Place & Route aborted: ${err.message}`, 'error');
    } finally {
      setIsRouting(false);
    }
  };

  // Programming JTAG Board Trigger
  const handleProgramBoard = async (progressCallback: (p: number) => void) => {
    if (!isRouted) {
      appendLog('programming', 'Programming aborted: Layout routed design bitstream top.bit not found.', 'error');
      if (workspace && typeof workspace.emit === 'function') {
        workspace.emit('showToast' as any, {
          message: 'Compile, Synthesize, and Place & Route the design first to produce top.bit!',
          type: 'error'
        });
      }
      return;
    }

    setIsProgramming(true);
    setIsProgrammed(false);
    appendLog('programming', 'Connecting JTAG USB programmer...', 'info');

    try {
      const res = await toolchain.program(project, progressCallback);
      res.logs.forEach(l => appendLog('programming', l.text, l.type));
      res.logs.forEach(l => appendLog('toolchain', `[openFPGALoader] ${l.text}`, l.type));

      setIsProgrammed(res.success);
    } catch (err: any) {
      appendLog('programming', `Programming flash failed: ${err.message}`, 'error');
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
              onClick={handleExportWorkspace}
              className="p-1 hover:bg-slate-800 text-slate-500 hover:text-sky-400 rounded border border-slate-800 bg-transparent cursor-pointer"
              title="Export Workspace package to JSON"
            >
              <Download size={10} />
            </button>
            <label className="p-1 hover:bg-slate-800 text-slate-500 hover:text-emerald-400 rounded border border-slate-800 bg-transparent cursor-pointer flex items-center justify-center">
              <Upload size={10} />
              <input 
                type="file" 
                accept=".json" 
                onChange={handleImportWorkspace} 
                className="hidden" 
              />
            </label>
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
            className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded text-[10px] uppercase font-black tracking-wider transition-all flex items-center gap-1.5 cursor-pointer border-none"
            title="Launch behavioral logic testbench simulation and load waveforms"
          >
            <Play size={11} />
            Simulate
          </button>

          <button
            onClick={handleSynthesis}
            disabled={isSynthesizing}
            className={`px-3 py-1.5 rounded text-[10px] uppercase font-black tracking-wider transition-all flex items-center gap-1.5 cursor-pointer border-none ${isSynthesized ? 'bg-purple-500/10 text-purple-400 border border-purple-500/20' : 'bg-sky-600 hover:bg-sky-500 text-white'}`}
          >
            <BarChart2 size={11} className={isSynthesizing ? 'animate-spin' : ''} />
            {isSynthesizing ? 'Synthesizing...' : isSynthesized ? 'Synthesized' : 'Synthesize'}
          </button>

          <button
            onClick={handlePNR}
            disabled={isRouting}
            className={`px-3 py-1.5 rounded text-[10px] uppercase font-black tracking-wider transition-all flex items-center gap-1.5 cursor-pointer border-none ${isRouted ? 'bg-teal-500/10 text-teal-400 border border-teal-500/20' : 'bg-[#7c3aed] hover:bg-[#6d28d9] text-white'}`}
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
                onClick={() => setCurrentTab('wave')}
                className={`h-full px-2 text-[11px] font-bold border-none bg-transparent transition-all cursor-pointer flex items-center gap-1.5 ${currentTab === 'wave' ? 'text-sky-400 border-b-2 border-b-sky-500' : 'text-slate-500 hover:text-slate-300'}`}
              >
                <Sliders size={12} />
                <span>Simulation Waveforms</span>
              </button>

              <button
                onClick={() => setCurrentTab('synth')}
                className={`h-full px-2 text-[11px] font-bold border-none bg-transparent transition-all cursor-pointer flex items-center gap-1.5 ${currentTab === 'synth' ? 'text-sky-400 border-b-2 border-b-sky-500' : 'text-slate-500 hover:text-slate-300'}`}
              >
                <BarChart2 size={12} />
                <span>Yosys Synthesis</span>
              </button>

              <button
                onClick={() => setCurrentTab('pnr')}
                className={`h-full px-2 text-[11px] font-bold border-none bg-transparent transition-all cursor-pointer flex items-center gap-1.5 ${currentTab === 'pnr' ? 'text-sky-400 border-b-2 border-b-sky-500' : 'text-slate-500 hover:text-slate-300'}`}
              >
                <Compass size={12} />
                <span>nextpnr Place &amp; Route</span>
              </button>

              <button
                onClick={() => setCurrentTab('program')}
                className={`h-full px-2 text-[11px] font-bold border-none bg-transparent transition-all cursor-pointer flex items-center gap-1.5 ${currentTab === 'program' ? 'text-sky-400 border-b-2 border-b-sky-500' : 'text-slate-500 hover:text-slate-300'}`}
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
                onUpdateFile={handleUpdateFile}
                onCloseFile={handleCloseFile}
                onSelectFile={handleSelectFile}
                onCreateFile={handleCreateFile}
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
              />
            )}
          </div>

          {/* Bottom Console Panel logs engine */}
          <ConsolePanel
            logs={consoleLogs}
            onClearLogs={handleClearLogs}
          />
        </div>
      </div>
    </div>
  );
};
