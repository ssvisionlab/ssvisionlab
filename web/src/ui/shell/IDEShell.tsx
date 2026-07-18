import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { usePerspectiveStore, PerspectiveType } from '../../core/state/usePerspectiveStore';
import { useBoardStore } from '../../core/state/useBoardStore';
import { FPGAWorkbench } from '../workspaces/fpga/FPGAWorkbench';
import { useSimulationStore } from '../../core/state/useSimulationStore';
import { useFPGAContext } from '../workspaces/fpga/FPGAWorkbenchContext';
import { getHDLSource } from '../panels/FPGAPlatform/RTLViewer';
import { ProjectTree } from '../panels/FPGAPlatform/ProjectTree';
import { ProjectConfigSidebar } from '../panels/FPGAPlatform/ProjectConfigSidebar';
import { FloorplanExplorer } from '../panels/FPGAPlatform/FloorplanExplorer';
import { RTLExplorer } from '../panels/FPGAPlatform/RTLExplorer';
import { PinExplorer } from '../panels/FPGAPlatform/PinExplorer';
import { WaveformExplorer } from '../panels/FPGAPlatform/WaveformExplorer';
import { ConstraintParser } from '../../core/tal/constraintParser';
import { ProjectManager } from '../../core/tal/ProjectManager';
import { EditorServices } from '../../core/compiler/CompilerFrontEnd';
import { SearchPanel } from './panels/SearchPanel';
import { useLayoutStore } from '../../core/state/useLayoutStore';
import { useWorkbenchStore } from '../../core/state/useWorkbenchStore';
import { ProjectManagerModal } from '../dialogs/ProjectManagerModal';
import { useWorkspaceManager, WorkspaceType } from '../../core/services/WorkspaceContext';
import { WorkspaceRegistry } from '../../core/workspace/WorkspaceRegistry';
import { EngineeringKernel } from '../../core/kernel/EngineeringKernel';
import * as LucideIcons from 'lucide-react';
import { 
  Cpu, 
  Code2, 
  Activity, 
  Layers, 
  Grid, 
  LayoutGrid,
  Power, 
  HelpCircle, 
  Gauge, 
  Thermometer, 
  Zap, 
  CheckCircle, 
  Info, 
  Settings, 
  Search, 
  Menu, 
  Plus, 
  ChevronLeft,
  ChevronRight, 
  ChevronDown, 
  LogOut, 
  Sliders, 
  X, 
  Bell, 
  RotateCw, 
  FileCode, 
  Check, 
  BookOpen, 
  Maximize, 
  SlidersHorizontal,
  Workflow,
  Sparkles,
  RefreshCw,
  FolderOpen,
  Volume2,
  VolumeX,
  Home,
  Play,
  Pin,
  Clock,
  Terminal,
  ExternalLink
} from 'lucide-react';

export const IDEShell: React.FC = () => {
  const { setActiveView } = useWorkbenchStore();
  const { activePerspective, setActivePerspective, activeCanvasView, setActiveCanvasView } = usePerspectiveStore();
  const activeBoardId = useBoardStore(state => state.activeBoardId);
  const connectedBoards = useBoardStore(state => state.connectedBoards);
  
  const activeBoard = connectedBoards.find(b => b.id === activeBoardId);

  const {
    project,
    setProject,
    activeJob,
    handleCompile,
    handleSimulate,
    handleSynthesize,
    handlePlaceAndRoute,
    handleProgram,
    openNewProjectDialog,
    openRenameDialog,
    selectedSignal,
    setSelectedSignal,
    selectedModule,
    setSelectedModule,
    selectedPin,
    setSelectedPin,
    resources,
    selectedNodeId,
    setSelectedNodeId,
    selectedBlock,
    selectedNetProperties,
    selectedRTLModule,
  } = useFPGAContext();

  const handleAutoFullFlow = useCallback(async () => {
    try {
      // 1. Compile (automatically navigates to HDL page)
      const compileRes = await handleCompile();
      if (!compileRes || !compileRes.success) return;
      
      // Delay for a natural, visual step-by-step transition
      await new Promise(resolve => setTimeout(resolve, 1500));

      // 2. Simulation (run if testbenches are present in the project)
      const model = ProjectManager.getInstance().getProjectModel();
      const hasTestbench = model && model.testbenches && model.testbenches.length > 0;
      if (hasTestbench) {
        const simRes = await handleSimulate();
        if (!simRes || !simRes.success) return;
        await new Promise(resolve => setTimeout(resolve, 1500));
      }
      
      // 3. Synthesize (automatically navigates to RTL Schematic page)
      const synthRes = await handleSynthesize();
      if (!synthRes || !synthRes.success) return;
      
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      // 4. Place & Route (automatically navigates to IO Pin Planner page)
      const pnrRes = await handlePlaceAndRoute();
      if (!pnrRes || !pnrRes.success) return;
      
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      // 5. Program Twin (automatically navigates to Digital Twin Board virtual simulation page)
      await handleProgram();
    } catch (err) {
      console.error('Auto Full Flow pipeline failed:', err);
    }
  }, [handleCompile, handleSimulate, handleSynthesize, handlePlaceAndRoute, handleProgram]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleExportProject = useCallback(() => {
    if (!project) return;
    try {
      const dataStr = JSON.stringify(project, null, 2);
      const blob = new Blob([dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const cleanName = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'fpga_project';
      link.download = `${cleanName}_export.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Failed to export project:', err);
    }
  }, [project]);

  const handleImportProject = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || !e.target.files[0]) return;
    const file = e.target.files[0];
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const content = event.target?.result as string;
        const imported = JSON.parse(content);
        if (imported && imported.name && imported.files) {
          setProject(imported);
          const kernel = EngineeringKernel.getInstance();
          await kernel.projectService.saveProject({ project: imported });
          alert(`Project "${imported.name}" imported successfully!`);
        } else {
          alert('Invalid project file format. The file must contain project name and files.');
        }
      } catch (err) {
        alert('Failed to parse project file: ' + (err as Error).message);
      }
    };
    reader.readAsText(file);
  }, [setProject]);

  const { inputs, setInputs, outputs, setOutputs } = useSimulationStore();

  // Retrieve layout parameters from global store
  const {
    leftSidebarOpen,
    leftSidebarWidth,
    leftTab,
    rightPanelOpen,
    rightPanelWidth,
    rightPanelFloating,
    rightPanelPos,
    rightPanelMinimized,
    bottomConsoleOpen,
    bottomConsoleHeight,
    bottomConsolePinned,
    splitScreenMode,
    splitCanvasView,
    activePreset,
    setLeftSidebarOpen,
    setLeftSidebarWidth,
    setLeftTab,
    setRightPanelOpen,
    setRightPanelWidth,
    setRightPanelFloating,
    setRightPanelPos,
    setRightPanelMinimized,
    setBottomConsoleOpen,
    setBottomConsoleHeight,
    setBottomConsolePinned,
    setSplitScreenMode,
    setSplitCanvasView,
    applyPreset,
    resetLayout,
  } = useLayoutStore();

  const handleApplyPreset = useCallback((presetName: 'coding' | 'simulation' | 'rtl_debug' | 'teaching' | 'board_only') => {
    applyPreset(presetName);
    if (presetName === 'coding') {
      setActivePerspective('hdl');
      setActiveCanvasView('monaco');
    } else if (presetName === 'simulation') {
      setActivePerspective('simulation');
      setActiveCanvasView('waveform');
    } else if (presetName === 'rtl_debug') {
      setActivePerspective('schematic');
      setActiveCanvasView('rtl_viewer');
    } else if (presetName === 'teaching') {
      setActivePerspective('board');
      setActiveCanvasView('digital_twin');
    } else if (presetName === 'board_only') {
      setActivePerspective('board');
      setActiveCanvasView('digital_twin');
    }
  }, [applyPreset, setActivePerspective, setActiveCanvasView]);

  // Auto-apply layout preset based on the selected view icon (activeCanvasView)
  useEffect(() => {
    if (activeCanvasView === 'monaco') {
      applyPreset('coding');
    } else if (activeCanvasView === 'waveform') {
      applyPreset('simulation');
    } else if (activeCanvasView === 'rtl_viewer') {
      applyPreset('rtl_debug');
    } else if (activeCanvasView === 'floorplan_studio') {
      setLeftSidebarOpen(true);
      setRightPanelOpen(true);
      setBottomConsoleOpen(false);
    } else if (activeCanvasView === 'digital_twin') {
      applyPreset('board_only');
    } else if (activeCanvasView === 'pin_planner') {
      applyPreset('teaching');
    } else if (activeCanvasView === 'dashboard') {
      applyPreset('board_only');
    }
  }, [activeCanvasView, applyPreset, setLeftSidebarOpen, setRightPanelOpen, setBottomConsoleOpen]);

  // Compute Pin Planner stats
  const pinStats = useMemo(() => {
    try {
      const model = ProjectManager.getInstance().getProjectModel();
      const xdcFile = model?.constraints[0];
      const parsed = xdcFile ? ConstraintParser.parse(xdcFile.content) : [];
      const assigned = parsed.filter(c => c.packagePin).length;
      return {
        total: 361,
        assigned,
        unassigned: 361 - assigned
      };
    } catch (e) {
      return { total: 361, assigned: 0, unassigned: 361 };
    }
  }, [project]);

  // Instantiate EditorServices and compute dynamic module outline
  const editorServices = useMemo(() => new EditorServices(), []);
  const outline = useMemo(() => {
    const modules: string[] = [];
    const inputs: string[] = [];
    const outputs: string[] = [];
    const parameters: string[] = [];
    const internalRegs: string[] = [];
    const internalWires: string[] = [];

    const activeFile = project?.activeFilePath ? project.files[project.activeFilePath] : null;
    if (!activeFile) return { modules, inputs, outputs, parameters, regs: internalRegs, wires: internalWires };

    try {
      const docSymbols = editorServices.getDocumentSymbols(activeFile.path);
      for (const sym of docSymbols) {
        if (sym.kind === 'module') {
          modules.push(sym.name);
          if (sym.children) {
            for (const child of sym.children) {
              if (child.kind === 'port') {
                if (child.detail.includes('input')) {
                  inputs.push(child.name);
                } else if (child.detail.includes('output')) {
                  outputs.push(child.name);
                }
              } else if (child.kind === 'parameter') {
                parameters.push(child.name);
              } else if (child.kind === 'signal') {
                if (child.detail.includes('reg') || child.detail.includes('logic')) {
                  internalRegs.push(child.name);
                } else if (child.detail.includes('wire')) {
                  internalWires.push(child.name);
                }
              }
            }
          }
        }
      }
    } catch (e) {
      console.warn('Failed to parse outline in IDEShell:', e);
    }

    return { modules, inputs, outputs, parameters, regs: internalRegs, wires: internalWires };
  }, [project, editorServices]);

  // Search filter for project tree
  const [searchQuery, setSearchQuery] = useState('');
  const [moduleOutlineEnabled, setModuleOutlineEnabled] = useState(false);
  const [projectManagerOpen, setProjectManagerOpen] = useState(false);

  // Workspace management state to allow switching back to other environments
  const { activeWorkspace, setWorkspace, getWorkspaceLabel } = useWorkspaceManager();
  const [isWorkspaceDropdownOpen, setIsWorkspaceDropdownOpen] = useState(false);

  const workspaceOptions = useMemo(() => {
    return WorkspaceRegistry.getAll().map(opt => {
      const IconComp = (LucideIcons as any)[opt.icon] || LucideIcons.LayoutGrid;
      const colorClass = opt.id === 'schematic' ? 'text-cyan-400' : opt.id === 'logic_simulation' ? 'text-emerald-400' : 'text-rose-400';
      return {
        id: opt.id as WorkspaceType,
        label: opt.name,
        icon: <IconComp className={`w-3.5 h-3.5 ${colorClass}`} />,
        desc: opt.description
      };
    });
  }, []);

  // Helper to resolve physical pin name from signal name based on basys3.xdc mappings
  const getPhysicalPinForSignal = useCallback((sig: string | null) => {
    if (!sig) return 'N/A';
    const pinMap: Record<string, string> = {
      CLK: 'W5',
      SW0: 'V17', SW1: 'V16', SW2: 'W16', SW3: 'W17', SW4: 'W15', SW5: 'V15', SW6: 'W14', SW7: 'W13',
      SW8: 'V2', SW9: 'T3', SW10: 'T2', SW11: 'R3', SW12: 'W2', SW13: 'U1', SW14: 'T1', SW15: 'R2',
      LD0: 'U16', LD1: 'E19', LD2: 'U19', LD3: 'V19', LD4: 'W18', LD5: 'U15', LD6: 'U14', LD7: 'V14',
      LD8: 'V13', LD9: 'V3', LD10: 'W3', LD11: 'U3', LD12: 'P3', LD13: 'N3', LD14: 'P1', LD15: 'L1',
      BTNU: 'T18', BTNL: 'W19', BTNC: 'U18', BTNR: 'T17', BTND: 'U17'
    };
    return pinMap[sig.toUpperCase()] || 'N/A';
  }, []);

  // Helper to fetch live signal value from simulation store inputs/outputs
  const getSignalValue = useCallback((sig: string | null) => {
    if (!sig) return '0';
    const lower = sig.toLowerCase();
    
    // Direct matches
    if (lower in inputs) return inputs[lower].toString();
    if (lower in outputs) return outputs[lower].toString();

    // Try bus notation sw[i] or led[i] or btns
    if (lower.startsWith('sw') || lower.startsWith('ld') || lower.startsWith('led') || lower.startsWith('btn')) {
      const numMatch = lower.match(/\d+/);
      if (numMatch) {
        const idx = numMatch[0];
        if (lower.startsWith('sw')) {
          const key = `sw[${idx}]`;
          return (inputs[key] ?? 0).toString();
        } else {
          const key = `led[${idx}]`;
          return (outputs[key] ?? 0).toString();
        }
      }
      if (lower.startsWith('btn')) {
        return (inputs[lower] ?? 0).toString();
      }
    }
    return '0';
  }, [inputs, outputs]);

  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [isRailHovered, setIsRailHovered] = useState(false);
  
  // Dialog / Popover toggles
  const [showProfilePopover, setShowProfilePopover] = useState(false);
  const [showSettingsPopover, setShowSettingsPopover] = useState(false);
  const [showAppsPopover, setShowAppsPopover] = useState(false);
  const [showHelpPopover, setShowHelpPopover] = useState(false);

  // Command Palette states
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [selectedCommandIndex, setSelectedCommandIndex] = useState(0);
  const commandPaletteInputRef = useRef<HTMLInputElement>(null);

  // Simulated Telemetry states
  const [boardPower, setBoardPower] = useState(true);
  const [temperature, setTemperature] = useState(36.5);
  const [coreVoltage, setCoreVoltage] = useState(1.018);

  // Keyboard shortcut hints or focus events
  useEffect(() => {
    if (showCommandPalette) {
      setTimeout(() => {
        commandPaletteInputRef.current?.focus();
      }, 50);
    }
  }, [showCommandPalette]);

  // Fluctuating telemetry simulation
  useEffect(() => {
    if (!boardPower) {
      setTemperature(22.0);
      setCoreVoltage(0.0);
      return;
    }
    const interval = setInterval(() => {
      setTemperature(prev => {
        const diff = (Math.random() - 0.5) * 0.4;
        const next = prev + diff;
        return Math.max(35.5, Math.min(38.5, next));
      });
      setCoreVoltage(prev => {
        const diff = (Math.random() - 0.5) * 0.004;
        const next = prev + diff;
        return Math.max(1.012, Math.min(1.024, next));
      });
    }, 3000);

    return () => clearInterval(interval);
  }, [boardPower]);

  // Listen to global layout keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+Shift+P (Command Palette)
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setShowCommandPalette(prev => !prev);
      }
      // Ctrl+B (Toggle Explorer Sidebar)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setLeftSidebarOpen(!leftSidebarOpen);
      }
      // Ctrl+J (Toggle Console Bottom Panel)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setBottomConsoleOpen(!bottomConsoleOpen);
      }
      // Ctrl+' (Toggle Right Inspector)
      if ((e.ctrlKey || e.metaKey) && e.key === "'") {
        e.preventDefault();
        setRightPanelOpen(!rightPanelOpen);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [leftSidebarOpen, bottomConsoleOpen, rightPanelOpen, setLeftSidebarOpen, setBottomConsoleOpen, setRightPanelOpen]);

  const activeWorkspaceId = 'fpga';
  const WorkspaceComponent = FPGAWorkbench;

  // Gmail Right-Side Apps Navigation
  const navItems = [
    { 
      id: 'dashboard' as PerspectiveType, 
      canvasView: 'dashboard',
      label: 'Home Dashboard', 
      desc: 'Project overview and status', 
      icon: <Home size={18} />,
      colorClass: 'text-indigo-400',
      activeClass: 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 shadow-md shadow-indigo-500/5 hover:bg-indigo-500/25 hover:border-indigo-500/40 hover:text-indigo-300 hover:shadow-[0_0_12px_rgba(99,102,241,0.45)] hover:scale-105 active:scale-95 transition-all duration-150',
      hoverClass: 'hover:text-indigo-400 hover:bg-indigo-500/5 hover:scale-105'
    },
    { 
      id: 'hdl' as PerspectiveType, 
      canvasView: 'monaco',
      label: 'HDL Code Studio', 
      desc: 'Monaco Verilog code editor', 
      icon: activePerspective === 'hdl' ? (
        <RotateCw size={18} className={`text-amber-400 ${activeJob.status === 'running' && activeJob.stage === 'Compile' ? 'animate-spin' : ''}`} />
      ) : (
        <Code2 size={18} />
      ),
      colorClass: 'text-amber-400',
      activeClass: 'bg-amber-500/10 text-amber-400 border border-amber-500/20 shadow-md shadow-amber-500/5 hover:bg-amber-500/25 hover:border-amber-500/40 hover:text-amber-300 hover:shadow-[0_0_12px_rgba(245,158,11,0.45)] hover:scale-105 active:scale-95 transition-all duration-150',
      hoverClass: 'hover:text-amber-400 hover:bg-amber-500/5 hover:scale-105'
    },
    { 
      id: 'simulation' as PerspectiveType, 
      canvasView: 'waveform',
      label: 'Waveform Studio', 
      desc: 'Digital behavioral timing waveforms', 
      icon: activePerspective === 'simulation' ? (
        <Activity size={18} className={`text-emerald-400 ${activeJob.status === 'running' && activeJob.stage === 'Simulation' ? 'animate-pulse' : ''}`} />
      ) : (
        <Activity size={18} />
      ),
      colorClass: 'text-emerald-400',
      activeClass: 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shadow-md shadow-emerald-500/5 hover:bg-emerald-500/25 hover:border-emerald-500/40 hover:text-emerald-300 hover:shadow-[0_0_12px_rgba(16,185,129,0.45)] hover:scale-105 active:scale-95 transition-all duration-150',
      hoverClass: 'hover:text-emerald-400 hover:bg-emerald-500/5 hover:scale-105'
    },
    { 
      id: 'schematic' as PerspectiveType, 
      canvasView: 'rtl_viewer',
      label: 'RTL Schematic Analyzer', 
      desc: 'Synthesized logic gate netlist', 
      icon: activePerspective === 'schematic' && activeCanvasView === 'rtl_viewer' ? (
        <Layers size={18} className={`text-pink-400 ${activeJob.status === 'running' && activeJob.stage === 'Synthesis' ? 'animate-pulse' : ''}`} />
      ) : (
        <Layers size={18} />
      ),
      colorClass: 'text-pink-400',
      activeClass: 'bg-pink-500/10 text-pink-400 border border-pink-500/20 shadow-md shadow-pink-500/5 hover:bg-pink-500/25 hover:border-pink-500/40 hover:text-pink-300 hover:shadow-[0_0_12px_rgba(236,72,153,0.45)] hover:scale-105 active:scale-95 transition-all duration-150',
      hoverClass: 'hover:text-pink-400 hover:bg-pink-500/5 hover:scale-105'
    },
    { 
      id: 'schematic' as PerspectiveType, 
      canvasView: 'floorplan_studio',
      label: 'Resource Floorplan Explorer', 
      desc: 'Silicon cell floorplan & density map', 
      icon: <LayoutGrid size={18} />,
      colorClass: 'text-rose-400',
      activeClass: 'bg-rose-500/10 text-rose-400 border border-rose-500/20 shadow-md shadow-rose-500/5 hover:bg-rose-500/25 hover:border-rose-500/40 hover:text-rose-300 hover:shadow-[0_0_12px_rgba(244,63,94,0.45)] hover:scale-105 active:scale-95 transition-all duration-150',
      hoverClass: 'hover:text-rose-400 hover:bg-rose-500/5 hover:scale-105'
    },
    { 
      id: 'programming' as PerspectiveType, 
      canvasView: 'pin_planner',
      label: 'IO Pin Planner', 
      desc: 'Physical FPGA chip pin maps', 
      icon: <Grid size={18} />,
      colorClass: 'text-teal-400',
      activeClass: 'bg-teal-500/10 text-teal-400 border border-teal-500/20 shadow-md shadow-teal-500/5 hover:bg-teal-500/25 hover:border-teal-500/40 hover:text-teal-300 hover:shadow-[0_0_12px_rgba(20,184,166,0.45)] hover:scale-105 active:scale-95 transition-all duration-150',
      hoverClass: 'hover:text-teal-400 hover:bg-teal-500/5 hover:scale-105'
    },
    { 
      id: 'board' as PerspectiveType, 
      canvasView: 'digital_twin',
      label: 'Digital Twin Board', 
      desc: 'Realistic hardware development platform', 
      icon: activePerspective === 'board' ? (
        <Cpu size={18} className={`text-cyan-400 ${activeJob.status === 'running' && activeJob.stage === 'Configure Twin' ? 'animate-spin text-cyan-300' : 'animate-pulse'}`} />
      ) : (
        <Cpu size={18} />
      ),
      colorClass: 'text-cyan-400',
      activeClass: 'bg-cyan-500/10 text-cyan-400 border border-cyan-400/20 shadow-md shadow-cyan-500/5 hover:bg-cyan-500/25 hover:border-cyan-400/40 hover:text-cyan-300 hover:shadow-[0_0_12px_rgba(6,182,212,0.45)] hover:scale-105 active:scale-95 transition-all duration-150',
      hoverClass: 'hover:text-cyan-400 hover:bg-cyan-500/5 hover:scale-105'
    }
  ];

  // Pipeline execution helpers
  const activeStage = activeJob.stage;
  const jobStatus = activeJob.status;

  const getStageStatusText = (stageName: string) => {
    if (activeStage === stageName) {
      if (jobStatus === 'running') return { text: `● ${activeJob.progress}%`, color: 'text-indigo-400 font-bold' };
      if (jobStatus === 'completed') return { text: '✔ Success', color: 'text-emerald-500 font-bold' };
      if (jobStatus === 'failed') return { text: '✘ Failed', color: 'text-rose-500 font-bold' };
    }

    if (stageName === 'Compile' || stageName === 'Simulate' || stageName === 'Synthesize' || stageName === 'Place & Route' || stageName === 'Configure Twin') {
      return { text: '✔ Ready', color: 'text-slate-500 font-medium' };
    }

    if (stageName === 'Virtual Debug') {
      return { text: '⧗ Idle', color: 'text-slate-600' };
    }
    if (stageName === 'Verify') {
      return { text: '✔ Verified', color: 'text-emerald-500 font-bold' };
    }
    if (stageName === 'Connect Virt Probe') {
      return { text: '● Live', color: 'text-emerald-400 font-bold' };
    }

    return { text: 'Pending', color: 'text-slate-655' };
  };

  const getContextualSteps = () => {
    switch (activePerspective) {
      case 'board':
        return [
          { id: 'Compile',       num: 1, label: 'Compile',       action: handleCompile },
          { id: 'Program',       num: 2, label: 'Configure Twin', action: handleProgram },
          { id: 'Virtual Debug', num: 3, label: 'Virtual Debug', action: async () => {} },
        ];
      case 'hdl':
      case 'simulation':
        return [
          { id: 'Compile',       num: 1, label: 'Compile',       action: handleCompile },
          { id: 'Simulate',      num: 2, label: 'Simulate',      action: handleSimulate },
          { id: 'Analyze',       num: 3, label: 'Analyze',       action: handleSynthesize },
        ];
      case 'schematic':
        return [
          { id: 'Synthesize',    num: 1, label: 'Synthesize',    action: handleSynthesize },
          { id: 'Place & Route', num: 2, label: 'Place & Route', action: handlePlaceAndRoute },
        ];
      case 'programming':
        return [
          { id: 'Configure Twin', num: 1, label: 'Configure Twin', action: handleProgram },
          { id: 'Verify',        num: 2, label: 'Verify Twin',  action: async () => {} },
        ];
      default:
        return [];
    }
  };

  const steps = getContextualSteps();

  // Active File Breadcrumb
  const activeFileName = project?.activeFilePath ? project.activeFilePath.split('/').pop() : null;

  // Project Tree callbacks
  const handleSelectFile = useCallback((path: string) => {
    const isVcd = path.endsWith('.vcd');
    const isBit = path.endsWith('.bit');

    setProject(prev => {
      if (!prev) return prev;
      let updatedOpenPaths = prev.openFilePaths;
      if (!isVcd && !isBit) {
        updatedOpenPaths = prev.openFilePaths.includes(path)
          ? prev.openFilePaths
          : [...prev.openFilePaths, path];
      }
      return { 
        ...prev, 
        activeFilePath: path, 
        openFilePaths: updatedOpenPaths 
      };
    });

    if (isVcd) {
      setActiveCanvasView('waveform');
      setActivePerspective('simulation');
    } else if (isBit) {
      setActiveCanvasView('hardware_manager');
      setActivePerspective('programming');
    } else {
      setActiveCanvasView('monaco');
      setActivePerspective('hdl');
    }
  }, [setProject, setActiveCanvasView, setActivePerspective]);

  const handleCreateFile = useCallback((path: string, content: string, isTestbench = false) => {
    setProject(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        files: {
          ...prev.files,
          [path]: {
            name: path.split('/').pop() || path,
            path,
            content,
            language: 'verilog',
            isDirty: true,
            isTestbench
          }
        },
        openFilePaths: [...prev.openFilePaths, path],
        activeFilePath: path
      };
    });
  }, [setProject]);

  const handleDeleteFile = useCallback((path: string) => {
    setProject(prev => {
      if (!prev) return prev;
      const files = { ...prev.files };
      delete files[path];
      const openFilePaths = prev.openFilePaths.filter(p => p !== path);
      const activeFilePath = prev.activeFilePath === path 
        ? (openFilePaths.length > 0 ? openFilePaths[openFilePaths.length - 1] : null)
        : prev.activeFilePath;
      const updatedProject = { ...prev, files, openFilePaths, activeFilePath };
      
      const kernel = EngineeringKernel.getInstance();
      // Physically delete the file from the backend/filesystem workspace
      kernel.fileService.deleteFile(prev.id, path)
        .catch(err => console.warn('[handleDeleteFile] Backend deleteFile failed:', err));

      // Auto-save the project so deletion is persisted immediately on the backend
      kernel.projectService.saveProject({ project: updatedProject as any })
        .catch(err => console.warn('[handleDeleteFile] Auto-save failed:', err));
      return updatedProject;
    });
  }, [setProject]);

  // Search filter for project tree
  const filteredProject = useMemo(() => {
    if (!project) return null;
    if (!searchQuery.trim()) return project;
    const filteredFiles: Record<string, any> = {};
    Object.entries(project.files).forEach(([path, file]) => {
      const f = file as any;
      if (f.name.toLowerCase().includes(searchQuery.toLowerCase())) {
        filteredFiles[path] = f;
      }
    });
    return { ...project, files: filteredFiles };
  }, [project, searchQuery]);

  // Peripheral evaluation helper
  const evaluateLocalOutputs = useCallback((currInputs: Record<string, number>) => {
    const currOutputs: Record<string, number> = {};
    for (let i = 0; i < 16; i++) {
      currOutputs[`led[${i}]`] = currInputs[`sw[${i}]`] ?? 0;
    }
    return currOutputs;
  }, []);

  // Learning Academy mock chapters
  const academyChapters = [
    { id: 'ch1', title: 'Chapter 1: Logic Gates Intro', status: 'Completed', score: '100%' },
    { id: 'ch2', title: 'Chapter 2: Decoders & Seven-Seg', status: 'In Progress', score: '50%' },
    { id: 'ch3', title: 'Chapter 3: Flip-Flops & Clocks', status: 'Pending', score: '0%' },
    { id: 'ch4', title: 'Chapter 4: Finite State Machines', status: 'Pending', score: '0%' },
    { id: 'ch5', title: 'Chapter 5: Final Lab Challenge', status: 'Pending', score: '0%' },
  ];

  // --- Redesign Window Management Effects ---

  // Ref trackers for previous selection states to detect transitions from null -> non-null
  const prevSelectedPin = useRef<string | null>(null);
  const prevSelectedSignal = useRef<string | null>(null);
  const prevSelectedModule = useRef<string | null>(null);
  const prevSelectedNodeId = useRef<string | null>(null);

  // 1. Show panels only when required (upon active selection change)
  useEffect(() => {
    if (selectedPin && !prevSelectedPin.current && activePerspective === 'programming') {
      setRightPanelOpen(true);
    }
    prevSelectedPin.current = selectedPin;
  }, [selectedPin, activePerspective, setRightPanelOpen]);

  useEffect(() => {
    if (selectedSignal && !prevSelectedSignal.current && (activePerspective === 'simulation' || activePerspective === 'board' || activePerspective === 'schematic')) {
      setRightPanelOpen(true);
    }
    prevSelectedSignal.current = selectedSignal;
  }, [selectedSignal, activePerspective, setRightPanelOpen]);

  useEffect(() => {
    if (selectedModule && !prevSelectedModule.current && activePerspective === 'hdl') {
      setRightPanelOpen(true);
    }
    prevSelectedModule.current = selectedModule;
  }, [selectedModule, activePerspective, setRightPanelOpen]);

  useEffect(() => {
    if (selectedNodeId && !prevSelectedNodeId.current && activePerspective === 'schematic') {
      setRightPanelOpen(true);
    }
    prevSelectedNodeId.current = selectedNodeId;
  }, [selectedNodeId, activePerspective, setRightPanelOpen]);

  // 2. Collapse unused panels automatically when active perspective changes
  useEffect(() => {
    if (activePerspective === 'programming' && !selectedPin) {
      setRightPanelOpen(false);
    } else if (activePerspective === 'simulation' && !selectedSignal) {
      setRightPanelOpen(false);
    } else if (activePerspective === 'hdl' && !selectedModule) {
      setRightPanelOpen(false);
    } else if (activePerspective === 'schematic' && !selectedNodeId && !selectedSignal) {
      setRightPanelOpen(false);
    } else if (activePerspective === 'board' && !selectedSignal) {
      setRightPanelOpen(false);
    } else if (activePerspective === 'dashboard') {
      setRightPanelOpen(false);
    }
  }, [activePerspective, selectedPin, selectedSignal, selectedModule, selectedNodeId, setRightPanelOpen]);

  // 3. Responsive Behavior: Smaller monitors hide inspector, collapse explorer, keep workspace large.
  // Larger monitors restore previous layout state.
  const userLeftOpen = useRef(leftSidebarOpen);
  const userRightOpen = useRef(rightPanelOpen);

  // Keep track of user preferred states on wide monitors
  useEffect(() => {
    if (window.innerWidth >= 1200) {
      userLeftOpen.current = leftSidebarOpen;
      userRightOpen.current = rightPanelOpen;
    }
  }, [leftSidebarOpen, rightPanelOpen]);

  // Drag hander for Left Sidebar
  const handleLeftSidebarMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = leftSidebarWidth;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = moveEvent.clientX - startX;
      setLeftSidebarWidth(startWidth + deltaX);
    };

    const onMouseUp = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  };

  // Drag handler for Right docked inspector panel
  const handleRightPanelResizeMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = rightPanelWidth;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = startX - moveEvent.clientX; // dragging left increases width
      setRightPanelWidth(startWidth + deltaX);
    };

    const onMouseUp = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  };

  // Drag handler for Floating Right inspector panel
  const handleRightPanelDragStart = (e: React.MouseEvent) => {
    if (!rightPanelFloating) return;
    const target = e.target as HTMLElement;
    if (!target.closest('.panel-drag-header')) return;

    e.preventDefault();
    const startX = e.clientX - rightPanelPos.x;
    const startY = e.clientY - rightPanelPos.y;

    const onMouseMove = (moveEvent: MouseEvent) => {
      setRightPanelPos({
        x: moveEvent.clientX - startX,
        y: moveEvent.clientY - startY
      });
    };

    const onMouseUp = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  };

  // Command palette logic
  const commands = useMemo(() => {
    const list = [
      { name: 'Open Home Dashboard', desc: 'Switch to the home dashboard view', shortcut: 'Home', action: () => { setActivePerspective('dashboard'); setActiveCanvasView('dashboard'); } },
      { name: 'Open HDL Code Studio', desc: 'Open Monaco Verilog code editor', shortcut: 'Ctrl+1', action: () => { setActivePerspective('hdl'); setActiveCanvasView('monaco'); } },
      { name: 'Open Waveform Studio', desc: 'Open behavioral logic waveforms', shortcut: 'Ctrl+3', action: () => { setActivePerspective('simulation'); setActiveCanvasView('waveform'); } },
      { name: 'Open RTL Schematic Analyzer', desc: 'View synthesized netlist map', shortcut: 'Ctrl+4', action: () => { setActivePerspective('schematic'); setActiveCanvasView('rtl_viewer'); } },
      { name: 'Open Resource Floorplan', desc: 'View FPGA cell floorplan blocks', shortcut: 'Ctrl+5', action: () => { setActivePerspective('schematic'); setActiveCanvasView('floorplan_studio'); } },
      { name: 'Open IO Pin Planner', desc: 'Configure physical FPGA board pins', shortcut: 'Ctrl+7', action: () => { setActivePerspective('programming'); setActiveCanvasView('pin_planner'); } },
      { name: 'Open Digital Twin Board', desc: 'View board LEDs and switches interactively', shortcut: 'Ctrl+8', action: () => { setActivePerspective('board'); setActiveCanvasView('digital_twin'); } },
      
      { name: 'Run RTL Compilation', desc: 'Run the Verilog synthesizer pipeline', shortcut: 'F5', action: () => handleCompile() },
      { name: 'Run Logic Simulation', desc: 'Generate waveform testbench stimulus', shortcut: 'F6', action: () => handleSimulate() },
      { name: 'Generate Device Bitstream', desc: 'Place & Route and build .bit image', shortcut: 'F7', action: () => handlePlaceAndRoute() },
      { name: 'Program Target FPGA Board', desc: 'Flash the bitstream to the virtual board', shortcut: 'F8', action: () => handleProgram() },
      
      { name: 'Toggle Project Explorer Sidebar', desc: 'Show or hide the left navigation panel', shortcut: 'Ctrl+B', action: () => setLeftSidebarOpen(!leftSidebarOpen) },
      { name: 'Toggle Console Panel', desc: 'Show or hide the bottom output log console', shortcut: 'Ctrl+J', action: () => setBottomConsoleOpen(!bottomConsoleOpen) },
      { name: 'Toggle Right Inspector', desc: 'Show or hide the right context inspector', shortcut: "Ctrl+'", action: () => setRightPanelOpen(!rightPanelOpen) },
      
      { name: 'Layout Preset: Coding Focus', desc: 'Optimize workspace for HDL programming', shortcut: '', action: () => handleApplyPreset('coding') },
      { name: 'Layout Preset: Simulation Analyzer', desc: 'Optimize for timing and waveform inspects', shortcut: '', action: () => handleApplyPreset('simulation') },
      { name: 'Layout Preset: RTL Netlist Debug', desc: 'Optimize for netlist cell paths & schematics', shortcut: '', action: () => handleApplyPreset('rtl_debug') },
      { name: 'Layout Preset: Digital Board Only', desc: 'Minimize sidebars for focused twin testing', shortcut: '', action: () => handleApplyPreset('board_only') },
      
      { name: 'Reset Workspace Layout', desc: 'Restore default window sizes and open state', shortcut: '', action: () => resetLayout() },
      { name: 'Export Layout JSON', desc: 'Save workspace state as a copyable text configuration', shortcut: '', action: () => {
          const json = getLayoutJSON();
          navigator.clipboard.writeText(json);
          alert('Layout JSON configuration copied to clipboard! You can paste it into the Import dialog.');
        } 
      },
      { name: 'Import Layout JSON', desc: 'Apply a pasted workspace layout configuration', shortcut: '', action: () => {
          const pasted = prompt('Paste your Layout JSON string here:');
          if (pasted) loadLayoutJSON(pasted);
        }
      }
    ];

    if (!commandQuery.trim()) return list;
    return list.filter(cmd => 
      cmd.name.toLowerCase().includes(commandQuery.toLowerCase()) ||
      cmd.desc.toLowerCase().includes(commandQuery.toLowerCase())
    );
  }, [
    commandQuery, 
    leftSidebarOpen, 
    bottomConsoleOpen, 
    rightPanelOpen, 
    splitScreenMode,
    setLeftSidebarOpen,
    setBottomConsoleOpen,
    setRightPanelOpen,
    setSplitScreenMode,
    handleApplyPreset,
    resetLayout,
    handleCompile,
    handleSimulate,
    handlePlaceAndRoute,
    handleProgram
  ]);

  const runCommandIndex = (idx: number) => {
    const cmd = commands[idx];
    if (cmd) {
      cmd.action();
      setShowCommandPalette(false);
      setCommandQuery('');
      setSelectedCommandIndex(0);
    }
  };

  const handleCommandPaletteKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedCommandIndex(prev => (prev + 1) % commands.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedCommandIndex(prev => (prev - 1 + commands.length) % commands.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      runCommandIndex(selectedCommandIndex);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setShowCommandPalette(false);
    }
  };

  const getLayoutJSON = () => {
    return JSON.stringify({
      leftSidebarOpen,
      leftSidebarWidth,
      leftTab,
      rightPanelOpen,
      rightPanelWidth,
      rightPanelFloating,
      rightPanelPos,
      rightPanelMinimized,
      bottomConsoleOpen,
      bottomConsoleHeight,
      bottomConsolePinned,
      splitScreenMode,
      splitCanvasView
    }, null, 2);
  };

  const loadLayoutJSON = (jsonStr: string) => {
    try {
      const data = JSON.parse(jsonStr);
      if (typeof data.leftSidebarOpen === 'boolean') setLeftSidebarOpen(data.leftSidebarOpen);
      if (typeof data.leftSidebarWidth === 'number') setLeftSidebarWidth(data.leftSidebarWidth);
      if (data.leftTab) setLeftTab(data.leftTab);
      if (typeof data.rightPanelOpen === 'boolean') setRightPanelOpen(data.rightPanelOpen);
      if (typeof data.rightPanelWidth === 'number') setRightPanelWidth(data.rightPanelWidth);
      if (typeof data.rightPanelFloating === 'boolean') setRightPanelFloating(data.rightPanelFloating);
      if (data.rightPanelPos) setRightPanelPos(data.rightPanelPos);
      if (typeof data.rightPanelMinimized === 'boolean') setRightPanelMinimized(data.rightPanelMinimized);
      if (typeof data.bottomConsoleOpen === 'boolean') setBottomConsoleOpen(data.bottomConsoleOpen);
      if (typeof data.bottomConsoleHeight === 'number') setBottomConsoleHeight(data.bottomConsoleHeight);
      if (typeof data.bottomConsolePinned === 'boolean') setBottomConsolePinned(data.bottomConsolePinned);
      if (typeof data.splitScreenMode === 'boolean') setSplitScreenMode(data.splitScreenMode);
      if (data.splitCanvasView) setSplitCanvasView(data.splitCanvasView);
      alert('Layout loaded successfully!');
    } catch (e) {
      alert('Invalid layout JSON format.');
    }
  };

  // Detailed rendering of context data inside the right panel
  const renderRightPanelContentBody = () => {
    return (
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4 font-sans text-xs scrollbar-thin">
        
        {/* Context: HDL Code Studio - Live Module Outline */}
        {activePerspective === 'hdl' && (() => {
          const activeFile = project?.activeFilePath ? project.files[project.activeFilePath] : null;
          
          if (!activeFile) {
            return (
              <div className="text-[8.5px] text-slate-500 italic px-1 py-4 text-center border border-dashed border-slate-800/60 rounded animate-fadeIn">
                Select a Verilog source file to begin.
              </div>
            );
          }

          if (!activeFile.name.endsWith('.v')) {
            return (
              <div className="text-[8.5px] text-slate-500 italic px-1 py-4 text-center border border-dashed border-slate-800/60 rounded animate-fadeIn">
                Open a Verilog (.v) source file to view its interface outline.
              </div>
            );
          }

          return (
            <div className="space-y-4 animate-fadeIn">
              {outline.modules.length > 0 ? (
                outline.modules.map((modName, idx) => (
                  <div key={`${modName}_${idx}`} className="space-y-3 bg-[#0D1117] border border-slate-800 p-3 rounded-lg font-mono text-[10px]">
                    <div className="text-[11px] font-bold text-sky-400 flex items-center gap-1 border-b border-slate-800/60 pb-1.5 mb-1.5">
                      <LucideIcons.FileCode size={11} />
                      <span>{modName}</span>
                    </div>

                    {/* Parameters */}
                    {outline.parameters.length > 0 && (
                      <div className="flex flex-col gap-0.5 pl-3">
                        <div className="text-[9px] uppercase font-bold text-slate-500 font-sans">Parameters</div>
                        {outline.parameters.map((p, pIdx) => (
                          <div key={`${p}_${pIdx}`} className="text-amber-400/90 pl-2">localparam {p}</div>
                        ))}
                      </div>
                    )}

                    {/* Inputs */}
                    {outline.inputs.length > 0 && (
                      <div className="flex flex-col gap-0.5 pl-3">
                        <div className="text-[9px] uppercase font-bold text-slate-500 font-sans">Inputs</div>
                        {outline.inputs.map((i, iIdx) => (
                          <div key={`${i}_${iIdx}`} className="text-emerald-400/95 pl-2 flex items-center gap-1">
                            <LucideIcons.Sliders size={8} />
                            <span>{i}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Outputs */}
                    {outline.outputs.length > 0 && (
                      <div className="flex flex-col gap-0.5 pl-3">
                        <div className="text-[9px] uppercase font-bold text-slate-500 font-sans">Outputs</div>
                        {outline.outputs.map((o, oIdx) => (
                          <div key={`${o}_${oIdx}`} className="text-rose-400/95 pl-2 flex items-center gap-1">
                            <LucideIcons.Maximize2 size={8} />
                            <span>{o}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Registers & Wires */}
                    {(outline.regs.length > 0 || outline.wires.length > 0) && (
                      <div className="flex flex-col gap-0.5 pl-3">
                        <div className="text-[9px] uppercase font-bold text-slate-500 font-sans">Internal Signals</div>
                        {outline.regs.map((r, rIdx) => (
                          <div key={`${r}_${rIdx}`} className="text-slate-400 pl-2">reg {r}</div>
                        ))}
                        {outline.wires.map((w, wIdx) => (
                          <div key={`${w}_${wIdx}`} className="text-slate-400 pl-2">wire {w}</div>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <div className="text-[8.5px] text-slate-500 italic px-1 py-4 text-center border border-dashed border-slate-800/60 rounded animate-fadeIn">
                  No modules defined in this file.
                </div>
              )}

              {/* Syntax Diagnostics & References below module outline */}
              <div className="space-y-1.5 pt-2 border-t border-slate-800/60">
                <span className="text-[8px] font-extrabold text-slate-500 uppercase tracking-widest block font-sans">Syntax Diagnostics</span>
                <div className="bg-[#0D1117] border border-emerald-500/10 rounded p-2.5 flex items-center gap-2">
                  <LucideIcons.CheckCircle size={13} className="text-emerald-500" />
                  <div>
                    <span className="block font-bold text-[9.5px] text-emerald-450 font-sans">Linter Status OK</span>
                    <span className="block text-[8px] text-slate-500 font-mono">0 active warnings</span>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[8px] font-extrabold text-slate-500 uppercase tracking-widest block font-sans">References</span>
                <div className="bg-[#0D1117] border border-slate-800 p-2.5 rounded-lg text-[8.5px] text-slate-400 leading-relaxed font-mono">
                  • 12 gates mapped<br />
                  • Clock target: 100MHz
                </div>
              </div>
            </div>
          );
        })()}

        {/* Context: Logic Waveform Simulation */}
        {activePerspective === 'simulation' && (
          <>
            {selectedSignal ? (
              <div className="space-y-1.5 p-2 bg-emerald-950/15 border border-emerald-950/40 rounded animate-fadeIn">
                <span className="text-[8px] font-extrabold text-emerald-400 uppercase tracking-widest block">Selected Signal: {selectedSignal}</span>
                <div className="bg-[#0D1117] border border-slate-800 rounded p-2 font-mono text-[8.5px] text-slate-300 space-y-1">
                  <div className="flex justify-between"><span>Type:</span> <span className="text-slate-200">wire / wire[15:0]</span></div>
                  <div className="flex justify-between"><span>Value at Cursor:</span> <span className="text-emerald-450 font-bold">{getSignalValue(selectedSignal)}</span></div>
                  <div className="flex justify-between"><span>Transitions:</span> <span className="text-slate-400">14 cycles</span></div>
                </div>
              </div>
            ) : (
              <div className="text-[8.5px] text-slate-500 italic px-1 py-3 text-center border border-dashed border-slate-800/40 rounded animate-fadeIn">
                Select a signal logic line in the waveform viewer to inspect timing transitions.
              </div>
            )}

            <div className="space-y-1.5">
              <span className="text-[8px] font-extrabold text-slate-500 uppercase tracking-widest block">Simulation Probes</span>
              <div className="space-y-1">
                {[
                  { name: 'sys_clk', type: 'clk' },
                  { name: 'rst_n', type: 'wire' },
                  { name: 'sw[0]', type: 'reg' },
                  { name: 'led[0]', type: 'wire' },
                ].map(sig => (
                  <div key={sig.name} className="flex justify-between items-center bg-[#0D1117] px-2 py-1 rounded border border-slate-800">
                    <span className="font-mono text-[9px] text-slate-300">{sig.name}</span>
                    <span className="font-mono text-[9px] font-black text-cyan-400 bg-cyan-500/5 px-1 rounded">{getSignalValue(sig.name)}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <span className="text-[8px] font-extrabold text-slate-500 uppercase tracking-widest block">Waveform Markers</span>
              <div className="bg-[#0D1117] border border-slate-800 rounded p-2 font-mono text-[8.5px] text-slate-400 space-y-1">
                <div className="flex justify-between"><span>Marker T1:</span> <span className="text-slate-200">24.5 ns</span></div>
                <div className="flex justify-between"><span>Marker T2:</span> <span className="text-slate-200">48.2 ns</span></div>
                <div className="border-t border-slate-800 my-1 pt-1 flex justify-between font-bold text-sky-400">
                  <span>Delta (ΔT):</span> <span>23.7 ns</span>
                </div>
              </div>
            </div>
          </>
        )}

        {/* Context: Schematic RTL Netlist */}
        {activePerspective === 'schematic' && activeCanvasView === 'rtl_viewer' && (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {selectedBlock ? (
              <div className="flex-1 overflow-y-auto p-3.5 space-y-4 font-mono text-[10px]">
                
                <div className="space-y-1">
                  <div className="text-[9px] text-slate-500 font-bold uppercase tracking-wider flex items-center gap-1">
                    <LucideIcons.Cpu size={10} className="text-sky-400" /> Instance Name
                  </div>
                  <div className="text-slate-200 text-xs font-bold bg-[#111827] px-2 py-1.5 border border-slate-800 rounded-none">
                    {selectedBlock.id}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">Block/Cell Type</div>
                  <div className="text-sky-400 text-xs font-bold bg-[#111827] px-2 py-1.5 border border-slate-800 rounded-none">
                    {selectedBlock.blockType || 'Generic Module'}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">Hierarchy Path</div>
                  <div className="text-slate-350 bg-[#111827] px-2 py-1.5 border border-slate-800 rounded-none truncate animate-fadeIn" title={`${selectedRTLModule || 'top'} / ${selectedBlock.id}`}>
                    {selectedRTLModule || 'top'} / {selectedBlock.id}
                  </div>
                </div>

                {/* Custom parameters/metadata display */}
                {selectedBlock.metadata && Object.keys(selectedBlock.metadata).length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">Parameters</div>
                    <div className="bg-[#111827] border border-slate-800 rounded-none p-2 space-y-1">
                      {Object.entries(selectedBlock.metadata).map(([k, v]) => (
                        <div key={k} className="flex justify-between text-slate-400 text-[9.5px]">
                          <span>{k}:</span>
                          <span className="text-amber-500 font-bold">{String(v)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Input Ports of Selected Block */}
                <div className="space-y-1.5">
                  <div className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">Input Connections</div>
                  <div className="bg-[#111827] border border-slate-800 rounded-none divide-y divide-slate-800/60 max-h-40 overflow-y-auto">
                    {selectedBlock.originalBlock?.inputs.map((i: any) => (
                      <div 
                        key={i.name} 
                        onClick={() => setSelectedSignal(i.signal)}
                        className="p-1.5 flex justify-between items-center hover:bg-slate-800/30 cursor-pointer"
                      >
                        <span className="text-blue-400 font-bold">{i.name}</span>
                        <span className="text-slate-400 font-semibold text-[8.5px] truncate max-w-[120px]" title={`Net: ${i.signal}`}>
                          {i.signal} {i.width > 1 ? `[${i.width-1}:0]` : ''}
                        </span>
                      </div>
                    ))}
                    {(!selectedBlock.originalBlock?.inputs || selectedBlock.originalBlock.inputs.length === 0) && (
                      <div className="p-2 text-slate-600 italic">No input connections</div>
                    )}
                  </div>
                </div>

                {/* Output Ports of Selected Block */}
                <div className="space-y-1.5">
                  <div className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">Output Connections</div>
                  <div className="bg-[#111827] border border-slate-800 rounded-none divide-y divide-slate-800/60 max-h-40 overflow-y-auto">
                    {selectedBlock.originalBlock?.outputs.map((o: any) => (
                      <div 
                        key={o.name} 
                        onClick={() => setSelectedSignal(o.signal)}
                        className="p-1.5 flex justify-between items-center hover:bg-slate-800/30 cursor-pointer"
                      >
                        <span className="text-red-400 font-bold">{o.name}</span>
                        <span className="text-slate-400 font-semibold text-[8.5px] truncate max-w-[120px]" title={`Net: ${o.signal}`}>
                          {o.signal} {o.width > 1 ? `[${o.width-1}:0]` : ''}
                        </span>
                      </div>
                    ))}
                    {(!selectedBlock.originalBlock?.outputs || selectedBlock.originalBlock.outputs.length === 0) && (
                      <div className="p-2 text-slate-600 italic">No output connections</div>
                    )}
                  </div>
                </div>

                {/* Live synthesized HDL Source Preview */}
                <div className="space-y-1.5">
                  <div className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">HDL Source Representation</div>
                  <pre className="bg-slate-950 p-2 border border-slate-850 rounded-none text-[8px] font-mono text-emerald-400 overflow-x-auto whitespace-pre leading-relaxed select-text">
                    {getHDLSource(selectedBlock)}
                  </pre>
                </div>

              </div>
            ) : selectedNetProperties ? (
              <div className="flex-1 overflow-y-auto p-3.5 space-y-4 animate-fadeIn font-mono text-[10px]">
                
                <div className="space-y-1">
                  <div className="text-[9px] text-slate-500 font-bold uppercase tracking-wider flex items-center gap-1">
                    <LucideIcons.GitBranch size={10} className="text-sky-400" /> Signal Net Name
                  </div>
                  <div className="text-slate-200 text-xs font-bold bg-[#111827] px-2 py-1.5 border border-slate-800 rounded-none">
                    {selectedNetProperties.name}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">Bus Width / Type</div>
                  <div className="text-sky-400 text-xs font-bold bg-[#111827] px-2 py-1.5 border border-slate-800 rounded-none flex justify-between">
                    <span>{selectedNetProperties.isBus ? 'Bus Wire' : 'Scalar Wire'}</span>
                    <span className="text-amber-500">{selectedNetProperties.width}-bit</span>
                  </div>
                </div>

                {/* Net Source Driver Block */}
                <div className="space-y-1.5">
                  <div className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">Source Driver</div>
                  <div className="bg-[#111827] border border-slate-800 rounded-none p-2">
                    {selectedNetProperties.driverCell ? (
                      <div className="space-y-1">
                        <div className="flex justify-between font-bold text-slate-200">
                          <span>Cell ID:</span>
                          <span className="text-sky-400 hover:underline cursor-pointer" onClick={() => setSelectedNodeId(selectedNetProperties.driverCell!.id)}>
                            {selectedNetProperties.driverCell.id}
                          </span>
                        </div>
                        <div className="flex justify-between text-slate-450 text-[8.5px]">
                          <span>Output Port:</span>
                          <span className="text-red-400">{selectedNetProperties.driverPort}</span>
                        </div>
                      </div>
                    ) : (
                      <div className="text-slate-500 italic">Driven by external input port</div>
                    )}
                  </div>
                </div>

                {/* Net Destination Loads List */}
                <div className="space-y-1.5">
                  <div className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">Destination Loads ({selectedNetProperties.loadCells.length})</div>
                  <div className="bg-[#111827] border border-slate-800 rounded-none divide-y divide-slate-800/60 max-h-48 overflow-y-auto">
                    {selectedNetProperties.loadCells.map((load: any, idx: number) => (
                      <div key={idx} className="p-2 flex justify-between items-center hover:bg-slate-800/20">
                        <span className="text-sky-400 hover:underline cursor-pointer font-bold" onClick={() => setSelectedNodeId(load.node.id)}>
                          {load.node.id}
                        </span>
                        <span className="text-blue-400 font-bold text-[8.5px]">
                          {load.port}
                        </span>
                      </div>
                    ))}
                    {selectedNetProperties.loadCells.length === 0 && (
                      <div className="p-2 text-slate-600 italic">No active load connections (floating net)</div>
                    )}
                  </div>
                </div>

                <div className="bg-sky-500/5 border border-sky-500/20 p-2.5 rounded-none text-[8.5px] leading-relaxed text-slate-400">
                  <span className="text-[#38bdf8] font-bold">MANHATTAN TRACE:</span> This wire is highlighted in cyan across the schematic. Forward and backward signal paths are highlighted to trace propagation.
                </div>

              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-4 text-center text-slate-600 select-none">
                <LucideIcons.Compass size={24} className="text-slate-700 mb-2" />
                <div className="text-[9px] uppercase tracking-wider font-bold text-slate-500 mb-1">No component selected</div>
                <div className="text-[8.5px] leading-relaxed max-w-[180px]">Select any component block or click directly on any net wire inside the schematic to inspect physical nets, load connections, driver pins, and synthesizable HDL.</div>
              </div>
            )}
          </div>
        )}

        {/* Context: Silicon Floorplan / Resource Utilization */}
        {activePerspective === 'schematic' && activeCanvasView === 'floorplan_studio' && (
          <div className="space-y-4 animate-fadeIn">
            <div className="flex items-center gap-1.5 border-b border-[#30363D] pb-1.5">
              <Layers size={12} className="text-sky-400 animate-pulse" />
              <span className="text-[9px] font-extrabold text-slate-450 uppercase tracking-widest block">Resource Utilization</span>
            </div>
            
            <div className="space-y-3">
              {[
                { name: 'LUT Cells', used: resources.lutsUsed, total: resources.lutsTotal, pct: ((resources.lutsUsed / (resources.lutsTotal || 1)) * 100).toFixed(2) + '%', color: 'bg-sky-500' },
                { name: 'Registers (FF)', used: resources.ffsUsed, total: resources.ffsTotal, pct: ((resources.ffsUsed / (resources.ffsTotal || 1)) * 100).toFixed(2) + '%', color: 'bg-slate-400' },
                { name: 'DSP Slices', used: resources.dspsUsed, total: resources.dspsTotal, pct: ((resources.dspsUsed / (resources.dspsTotal || 1)) * 100).toFixed(2) + '%', color: 'bg-purple-500' },
                { name: 'Block RAM', used: resources.bramsUsed, total: resources.bramsTotal, pct: ((resources.bramsUsed / (resources.bramsTotal || 1)) * 100).toFixed(2) + '%', color: 'bg-amber-500' },
              ].map(res => (
                <div key={res.name} className="space-y-1 bg-[#0b0f19]/60 border border-[#30363D]/40 p-2.5 rounded-lg font-sans">
                  <div className="flex justify-between text-[10px] text-slate-400 font-bold">
                    <span>{res.name}</span>
                    <span className="text-slate-300 font-mono">{res.used} / {res.total}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden flex-1">
                      <div className={`h-full ${res.color} rounded-full`} style={{ width: res.pct }} />
                    </div>
                    <span className="text-[10px] font-black text-sky-400 font-mono w-12 text-right">{res.pct}</span>
                  </div>
                </div>
              ))}

              {/* Global Buffers */}
              <div className="bg-[#0b0f19]/60 border border-[#30363D]/40 p-2.5 rounded-lg flex justify-between items-center font-sans text-[10px]">
                <div className="font-bold text-slate-400">Global Buffers</div>
                <div className="flex items-center gap-1.5 font-mono text-slate-200">
                  <span className="font-black text-slate-100">{resources.bufgsUsed} / {resources.bufgsTotal}</span>
                  <span className="text-[8px] text-slate-500 font-sans font-semibold bg-slate-850 px-1 py-0.5 rounded">Clock Routing</span>
                </div>
              </div>


            </div>
          </div>
        )}





        {/* Context: Digital Twin Board */}
        {activePerspective === 'board' && (
          <>
            <div className="space-y-1.5">
              <span className="text-[8px] font-extrabold text-slate-500 uppercase tracking-widest block">Live Twin IO State</span>
              <div className="grid grid-cols-2 gap-1.5">
                <div className="bg-[#0D1117] border border-slate-800 p-1.5 text-center rounded">
                  <span className="block text-[8px] text-slate-500 font-bold uppercase">LEDs On</span>
                  <span className="block font-mono text-[10px] font-black text-cyan-400">
                    {Object.keys(outputs).filter(k => k.toLowerCase().startsWith('led') && outputs[k] === 1).length} / 16
                  </span>
                </div>
                <div className="bg-[#0D1117] border border-slate-800 p-1.5 text-center rounded">
                  <span className="block text-[8px] text-slate-500 font-bold uppercase">Active Inputs</span>
                  <span className="block font-mono text-[9px] font-semibold text-cyan-400 truncate">
                    {Object.keys(inputs).filter(k => inputs[k] === 1).map(k => k.toUpperCase().replace('SW[', 'SW').replace(']', '')).join(', ') || 'NONE'}
                  </span>
                </div>
              </div>
            </div>

            {selectedSignal ? (
              <div className="space-y-1.5 p-2.5 bg-indigo-950/15 border border-indigo-950/40 rounded-lg animate-fadeIn">
                <span className="text-[8px] font-extrabold text-indigo-400 uppercase tracking-widest block font-sans">Signal Inspector</span>
                <div className="bg-[#0D1117] border border-slate-800 rounded p-2.5 font-mono text-[8.5px] text-slate-300 space-y-1.5">
                  <div className="flex justify-between"><span>Element:</span> <span className="text-white font-bold">{selectedSignal}</span></div>
                  <div className="flex justify-between"><span>Type:</span> <span className="text-slate-400">{selectedSignal.startsWith('SW') ? 'Slide Switch' : selectedSignal.startsWith('BTN') ? 'Push Button' : selectedSignal.startsWith('LD') ? 'LED Indicator' : 'UART Term'}</span></div>
                  <div className="flex justify-between"><span>State Value:</span> <span className="text-cyan-400 font-black">{getSignalValue(selectedSignal)}</span></div>
                  <div className="flex justify-between"><span>FPGA Pin:</span> <span className="text-amber-400 font-bold">{getPhysicalPinForSignal(selectedSignal)}</span></div>
                  <div className="flex justify-between"><span>Direction:</span> <span className="text-slate-450">{selectedSignal.startsWith('SW') || selectedSignal.startsWith('BTN') ? 'INPUT' : 'OUTPUT'}</span></div>
                </div>
              </div>
            ) : (
              <div className="text-[8.5px] text-slate-500 italic px-1 py-3 text-center border border-dashed border-slate-800/40 rounded animate-fadeIn">
                Click an LED, Switch, Button or Pin on the board to inspect its real-time signal.
              </div>
            )}
          </>
        )}

        {/* Context: Pin Planner */}
        {activePerspective === 'programming' && activeCanvasView === 'pin_planner' && (
          <>
            <div className="p-3 bg-indigo-950/20 rounded-lg border border-indigo-900/30 flex flex-col gap-2">
              <div className="flex items-center gap-1.5 text-indigo-400 font-bold">
                <Info size={13} />
                <span className="text-[9.5px] font-black uppercase tracking-wider">What is Pin Mapping?</span>
              </div>
              <p className="text-[9px] text-slate-400 leading-relaxed font-sans">
                On FPGAs, physical package pins (like <strong className="text-indigo-300 font-mono">V17</strong>, <strong className="text-emerald-300 font-mono">U16</strong>, or <strong className="text-amber-300 font-mono">W5</strong>) are hardwired to actual board components (slideswitches, LEDs, clock crystal).
              </p>
              <p className="text-[9px] text-slate-400 leading-relaxed font-sans">
                Verilog ports like <code className="text-indigo-300 font-mono bg-[#0D1117] px-1 py-0.5 rounded">sw[0]</code> or <code className="text-emerald-300 font-mono bg-[#0D1117] px-1 py-0.5 rounded">led[0]</code> must be assigned to exact pins in your <code className="text-cyan-400 font-mono">.xdc</code> constraints file to route interactive board inputs and outputs correctly.
              </p>
            </div>

            <div className="space-y-1.5 p-2.5 bg-[#0D1117]/60 border border-slate-800 rounded-lg">
              <span className="text-[8px] font-extrabold text-slate-500 uppercase tracking-widest block font-sans">Pin Planner Statistics</span>
              <div className="grid grid-cols-3 gap-1.5 font-mono text-[9px]">
                <div className="bg-[#121826]/85 border border-slate-800/90 p-1.5 rounded text-center">
                  <span className="block text-[7.5px] text-slate-500 font-bold uppercase mb-0.5">Total</span>
                  <strong className="text-white font-bold text-[10.5px]">{pinStats.total}</strong>
                </div>
                <div className="bg-emerald-500/5 border border-emerald-500/20 p-1.5 rounded text-center">
                  <span className="block text-[7.5px] text-emerald-500 font-bold uppercase mb-0.5">Assigned</span>
                  <strong className="text-emerald-400 font-bold text-[10.5px]">{pinStats.assigned}</strong>
                </div>
                <div className="bg-indigo-500/5 border border-indigo-500/20 p-1.5 rounded text-center">
                  <span className="block text-[7.5px] text-indigo-400 font-bold uppercase mb-0.5">Unassigned</span>
                  <strong className="text-indigo-400 font-bold text-[10.5px]">{pinStats.unassigned}</strong>
                </div>
              </div>
            </div>

            {selectedPin ? (
              <div className="space-y-1.5 p-2 bg-cyan-950/15 border border-cyan-950/40 rounded-lg animate-fadeIn">
                <span className="text-[8px] font-extrabold text-cyan-400 uppercase tracking-widest block font-sans">Pin Inspector</span>
                <div className="bg-[#0D1117] border border-slate-800 rounded p-2.5 font-mono text-[8.5px] text-slate-400 space-y-1.5">
                  <div>Port Name: <span className="text-white font-bold">{selectedPin}</span></div>
                  <div>Pin Location: <span className="text-cyan-400 font-bold">{getPhysicalPinForSignal(selectedPin)}</span></div>
                  <div>IO Standard: <span className="text-slate-200">LVCMOS33</span></div>
                  <div>Slew Rate: <span className="text-slate-200">FAST</span></div>
                  <div>Drive Strength: <span className="text-slate-200">12mA</span></div>
                </div>
              </div>
            ) : (
              <div className="text-[8.5px] text-slate-500 italic px-1 py-3 text-center border border-dashed border-slate-800/40 rounded animate-fadeIn">
                Select a physical pin in the Pin Planner layout to view its electronic properties.
              </div>
            )}

            <div className="p-3 bg-[#0D1117]/60 border border-slate-800 rounded-lg font-mono text-[9px] text-slate-400 space-y-1.5">
              <span className="text-[8px] font-extrabold text-slate-500 uppercase tracking-widest block font-sans">Constraint Status</span>
              <div className="flex items-center justify-between">
                <span>Active Constraints:</span>
                <span className="text-slate-200 font-bold">{pinStats.assigned} files</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Rule Check:</span>
                <div className="flex items-center gap-1 text-emerald-450 font-bold">
                  <CheckCircle size={10} className="text-emerald-500" />
                  <span>Passed</span>
                </div>
              </div>
            </div>
          </>
        )}

        {/* Context: Dashboard / Fallback */}
        {activePerspective === 'dashboard' && (
          <>
            <div className="space-y-1.5">
              <span className="text-[8px] font-extrabold text-slate-500 uppercase tracking-widest block">Project Info</span>
              <div className="bg-[#0D1117] border border-slate-800 rounded p-2 font-mono text-[8.5px] text-slate-450 space-y-1">
                <div>Workspace: <span className="text-indigo-400 font-bold">FPGA_Lab_1</span></div>
                <div>Fitter: <span className="text-slate-300">Artix-7 XC7A35T</span></div>
                <div>Sources: <span className="text-slate-300">4 Verilog files</span></div>
              </div>
            </div>
          </>
        )}

      </div>
    );
  };

  const renderRightPanelContent = () => {
    return (
      <div className="h-full flex flex-col overflow-hidden">
        {/* Panel Header */}
        <div className="h-11 border-b border-[#30363D] px-4 flex items-center justify-between bg-[#111622]/40 shrink-0">
          <span className="text-[9px] font-black uppercase tracking-widest text-slate-350">
            {activePerspective === 'hdl' && "Module Outline"}
            {activePerspective === 'simulation' && "Signal Inspector"}
            {activePerspective === 'schematic' && activeCanvasView === 'rtl_viewer' && "Schematic Properties"}
            {activePerspective === 'schematic' && activeCanvasView === 'floorplan_studio' && "Silicon Floorplan"}
            {activePerspective === 'board' && "Twin Live Signals"}
            {activePerspective === 'programming' && "Pin Inspector"}
            {activePerspective === 'dashboard' && "System Inspector"}
          </span>
          
          <div className="flex items-center gap-1.5">
            <button 
              onClick={() => {
                setRightPanelFloating(true);
                // Position near center right of workspace
                setRightPanelPos({ x: window.innerWidth - rightPanelWidth - 80, y: 120 });
              }}
              className="px-1.5 py-0.5 rounded bg-slate-800 text-[8px] font-bold text-slate-450 hover:text-white cursor-pointer border-none"
              title="Float panel"
            >
              Float
            </button>
            <button 
              onClick={() => setRightPanelOpen(false)}
              className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-white cursor-pointer border-none bg-transparent"
            >
              <X size={12} />
            </button>
          </div>
        </div>
        {renderRightPanelContentBody()}
      </div>
    );
  };

  return (
    <div className="flex flex-col h-screen w-screen bg-[#0D1117] text-[#c9d1d9] overflow-hidden select-none font-sans">
      
      {/* ==================== GMAIL TOP HEADER BAR ==================== */}
      <header className="w-full flex items-center justify-between h-14 px-5 bg-[#161B22] border-b border-[#30363D] shrink-0 z-50 relative">
        
        {/* Dynamic progress bar under header (no text) */}
        {activeJob.status === 'running' && (
          <div className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-slate-850 overflow-hidden">
            <div 
              className="h-full bg-gradient-to-r from-indigo-500 via-cyan-400 to-indigo-500 shadow-[0_0_8px_rgba(99,102,241,0.8)] transition-all duration-300"
              style={{ width: `${activeJob.progress}%` }}
            />
          </div>
        )}
        
        {/* Left Area: Logo, Menu Toggle & Nav Buttons */}
        <div className="flex items-center gap-4 shrink-0">
          <button 
            onClick={() => setLeftSidebarOpen(!leftSidebarOpen)}
            className="p-1.5 hover:bg-slate-800/60 text-slate-400 hover:text-slate-150 rounded-lg bg-transparent border-none cursor-pointer transition-colors"
            title="Toggle Project Explorer Sidebar"
          >
            <Menu size={18} />
          </button>
          
          <div className="flex items-center gap-2.5 mr-2">
            <div className="w-8 h-8 rounded-full overflow-hidden flex items-center justify-center shrink-0 bg-transparent transition-all hover:scale-105 duration-200">
              <img src="/logo.png" alt="SSVISIONLAB logo" className="w-full h-full object-contain rounded-full" referrerPolicy="no-referrer" />
            </div>
            <div className="flex flex-col">
              <span className="text-xs font-black tracking-wider text-slate-100 uppercase font-sans">SSVISIONLAB</span>
              <span className="text-[8px] text-sky-400 font-mono font-bold tracking-widest leading-none mt-0.5">VIRTUAL FPGA WORKBENCH</span>
            </div>
          </div>
        </div>

        {/* Right Area: Export and Import Project Buttons */}
        <div className="flex items-center gap-2 shrink-0 ml-auto pr-4">
          <input 
            type="file" 
            ref={fileInputRef} 
            onChange={handleImportProject} 
            className="hidden" 
            accept=".json" 
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-slate-100 border border-[#30363D] hover:border-[#8b949e]/40 rounded-lg cursor-pointer transition-all active:scale-95 font-medium font-sans h-8"
            title="Upload and load an FPGA project JSON"
          >
            <LucideIcons.Upload size={13} className="text-emerald-400" />
            <span>Import Project</span>
          </button>
          
          <button
            onClick={handleExportProject}
            className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-slate-100 border border-[#30363D] hover:border-[#8b949e]/40 rounded-lg cursor-pointer transition-all active:scale-95 font-medium font-sans h-8"
            title="Download the entire project files as a JSON package"
          >
            <LucideIcons.Download size={13} className="text-sky-400" />
            <span>Export Project</span>
          </button>
        </div>

      </header>

      {/* ==================== MAIN ROW LAYOUT ==================== */}
      <div className="flex-1 flex overflow-hidden w-full relative">

        {/* ==================== GMAIL LEFT SIDEBAR COLUMN ==================== */}
        {leftSidebarOpen && (
          <aside 
            className="h-full bg-[#161B22] border-r border-[#30363D] flex flex-col justify-between shrink-0 relative select-none overflow-hidden"
            style={{ width: `${leftSidebarWidth}px` }}
          >
            {/* Draggable resize handle */}
            <div 
              onMouseDown={handleLeftSidebarMouseDown}
              className="absolute right-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-sky-500/50 transition-colors z-40"
              title="Drag to resize sidebar"
            />

            <div className="flex flex-col overflow-hidden h-full w-full">
              {activePerspective === 'dashboard' ? (
                <ProjectConfigSidebar />
              ) : activeCanvasView === 'floorplan_studio' ? (
                <FloorplanExplorer />
              ) : activeCanvasView === 'rtl_viewer' ? (
                <RTLExplorer />
              ) : activeCanvasView === 'pin_planner' ? (
                <PinExplorer />
              ) : activePerspective === 'simulation' ? (
                <WaveformExplorer />
              ) : (
                filteredProject && (
                  <ProjectTree
                    project={filteredProject}
                    onSelectFile={handleSelectFile}
                    onCreateFile={handleCreateFile}
                    onDeleteFile={handleDeleteFile}
                    activeCanvasView={activeCanvasView}
                  />
                )
              )}
            </div>
          </aside>
        )}

        {/* ==================== CENTRAL MAIN CONTENT WORKSPACE ==================== */}
        <main className="flex-1 flex flex-col min-w-0 bg-[#0D1117] h-full overflow-hidden relative">
          
          {/* ==================== WORKSPACE INNER PANELS CONTAINER ==================== */}
          <div className="flex-1 relative w-full h-full overflow-hidden">
            {WorkspaceComponent ? (
              <WorkspaceComponent />
            ) : (
              <div className="flex-1 flex items-center justify-center text-slate-500 font-mono text-xs">
                No active engineering workspace registered.
              </div>
            )}
          </div>

          {/* Floating Right Panel Toggle Handle on Divider */}
          <div className="absolute right-0 top-1/2 -translate-y-1/2 z-40">
            <button
              onClick={() => setRightPanelOpen(!rightPanelOpen)}
              className="group/toggle w-5 h-20 bg-[#161B22]/95 hover:bg-[#1f242c] border border-r-0 border-[#30363D] rounded-l-xl shadow-xl flex flex-col items-center justify-center cursor-pointer text-slate-400 hover:text-slate-200 transition-all duration-150 outline-none"
              title={rightPanelOpen ? "Hide Panel" : "Show Panel"}
            >
              {rightPanelOpen ? (
                <ChevronRight size={14} className="transition-transform group-hover/toggle:translate-x-0.5" />
              ) : (
                <ChevronLeft size={14} className="transition-transform group-hover/toggle:-translate-x-0.5" />
              )}
            </button>
          </div>

        </main>

        {/* ==================== DYNAMIC RIGHT CONTEXT PANEL (DOCKED) ==================== */}
        {rightPanelOpen && !rightPanelFloating && (
          <aside 
            className="h-full bg-[#161B22] border-l border-[#30363D] flex flex-col shrink-0 select-none relative overflow-hidden"
            style={{ width: `${rightPanelWidth}px` }}
          >
            {/* Resize Handle on left edge */}
            <div 
              onMouseDown={handleRightPanelResizeMouseDown}
              className="absolute left-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-sky-500/50 transition-colors z-30"
              title="Drag to resize inspector"
            />
            {renderRightPanelContent()}
          </aside>
        )}

        {/* ==================== COLLAPSIBLE AI ASSISTANT PANEL ==================== */}
        <aside 
          className={`h-full bg-[#161B22] flex flex-col shrink-0 transition-all duration-200 ease-in-out select-none overflow-hidden ${
            aiPanelOpen ? 'w-[320px] border-l border-[#30363D]' : 'w-0 border-l-0'
          }`}
        >
          <div className="w-[320px] h-full flex flex-col justify-between overflow-hidden">
            
            {/* Header */}
            <div className="h-12 border-b border-[#30363D] px-4 flex items-center justify-between bg-[#111622]/40">
              <div className="flex items-center gap-2">
                <Sparkles size={14} className="text-indigo-400" />
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-100">AI Copilot Studio</span>
              </div>
              <button 
                onClick={() => setAiPanelOpen(false)}
                className="p-1 hover:bg-slate-800/60 rounded text-slate-400 hover:text-slate-100 bg-transparent border-none cursor-pointer transition-colors"
              >
                <X size={14} />
              </button>
            </div>

            {/* Coming Soon Screen */}
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center select-none overflow-y-auto scrollbar-thin">
              <div className="w-16 h-16 rounded-full bg-indigo-500/10 border border-indigo-500/25 flex items-center justify-center text-indigo-400 mb-5 relative shrink-0">
                <Sparkles size={28} className="animate-pulse" />
                <div className="absolute -top-1 -right-1 bg-indigo-500 text-[7px] text-white font-extrabold px-1.5 py-0.5 rounded-full uppercase tracking-wider animate-bounce">
                  v2.0
                </div>
              </div>
              
              <h3 className="text-xs font-extrabold text-slate-100 uppercase tracking-widest mb-1 font-sans">
                AI Copilot Studio
              </h3>
              
              <div className="inline-block px-2 py-0.5 rounded bg-indigo-500/10 border border-indigo-500/20 text-[8px] font-black text-indigo-400 uppercase tracking-widest mb-4 font-mono">
                Coming Soon
              </div>
              
              <p className="text-[10px] text-slate-400 leading-relaxed font-sans max-w-xs mb-6">
                The AI Co-Designer Studio is currently undergoing integration testing.
                In the upcoming release, this assistant will provide real-time Verilog logic generation, intelligent timing hazard checks, and automated constraint mapping directly for your active design.
              </p>

              <div className="w-full border-t border-slate-800/80 pt-5 flex flex-col gap-2">
                <div className="text-[8px] font-bold text-slate-500 uppercase tracking-widest text-left px-1 mb-1 font-sans">
                  Preview Features
                </div>
                <div className="flex flex-col gap-1.5 text-left text-[9.5px] text-slate-400 font-sans">
                  <div className="flex items-center gap-2.5 p-2 rounded-lg bg-slate-900/40 border border-slate-800/50">
                    <div className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse" />
                    <span>HDL Code Architecture Analysis</span>
                  </div>
                  <div className="flex items-center gap-2.5 p-2 rounded-lg bg-slate-900/40 border border-slate-800/50">
                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span>Real-Time Testbench Generation</span>
                  </div>
                  <div className="flex items-center gap-2.5 p-2 rounded-lg bg-slate-900/40 border border-slate-800/50">
                    <div className="w-1.5 h-1.5 rounded-full bg-pink-400 animate-pulse" />
                    <span>Automated Constraints Optimization</span>
                  </div>
                </div>
              </div>
            </div>

          </div>
        </aside>

        {/* ==================== RIGHT NAVIGATION RAIL ==================== */}
        <aside 
          className="bg-slate-950/70 border-l border-slate-800/80 backdrop-blur-xl flex flex-col justify-between py-3 shrink-0 z-40 select-none overflow-hidden shadow-[0_0_20px_rgba(0,0,0,0.4)]"
          style={{ 
            width: isRailHovered ? 220 : 60, 
            transition: 'width 220ms cubic-bezier(0.4, 0, 0.2, 1)' 
          }}
          onMouseEnter={() => setIsRailHovered(true)}
          onMouseLeave={() => setIsRailHovered(false)}
        >
          
          {/* Top navigation items */}
          <div className="flex flex-col gap-0.5 w-full">
            {/* Decorative header indicator */}
            <div className="flex items-center justify-center py-2 mb-3 border-b border-slate-850/40 shrink-0">
              {isRailHovered ? (
                <div className="flex items-center gap-1.5 text-[9px] font-black text-slate-400 tracking-widest uppercase animate-fade-in">
                  <Cpu size={12} className="text-cyan-500 animate-pulse" />
                  <span>Workflow Rail</span>
                </div>
              ) : (
                <Cpu size={13} className="text-slate-500 animate-pulse" />
              )}
            </div>

            {navItems.map(item => {
              const isActive = activePerspective === item.id && activeCanvasView === item.canvasView;

              // Helper to map color theme variables dynamically
              const getColorClasses = (itemId: string, canvasView: string) => {
                if (itemId === 'dashboard') return { text: 'text-indigo-400', bar: 'bg-indigo-500 shadow-[0_0_8px_rgba(99,102,241,0.6)]', activeBg: 'bg-indigo-500/10 border-indigo-500/20 text-indigo-300 hover:bg-indigo-500/20 hover:border-indigo-500/40 hover:text-indigo-200' };
                if (itemId === 'hdl') return { text: 'text-amber-400', bar: 'bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.6)]', activeBg: 'bg-amber-500/10 border-amber-500/20 text-amber-300 hover:bg-amber-500/20 hover:border-amber-500/40 hover:text-amber-200' };
                if (itemId === 'simulation') return { text: 'text-emerald-400', bar: 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.6)]', activeBg: 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300 hover:bg-emerald-500/20 hover:border-emerald-500/40 hover:text-emerald-200' };
                if (itemId === 'schematic' && canvasView === 'rtl_viewer') return { text: 'text-pink-400', bar: 'bg-pink-500 shadow-[0_0_8px_rgba(236,72,153,0.6)]', activeBg: 'bg-pink-500/10 border-pink-500/20 text-pink-300 hover:bg-pink-500/20 hover:border-pink-500/40 hover:text-pink-200' };
                if (itemId === 'schematic' && canvasView === 'floorplan_studio') return { text: 'text-rose-400', bar: 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.6)]', activeBg: 'bg-rose-500/10 border-rose-500/20 text-rose-300 hover:bg-rose-500/20 hover:border-rose-500/40 hover:text-rose-200' };
                if (itemId === 'programming') return { text: 'text-teal-400', bar: 'bg-teal-500 shadow-[0_0_8px_rgba(20,184,166,0.6)]', activeBg: 'bg-teal-500/10 border-teal-500/20 text-teal-300 hover:bg-teal-500/20 hover:border-teal-500/40 hover:text-teal-200' };
                if (itemId === 'board') return { text: 'text-cyan-400', bar: 'bg-cyan-500 shadow-[0_0_8px_rgba(6,182,212,0.6)]', activeBg: 'bg-cyan-500/10 border-cyan-500/20 text-cyan-300 hover:bg-cyan-500/20 hover:border-cyan-400/40 hover:text-cyan-200' };
                return { text: 'text-slate-400', bar: 'bg-slate-400', activeBg: 'bg-slate-800 border-slate-700 text-slate-100 hover:bg-slate-700/50' };
              };

              const theme = getColorClasses(item.id, item.canvasView);

              // Contextual label for the active page
              const getContextLabel = () => {
                if (isActive && isRailHovered) {
                  if (item.id === 'hdl') return 'Compile';
                  if (item.id === 'simulation') return 'Simulate';
                  if (item.id === 'schematic' && item.canvasView === 'rtl_viewer') return 'Synthesize';
                  if (item.id === 'schematic' && item.canvasView === 'floorplan_studio') return 'Floorplan';
                  if (item.id === 'programming' && item.canvasView === 'pin_planner') return 'Pin Plan';
                  if (item.id === 'board') return 'Program';
                  if (item.id === 'dashboard') return 'Home';
                }

                if (item.id === 'dashboard') return 'Home';
                if (item.id === 'hdl') return 'HDL Editor';
                if (item.id === 'simulation') return 'Waveforms';
                if (item.id === 'schematic' && item.canvasView === 'rtl_viewer') return 'RTL Viewer';
                if (item.id === 'schematic' && item.canvasView === 'floorplan_studio') return 'Floorplan';
                if (item.id === 'programming' && item.canvasView === 'pin_planner') return 'Pin Planner';
                if (item.id === 'board') return 'Board Studio';
                return item.label;
              };

              // Static icon — consistent in both collapsed and expanded states
              const getIcon = () => {
                const iconClass = isActive ? theme.text : 'text-slate-500 group-hover/item:text-slate-300';
                const size = 18;

                if (isActive && item.id !== 'dashboard') {
                  const isRunning = activeJob.status === 'running' && (
                    (item.id === 'hdl' && activeJob.stage === 'Compile') ||
                    (item.id === 'simulation' && activeJob.stage === 'Simulation') ||
                    (item.id === 'schematic' && item.canvasView === 'rtl_viewer' && activeJob.stage === 'Synthesis') ||
                    (item.id === 'board' && activeJob.stage === 'Configure Twin')
                  );
                  return <Play size={size} className={`${theme.text} fill-cyan-450/15 group-hover/item:text-cyan-300 group-hover/item:fill-cyan-400/35 transition-all ${isRunning ? 'animate-pulse scale-105' : ''}`} />;
                }

                if (item.id === 'dashboard') return <Home size={size} className={iconClass} />;
                if (item.id === 'hdl') return <Code2 size={size} className={`${iconClass} ${activeJob.status === 'running' && activeJob.stage === 'Compile' ? 'animate-spin' : ''}`} />;
                if (item.id === 'simulation') return <Activity size={size} className={`${iconClass} ${activeJob.status === 'running' && activeJob.stage === 'Simulation' ? 'animate-pulse' : ''}`} />;
                if (item.id === 'schematic' && item.canvasView === 'rtl_viewer') return <Layers size={size} className={`${iconClass} ${activeJob.status === 'running' && activeJob.stage === 'Synthesis' ? 'animate-pulse' : ''}`} />;
                if (item.id === 'schematic' && item.canvasView === 'floorplan_studio') return <LayoutGrid size={size} className={iconClass} />;
                if (item.id === 'programming' && item.canvasView === 'pin_planner') return <Grid size={size} className={iconClass} />;
                if (item.id === 'board') return <Cpu size={size} className={`${iconClass} ${activeJob.status === 'running' && activeJob.stage === 'Configure Twin' ? 'animate-spin' : 'animate-pulse'}`} />;
                return <Home size={size} className={iconClass} />;
              };

              return (
                <button
                  key={`${item.id}_${item.canvasView}`}
                  onClick={() => {
                    if (isActive) {
                      // Clicking an already active perspective triggers its primary action
                      if (item.id === 'hdl') handleCompile();
                      else if (item.id === 'simulation') handleSimulate();
                      else if (item.id === 'schematic' && item.canvasView === 'rtl_viewer') handleSynthesize();
                      else if (item.id === 'board') handleProgram();
                      else if (item.id === 'programming' && item.canvasView === 'pin_planner') handlePlaceAndRoute();
                      return;
                    }

                    setActivePerspective(item.id);
                    setActiveCanvasView(item.canvasView);
                    
                    // Auto hide left explorer on digital twin board
                    if (item.id === 'board') {
                      setLeftSidebarOpen(false);
                    } else {
                      setLeftSidebarOpen(true);
                    }

                    // Auto open right panel for Pin Planner
                    if (item.id === 'programming' && item.canvasView === 'pin_planner') {
                      setRightPanelOpen(true);
                    }
                  }}
                  className={`group/item relative flex items-center h-10 mx-1.5 rounded-lg border border-solid cursor-pointer outline-none transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] ${
                    isActive 
                      ? theme.activeBg
                      : 'bg-transparent border-transparent hover:bg-slate-800/30 text-slate-400 hover:text-slate-200'
                  }`}
                  style={{ 
                    paddingLeft: isRailHovered ? 14 : 0,
                    paddingRight: isRailHovered ? 14 : 0,
                    justifyContent: isRailHovered ? 'space-between' : 'center',
                    transition: 'padding 220ms cubic-bezier(0.4, 0, 0.2, 1)'
                  }}
                >
                  {/* Label — only visible when expanded */}
                  <span 
                    className={`text-[11px] font-bold tracking-wide whitespace-nowrap font-sans uppercase ${
                      isActive ? 'text-slate-100 font-extrabold' : 'text-slate-400'
                    }`}
                    style={{
                      opacity: isRailHovered ? 1 : 0,
                      transform: isRailHovered ? 'translateX(0)' : 'translateX(6px)',
                      transition: 'opacity 180ms ease-out, transform 180ms ease-out',
                      position: isRailHovered ? 'relative' : 'absolute',
                      pointerEvents: isRailHovered ? 'auto' : 'none',
                      width: isRailHovered ? 'auto' : 0,
                      overflow: 'hidden',
                    }}
                  >
                    {getContextLabel()}
                  </span>

                  {/* Icon — always visible, right-aligned when expanded */}
                  <span className="flex items-center justify-center w-[22px] h-[22px] shrink-0">
                    {getIcon()}
                  </span>

                  {/* Active Indicator Bar (Left Side) */}
                  {isActive && (
                    <div className={`absolute left-0 top-1.5 bottom-1.5 w-[3.5px] rounded-r-full ${theme.bar}`} />
                  )}
                </button>
              );
            })}
          </div>

          {/* Bottom section — AI Assistant, Divider, Settings */}
          <div className="flex flex-col gap-0.5 w-full">
            
            {/* AI Assistant Button */}
            <button 
              onClick={() => setAiPanelOpen(!aiPanelOpen)}
              className={`group/item relative flex items-center h-10 mx-1.5 rounded-lg border-none cursor-pointer outline-none transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] ${
                aiPanelOpen 
                  ? 'bg-indigo-500/10 border border-solid border-indigo-500/25' 
                  : 'bg-transparent hover:bg-slate-800/30'
              }`}
              style={{ 
                paddingLeft: isRailHovered ? 14 : 0,
                paddingRight: isRailHovered ? 14 : 0,
                justifyContent: isRailHovered ? 'space-between' : 'center',
                transition: 'padding 220ms cubic-bezier(0.4, 0, 0.2, 1)'
              }}
            >
              <span 
                className={`text-[11px] font-bold tracking-wide whitespace-nowrap font-sans uppercase ${
                  aiPanelOpen ? 'text-slate-100 font-extrabold' : 'text-slate-400'
                }`}
                style={{
                  opacity: isRailHovered ? 1 : 0,
                  transform: isRailHovered ? 'translateX(0)' : 'translateX(6px)',
                  transition: 'opacity 180ms ease-out, transform 180ms ease-out',
                  position: isRailHovered ? 'relative' : 'absolute',
                  pointerEvents: isRailHovered ? 'auto' : 'none',
                  width: isRailHovered ? 'auto' : 0,
                  overflow: 'hidden',
                }}
              >
                AI Assistant
              </span>
              <span className="flex items-center justify-center w-[22px] h-[22px] shrink-0">
                <Sparkles size={18} className={aiPanelOpen ? 'text-indigo-400' : 'text-slate-500 group-hover/item:text-slate-300'} />
              </span>
              {aiPanelOpen && (
                <div className="absolute left-0 top-1.5 bottom-1.5 w-[3.5px] rounded-r-full bg-indigo-500 shadow-[0_0_8px_rgba(99,102,241,0.6)]" />
              )}
            </button>

            {/* Divider */}
            <div className="mx-auto my-2" style={{ width: isRailHovered ? 190 : 24, transition: 'width 220ms cubic-bezier(0.4, 0, 0.2, 1)' }}>
              <div className="h-px bg-slate-850/60" />
            </div>

            {/* Settings Button */}
            <div className="relative">
              <button 
                onClick={() => setShowSettingsPopover(!showSettingsPopover)}
                className={`group/item relative flex items-center h-10 mx-1.5 rounded-lg border-none cursor-pointer outline-none transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] w-[calc(100%-12px)] ${
                  showSettingsPopover 
                    ? 'bg-slate-800/40 border border-solid border-slate-700/30' 
                    : 'bg-transparent hover:bg-slate-800/30'
                }`}
                style={{ 
                  paddingLeft: isRailHovered ? 14 : 0,
                  paddingRight: isRailHovered ? 14 : 0,
                  justifyContent: isRailHovered ? 'space-between' : 'center',
                  transition: 'padding 220ms cubic-bezier(0.4, 0, 0.2, 1)'
                }}
              >
                <span 
                  className={`text-[11px] font-bold tracking-wide whitespace-nowrap font-sans uppercase ${
                    showSettingsPopover ? 'text-slate-100 font-extrabold' : 'text-slate-400'
                  }`}
                  style={{
                    opacity: isRailHovered ? 1 : 0,
                    transform: isRailHovered ? 'translateX(0)' : 'translateX(6px)',
                    transition: 'opacity 180ms ease-out, transform 180ms ease-out',
                    position: isRailHovered ? 'relative' : 'absolute',
                    pointerEvents: isRailHovered ? 'auto' : 'none',
                    width: isRailHovered ? 'auto' : 0,
                    overflow: 'hidden',
                  }}
                >
                  Settings
                </span>
                <span className="flex items-center justify-center w-[22px] h-[22px] shrink-0">
                  <Settings size={18} className={showSettingsPopover ? 'text-slate-300' : 'text-slate-500 group-hover/item:text-slate-300'} />
                </span>
                {showSettingsPopover && (
                  <div className="absolute left-0 top-1.5 bottom-1.5 w-[3.5px] rounded-r-full bg-slate-400 shadow-[0_0_8px_rgba(148,163,184,0.5)]" />
                )}
              </button>
              
              {/* Floating Settings Popover */}
              {showSettingsPopover && (
                <div className="absolute bottom-0 right-full mr-2 w-64 rounded-xl bg-[#161B22] border border-[#30363D] shadow-2xl p-4 z-50 text-sans select-none text-slate-200">
                  <div className="flex items-center justify-between border-b border-[#30363D] pb-2 mb-3">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-200">Workspace Settings</span>
                    <button 
                      onClick={() => setShowSettingsPopover(false)}
                      className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-slate-200 bg-transparent border-none cursor-pointer"
                    >
                      <X size={12} />
                    </button>
                  </div>
                  <div className="space-y-3 text-[11px]">
                    <div className="space-y-1">
                      <label className="text-[8px] font-extrabold text-slate-500 uppercase tracking-widest block">Hardware Platform</label>
                      <div className="bg-[#0D1117] border border-[#30363D] px-2.5 py-1.5 rounded text-slate-300 font-mono text-[10px]">
                        Basys3 Artix-7 (xc7a35t)
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[8px] font-extrabold text-slate-500 uppercase tracking-widest block">Core Frequency</label>
                      <div className="bg-[#0D1117] border border-[#30363D] px-2.5 py-1.5 rounded text-slate-300 font-mono text-[10px]">
                        100.00 MHz
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[8px] font-extrabold text-slate-500 uppercase tracking-widest block">VCD Waveform Depth</label>
                      <div className="bg-[#0D1117] border border-[#30363D] px-2.5 py-1.5 rounded text-slate-300 font-mono text-[10px]">
                        1000 cycles
                      </div>
                    </div>
                    <div className="pt-1 flex items-center justify-between text-[10px] text-slate-400">
                      <span>Automatic Linters</span>
                      <span className="text-emerald-450 font-bold">Enabled</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

        </aside>

      </div>


      {/* ==================== FLOATING RIGHT CONTEXT PANEL ==================== */}
      {rightPanelOpen && rightPanelFloating && (
        <div 
          style={{ 
            position: 'absolute', 
            top: `${rightPanelPos.y}px`, 
            left: `${rightPanelPos.x}px`, 
            width: `${rightPanelWidth}px`,
            zIndex: 100,
          }}
          className="rounded-xl bg-[#161B22] border border-cyan-500/30 shadow-[0_20px_50px_rgba(0,0,0,0.6)] flex flex-col overflow-hidden text-sans select-none text-slate-200"
        >
          {/* Header serves as drag bar */}
          <div 
            onMouseDown={handleRightPanelDragStart}
            className="panel-drag-header h-11 bg-[#111622] border-b border-[#30363D] px-4 flex items-center justify-between cursor-move text-slate-300"
          >
            <div className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
              <span className="text-[9px] font-black uppercase tracking-widest text-slate-200">
                Floating Inspector
              </span>
            </div>
            
            <div className="flex items-center gap-1.5">
              <button 
                onClick={() => setRightPanelFloating(false)}
                className="px-1.5 py-0.5 rounded bg-slate-850 hover:bg-slate-800 text-[8px] font-bold text-slate-400 hover:text-white cursor-pointer border-none transition-colors"
                title="Dock to side"
              >
                Dock
              </button>
              <button 
                onClick={() => setRightPanelOpen(false)}
                className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-white cursor-pointer border-none bg-transparent"
              >
                <X size={12} />
              </button>
            </div>
          </div>
          
          <div className="max-h-[450px] overflow-y-auto">
            {renderRightPanelContentBody()}
          </div>
        </div>
      )}

      <ProjectManagerModal
        isOpen={projectManagerOpen}
        onClose={() => setProjectManagerOpen(false)}
        currentProject={project}
        onProjectLoaded={(proj) => setProject(proj)}
      />

    </div>
  );
};

export default IDEShell;
