import React, { useState } from 'react';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { usePerspectiveStore } from '../../../core/state/usePerspectiveStore';
import { VCDParser } from '../../../core/tal/vcdParser';
import { ProjectManager } from '../../../core/tal/ProjectManager';
import { 
  Folder, 
  Code, 
  FileText, 
  Activity, 
  Box, 
  FileSpreadsheet, 
  ChevronDown, 
  ChevronRight,
  Monitor,
  Layers,
  Grid,
  Clock,
  Cpu,
  Zap,
  HelpCircle,
  Settings,
  LogOut,
  Sliders
} from 'lucide-react';
import { HDLFile } from './types';

export const FPGAWorkspaceSidebar: React.FC = () => {
  const { 
    project, 
    setProject,
    openNewProjectDialog,
    openRenameDialog,
    setVcdContent,
    setWaveformSignals,
    setWaveformDurationNs
  } = useFPGAContext();

  const { activeCanvasView, setActiveCanvasView, setActivePerspective } = usePerspectiveStore();
  const [showProjectsList, setShowProjectsList] = useState(false);
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({
    Files: false,
    Sources: true,
    Constraints: true,
    Simulation: true,
    Builds: true,
    Reports: true
  });

  const [model, setModel] = React.useState<any>(null);

  React.useEffect(() => {
    return ProjectManager.getInstance().onProjectChanged((newModel) => {
      setModel(newModel);
    });
  }, []);

  // Studios list matching mockup
  const studios = [
    { id: 'digital_twin',      label: 'Digital Twin',      icon: <Monitor size={13} />,     perspective: 'board' },
    { id: 'waveform',          label: 'Waveform',          icon: <Activity size={13} />,    perspective: 'simulation' },
    { id: 'rtl_viewer',        label: 'RTL Schematic',     icon: <Layers size={13} />,      perspective: 'timing' },
    { id: 'pin_planner',       label: 'Pin Planner',       icon: <Grid size={13} />,        perspective: 'programming' },
    { id: 'floorplan_studio',  label: 'Resource View',     icon: <Cpu size={13} />,         perspective: 'timing' },
    { id: 'hardware_manager',  label: 'Programmer',        icon: <Zap size={13} />,         perspective: 'programming' },
    { id: 'hardware_debug',    label: 'Hardware Debug',    icon: <Sliders size={13} />,     perspective: 'debug' },
  ];

  if (!project) return null;

  const toggleCategory = (cat: string) => {
    setExpandedCategories(prev => ({
      ...prev,
      [cat]: !prev[cat]
    }));
  };

  const handleFileClick = (file: HDLFile) => {
    setProject({
      ...project,
      activeFilePath: file.path
    });

    if (file.name.endsWith('.vcd')) {
      setVcdContent(file.content);
      try {
        const parsed = VCDParser.parse(file.content);
        setWaveformSignals(parsed.signals || []);
        setWaveformDurationNs(parsed.durationNs);
      } catch (e) {
        console.error('Failed to parse selected VCD file', e);
      }
      setActiveCanvasView('waveform');
      setActivePerspective('simulation');
    } else if (file.name.endsWith('.bit')) {
      setActiveCanvasView('hardware_manager');
      setActivePerspective('programming');
    } else {
      setActiveCanvasView('monaco');
      setActivePerspective('hdl');
    }
  };

  // Group files into categories using the authoritative ProjectManager
  const categorizedFiles = {
    Files: model ? [...model.hdlFiles, ...model.testbenches, ...model.constraints, ...model.waveforms, ...model.buildOutputs, ...model.reports] : [],
    Sources: model ? [...model.hdlFiles, ...model.testbenches] : [],
    Constraints: model ? model.constraints : [],
    Simulation: model ? model.waveforms : [],
    Builds: model ? model.buildOutputs : [],
    Reports: model ? model.reports : [],
  };

  const categories = [
    { id: 'Files', label: 'Files', icon: <Folder size={13} /> },
    { id: 'Sources', label: 'Sources', icon: <Code size={13} /> },
    { id: 'Constraints', label: 'Constraints', icon: <FileText size={13} /> },
    { id: 'Simulation', label: 'Simulation', icon: <Activity size={13} /> },
    { id: 'Builds', label: 'Builds', icon: <Box size={13} /> },
    { id: 'Reports', label: 'Reports', icon: <FileSpreadsheet size={13} /> },
  ];

  return (
    <div className="w-[220px] bg-[#0c0f17] border-r border-[#1f2937]/50 flex flex-col shrink-0 h-full overflow-hidden text-slate-300 select-none">
      
      {/* Top Header Logo */}
      <div className="h-[52px] px-4 flex items-center gap-2 border-b border-[#1f2937]/30 shrink-0">
        <div className="w-6 h-6 rounded-lg bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center shadow-[0_0_8px_rgba(99,102,241,0.2)]">
          <Monitor size={13} className="text-indigo-400" />
        </div>
        <div className="flex flex-col">
          <span className="text-[12px] font-black text-white leading-none tracking-wider">SSVisionLab</span>
          <span className="text-[8.5px] text-slate-550 mt-0.5 leading-none">Engineering Workbench</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-4 scrollbar-thin">
        
        {/* WORKSPACE SECTION */}
        <div className="flex flex-col gap-2">
          <div className="text-[9px] text-slate-600 font-extrabold uppercase tracking-widest pl-1.5">
            Workspace
          </div>

          {/* Project dropdown selection */}
          <div className="relative">
            <div 
              onClick={() => setShowProjectsList(!showProjectsList)}
              className="h-8 rounded-md px-3 bg-[#581c87]/30 border border-[#581c87]/40 hover:bg-[#581c87]/40 text-[10.5px] font-bold text-white flex items-center justify-between cursor-pointer transition-all shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
            >
              <span className="truncate">{project.name}</span>
              <ChevronDown size={12} className={`text-slate-400 transition-transform ${showProjectsList ? 'rotate-180' : ''}`} />
            </div>

            {showProjectsList && (
              <div className="absolute top-9 left-0 right-0 bg-[#0f1420] border border-[#1f2937] rounded-md z-50 p-1 flex flex-col gap-0.5 shadow-2xl">
                <button 
                  onClick={() => { openRenameDialog(); setShowProjectsList(false); }}
                  className="text-left px-2.5 py-1.5 rounded hover:bg-slate-800 text-[10px] font-semibold text-slate-350 border-none bg-transparent cursor-pointer transition-colors"
                >
                  Rename Project
                </button>
                <button 
                  onClick={() => { openNewProjectDialog(); setShowProjectsList(false); }}
                  className="text-left px-2.5 py-1.5 rounded hover:bg-slate-800 text-[10px] font-semibold text-slate-350 border-none bg-transparent cursor-pointer transition-colors"
                >
                  New Project
                </button>
              </div>
            )}
          </div>

          {/* Categories files tree list */}
          <div className="space-y-0.5">
            {categories.map(cat => {
              const fileList = (categorizedFiles as any)[cat.id] || [];
              const isExpanded = expandedCategories[cat.id];
              const hasSubmenu = fileList.length > 0;

              return (
                <div key={cat.id} className="flex flex-col">
                  <div 
                    onClick={() => hasSubmenu && toggleCategory(cat.id)}
                    className="flex items-center justify-between py-1 px-2 rounded-md text-[10.5px] font-medium text-slate-400 hover:text-slate-200 hover:bg-slate-800/25 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500">{cat.icon}</span>
                      <span>{cat.label}</span>
                    </div>
                    {hasSubmenu && (
                      <span className="text-slate-600">
                        {isExpanded ? <ChevronDown size={10} /> : <ChevronRight size={10} />}
                      </span>
                    )}
                  </div>

                  {hasSubmenu && isExpanded && (
                    <div className="pl-3.5 ml-3 border-l border-slate-800/60 my-0.5 space-y-0.5">
                      {fileList.map((file: any) => {
                        const isActive = project.activeFilePath === file.path && activeCanvasView === 'monaco';
                        return (
                          <div 
                            key={file.path}
                            onClick={() => handleFileClick(file)}
                            className={`py-1 px-2 rounded font-mono text-[9px] cursor-pointer truncate transition-colors ${
                              isActive 
                                ? 'bg-indigo-500/10 text-white font-bold' 
                                : 'text-slate-500 hover:text-slate-300'
                            }`}
                          >
                            {file.name}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

        </div>

        {/* ENGINEERING STUDIOS SECTION */}
        <div className="flex flex-col gap-1.5 pt-2">
          <div className="text-[9px] text-slate-600 font-extrabold uppercase tracking-widest pl-1.5">
            Engineering Studios
          </div>

          <div className="space-y-0.5">
            {studios.map(s => {
              const isActive = activeCanvasView === s.id;
              return (
                <div 
                  key={s.id}
                  onClick={() => {
                    setActiveCanvasView(s.id);
                    setActivePerspective(s.perspective as any);
                  }}
                  className={`flex items-center gap-2.5 py-1.5 px-3 rounded-md text-[10.5px] font-medium cursor-pointer transition-all ${
                    isActive 
                      ? 'bg-indigo-600/15 text-white font-bold border-l-2 border-indigo-500' 
                      : 'hover:bg-slate-800/35 text-slate-450 hover:text-slate-200 border-l-2 border-transparent'
                  }`}
                >
                  <span className={isActive ? 'text-indigo-400' : 'text-slate-550'}>
                    {s.icon}
                  </span>
                  <span>{s.label}</span>
                </div>
              );
            })}
          </div>
        </div>

      </div>

      {/* Bottom Actions footer */}
      <div className="h-10 border-t border-[#1f2937]/35 px-4 bg-[#0a0c13]/50 flex items-center justify-between shrink-0 text-slate-500 select-none">
        <button className="p-1.5 hover:bg-slate-800 hover:text-white rounded-md bg-transparent border-none cursor-pointer transition-colors">
          <Settings size={13} />
        </button>
        <button className="p-1.5 hover:bg-slate-800 hover:text-white rounded-md bg-transparent border-none cursor-pointer transition-colors">
          <HelpCircle size={13} />
        </button>
        <button className="p-1.5 hover:bg-slate-800 hover:text-white rounded-md bg-transparent border-none cursor-pointer transition-colors">
          <LogOut size={13} />
        </button>
      </div>

    </div>
  );
};
export default FPGAWorkspaceSidebar;
