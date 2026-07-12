import React from 'react';
import { useBoardStore } from '../../core/state/useBoardStore';
import { Cpu, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';

export const StatusBar: React.FC = () => {
  const activeBoardId = useBoardStore(state => state.activeBoardId);
  const connectedBoards = useBoardStore(state => state.connectedBoards);
  
  const activeBoard = connectedBoards.find(b => b.id === activeBoardId);

  return (
    <div className="h-6 bg-[#007acc] text-white flex items-center justify-between px-3 text-[11px] shrink-0 font-sans z-40 select-none">
      
      {/* Left side info */}
      <div className="flex items-center space-x-4 h-full">
        {/* Board Status */}
        <button className="flex items-center space-x-1.5 h-full px-2 hover:bg-white/20 transition-colors cursor-pointer border-none bg-transparent text-white">
          <Cpu size={14} strokeWidth={2.5} />
          <span>
            {activeBoard ? `${activeBoard.name} (${activeBoard.port})` : 'No Board Connected'}
          </span>
        </button>

        {activeBoard && (
          <div className="flex items-center space-x-1">
            {activeBoard.status === 'connected' && <CheckCircle2 size={12} className="text-emerald-300" />}
            {activeBoard.status === 'error' && <AlertCircle size={12} className="text-rose-300" />}
            {activeBoard.status === 'programming' && <RefreshCw size={12} className="text-blue-200 animate-spin" />}
            <span className="opacity-90 capitalize">{activeBoard.status}</span>
          </div>
        )}
      </div>

      {/* Right side info */}
      <div className="flex items-center space-x-4 h-full opacity-90">
        <button className="h-full px-2 hover:bg-white/20 transition-colors cursor-pointer border-none bg-transparent text-white">
          UTF-8
        </button>
        <button className="h-full px-2 hover:bg-white/20 transition-colors cursor-pointer border-none bg-transparent text-white">
          Verilog
        </button>
        <button className="h-full px-2 hover:bg-white/20 transition-colors cursor-pointer border-none bg-transparent text-white">
          Ln 1, Col 1
        </button>
      </div>

    </div>
  );
};
