import React, { useEffect, useMemo, useState } from 'react';
import {
  RotateCcw,
  ChevronRight,
  Trash2,
  Cpu,
  Network,
  ListCollapse,
  BarChart4,
} from 'lucide-react';
import { SimulationDebugger, SimulationSnapshot } from '../../electronics/simulation/debugger/SimulationDebugger';
import { SimulationKernel } from '../../electronics/simulation/SimulationKernel';
import { SignalState } from '../../electronics/simulation/SignalState';
import { buildComponentLabelMap } from '../../editor/workspace/schematicAnnotations';
import { readAnalogNetVoltage } from '../../electronics/simulation/analogNetVoltage';
import { useLabInstruments } from './labInstrumentsStore';

interface SimulationDebuggerUIProps {
  readonly workspace?: any;
  readonly isSimulating?: boolean;
  readonly onToggleSimulation?: () => void;
  readonly onStepSimulation?: () => void;
  readonly onResetWorkspace?: () => void;
  readonly dock?: 'bottom' | 'right';
}

export const SimulationDebuggerUI: React.FC<SimulationDebuggerUIProps> = ({
  workspace,
  isSimulating,
  onToggleSimulation: _onToggleSimulation,
  onStepSimulation,
  onResetWorkspace,
  dock = 'bottom',
}) => {
  const [snapshot, setSnapshot] = useState<SimulationSnapshot>(() => 
    SimulationDebugger.getInstance().getSnapshot()
  );
  const [activeSubTab, setActiveSubTab] = useState<'nets' | 'components' | 'trace' | 'stats'>('nets');
  const [filterText, setFilterText] = useState('');
  const lab = useLabInstruments(workspace);

  useEffect(() => {
    const applyIfChanged = () => {
      const next = SimulationDebugger.getInstance().getSnapshot();
      setSnapshot((prev) => {
        if (
          prev.status === next.status &&
          prev.currentTick === next.currentTick &&
          prev.simulationTimeNs === next.simulationTimeNs &&
          prev.nets.length === next.nets.length &&
          prev.components.length === next.components.length
        ) {
          return prev;
        }
        return next;
      });
    };

    const unsubscribe = SimulationDebugger.getInstance().addChangeListener(applyIfChanged);

    const interval = setInterval(() => {
      if (SimulationKernel.getInstance().getState() === 'RUNNING') {
        applyIfChanged();
      }
    }, 150);

    return () => {
      unsubscribe();
      clearInterval(interval);
    };
  }, []);

  const kernel = SimulationKernel.getInstance();
  const components = workspace?.componentManager?.getAllComponents() || [];
  const labelMap = useMemo(() => buildComponentLabelMap(components), [components]);

  const getHumanCompName = (idOrName: string): string => {
    const label = labelMap.get(idOrName);
    if (label?.reference) return label.reference;
    const found = components.find((c: any) => c.id === idOrName);
    return found?.name || idOrName;
  };

  const isEffectiveRunning = typeof isSimulating === 'boolean' ? isSimulating : snapshot.status === 'RUNNING';

  const handleStep = () => {
    if (onStepSimulation) {
      onStepSimulation();
    } else {
      kernel.step();
    }
    setSnapshot(SimulationDebugger.getInstance().getSnapshot());
  };

  const handleReset = () => {
    if (onResetWorkspace) {
      onResetWorkspace();
    } else {
      kernel.reset();
    }
    setSnapshot(SimulationDebugger.getInstance().getSnapshot());
  };

  const handleClearTrace = () => {
    SimulationDebugger.getInstance().clearTrace();
    setSnapshot(SimulationDebugger.getInstance().getSnapshot());
  };

  // Format helper for simulation time
  const formatTime = (ns: number): string => {
    if (ns < 1000) return `${ns} ns`;
    if (ns < 1000000) return `${(ns / 1000).toFixed(2)} µs`;
    return `${(ns / 1000000).toFixed(3)} ms`;
  };

  // Signal State badge coloring
  const getSignalBadgeClass = (state: SignalState) => {
    switch (state) {
      case SignalState.HIGH:
        return 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25';
      case SignalState.LOW:
        return 'bg-blue-500/15 text-blue-300 border border-blue-500/25';
      case SignalState.HIGH_IMPEDANCE:
        return 'bg-amber-500/15 text-amber-300 border border-amber-500/25';
      case SignalState.CONFLICT:
        return 'bg-red-500/20 text-red-300 border border-red-500/35';
      case SignalState.UNKNOWN:
      default:
        return 'bg-slate-500/15 text-slate-400 border border-slate-500/25';
    }
  };

  const traceEntries = SimulationDebugger.getInstance().getTrace();

  const query = filterText.trim().toLowerCase();
  const filteredNets = snapshot.nets.filter(net => 
    !query ||
    net.netId.toLowerCase().includes(query) ||
    net.drivers.some(d =>
      getHumanCompName(d.componentId).toLowerCase().includes(query) ||
      d.componentId.toLowerCase().includes(query) ||
      d.pinName.toLowerCase().includes(query)
    )
  );

  const filteredComponents = snapshot.components.filter(comp => 
    !query ||
    getHumanCompName(comp.id).toLowerCase().includes(query) ||
    comp.id.toLowerCase().includes(query) ||
    comp.name.toLowerCase().includes(query) ||
    comp.type.toLowerCase().includes(query)
  );

  const displayStatus = isEffectiveRunning ? 'RUNNING' : snapshot.status === 'PAUSED' ? 'PAUSED' : 'IDLE';

  return (
    <div className="flex flex-col h-full bg-[#0b0f19] text-[#94a3b8]" id="simulation-debugger-root">
      {/* Control & Status Bar */}
      <div className="flex flex-wrap items-center justify-between border-b border-[#1e293b] pb-2 mb-2 gap-2">
        {/* Status Indicators */}
        <div className="flex flex-wrap items-center gap-3 tabular-nums">
          <div className="flex items-center gap-2">
            <span className={`h-2 w-2 rounded-full ${
              isEffectiveRunning ? 'bg-emerald-500' :
              snapshot.status === 'PAUSED' ? 'bg-amber-500' : 'bg-slate-500'
            }`} />
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-200">
              {displayStatus}
            </span>
          </div>

          <div className="h-3.5 w-px bg-slate-800" />

          <div className="text-[11px] text-slate-400 flex items-center gap-3">
            <div>
              <span className="text-slate-500 font-semibold mr-1">Tick:</span>
              <span className="text-cyan-400 font-mono font-bold">{snapshot.currentTick}</span>
            </div>
            <div>
              <span className="text-slate-500 font-semibold mr-1">Time:</span>
              <span className="text-cyan-400 font-mono font-bold">{formatTime(snapshot.simulationTimeNs)}</span>
            </div>
            {isEffectiveRunning && (
              <div className="hidden sm:block">
                <span className="text-slate-500 font-semibold mr-1">Freq:</span>
                <span className="text-emerald-400 font-mono font-bold">~60 Hz</span>
              </div>
            )}
          </div>
        </div>

        {/* Step & Reset Controls */}
        <div className="flex items-center gap-1 bg-[#0f131c] p-0.5 rounded-lg border border-[#1e293b]">
          <button 
            type="button"
            onClick={handleStep}
            disabled={isEffectiveRunning}
            className="w-8 h-7 rounded hover:bg-slate-800 text-cyan-300 disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center cursor-pointer"
            title="Step"
            aria-label="Step"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <button 
            type="button"
            onClick={handleReset}
            className="w-8 h-7 rounded hover:bg-slate-800 text-slate-300 flex items-center justify-center cursor-pointer"
            title="Reset"
            aria-label="Reset"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Sub Tabs and Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1e293b] pb-1.5 mb-2.5">
        <div className={dock === 'right' ? 'grid grid-cols-4 gap-1 w-full' : 'flex items-center gap-1 overflow-x-auto scrollbar-none'}>
          <button
            type="button"
            onClick={() => { setActiveSubTab('nets'); setFilterText(''); }}
            className={`px-2 py-1 text-[10.5px] font-medium rounded-md transition-colors flex items-center justify-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === 'nets'
                ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
            }`}
          >
            <Network className="w-3 h-3 shrink-0" />
            <span className="tabular-nums">Nets ({snapshot.nets.length})</span>
          </button>
          <button
            type="button"
            onClick={() => { setActiveSubTab('components'); setFilterText(''); }}
            className={`px-2 py-1 text-[10.5px] font-medium rounded-md transition-colors flex items-center justify-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === 'components'
                ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
            }`}
          >
            <Cpu className="w-3 h-3 shrink-0" />
            <span className="tabular-nums">Parts ({snapshot.components.length})</span>
          </button>
          <button
            type="button"
            onClick={() => { setActiveSubTab('trace'); setFilterText(''); }}
            className={`px-2 py-1 text-[10.5px] font-medium rounded-md transition-colors flex items-center justify-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === 'trace'
                ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
            }`}
          >
            <ListCollapse className="w-3 h-3 shrink-0" />
            <span className="tabular-nums">Trace ({traceEntries.length})</span>
          </button>
          <button
            type="button"
            onClick={() => { setActiveSubTab('stats'); setFilterText(''); }}
            className={`px-2 py-1 text-[10.5px] font-medium rounded-md transition-colors flex items-center justify-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === 'stats'
                ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
            }`}
          >
            <BarChart4 className="w-3 h-3 shrink-0" />
            <span>Stats</span>
          </button>
        </div>

        {activeSubTab !== 'stats' && activeSubTab !== 'trace' && (
          <input
            type="text"
            placeholder="Filter..."
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            className={`bg-[#0f131c] border border-[#1e293b] rounded-md px-2.5 py-1 text-[11px] text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 ${dock === 'right' ? 'w-full' : 'w-full sm:w-40'}`}
          />
        )}

        {activeSubTab === 'trace' && (
          <button
            type="button"
            onClick={handleClearTrace}
            title="Clear"
            aria-label="Clear"
            className="w-7 h-7 rounded text-slate-400 hover:text-slate-200 hover:bg-[#1a2333] border border-[#1e293b] flex items-center justify-center transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Sub Tab Panel Views */}
      <div className="flex-1 overflow-auto pr-1">
        {/* 1. NET INSPECTOR */}
        {activeSubTab === 'nets' && (
          <div className="space-y-1.5">
            {filteredNets.length === 0 ? (
              <div className="text-center py-4 text-slate-500 italic text-[11px]">
                {filterText ? 'No matches' : 'No nets'}
              </div>
            ) : (
              <div className="border border-[#1e293b] rounded-lg overflow-hidden bg-[#0d111a]">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#131924] text-slate-400 border-b border-[#1e293b]">
                      <th className="py-1.5 px-2.5 font-bold uppercase tracking-wider text-[10px]">Net</th>
                      <th className="py-1.5 px-2.5 font-bold uppercase tracking-wider text-[10px]">State</th>
                      <th className="py-1.5 px-2.5 font-bold uppercase tracking-wider text-[10px] text-right">Voltage</th>
                      <th className="py-1.5 px-2.5 font-bold uppercase tracking-wider text-[10px] text-center">Drv</th>
                      <th className="py-1.5 px-2.5 font-bold uppercase tracking-wider text-[10px]">Pins</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#182235]">
                    {filteredNets.map(net => {
                      const isConflict = net.isConflicted;
                      return (
                        <tr 
                          key={net.netId} 
                          className={`transition-colors hover:bg-slate-900/40 ${
                            isConflict ? 'bg-red-950/25' : ''
                          }`}
                        >
                          <td className="py-1.5 px-2.5 font-mono text-[11px] font-semibold text-slate-200 whitespace-nowrap">
                            {net.netId}
                          </td>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${getSignalBadgeClass(net.state)}`}>
                              {net.state}
                            </span>
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono text-[11px] tabular-nums text-cyan-300 whitespace-nowrap">
                            {readAnalogNetVoltage(net.drivers, lab.lastResponse?.nodeTelemetry ?? null)}
                          </td>
                          <td className="py-1.5 px-2.5 text-center font-bold text-slate-400 tabular-nums">
                            {net.driverCount}
                          </td>
                          <td className="py-1.5 px-2.5 font-mono text-[10.5px]">
                            {net.drivers.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {net.drivers.map((d, idx) => (
                                  <span key={idx} className="inline-flex items-center gap-1 bg-[#121a28] px-1.5 py-0.5 rounded border border-[#1e293b]">
                                    <span className="text-cyan-300 font-semibold">{getHumanCompName(d.componentId)}</span>
                                    <span className="text-slate-500">.{d.pinName}</span>
                                    <span className="text-slate-400">({d.state})</span>
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-slate-600 italic">No drivers (High-Z)</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* 2. COMPONENT INSPECTOR */}
        {activeSubTab === 'components' && (
          <div className="space-y-1.5">
            {filteredComponents.length === 0 ? (
              <div className="text-center py-6 text-slate-600 italic text-[11px]">
                {filterText ? 'No matches' : 'No parts'}
              </div>
            ) : (
              <div className={dock === 'right' ? 'grid grid-cols-1 gap-2.5' : 'grid grid-cols-1 md:grid-cols-2 gap-3'}>
                {filteredComponents.map(comp => (
                  <div 
                    key={comp.id} 
                    className="bg-[#0c1017] border border-[#1e293b] hover:border-slate-700 rounded-lg p-3 space-y-2.5 transition-colors"
                  >
                    {/* Header */}
                    <div className="flex items-center justify-between border-b border-[#182235] pb-1.5">
                      <div>
                        <span className="text-xs font-bold text-slate-200 mr-2">{getHumanCompName(comp.id)}</span>
                        <span className="text-[10px] bg-slate-800 text-slate-400 px-1.5 py-0.5 rounded font-semibold uppercase">
                          {comp.type}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-500 truncate max-w-[120px]">{comp.name}</span>
                    </div>

                    {/* Inputs and Outputs */}
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div>
                        <div className="text-[10px] text-slate-500 uppercase font-semibold mb-1">Inputs</div>
                        {Object.keys(comp.inputs).length > 0 ? (
                          <div className="space-y-1">
                            {Object.entries(comp.inputs).map(([pin, state]) => (
                              <div key={pin} className="flex items-center justify-between font-mono">
                                <span className="text-slate-400 font-medium">{pin}:</span>
                                <span className={`px-1 rounded text-[9px] font-bold ${getSignalBadgeClass(state)}`}>
                                  {state}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="text-slate-600 italic text-[10px]">None</div>
                        )}
                      </div>

                      <div>
                        <div className="text-[10px] text-slate-500 uppercase font-semibold mb-1">Outputs</div>
                        {Object.keys(comp.outputs).length > 0 ? (
                          <div className="space-y-1">
                            {Object.entries(comp.outputs).map(([pin, state]) => (
                              <div key={pin} className="flex items-center justify-between font-mono">
                                <span className="text-slate-400 font-medium">{pin}:</span>
                                <span className={`px-1 rounded text-[9px] font-bold ${getSignalBadgeClass(state)}`}>
                                  {state}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="text-slate-600 italic text-[10px]">None</div>
                        )}
                      </div>
                    </div>

                    {/* Pending outputs if any */}
                    {Object.keys(comp.pendingOutputs).length > 0 && (
                      <div className="bg-[#121822] p-1.5 rounded border border-[#1d273a]/40">
                        <div className="text-[9px] text-slate-500 uppercase font-bold mb-1">Pending</div>
                        <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px]">
                          {Object.entries(comp.pendingOutputs).map(([pin, state]) => (
                            <div key={pin} className="flex items-center space-x-1">
                              <span className="text-slate-400 font-semibold">{pin}:</span>
                              <span className={`px-1 rounded text-[8px] font-bold ${getSignalBadgeClass(state)}`}>
                                {state}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Properties & Internal State */}
                    <div className="text-[10px] bg-[#121822]/40 p-2 rounded border border-[#1b2536]/30">
                      <div className="text-[9px] text-slate-500 uppercase font-bold mb-1">State</div>
                      <div className="grid grid-cols-2 gap-1 font-mono text-slate-400">
                        {Object.entries(comp.internalState).map(([key, val]) => (
                          <div key={key} className="flex items-center justify-between">
                            <span className="text-slate-500">{key}:</span>
                            <span className="text-cyan-400 font-semibold">{String(val)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 3. EVENT TRACE */}
        {activeSubTab === 'trace' && (
          <div className="space-y-1 bg-[#0a0d14] rounded border border-[#1e293b] p-2.5 font-mono text-[11px] h-[250px] overflow-auto">
            {traceEntries.length === 0 ? (
              <div className="text-center py-10 text-slate-600 italic">
                Empty
              </div>
            ) : (
              <div className="space-y-1">
                {traceEntries.map(entry => {
                  let badgeColor = 'text-slate-400 bg-slate-800/50 border-slate-700/30';
                  if (entry.type === 'STARTED' || entry.type === 'RESUMED') badgeColor = 'text-emerald-400 bg-emerald-950/20 border-emerald-900/30';
                  if (entry.type === 'STOPPED') badgeColor = 'text-rose-400 bg-rose-950/20 border-rose-900/30';
                  if (entry.type === 'PAUSED') badgeColor = 'text-amber-400 bg-amber-950/20 border-amber-900/30';
                  if (entry.type === 'NET_CHANGED') badgeColor = 'text-cyan-400 bg-cyan-950/10 border-cyan-900/20';
                  if (entry.type === 'TICK') badgeColor = 'text-indigo-400 bg-indigo-950/20 border-indigo-900/30';
                  if (entry.type === 'EVALUATED') badgeColor = 'text-purple-400 bg-purple-950/10 border-purple-900/10';
                  if (entry.type === 'COMMITTED') badgeColor = 'text-teal-400 bg-teal-950/10 border-teal-900/10';

                  return (
                    <div key={entry.id} className="flex items-start space-x-2 border-b border-[#111724]/60 py-1 hover:bg-[#111724]/40 px-1">
                      <span className="text-slate-600 text-[10px]">
                        {new Date(entry.timestamp).toLocaleTimeString([], { hour12: false })}
                      </span>
                      <span className={`px-1.5 py-0.2 text-[8px] font-extrabold uppercase rounded border ${badgeColor}`}>
                        {entry.type}
                      </span>
                      <span className="text-slate-300">{entry.message}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 4. STATISTICS */}
        {activeSubTab === 'stats' && (
          <div className={`grid grid-cols-2 gap-2.5 tabular-nums ${dock === 'right' ? '' : 'sm:grid-cols-3 lg:grid-cols-4 gap-3'}`}>
            <div className="bg-[#0d111a] border border-[#1e293b] p-3 rounded-lg flex flex-col space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Parts</span>
              <span className="text-xl font-bold font-mono text-slate-200">{snapshot.statistics.totalComponents}</span>
            </div>
            <div className="bg-[#0d111a] border border-[#1e293b] p-3 rounded-lg flex flex-col space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Active</span>
              <span className="text-xl font-bold font-mono text-slate-200">{snapshot.statistics.activeComponents}</span>
            </div>
            <div className="bg-[#0d111a] border border-[#1e293b] p-3 rounded-lg flex flex-col space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Nets</span>
              <span className="text-xl font-bold font-mono text-slate-200">{snapshot.statistics.totalNets}</span>
            </div>
            <div className="bg-[#0d111a] border border-[#1e293b] p-3 rounded-lg flex flex-col space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Driven</span>
              <span className="text-xl font-bold font-mono text-cyan-400">{snapshot.statistics.drivenNets}</span>
            </div>
            <div className="bg-[#0d111a] border border-[#1e293b] p-3 rounded-lg flex flex-col space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Conflicts</span>
              <span className={`text-xl font-bold font-mono ${snapshot.statistics.conflictedNets > 0 ? 'text-red-400' : 'text-slate-400'}`}>
                {snapshot.statistics.conflictedNets}
              </span>
            </div>
            <div className="bg-[#0d111a] border border-[#1e293b] p-3 rounded-lg flex flex-col space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Ticks</span>
              <span className="text-xl font-bold font-mono text-slate-200">{snapshot.statistics.tickCount}</span>
            </div>
            <div className="bg-[#0d111a] border border-[#1e293b] p-3 rounded-lg flex flex-col space-y-1 col-span-2">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Sim Time</span>
              <span className="text-base font-bold font-mono text-cyan-400">{formatTime(snapshot.statistics.simulationTime)}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
