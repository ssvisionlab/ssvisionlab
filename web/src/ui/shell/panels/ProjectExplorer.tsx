import React from 'react';
import { useProjectStore } from '../../../core/state/useProjectStore';
import { Folder, File, ChevronDown, MoreHorizontal } from 'lucide-react';

export const ProjectExplorer: React.FC = () => {
  const projectName = useProjectStore(state => state.projectName);

  return (
    <div className="flex flex-col h-full bg-[#0d1117] text-[#c9d1d9] text-[11px] font-sans select-none">
      <div className="flex items-center justify-between px-3 py-2 border-b border-[#30363d] shrink-0">
        <span className="font-bold tracking-widest text-[9px] uppercase text-slate-500">Explorer</span>
        <button className="text-slate-500 hover:text-slate-300 transition-colors bg-transparent border-none cursor-pointer">
          <MoreHorizontal size={14} />
        </button>
      </div>
      
      <div className="flex-1 overflow-y-auto overflow-x-hidden">
        {/* Project Root Node */}
        <div className="flex items-center space-x-1.5 px-1 py-1 hover:bg-[#161b22] cursor-pointer">
          <ChevronDown size={14} className="text-slate-500" />
          <Folder size={14} className="text-blue-400" />
          <span className="font-bold truncate">{projectName}</span>
        </div>

        {/* Dummy Files for now */}
        <div className="flex flex-col pl-4">
          <div className="flex items-center space-x-1.5 px-2 py-1 hover:bg-[#161b22] cursor-pointer">
            <File size={14} className="text-amber-400" />
            <span className="truncate">main.v</span>
          </div>
          <div className="flex items-center space-x-1.5 px-2 py-1 hover:bg-[#161b22] cursor-pointer">
            <File size={14} className="text-rose-400" />
            <span className="truncate">constraint.xdc</span>
          </div>
          <div className="flex items-center space-x-1.5 px-2 py-1 hover:bg-[#161b22] cursor-pointer">
            <File size={14} className="text-cyan-400" />
            <span className="truncate">board.sch</span>
          </div>
        </div>
      </div>
    </div>
  );
};
