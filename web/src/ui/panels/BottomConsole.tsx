import React, { useState } from 'react';
import { 
  Terminal, 
  Activity, 
  ChevronDown,
  AlertTriangle,
  PlayCircle,
  Cpu,
  XCircle,
  CheckCircle
} from 'lucide-react';
import { ERCManager } from '../../electronics/electrical/ERCManager';
import { SimulationDebuggerUI } from './SimulationDebuggerUI';

interface BottomConsoleProps {
  readonly height: number;
  readonly onResize: (newHeight: number) => void;
  readonly onClose: () => void;
  readonly workspace?: any;
}

type TabType = 'problems' | 'console' | 'simulation' | 'uart' | 'analyzer';

export const BottomConsole: React.FC<BottomConsoleProps> = ({
  height,
  onResize,
  onClose,
  workspace
}) => {
  const [activeTab, setActiveTab] = useState<TabType>('console');

  React.useEffect(() => {
    if (!workspace) return;
    const unsub = workspace.addEventListener('selectBottomTab' as any, (e: any) => {
      if (e?.details?.tab) {
        setActiveTab(e.details.tab);
      }
    });
    return unsub;
  }, [workspace]);

  // Dynamically compute ERC violations
  const components = workspace?.componentManager?.getAllComponents() || [];
  const wires = workspace?.wireManager?.getWires() || [];
  const violations = workspace ? ERCManager.getInstance().runChecks(components, wires) : [];

  const errorCount = violations.filter(v => v.severity === 'ERROR').length;
  const warningCount = violations.filter(v => v.severity === 'WARNING').length;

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
            {violations.length > 0 ? (
              <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full ${
                errorCount > 0 
                  ? 'bg-red-500/20 text-red-400 border border-red-500/30' 
                  : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
              }`}>
                {violations.length}
              </span>
            ) : (
              <span className="text-[9px] px-1 bg-slate-800 rounded text-slate-400">0</span>
            )}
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
          <div className="h-full flex flex-col">
            {violations.length === 0 ? (
              <div className="flex flex-col h-full items-center justify-center space-y-2 text-[#475569]">
                <CheckCircle className="w-8 h-8 text-emerald-500/80" />
                <span className="text-sm font-semibold text-emerald-500/90">No problems, compilation warnings, or pin conflicts detected.</span>
                <span className="text-[10px] text-slate-500">ERC Rule Engine: All 5 checks passed cleanly.</span>
              </div>
            ) : (
              <div className="space-y-3 h-full overflow-auto pr-2">
                <div className="flex items-center justify-between border-b border-[#1e293b] pb-2 mb-2">
                  <div className="text-[11px] font-semibold text-slate-400 flex items-center space-x-2">
                    <span>Electrical Rule Check (ERC) Results</span>
                    <span className="h-1.5 w-1.5 bg-slate-500 rounded-full" />
                    <span className="text-red-400">{errorCount} {errorCount === 1 ? 'Error' : 'Errors'}</span>
                    <span className="h-1.5 w-1.5 bg-slate-500 rounded-full" />
                    <span className="text-amber-400">{warningCount} {warningCount === 1 ? 'Warning' : 'Warnings'}</span>
                  </div>
                  <div className="text-[9px] text-slate-500 italic">Rules verified: Floating Pins, One-pin Nets, Collisions, Power Shorts, Missing Connections</div>
                </div>

                <div className="space-y-1.5">
                  {violations.map((v) => (
                    <div 
                      key={v.id} 
                      className={`p-2.5 rounded-md border flex items-start space-x-3 transition-colors ${
                        v.severity === 'ERROR' 
                          ? 'bg-red-950/15 border-red-900/30 text-red-300 hover:bg-red-950/25' 
                          : 'bg-amber-950/15 border-amber-900/30 text-amber-300 hover:bg-amber-950/25'
                      }`}
                    >
                      <div className="mt-0.5">
                        {v.severity === 'ERROR' ? (
                          <XCircle className="w-4 h-4 text-red-500" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-amber-500" />
                        )}
                      </div>
                      <div className="flex-1 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold uppercase tracking-wider opacity-60">
                            {v.ruleName}
                          </span>
                          <span className={`text-[9px] font-extrabold px-1.5 py-0.2 rounded uppercase ${
                            v.severity === 'ERROR' 
                              ? 'bg-red-500/10 text-red-400' 
                              : 'bg-amber-500/10 text-amber-400'
                          }`}>
                            {v.severity}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300 leading-relaxed font-sans font-medium">
                          {v.description}
                        </p>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-slate-400/80 pt-0.5 font-mono">
                          {v.componentId && (
                            <div>
                              <span className="text-slate-500 font-semibold">Component:</span>{' '}
                              <span className="text-cyan-400">{v.componentId}</span>
                            </div>
                          )}
                          {v.pinName && (
                            <div>
                              <span className="text-slate-500 font-semibold">Pin:</span>{' '}
                              <span className="text-cyan-400">{v.pinName}</span>
                            </div>
                          )}
                          {v.netId && (
                            <div>
                              <span className="text-slate-500 font-semibold">Net:</span>{' '}
                              <span className="text-cyan-400">{v.netId}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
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
          <SimulationDebuggerUI />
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
