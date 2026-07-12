import React from 'react';
import { useTerminalStore } from '../../../core/state/useTerminalStore';
import { Plus, Trash2 } from 'lucide-react';

export const TerminalPanel: React.FC = () => {
  const terminals = useTerminalStore(state => state.terminals);
  const activeTerminalId = useTerminalStore(state => state.activeTerminalId);
  const createTerminal = useTerminalStore(state => state.createTerminal);
  const closeTerminal = useTerminalStore(state => state.closeTerminal);
  const setActiveTerminal = useTerminalStore(state => state.setActiveTerminal);

  const activeTerm = terminals.find(t => t.id === activeTerminalId);

  React.useEffect(() => {
    if (terminals.length === 0) {
      createTerminal('bash');
    }
  }, [terminals, createTerminal]);

  return (
    <div className="flex h-full w-full bg-[#010409]">
      {/* Main Terminal View */}
      <div className="flex-1 flex flex-col p-2 overflow-hidden">
        {activeTerm ? (
          <div className="flex-1 overflow-y-auto font-mono text-[11px] text-slate-300 whitespace-pre flex flex-col justify-end">
            <div>ssvisionlab@localhost:~$ _</div>
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center text-slate-500 font-sans text-xs">
            No active terminals.
          </div>
        )}
      </div>

      {/* Terminal List / Tabs (Right Sidebar style) */}
      <div className="w-48 bg-[#0d1117] border-l border-[#30363d] flex flex-col shrink-0">
        <div className="flex items-center justify-between px-2 py-1 border-b border-[#30363d]">
          <span className="text-[9px] uppercase font-bold tracking-widest text-slate-500">Terminals</span>
          <button 
            onClick={() => createTerminal()}
            className="p-1 hover:bg-[#30363d] text-slate-400 hover:text-slate-200 rounded transition-colors border-none bg-transparent cursor-pointer"
          >
            <Plus size={14} />
          </button>
        </div>
        
        <div className="flex-1 overflow-y-auto flex flex-col py-1">
          {terminals.map(term => (
            <div 
              key={term.id}
              onClick={() => setActiveTerminal(term.id)}
              className={`flex items-center justify-between px-3 py-1 cursor-pointer hover:bg-[#161b22] ${
                activeTerminalId === term.id ? 'bg-[#161b22] text-cyan-400' : 'text-slate-400'
              }`}
            >
              <div className="flex items-center space-x-2 truncate">
                <span className="font-mono text-[11px]">{term.title}</span>
              </div>
              <button 
                onClick={(e) => { e.stopPropagation(); closeTerminal(term.id); }}
                className="p-0.5 opacity-0 group-hover:opacity-100 hover:text-rose-400 transition-colors border-none bg-transparent cursor-pointer"
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
