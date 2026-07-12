import React, { useState } from 'react';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { usePerspectiveStore } from '../../../core/state/usePerspectiveStore';
import { 
  FileCode, 
  FileText, 
  ChevronDown, 
  ChevronRight,
  Plus,
  Monitor,
  Code2,
  Activity,
  Layers,
  Grid,
  Clock,
  Cpu,
  Zap
} from 'lucide-react';
import { HDLFile } from './types';

export const FPGAWorkspaceSidebar: React.FC = () => {
  const { 
    project, 
    setProject,
    openNewProjectDialog,
    openRenameDialog
  } = useFPGAContext();

  const { activeCanvasView, setActiveCanvasView, setActivePerspective } = usePerspectiveStore();
  const [filesExpanded, setFilesExpanded] = useState(true);
  const [showProjectsList, setShowProjectsList] = useState(false);

  // Studios mapping configuration
  const studios = [
    { id: 'digital_twin',      label: 'Digital Twin',      icon: <Monitor size={14} />,     perspective: 'board' },
    { id: 'monaco',            label: 'HDL Editor',        icon: <Code2 size={14} />,       perspective: 'hdl' },
    { id: 'waveform',          label: 'Waveform Studio',   icon: <Activity size={14} />,    perspective: 'simulation' },
    { id: 'rtl_viewer',        label: 'RTL Schematic',     icon: <Layers size={14} />,      perspective: 'timing' },
    { id: 'timing_studio',     label: 'Timing Studio',     icon: <Clock size={14} />,       perspective: 'timing' },
    { id: 'pin_planner',       label: 'Pin Planner',       icon: <Grid size={14} />,        perspective: 'programming' },
    { id: 'floorplan_studio',  label: 'Resource Viewer',   icon: <Cpu size={14} />,         perspective: 'timing' },
    { id: 'hardware_manager',  label: 'Programmer',        icon: <Zap size={14} />,         perspective: 'programming' },
  ];

  // Helper to determine file icon
  const getFileIcon = (name: string) => {
    if (name.endsWith('.v') || name.endsWith('.sv')) {
      return <FileCode size={13} className="text-cyan-400" />;
    }
    if (name.endsWith('.xdc') || name.endsWith('.pcf')) {
      return <FileText size={13} className="text-amber-400" />;
    }
    return <FileText size={13} className="text-slate-500" />;
  };

  if (!project) return null;

  const handleStudioSelect = (studioId: string, perspective: any) => {
    setActiveCanvasView(studioId);
    setActivePerspective(perspective);
  };

  const handleFileClick = (file: HDLFile) => {
    // Set active file
    if (project) {
      setProject({
        ...project,
        activeFilePath: file.path
      });
    }
    // Switch to monaco HDL editor
    setActiveCanvasView('monaco');
    setActivePerspective('hdl');
  };

  const handleAddFile = () => {
    const filename = prompt('Enter new filename (e.g. counter.v or constraints.xdc):');
    if (!filename || !filename.trim()) return;
    const name = filename.trim();
    const ext = name.split('.').pop() || 'v';
    const path = `hdl/${name}`;
    
    const newFile: HDLFile = {
      name,
      path,
      content: `// Module: ${name.split('.')[0]}\n\nmodule ${name.split('.')[0]} (\n\n);\n\nendmodule\n`,
      language: ext as any,
      isDirty: false
    };

    setProject({
      ...project,
      files: {
        ...project.files,
        [path]: newFile
      },
      activeFilePath: path
    });
  };

  return (
    <div className="w-64 border-r border-[#1f2937]/45 bg-[#121826] flex flex-col shrink-0 h-full overflow-hidden text-slate-350 select-none">
      
      {/* 1. Project Selection Dropdown */}
      <div className="relative shrink-0">
        <div 
          onClick={() => setShowProjectsList(!showProjectsList)}
          className="h-12 border-b border-[#1f2937]/50 px-4 bg-[#0f1420] flex items-center justify-between cursor-pointer hover:bg-[#151b2a] transition-colors"
        >
          <div className="flex flex-col min-w-0">
            <span className="text-[9px] uppercase tracking-widest text-slate-500 font-extrabold">Active Project</span>
            <span className="text-[11.5px] font-bold text-white truncate mt-0.5">{project.name}</span>
          </div>
          <ChevronDown size={14} className={`text-slate-400 transition-transform ${showProjectsList ? 'rotate-180' : ''}`} />
        </div>

        {showProjectsList && (
          <div className="absolute top-12 left-0 right-0 bg-[#0f1420] border-b border-[#1f2937] z-50 p-2 flex flex-col gap-1 shadow-2xl">
            <button 
              onClick={() => { openRenameDialog(); setShowProjectsList(false); }}
              className="text-left px-3 py-1.5 rounded hover:bg-slate-800 text-[10.5px] font-medium text-slate-300 border-none bg-transparent cursor-pointer transition-colors"
            >
              Rename Active Project
            </button>
            <button 
              onClick={() => { openNewProjectDialog(); setShowProjectsList(false); }}
              className="text-left px-3 py-1.5 rounded hover:bg-slate-800 text-[10.5px] font-medium text-slate-300 border-none bg-transparent cursor-pointer transition-colors"
            >
              Create New Project
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-4 scrollbar-thin">
        
        {/* 2. Workspace Navigation Tree */}
        <div className="flex flex-col gap-1.5">
          <div 
            onClick={() => setFilesExpanded(!filesExpanded)}
            className="flex items-center justify-between text-[9px] text-slate-500 font-bold uppercase tracking-wider pl-1.5 pr-1 py-1 hover:text-slate-300 cursor-pointer select-none"
          >
            <span className="flex items-center gap-1.5">
              {filesExpanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
              Project Explorer
            </span>
            <button 
              onClick={(e) => { e.stopPropagation(); handleAddFile(); }}
              className="p-0.5 hover:bg-slate-800 rounded text-slate-500 hover:text-white bg-transparent border-none cursor-pointer transition-colors"
              title="Add File"
            >
              <Plus size={11} />
            </button>
          </div>

          {filesExpanded && (
            <div className="pl-3.5 space-y-0.5 border-l border-[#1f2937]/50 ml-2">
              {Object.values(project.files).map(file => {
                const isActive = project.activeFilePath === file.path && activeCanvasView === 'monaco';
                return (
                  <div 
                    key={file.path}
                    onClick={() => handleFileClick(file)}
                    className={`flex items-center gap-2 py-1.5 px-2 rounded font-mono text-[10px] cursor-pointer transition-colors ${
                      isActive 
                        ? 'bg-blue-500/10 text-white font-bold' 
                        : 'hover:bg-[#1a2335]/30 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {getFileIcon(file.name)}
                    <span className="truncate">{file.name}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 3. Engineering Studios List */}
        <div className="flex flex-col gap-1">
          <div className="text-[9px] text-slate-500 font-bold uppercase tracking-wider pl-1.5 py-1">
            Engineering Studios
          </div>

          <div className="space-y-0.5">
            {studios.map(s => {
              const isActive = activeCanvasView === s.id;
              return (
                <div 
                  key={s.id}
                  onClick={() => handleStudioSelect(s.id, s.perspective)}
                  className={`flex items-center gap-2.5 py-1.5 px-3 rounded text-[11px] font-medium cursor-pointer transition-all ${
                    isActive 
                      ? 'bg-blue-500/10 text-white font-bold border-l-2 border-blue-500' 
                      : 'hover:bg-[#1a2335]/30 text-slate-400 hover:text-slate-200 border-l-2 border-transparent'
                  }`}
                >
                  <span className={isActive ? 'text-blue-400' : 'text-slate-500'}>
                    {s.icon}
                  </span>
                  <span>{s.label}</span>
                </div>
              );
            })}
          </div>
        </div>

      </div>

    </div>
  );
};
export default FPGAWorkspaceSidebar;
