import React from 'react';
import { useWorkbenchStore } from '../../core/state/useWorkbenchStore';
import { X, ChevronUp, ChevronDown } from 'lucide-react';
import { TerminalPanel } from './panels/TerminalPanel';

export const BottomPanel: React.FC = () => {
  const height = useWorkbenchStore(state => state.layout.bottomPanelHeight);
  const activePanel = useWorkbenchStore(state => state.layout.activeBottomPanel);
  const setBottomPanelHeight = useWorkbenchStore(state => state.setBottomPanelHeight);
  const setBottomPanelVisible = useWorkbenchStore(state => state.setBottomPanelVisible);
  const setActiveBottomPanel = useWorkbenchStore(state => state.setActiveBottomPanel);

  const tabs = [
    { id: 'problems', label: 'PROBLEMS' },
    { id: 'output', label: 'OUTPUT' },
    { id: 'terminal', label: 'TERMINAL' },
    { id: 'debug', label: 'DEBUG CONSOLE' }
  ];

  const handleResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = height;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const delta = startY - moveEvent.clientY;
      setBottomPanelHeight(Math.max(100, Math.min(600, startHeight + delta)));
    };

    const onMouseUp = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  };

  const renderContent = () => {
    switch (activePanel) {
      case 'terminal':
        return <TerminalPanel />;
      case 'problems':
        return <div className="p-4 text-xs font-mono text-slate-400">No problems have been detected in the workspace.</div>;
      case 'output':
        return <div className="p-4 text-xs font-mono text-slate-400">[Engine] Output panel initialized.</div>;
      case 'debug':
        return <div className="p-4 text-xs font-mono text-slate-400">Not debugging.</div>;
      default:
        return null;
    }
  };

  return (
    <div 
      className="relative flex flex-col bg-[#0d1117] border-t border-[#30363d] shrink-0 z-20"
      style={{ height }}
    >
      {/* Resize Handle */}
      <div 
        onMouseDown={handleResize}
        className="absolute top-[-3px] left-0 w-full h-[6px] cursor-row-resize hover:bg-cyan-500/50 z-30 transition-colors"
      />

      {/* Tabs Header */}
      <div className="flex items-center justify-between px-2 h-9 shrink-0">
        <div className="flex h-full">
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveBottomPanel(tab.id)}
              className={`px-3 py-0 h-full text-[11px] font-sans transition-all cursor-pointer border-none border-b-2 bg-transparent ${
                activePanel === tab.id 
                  ? 'text-cyan-400 border-cyan-500 bg-[#161b22]' 
                  : 'text-slate-500 border-transparent hover:text-slate-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        
        <div className="flex items-center space-x-1 pr-2">
          <button 
            onClick={() => setBottomPanelHeight(height === 300 ? 600 : 300)}
            className="p-1 rounded text-slate-500 hover:text-slate-300 hover:bg-[#161b22] cursor-pointer border-none bg-transparent"
          >
            {height > 400 ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          </button>
          <button 
            onClick={() => setBottomPanelVisible(false)}
            className="p-1 rounded text-slate-500 hover:text-slate-300 hover:bg-[#161b22] cursor-pointer border-none bg-transparent"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Content Area */}
      <div className="flex-1 overflow-hidden bg-[#010409]">
        {renderContent()}
      </div>
    </div>
  );
};
