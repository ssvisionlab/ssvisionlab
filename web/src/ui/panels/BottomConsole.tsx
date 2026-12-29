import React, { useState, useEffect } from 'react';
import { 
  Terminal, 
  Activity, 
  ChevronDown,
  X,
  AlertTriangle,
  PlayCircle,
  Cpu,
  Network,
  XCircle,
  CheckCircle,
  Sparkles
} from 'lucide-react';
import { verifyCircuitDesign } from '../../electronics/electrical/circuitVerification';
import { formatResistance, getWireRealWorldSpec } from '../../electronics/electrical/realWorldSpecs';
import { SimulationDebuggerUI } from './SimulationDebuggerUI';
import { SolveAndLearnPanel } from './SolveAndLearnPanel';
import { buildComponentLabelMap } from '../../editor/workspace/schematicAnnotations';

export type BottomConsoleTab = 'problems' | 'console' | 'simulation' | 'netlist' | 'uart' | 'analyzer' | 'solve';

interface BottomConsoleProps {
  readonly height?: number;
  readonly onResize?: (newHeight: number) => void;
  readonly width?: number;
  readonly onResizeWidth?: (newWidth: number) => void;
  readonly dock?: 'bottom' | 'right';
  readonly onClose: () => void;
  readonly workspace?: any;
  readonly defaultTab?: BottomConsoleTab;
  readonly isSimulating?: boolean;
  readonly onToggleSimulation?: () => void;
  readonly onStepSimulation?: () => void;
  readonly onResetWorkspace?: () => void;
  readonly mode?: 'verification' | 'simulation';
}

export const BottomConsole: React.FC<BottomConsoleProps> = ({
  height = 220,
  onResize,
  width = 390,
  onResizeWidth,
  dock = 'bottom',
  onClose,
  workspace,
  defaultTab = 'simulation',
  isSimulating,
  onToggleSimulation,
  onStepSimulation,
  onResetWorkspace,
  mode = 'simulation',
}) => {
  const isVerificationOnly = mode === 'verification';
  const normalizeTab = (tab: BottomConsoleTab): BottomConsoleTab =>
    isVerificationOnly && (tab === 'simulation' || tab === 'analyzer' || tab === 'uart')
      ? 'problems'
      : tab;

  const [activeTab, setActiveTab] = useState<BottomConsoleTab>(() => normalizeTab(defaultTab));

  useEffect(() => {
    setActiveTab(normalizeTab(defaultTab));
  }, [defaultTab, isVerificationOnly]);

  useEffect(() => {
    if (!workspace) return;
    const unsub = workspace.addEventListener('selectBottomTab' as any, (e: any) => {
      if (e?.details?.tab) {
        setActiveTab(normalizeTab(e.details.tab));
      }
    });
    return unsub;
  }, [workspace, isVerificationOnly]);

  // Dynamically compute full real-world verification violations + live simulation faults
  const components = workspace?.componentManager?.getAllComponents() || [];
  const wires = workspace?.wireManager?.getWires() || [];
  const liveSummary = workspace?.simulationSummary;
  const verificationResult = workspace ? verifyCircuitDesign(components, wires) : null;
  const baseViolations = verificationResult?.violations || [];
  const liveFaults = Array.isArray(liveSummary?.activeFaults) ? liveSummary.activeFaults : [];
  const violations = [
    ...liveFaults.map((f: any, idx: number) => ({
      id: `live_${f.componentId}_${f.code}_${idx}`,
      ruleId: `live_${String(f.code || 'fault').toLowerCase()}`,
      ruleName: `Live ${f.code || 'FAULT'}`,
      severity: f.severity === 'warning' ? ('WARNING' as const) : ('ERROR' as const),
      description: f.message,
      componentId: f.targetType === 'wire' ? '' : f.componentId,
      pinName: f.targetType === 'wire' ? f.componentId : undefined,
      netId: f.targetType === 'wire' ? 'WIRE' : undefined,
    })),
    ...baseViolations,
  ];
  const labelMap = React.useMemo(() => buildComponentLabelMap(components), [components]);

  const hasMcuComponent = components.some((c: any) => {
    const id = String(c.definitionId || '').toLowerCase();
    return id.includes('mcu') || id.includes('uno') || id.includes('esp32') || id.includes('stm32') || id.includes('uart');
  });

  const errorCount = violations.filter(v => v.severity === 'ERROR').length;
  const warningCount = violations.filter(v => v.severity === 'WARNING').length;

  // Handle panel resizing (vertical height for bottom dock, horizontal width for right dock)
  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    if (dock === 'right') {
      const startX = e.clientX;
      const startWidth = width;
      const handleMouseMove = (moveEvent: MouseEvent) => {
        const dx = startX - moveEvent.clientX;
        const newWidth = Math.max(290, Math.min(580, startWidth + dx));
        onResizeWidth?.(newWidth);
      };
      const handleMouseUp = () => {
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
      };
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
      return;
    }

    const startY = e.clientY;
    const startHeight = height;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const dy = moveEvent.clientY - startY;
      const newHeight = Math.max(120, Math.min(520, startHeight - dy));
      onResize?.(newHeight);
    };

    const handleMouseUp = () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  const tabClass = (tab: BottomConsoleTab) =>
    `flex items-center gap-1 ${dock === 'right' ? 'px-2 text-[10px]' : 'px-2.5 sm:px-3 text-[11px]'} font-semibold uppercase tracking-wider h-9 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer bg-transparent ${
      activeTab === tab
        ? 'border-cyan-400 text-cyan-300 bg-[#0f1319]/60'
        : 'border-transparent text-[#64748b] hover:text-[#cbd5e1]'
    }`;

  return (
    <div 
      data-testid={dock === 'right' ? 'right-simulation-panel' : 'bottom-console-drawer'}
      className={
        dock === 'right'
          ? 'bg-[#0b0f19] border-l border-[#1e293b] flex flex-col relative select-none shrink-0 h-full max-w-full'
          : 'bg-[#0f1319] border-t border-[#1e293b] flex flex-col relative select-none shrink-0'
      }
      style={dock === 'right' ? { width } : { height }}
    >
      {/* Resizer Handle */}
      <div 
        onMouseDown={handleMouseDown}
        className={
          dock === 'right'
            ? 'hidden md:block absolute top-0 left-0 h-full w-1.5 cursor-col-resize hover:bg-cyan-500/60 transition-colors z-30'
            : 'absolute top-0 left-0 w-full h-1.5 cursor-ns-resize hover:bg-cyan-500/60 transition-colors z-30'
        }
      />

      {/* Tabs / Header Bar — single-line horizontally scrollable, never wraps or clips */}
      <div className="h-9 bg-[#0b0f19] border-b border-[#1e293b] flex items-center justify-between px-2 sm:px-3 gap-2 z-20 shrink-0">
        <div className="flex items-center overflow-x-auto scrollbar-none min-w-0">
          {!isVerificationOnly && (
            <button
              type="button"
              onClick={() => setActiveTab('simulation')}
              data-testid="bottom-tab-simulation"
              className={tabClass('simulation')}
            >
              <PlayCircle className="w-3.5 h-3.5 shrink-0" />
              <span>Sim</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('netlist')}
            data-testid="bottom-tab-netlist"
            className={tabClass('netlist')}
          >
            <Network className="w-3.5 h-3.5 shrink-0" />
            <span>Nets</span>
            <span className="text-[10px] px-1.5 bg-slate-800/90 rounded text-slate-300 tabular-nums">
              {components.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('problems')}
            data-testid="bottom-tab-problems"
            className={tabClass('problems')}
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>Issues</span>
            <span className={`text-[10px] font-bold px-1.5 rounded tabular-nums ${
              violations.length === 0
                ? 'bg-slate-800/90 text-slate-400'
                : errorCount > 0 
                  ? 'bg-red-500/20 text-red-300' 
                  : 'bg-amber-500/20 text-amber-300'
            }`}>
              {violations.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('console')}
            className={tabClass('console')}
          >
            <Terminal className="w-3.5 h-3.5 shrink-0" />
            <span>Log</span>
          </button>

          {!isVerificationOnly && (hasMcuComponent || activeTab === 'uart') && (
            <button
              type="button"
              onClick={() => setActiveTab('uart')}
              className={tabClass('uart')}
            >
              <Cpu className="w-3.5 h-3.5 shrink-0" />
              <span>UART</span>
            </button>
          )}

          {!isVerificationOnly && (
            <button
              type="button"
              onClick={() => setActiveTab('analyzer')}
              className={tabClass('analyzer')}
            >
              <Activity className="w-3.5 h-3.5 shrink-0" />
              <span>Wave</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('solve')}
            data-testid="bottom-tab-solve"
            className={tabClass('solve')}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>Solve &amp; Learn</span>
          </button>
        </div>

        {/* Minimize / Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="w-7 h-7 rounded hover:bg-[#1e293b] text-[#64748b] hover:text-white transition-colors flex items-center justify-center shrink-0 cursor-pointer border-none bg-transparent"
          title={dock === 'right' ? 'Close Simulation Panel' : 'Minimize Panel'}
          aria-label={dock === 'right' ? 'Close Simulation Panel' : 'Minimize Panel'}
        >
          {dock === 'right' ? <X className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {/* Panel Contents */}
      <div className="flex-1 overflow-auto p-3 bg-[#0b0f19] font-mono text-xs text-[#94a3b8]">
        {activeTab === 'problems' && (
          <div className="h-full flex flex-col">
            {violations.length === 0 ? (
              <div className="flex flex-col h-full items-center justify-center space-y-1.5 text-[#475569]">
                <CheckCircle className="w-6 h-6 text-emerald-500/80" />
                <span className="text-xs font-semibold text-emerald-400">0 ERC Issues</span>
              </div>
            ) : (
              <div className="space-y-2.5 h-full overflow-auto pr-1">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1e293b] pb-2">
                  <div className="text-[11px] font-semibold text-slate-300 flex items-center gap-2 tabular-nums">
                    <span>Electrical Rule Check</span>
                    <span className="text-red-400">{errorCount} {errorCount === 1 ? 'Error' : 'Errors'}</span>
                    <span className="text-slate-600">·</span>
                    <span className="text-amber-400">{warningCount} {warningCount === 1 ? 'Warning' : 'Warnings'}</span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  {violations.map((v) => {
                    const refLabel = v.componentId ? (labelMap.get(v.componentId)?.reference || v.componentId) : null;
                    return (
                      <div 
                        key={v.id} 
                        className={`p-2.5 rounded-md border flex items-start gap-2.5 transition-colors ${
                          v.severity === 'ERROR' 
                            ? 'bg-red-950/15 border-red-900/35 text-red-200' 
                            : 'bg-amber-950/15 border-amber-900/35 text-amber-200'
                        }`}
                      >
                        <div className="mt-0.5 shrink-0">
                          {v.severity === 'ERROR' ? (
                            <XCircle className="w-4 h-4 text-red-500" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-amber-500" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              {v.ruleName}
                            </span>
                            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase ${
                              v.severity === 'ERROR' 
                                ? 'bg-red-500/15 text-red-300' 
                                : 'bg-amber-500/15 text-amber-300'
                            }`}>
                              {v.severity}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-200 leading-relaxed font-sans">
                            {v.description}
                          </p>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-slate-400 font-mono">
                            {refLabel && (
                              <div>
                                <span className="text-slate-500">Part:</span>{' '}
                                <span className="text-cyan-300 font-semibold">{refLabel}</span>
                              </div>
                            )}
                            {v.pinName && (
                              <div>
                                <span className="text-slate-500">Pin:</span>{' '}
                                <span className="text-cyan-300">{v.pinName}</span>
                              </div>
                            )}
                            {v.netId && (
                              <div>
                                <span className="text-slate-500">Net:</span>{' '}
                                <span className="text-cyan-300">{v.netId}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'console' && (
          <div className="space-y-1 text-[11px]">
            <div className="text-emerald-400">[SYS] Solver ready</div>
            <div className="text-cyan-400 tabular-nums">[CIRCUIT] {components.length} parts · {wires.length} wires</div>
          </div>
        )}

        {!isVerificationOnly && activeTab === 'simulation' && (
          <SimulationDebuggerUI
            workspace={workspace}
            isSimulating={isSimulating}
            onToggleSimulation={onToggleSimulation}
            onStepSimulation={onStepSimulation}
            onResetWorkspace={onResetWorkspace}
            dock={dock}
          />
        )}

        {activeTab === 'netlist' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1e293b] pb-2">
              <div className="text-[11px] font-semibold text-slate-200 flex flex-wrap items-center gap-2 tabular-nums">
                <span className="whitespace-nowrap">Netlist &amp; BOM</span>
                <span className="px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/20 whitespace-nowrap shrink-0">
                  {components.length} Parts
                </span>
                <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 whitespace-nowrap shrink-0">
                  {wires.length} Wires
                </span>
              </div>
            </div>

            {components.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-6 text-[#64748b] space-y-1">
                <Network className="w-6 h-6 text-[#334155]" />
                <span className="text-xs font-medium text-center">No parts</span>
              </div>
            ) : (
              <div className={dock === 'right' ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-1 lg:grid-cols-2 gap-3'}>
                <div className="rounded-lg border border-[#1e293b] bg-[#0e1420] overflow-hidden">
                  <div className="px-3 py-1.5 bg-[#121a2a] border-b border-[#1e293b] text-[10px] font-bold uppercase tracking-wider text-slate-400 tabular-nums">
                    Parts ({components.length})
                  </div>
                  <table className="w-full text-left text-[11px]">
                    <thead className="text-[10px] text-slate-500 border-b border-[#1e293b]">
                      <tr>
                        <th className="py-1.5 px-3">Ref</th>
                        <th className="py-1.5 px-3">Part</th>
                        <th className="py-1.5 px-3">Value</th>
                        <th className="py-1.5 px-3 text-right">Pins</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1e293b]/60">
                      {components.map((comp: any) => {
                        const info = labelMap.get(comp.id);
                        return (
                          <tr key={comp.id} className="hover:bg-white/[0.02]">
                            <td className="py-1.5 px-3 font-bold text-cyan-300">{info?.reference || comp.name}</td>
                            <td className="py-1.5 px-3 text-slate-200">{comp.definition?.displayName || comp.name}</td>
                            <td className="py-1.5 px-3 text-sky-300 tabular-nums">{info?.value || '—'}</td>
                            <td className="py-1.5 px-3 text-right text-slate-400 tabular-nums">{comp.pins?.length ?? 0}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="rounded-lg border border-[#1e293b] bg-[#0e1420] overflow-hidden">
                  <div className="px-3 py-1.5 bg-[#121a2a] border-b border-[#1e293b] text-[10px] font-bold uppercase tracking-wider text-slate-400 tabular-nums">
                    Wires ({wires.length})
                  </div>
                  {wires.length === 0 ? (
                    <div className="p-4 text-[11px] text-slate-500 italic">
                      No wires
                    </div>
                  ) : (
                    <div className="divide-y divide-[#1e293b]/60 max-h-[160px] overflow-auto">
                      {wires.map((w: any, idx: number) => {
                        const fromComp = components.find((c: any) => c.id === w.from);
                        const toComp = components.find((c: any) => c.id === w.to);
                        const fromRef = (fromComp && labelMap.get(fromComp.id)?.reference) || fromComp?.name || w.from;
                        const toRef = (toComp && labelMap.get(toComp.id)?.reference) || toComp?.name || w.to;
                        const wSpec = getWireRealWorldSpec(w);
                        const wf = liveSummary?.wireFlows?.[w.id];
                        return (
                          <div key={w.id || idx} className="px-3 py-1.5 text-[11px] flex items-center justify-between gap-2">
                            <span className="text-slate-300 truncate">
                              <span className="text-cyan-300 font-semibold">{fromRef}.{w.fromPin}</span>
                              <span className="text-slate-500 mx-1.5">→</span>
                              <span className="text-emerald-300 font-semibold">{toRef}.{w.toPin}</span>
                            </span>
                            <span className={`text-[10px] tabular-nums shrink-0 ${wf?.broken ? 'text-red-400 font-bold' : wf?.overheated ? 'text-amber-400 font-semibold' : 'text-slate-500'}`}>
                              {wSpec.awg}AWG · {formatResistance(wf?.resistanceOhm ?? wSpec.resistanceOhm)}
                              {wf && wf.currentMa >= 0.05 ? ` · -${(wf.voltageDropV ?? 0).toFixed(2)}V` : ''}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'uart' && (
          <div className="space-y-1 text-[#475569]">
            <div className="text-slate-400">UART 9600</div>
            <div className="italic">Disconnected</div>
          </div>
        )}

        {activeTab === 'analyzer' && (
          <div className="flex flex-col h-full items-center justify-center space-y-1.5 text-[#475569]">
            <Activity className="w-6 h-6 text-[#334155]" />
            <span className="text-xs font-medium">No signals</span>
          </div>
        )}

        {activeTab === 'solve' && (
          <SolveAndLearnPanel workspace={workspace} />
        )}
      </div>
    </div>
  );
};
