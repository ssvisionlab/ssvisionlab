import React, { useState } from 'react';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { usePerspectiveStore } from '../../../core/state/usePerspectiveStore';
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
  Sliders,
  X
} from 'lucide-react';
import { HDLFile } from './types';

export interface FPGAWorkspaceSidebarProps {
  readonly onClose?: () => void;
}

export const FPGAWorkspaceSidebar: React.FC<FPGAWorkspaceSidebarProps> = ({ onClose }) => {
  const { 
    project, 
    setProject,
    openNewProjectDialog,
    openRenameDialog
  } = useFPGAContext();

  const { activeCanvasView, setActiveCanvasView, setActivePerspective } = usePerspectiveStore();
  const [showProjectsList, setShowProjectsList] = useState(false);
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({
    Sources: true,
    Constraints: true
  });

  // Studios list matching mockup
  const studios = [
    { id: 'digital_twin',      label: 'Digital Twin',      icon: <Monitor size={13} />,     perspective: 'board' },
    { id: 'waveform',          label: 'Waveform',          icon: <Activity size={13} />,    perspective: 'simulation' },
    { id: 'rtl_viewer',        label: 'RTL Schematic',     icon: <Layers size={13} />,      perspective: 'timing' },
    { id: 'pin_planner',       label: 'Pin Planner',       icon: <Grid size={13} />,        perspective: 'programming' },
    { id: 'timing_studio',     label: 'Timing Analyzer',   icon: <Clock size={13} />,       perspective: 'timing' },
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
    setActiveCanvasView('monaco');
    setActivePerspective('hdl');
  };

  // Group files into categories
  const categorizedFiles = {
    Sources: Object.values(project.files).filter(f => f.name.endsWith('.v') || f.name.endsWith('.sv')),
    Constraints: Object.values(project.files).filter(f => f.name.endsWith('.xdc')),
    Simulation: Object.values(project.files).filter(f => f.name.endsWith('.vcd')),
    Builds: Object.values(project.files).filter(f => f.name.endsWith('.bit')),
    Reports: Object.values(project.files).filter(f => f.name.endsWith('.log') || f.name.endsWith('.rpt')),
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
    <div className="w-[232px] bg-[#0c0f17] border-r border-[#1f2937]/70 flex flex-col shrink-0 h-full overflow-hidden text-slate-300 select-none">
      
      {/* Compact Inner Slide Header */}
      <div className="h-10 px-3 flex items-center justify-between gap-2 border-b border-[#1f2937]/70 bg-[#080b12] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Folder size={13} className="text-indigo-400 shrink-0" />
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-200 truncate">
            Files &amp; Studios
          </span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Left Slide"
            className="w-7 h-7 rounded-md flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 border-none bg-transparent cursor-pointer"
          >
            <X size={14} />
          </button>
        )}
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
                  className={`flex items-center gap-2.5 py-2 px-3 rounded-lg text-[11px] font-medium cursor-pointer transition-all border ${
                    isActive 
                      ? 'bg-indigo-500/15 text-white font-semibold border-indigo-400/40' 
                      : 'hover:bg-slate-800/40 text-slate-400 hover:text-slate-200 border-transparent'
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
