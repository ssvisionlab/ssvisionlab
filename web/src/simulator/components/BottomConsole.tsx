import React, { useState } from 'react';
import { 
  Terminal, 
  Activity, 
  ChevronDown,
  AlertTriangle,
  PlayCircle,
  Cpu
} from 'lucide-react';

interface BottomConsoleProps {
  readonly height: number;
  readonly onResize: (newHeight: number) => void;
  readonly onClose: () => void;
}

type TabType = 'problems' | 'console' | 'simulation' | 'uart' | 'analyzer';

export const BottomConsole: React.FC<BottomConsoleProps> = ({
  height,
  onResize,
  onClose
}) => {
  const [activeTab, setActiveTab] = useState<TabType>('console');

  // Handle panel resizing
  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = height;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const dy = moveEvent.clientY - startY;
      const newHeight = Math.max(100, Math.min(500, startHeight - dy));
      onResize(newHeight);
    };

    const handleMouseUp = () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  return (
    <div 
      className="bg-[#0f1319] border-t border-[#1e293b] flex flex-col relative select-none"
      style={{ height }}
    >
      {/* Resizer Handle */}
      <div 
        onMouseDown={handleMouseDown}
        className="absolute top-0 left-0 w-full h-1 cursor-ns-resize hover:bg-cyan-500 transition-colors z-30"
      />

      {/* Tabs / Header Bar */}
      <div className="h-9 bg-[#0b0f19] border-b border-[#1e293b] flex items-center justify-between px-4 z-20">
        <div className="flex space-x-1">
          {/* PROBLEMS TAB */}
          <button
            onClick={() => setActiveTab('problems')}
            className={`flex items-center space-x-1.5 px-3 text-xs font-semibold uppercase tracking-wider h-9 border-b-2 transition-all ${
              activeTab === 'problems'
                ? 'border-cyan-400 text-cyan-400 bg-[#0f1319]/50'
                : 'border-transparent text-[#64748b] hover:text-[#94a3b8]'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Problems</span>
            <span className="text-[9px] px-1 bg-slate-800 rounded text-slate-400">0</span>
          </button>

          {/* CONSOLE TAB */}
          <button
            onClick={() => setActiveTab('console')}
            className={`flex items-center space-x-1.5 px-3 text-xs font-semibold uppercase tracking-wider h-9 border-b-2 transition-all ${
              activeTab === 'console'
                ? 'border-cyan-400 text-cyan-400 bg-[#0f1319]/50'
                : 'border-transparent text-[#64748b] hover:text-[#94a3b8]'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>Console Logs</span>
          </button>

          {/* SIMULATION LOGS TAB */}
          <button
            onClick={() => setActiveTab('simulation')}
            className={`flex items-center space-x-1.5 px-3 text-xs font-semibold uppercase tracking-wider h-9 border-b-2 transition-all ${
              activeTab === 'simulation'
                ? 'border-cyan-400 text-cyan-400 bg-[#0f1319]/50'
                : 'border-transparent text-[#64748b] hover:text-[#94a3b8]'
            }`}
          >
            <PlayCircle className="w-3.5 h-3.5" />
            <span>Simulation</span>
          </button>

          {/* UART TAB */}
          <button
            onClick={() => setActiveTab('uart')}
            className={`flex items-center space-x-1.5 px-3 text-xs font-semibold uppercase tracking-wider h-9 border-b-2 transition-all ${
              activeTab === 'uart'
                ? 'border-cyan-400 text-cyan-400 bg-[#0f1319]/50'
                : 'border-transparent text-[#64748b] hover:text-[#94a3b8]'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>UART</span>
          </button>

          {/* LOGIC ANALYZER TAB */}
          <button
            onClick={() => setActiveTab('analyzer')}
            className={`flex items-center space-x-1.5 px-3 text-xs font-semibold uppercase tracking-wider h-9 border-b-2 transition-all ${
              activeTab === 'analyzer'
                ? 'border-cyan-400 text-cyan-400 bg-[#0f1319]/50'
                : 'border-transparent text-[#64748b] hover:text-[#94a3b8]'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Logic Analyzer</span>
          </button>
        </div>

        {/* Minimize / Hide Button */}
        <button
          onClick={onClose}
          className="p-1 rounded hover:bg-[#1e293b] text-[#64748b] hover:text-white transition-colors"
          title="Minimize Panel"
        >
          <ChevronDown className="w-4 h-4" />
        </button>
      </div>

      {/* Panel Contents */}
      <div className="flex-1 overflow-auto p-4 bg-[#0b0f19] font-mono text-xs text-[#94a3b8]">
        {activeTab === 'problems' && (
          <div className="flex flex-col h-full items-center justify-center space-y-1.5 text-[#475569]">
            <AlertTriangle className="w-6 h-6 text-[#334155]" />
            <span className="text-[11px] font-semibold">No problems, compilation warnings, or pin conflicts detected.</span>
          </div>
        )}

        {activeTab === 'console' && (
          <div className="space-y-1">
            <div className="text-emerald-500">[SYSTEM] Initialization completed. Core engines configured.</div>
            <div className="text-cyan-400">[LOADER] Loaded LED component package from directory path.</div>
            <div className="text-cyan-400">[LOADER] Loaded Resistor component package from directory path.</div>
            <div className="text-[#475569]">[INFO] Ready for interactive circuit canvas placement.</div>
          </div>
        )}

        {activeTab === 'simulation' && (
          <div className="space-y-1 text-slate-400">
            <div>[SIM ENGINE] Solver active threads: 1</div>
            <div>[SIM ENGINE] Solver engine time: <span className="text-cyan-400">0.000s</span></div>
            <div>[SIM ENGINE] Thread clock frequency: 1.00 kHz</div>
            <div>[SIM ENGINE] Event-driven state propagation: Enabled (60 FPS)</div>
          </div>
        )}

        {activeTab === 'uart' && (
          <div className="space-y-1 text-[#475569]">
            <div className="text-slate-400">SSVisionLab Virtual UART Interface v1.0.0 [9600 BAUD]</div>
            <div>------------------------------------------------------------</div>
            <div className="italic">COM Port status: Unconnected.</div>
            <div className="italic">Connect a Microcontroller UART TX/RX pin pair to visualize serialized terminal logs.</div>
          </div>
        )}

        {activeTab === 'analyzer' && (
          <div className="flex flex-col h-full items-center justify-center space-y-2 text-[#475569]">
            <Activity className="w-8 h-8 animate-pulse text-[#334155]" />
            <span className="text-sm font-medium">No signals probed. Connect component pins to visualize wave triggers.</span>
          </div>
        )}
      </div>
    </div>
  );
};

