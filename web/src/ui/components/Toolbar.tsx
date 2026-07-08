import React from 'react';
import { 
  Play, 
  Square,
  RotateCcw,
  Bug,
  Eye,
  EyeOff,
  MousePointer,
  Cable
} from 'lucide-react';
import { Workspace } from '../../editor/workspace/Workspace';

interface ToolbarProps {
  readonly workspace: Workspace;
  readonly isSimulating: boolean;
  readonly onToggleSimulation: () => void;
  readonly onUpdate: () => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  workspace,
  isSimulating,
  onToggleSimulation,
  onUpdate
}) => {
  const currentTool = (workspace as any).currentTool;

  const setSelectMode = () => {
    (workspace as any).currentTool = null;
    workspace.emit('toolChange' as any, { tool: null });
    onUpdate();
  };

  const setWireMode = () => {
    (workspace as any).currentTool = 'wire';
    workspace.emit('toolChange' as any, { tool: 'wire' });
    onUpdate();
  };

  const handleReset = () => {
    workspace.reset();
    onUpdate();
  };

  const toggleGrid = () => {
    workspace.grid.setVisible(!workspace.grid.visible);
    onUpdate();
  };

  return (
    <div className="h-12 bg-[#0f1319] border-b border-[#1e293b] flex items-center justify-between px-4 select-none">
      {/* Execution Controls Group */}
      <div className="flex items-center space-x-2">
        <div className="flex items-center space-x-1 bg-[#141b27] p-1 rounded-lg border border-[#1e293b]">
          <button
            onClick={() => !isSimulating && onToggleSimulation()}
            disabled={isSimulating}
            className={`p-1.5 rounded flex items-center space-x-1.5 text-xs font-medium transition-all ${
              isSimulating 
                ? 'text-[#334155] cursor-not-allowed' 
                : 'text-emerald-500 hover:bg-emerald-500/10 hover:text-emerald-400'
            }`}
            title="Run Simulation"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span className="text-[11px] font-sans">Run</span>
          </button>

          <button
            onClick={() => isSimulating && onToggleSimulation()}
            disabled={!isSimulating}
            className={`p-1.5 rounded flex items-center space-x-1.5 text-xs font-medium transition-all ${
              !isSimulating 
                ? 'text-[#334155] cursor-not-allowed' 
                : 'text-rose-500 hover:bg-rose-500/10 hover:text-rose-400'
            }`}
            title="Stop Simulation"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span className="text-[11px] font-sans">Stop</span>
          </button>

          <div className="w-px h-4 bg-[#1e293b] mx-1" />

          <button
            onClick={handleReset}
            className="p-1.5 rounded flex items-center space-x-1.5 text-[#94a3b8] hover:text-slate-200 hover:bg-[#1e293b] transition-all"
            title="Reset Workspace"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="text-[11px] font-sans">Reset</span>
          </button>

          <div className="w-px h-4 bg-[#1e293b] mx-1" />

          <button
            disabled
            className="p-1.5 rounded flex items-center space-x-1.5 text-[#334155] cursor-not-allowed"
            title="Debug (Coming Soon)"
          >
            <Bug className="w-3.5 h-3.5" />
            <span className="text-[11px] font-sans">Debug</span>
          </button>
        </div>

        {/* Tool Modes Selector */}
        <div className="flex items-center space-x-1 bg-[#141b27] p-1 rounded-lg border border-[#1e293b]">
          <button
            onClick={setSelectMode}
            className={`p-1.5 rounded flex items-center space-x-1 text-xs font-medium transition-all ${
              !currentTool || currentTool === 'select'
                ? 'bg-cyan-950/40 text-cyan-400 border border-cyan-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-[#1e293b]'
            }`}
            title="Select Component (Esc)"
          >
            <MousePointer className="w-3.5 h-3.5" />
            <span className="text-[11px] font-sans">Select</span>
          </button>

          <button
            onClick={setWireMode}
            className={`p-1.5 rounded flex items-center space-x-1 text-xs font-medium transition-all ${
              currentTool === 'wire'
                ? 'bg-cyan-950/40 text-cyan-400 border border-cyan-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-[#1e293b]'
            }`}
            title="Route Connection Wire (W)"
          >
            <Cable className="w-3.5 h-3.5" />
            <span className="text-[11px] font-sans">Wire Tool</span>
          </button>
        </div>

        {/* Simulation Status Indicator */}
        <div className={`flex items-center space-x-2 px-3 py-1 rounded-full border text-[10px] font-bold font-mono tracking-wider transition-all duration-300 ${
          isSimulating
            ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-400'
            : 'bg-slate-950/40 border-slate-800 text-slate-500'
        }`}>
          <span className={`w-1.5 h-1.5 rounded-full ${isSimulating ? 'bg-emerald-500 animate-pulse' : 'bg-slate-600'}`} />
          <span>{isSimulating ? 'SIMULATOR ACTIVE' : 'SIMULATOR IDLE'}</span>
        </div>
      </div>

      {/* View & Utilities Group */}
      <div className="flex items-center space-x-1.5">
        <button
          onClick={toggleGrid}
          className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-all ${
            workspace.grid.visible 
              ? 'bg-cyan-950/30 border-cyan-500/30 text-cyan-400' 
              : 'bg-[#141b27]/40 border-[#1e293b] text-[#64748b] hover:text-slate-300 hover:bg-[#141b27]'
          }`}
          title="Toggle Canvas Snapping Grid"
        >
          {workspace.grid.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          <span className="text-[11px] font-sans">Grid</span>
        </button>
      </div>
    </div>
  );
};

