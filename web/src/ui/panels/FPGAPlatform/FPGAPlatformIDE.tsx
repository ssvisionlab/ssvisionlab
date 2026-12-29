import React, { useState, useEffect } from 'react';
import { 
  FolderTree, 
  Code, 
  Sliders, 
  BarChart2, 
  Compass, 
  Usb, 
  X,
  Play,
  RotateCw
} from 'lucide-react';
import { ProjectTree } from './ProjectTree';
import { HDLEditor } from './HDLEditor';
import { ConsolePanel } from './ConsolePanel';
import { WaveformViewer } from './WaveformViewer';
import { SynthesisDashboard } from './SynthesisDashboard';
import { PlaceAndRoutePanel } from './PlaceAndRoutePanel';
import { ProgrammingPanel } from './ProgrammingPanel';
import { FPGAProject, ConsoleLogEntry, WaveformSignal, ResourceMetrics, HDLFile } from './types';
import { FPGAToolchainAdapter } from '../../../core/tal/FPGAToolchainAdapter';

interface FPGAPlatformIDEProps {
  componentId: string;
  name: string;
  onClose: () => void;
}

// Default boilerplate Verilog files to initialize the project tree (Part 1 and 2)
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

export const FPGAPlatformIDE: React.FC<FPGAPlatformIDEProps> = ({
  componentId,
  name,
  onClose
}) => {
  const [project, setProject] = useState<FPGAProject>(() => initialProjectState(componentId, name));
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

  const toolchain = React.useMemo(() => new FPGAToolchainAdapter(), []);

  // Set initial logs on mount
  useEffect(() => {
    appendLog('compile', 'FPGA Developer Workspace Loaded successfully.', 'success');
    appendLog('compile', 'Double-click design files inside the Tree panel to edit or construct Verilog modules.', 'info');
  }, []);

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

  // Compile Trigger
  const handleCompile = async () => {
    setIsCompiling(true);
    appendLog('compile', 'Initiating RTL design compilation...', 'info');
    
    try {
      const res = await toolchain.compile(project);
      
      // Feed log lists back to consoles
      res.logs.forEach(l => appendLog('compile', l.text, l.type));
      res.logs.forEach(l => appendLog('toolchain', `[iverilog] ${l.text}`, l.type));
      res.errors.forEach(e => appendLog('compile', e.text, e.type));

      setIsCompiled(res.success);
    } catch (err: any) {
      appendLog('compile', `Compilation threw critical exception: ${err.message}`, 'error');
    } finally {
      setIsCompiling(false);
    }
  };

  // Simulation Trigger (Part 6)
  const handleSimulation = async () => {
    // Compile first if needed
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

  // Synthesis Trigger (Part 8)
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

  // Place and Route Trigger (Part 9)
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

  // Programming JTAG Board Trigger (Part 10)
  const handleProgramBoard = async (progressCallback: (p: number) => void) => {
    if (!isRouted) {
      appendLog('programming', 'Programming aborted: Layout routed design bitstream top.bit not found.', 'error');
      appendLog('programming', 'Compile, Synthesize, and Place & Route the design first to produce top.bit!', 'error');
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

  return (
    <div className="fixed inset-0 bg-[#02050a] flex flex-col z-[100] border-t-4 border-t-sky-500 shadow-2xl overflow-hidden font-sans select-none animate-fadeIn">
      
      {/* Top Main Navigation Header bar */}
      <div className="h-11 bg-[#050912] border-b border-slate-800 flex items-center justify-between px-4 shrink-0 select-none">
        
        {/* Logo and board linked name */}
        <div className="flex items-center gap-3">
          <FolderTree className="text-sky-400" size={18} />
          <div className="flex flex-col gap-0.5">
            <h1 className="text-xs font-black text-white flex items-center gap-1.5 leading-none">
              FPGA PRO WORKSPACE
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-400 font-bold border border-sky-400/20 uppercase tracking-widest">
                Linked: {project.name}
              </span>
            </h1>
            <span className="text-[10px] text-slate-500 font-bold font-mono">Artix-7 FPGA Solver Engine</span>
          </div>
        </div>

        {/* Global Action controls bar */}
        <div className="flex items-center gap-2 font-bold">
          <button
            onClick={handleCompile}
            disabled={isCompiling}
            className={`px-3 py-1.5 rounded text-[10px] uppercase font-black tracking-wider transition-all flex items-center gap-1.5 cursor-pointer ${isCompiled ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'}`}
          >
            <RotateCw size={11} className={isCompiling ? 'animate-spin' : ''} />
            {isCompiling ? 'Compiling RTL...' : isCompiled ? 'RTL Compiled (Pass)' : 'Compile RTL'}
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
            {isSynthesizing ? 'Yosys Map...' : isSynthesized ? 'Synthesized (Pass)' : 'Synthesize'}
          </button>

          <button
            onClick={handlePNR}
            disabled={isRouting}
            className={`px-3 py-1.5 rounded text-[10px] uppercase font-black tracking-wider transition-all flex items-center gap-1.5 cursor-pointer border-none ${isRouted ? 'bg-teal-500/10 text-teal-400 border border-teal-500/20' : 'bg-[#7c3aed] hover:bg-[#6d28d9] text-white'}`}
          >
            <Compass size={11} className={isRouting ? 'animate-spin' : ''} />
            {isRouting ? 'Routing CLBs...' : isRouted ? 'Layout Routed (Pass)' : 'Place & Route'}
          </button>
        </div>

        {/* Close trigger button */}
        <button
          onClick={onClose}
          className="p-1 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white transition-colors bg-transparent border-none cursor-pointer"
          title="Return to Schematic canvas workspace"
        >
          <X size={16} />
        </button>
      </div>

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
