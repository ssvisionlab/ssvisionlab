import React, { useEffect, useState } from 'react';
import { 
  Play, 
  Pause, 
  RotateCcw, 
  ChevronRight, 
  Trash2, 
  Cpu, 
  Network, 
  ListCollapse, 
  BarChart4
} from 'lucide-react';
import { SimulationDebugger, SimulationSnapshot } from '../../electronics/simulation/debugger/SimulationDebugger';
import { SimulationKernel } from '../../electronics/simulation/SimulationKernel';
import { SignalState } from '../../electronics/simulation/SignalState';

export const SimulationDebuggerUI: React.FC = () => {
  const [snapshot, setSnapshot] = useState<SimulationSnapshot>(() => 
    SimulationDebugger.getInstance().getSnapshot()
  );
  const [activeSubTab, setActiveSubTab] = useState<'nets' | 'components' | 'trace' | 'stats'>('nets');
  const [filterText, setFilterText] = useState('');

  useEffect(() => {
    // Subscribe to debugger changes
    const unsubscribe = SimulationDebugger.getInstance().addChangeListener(() => {
      setSnapshot(SimulationDebugger.getInstance().getSnapshot());
    });

    // Also run a local poller to ensure UI updates during continuous running
    const interval = setInterval(() => {
      setSnapshot(SimulationDebugger.getInstance().getSnapshot());
    }, 100);

    return () => {
      unsubscribe();
      clearInterval(interval);
    };
  }, []);

  const kernel = SimulationKernel.getInstance();

  const handleStart = () => {
    kernel.start();
    setSnapshot(SimulationDebugger.getInstance().getSnapshot());
  };

  const handlePause = () => {
    kernel.pause();
    setSnapshot(SimulationDebugger.getInstance().getSnapshot());
  };

  const handleResume = () => {
    kernel.resume();
    setSnapshot(SimulationDebugger.getInstance().getSnapshot());
  };

  const handleStep = () => {
    kernel.step();
    setSnapshot(SimulationDebugger.getInstance().getSnapshot());
  };

  const handleReset = () => {
    kernel.reset();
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
        return 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20';
      case SignalState.LOW:
        return 'bg-blue-500/10 text-blue-400 border border-blue-500/20';
      case SignalState.HIGH_IMPEDANCE:
        return 'bg-amber-500/10 text-amber-400 border border-amber-500/20';
      case SignalState.CONFLICT:
        return 'bg-red-500/20 text-red-400 border border-red-500/30 animate-pulse';
      case SignalState.UNKNOWN:
      default:
        return 'bg-slate-500/10 text-slate-400 border border-slate-500/20';
    }
  };

  const traceEntries = SimulationDebugger.getInstance().getTrace();

  // Filters
  const filteredNets = snapshot.nets.filter(net => 
    net.netId.toLowerCase().includes(filterText.toLowerCase())
  );

  const filteredComponents = snapshot.components.filter(comp => 
    comp.id.toLowerCase().includes(filterText.toLowerCase()) ||
    comp.name.toLowerCase().includes(filterText.toLowerCase()) ||
    comp.type.toLowerCase().includes(filterText.toLowerCase())
  );

  return (
    <div className="flex flex-col h-full bg-[#0a0d14] text-[#94a3b8]" id="simulation-debugger-root">
      {/* Control & Status Bar */}
      <div className="flex flex-wrap items-center justify-between border-b border-[#1e293b] pb-2.5 mb-3 gap-y-2">
        {/* Status Indicators */}
        <div className="flex items-center space-x-4">
          <div className="flex items-center space-x-2">
            <span className={`h-2 w-2 rounded-full ${
              snapshot.status === 'RUNNING' ? 'bg-emerald-500 animate-ping' :
              snapshot.status === 'PAUSED' ? 'bg-amber-500' : 'bg-rose-500'
            }`} />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
              {snapshot.status}
            </span>
          </div>

          <div className="h-4 w-px bg-slate-800" />

          <div className="text-[11px] text-slate-400 flex items-center space-x-4">
            <div>
              <span className="text-slate-500 font-semibold mr-1">Tick:</span>
              <span className="text-cyan-400 font-mono font-bold">{snapshot.currentTick}</span>
            </div>
            <div>
              <span className="text-slate-500 font-semibold mr-1">Time:</span>
              <span className="text-cyan-400 font-mono font-bold">{formatTime(snapshot.simulationTimeNs)}</span>
            </div>
            {snapshot.status === 'RUNNING' && (
              <div>
                <span className="text-slate-500 font-semibold mr-1">Freq:</span>
                <span className="text-emerald-400 font-mono font-bold">~60.0 Hz</span>
              </div>
            )}
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center space-x-1.5 bg-[#0f131c] p-1 rounded-md border border-[#1e293b]">
          {snapshot.status === 'RUNNING' ? (
            <button 
              onClick={handlePause}
              className="p-1 px-2.5 rounded text-xs font-medium hover:bg-slate-800 text-amber-400 flex items-center space-x-1"
              title="Pause Simulation"
            >
              <Pause className="w-3.5 h-3.5" />
              <span>Pause</span>
            </button>
          ) : snapshot.status === 'PAUSED' ? (
            <button 
              onClick={handleResume}
              className="p-1 px-2.5 rounded text-xs font-medium hover:bg-slate-800 text-emerald-400 flex items-center space-x-1"
              title="Resume Simulation"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Resume</span>
            </button>
          ) : (
            <button 
              onClick={handleStart}
              className="p-1 px-2.5 rounded text-xs font-medium hover:bg-slate-800 text-emerald-400 flex items-center space-x-1"
              title="Start Simulation"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Run</span>
            </button>
          )}

          <button 
            onClick={handleStep}
            disabled={snapshot.status === 'RUNNING'}
            className="p-1 px-2.5 rounded text-xs font-medium hover:bg-slate-800 text-cyan-400 disabled:opacity-30 disabled:pointer-events-none flex items-center space-x-1"
            title="Step One Tick"
          >
            <ChevronRight className="w-3.5 h-3.5" />
            <span>Step</span>
          </button>

          <button 
            onClick={handleReset}
            className="p-1 px-2.5 rounded text-xs font-medium hover:bg-slate-800 text-slate-300 flex items-center space-x-1"
            title="Reset Simulation"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Sub Tabs and Search Bar */}
      <div className="flex items-center justify-between border-b border-[#1e293b] mb-3">
        <div className="flex space-x-1">
          <button
            onClick={() => { setActiveSubTab('nets'); setFilterText(''); }}
            className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-all flex items-center space-x-1.5 ${
              activeSubTab === 'nets'
                ? 'border-cyan-500 text-cyan-400 bg-cyan-950/5'
                : 'border-transparent text-slate-500 hover:text-slate-300'
            }`}
          >
            <Network className="w-3.5 h-3.5" />
            <span>Nets ({snapshot.nets.length})</span>
          </button>
          <button
            onClick={() => { setActiveSubTab('components'); setFilterText(''); }}
            className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-all flex items-center space-x-1.5 ${
              activeSubTab === 'components'
                ? 'border-cyan-500 text-cyan-400 bg-cyan-950/5'
                : 'border-transparent text-slate-500 hover:text-slate-300'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>Components ({snapshot.components.length})</span>
          </button>
          <button
            onClick={() => { setActiveSubTab('trace'); setFilterText(''); }}
            className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-all flex items-center space-x-1.5 ${
              activeSubTab === 'trace'
                ? 'border-cyan-500 text-cyan-400 bg-cyan-950/5'
                : 'border-transparent text-slate-500 hover:text-slate-300'
            }`}
          >
            <ListCollapse className="w-3.5 h-3.5" />
            <span>Trace ({traceEntries.length})</span>
          </button>
          <button
            onClick={() => { setActiveSubTab('stats'); setFilterText(''); }}
            className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-all flex items-center space-x-1.5 ${
              activeSubTab === 'stats'
                ? 'border-cyan-500 text-cyan-400 bg-cyan-950/5'
                : 'border-transparent text-slate-500 hover:text-slate-300'
            }`}
          >
            <BarChart4 className="w-3.5 h-3.5" />
            <span>Stats</span>
          </button>
        </div>

        {activeSubTab !== 'stats' && activeSubTab !== 'trace' && (
          <input
            type="text"
            placeholder="Filter..."
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            className="bg-[#0f131c] border border-[#1e293b] rounded px-2.5 py-0.5 text-[11px] text-slate-300 focus:outline-none focus:border-cyan-500 w-44"
          />
        )}

        {activeSubTab === 'trace' && (
          <button
            onClick={handleClearTrace}
            className="px-2 py-0.5 rounded text-[10px] text-slate-400 hover:text-slate-200 hover:bg-[#1a2333] border border-[#1e293b] flex items-center space-x-1 transition-colors"
          >
            <Trash2 className="w-3 h-3" />
            <span>Clear Trace</span>
          </button>
        )}
      </div>

      {/* Sub Tab Panel Views */}
      <div className="flex-1 overflow-auto pr-1">
        {/* 1. NET INSPECTOR */}
        {activeSubTab === 'nets' && (
          <div className="space-y-1.5">
            {filteredNets.length === 0 ? (
              <div className="text-center py-6 text-slate-600 italic text-[11px]">
                {filterText ? 'No matching nets found.' : 'No active nets tracked by the simulation engine.'}
              </div>
            ) : (
              <div className="border border-[#1e293b] rounded-lg overflow-hidden bg-[#0d111a]">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#131924] text-slate-400 border-b border-[#1e293b]">
                      <th className="p-2.5 font-bold uppercase tracking-wider text-[10px] w-1/4">Net ID</th>
                      <th className="p-2.5 font-bold uppercase tracking-wider text-[10px] w-1/5">Signal State</th>
                      <th className="p-2.5 font-bold uppercase tracking-wider text-[10px] w-1/6 text-center">Drivers</th>
                      <th className="p-2.5 font-bold uppercase tracking-wider text-[10px] w-2/5">Driver Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#182235]">
                    {filteredNets.map(net => {
                      const isConflict = net.isConflicted;
                      return (
                        <tr 
                          key={net.netId} 
                          className={`transition-colors hover:bg-slate-900/40 ${
                            isConflict ? 'bg-red-950/15 border-l-2 border-l-red-500' : ''
                          }`}
                        >
                          <td className="p-2.5 font-mono text-[11px] font-semibold text-slate-300">
                            {net.netId}
                          </td>
                          <td className="p-2.5">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${getSignalBadgeClass(net.state)}`}>
                              {net.state}
                            </span>
                          </td>
                          <td className="p-2.5 text-center font-bold text-slate-400">
                            {net.driverCount}
                          </td>
                          <td className="p-2.5 font-mono text-[10px]">
                            {net.drivers.length > 0 ? (
                              <div className="space-y-0.5 max-h-16 overflow-auto">
                                {net.drivers.map((d, idx) => (
                                  <div key={idx} className="text-slate-400 flex items-center space-x-1.5">
                                    <span className="text-cyan-400 font-semibold">{d.componentId}</span>
                                    <span className="text-slate-600">({d.pinName})</span>
                                    <span className="text-slate-500">→</span>
                                    <span className="text-slate-300 font-bold">{d.state}</span>
                                  </div>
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
                {filterText ? 'No matching components found.' : 'No active simulation components registered.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredComponents.map(comp => (
                  <div 
                    key={comp.id} 
                    className="bg-[#0c1017] border border-[#1e293b] hover:border-slate-700 rounded-lg p-3 space-y-2.5 transition-colors"
                  >
                    {/* Header */}
                    <div className="flex items-center justify-between border-b border-[#182235] pb-1.5">
                      <div>
                        <span className="text-xs font-bold text-slate-200 mr-2">{comp.name}</span>
                        <span className="text-[10px] bg-slate-800 text-slate-400 px-1.5 py-0.2 rounded font-semibold uppercase">
                          {comp.type}
                        </span>
                      </div>
                      <span className="text-[9px] text-slate-500">ID: {comp.id}</span>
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
                                <span className={`px-1 rounded text-[9px] font-bold ${getSignalBadgeClass(state as SignalState)}`}>
                                  {state as React.ReactNode}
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
                                <span className={`px-1 rounded text-[9px] font-bold ${getSignalBadgeClass(state as SignalState)}`}>
                                  {state as React.ReactNode}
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
                        <div className="text-[9px] text-slate-500 uppercase font-bold mb-1">Pending Outputs (Evaluate State)</div>
                        <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px]">
                          {Object.entries(comp.pendingOutputs).map(([pin, state]) => (
                            <div key={pin} className="flex items-center space-x-1">
                              <span className="text-slate-400 font-semibold">{pin}:</span>
                              <span className={`px-1 rounded text-[8px] font-bold ${getSignalBadgeClass(state as SignalState)}`}>
                                {state as React.ReactNode}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Properties & Internal State */}
                    <div className="text-[10px] bg-[#121822]/40 p-2 rounded border border-[#1b2536]/30">
                      <div className="text-[9px] text-slate-500 uppercase font-bold mb-1">Properties & Attributes</div>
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
                Trace log is currently empty. Run or step the simulation to capture activities.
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
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            <div className="bg-[#0d111a] border border-[#1e293b] p-3 rounded-lg flex flex-col space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Total Components</span>
              <span className="text-xl font-bold font-mono text-slate-200">{snapshot.statistics.totalComponents}</span>
            </div>
            <div className="bg-[#0d111a] border border-[#1e293b] p-3 rounded-lg flex flex-col space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Active Sim Components</span>
              <span className="text-xl font-bold font-mono text-slate-200">{snapshot.statistics.activeComponents}</span>
            </div>
            <div className="bg-[#0d111a] border border-[#1e293b] p-3 rounded-lg flex flex-col space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Total Tracked Nets</span>
              <span className="text-xl font-bold font-mono text-slate-200">{snapshot.statistics.totalNets}</span>
            </div>
            <div className="bg-[#0d111a] border border-[#1e293b] p-3 rounded-lg flex flex-col space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Actively Driven Nets</span>
              <span className="text-xl font-bold font-mono text-cyan-400">{snapshot.statistics.drivenNets}</span>
            </div>
            <div className="bg-[#0d111a] border border-[#1e293b] p-3 rounded-lg flex flex-col space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Conflicted Nets</span>
              <span className={`text-xl font-bold font-mono ${snapshot.statistics.conflictedNets > 0 ? 'text-red-400 animate-pulse' : 'text-slate-400'}`}>
                {snapshot.statistics.conflictedNets}
              </span>
            </div>
            <div className="bg-[#0d111a] border border-[#1e293b] p-3 rounded-lg flex flex-col space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Total Simulation Steps</span>
              <span className="text-xl font-bold font-mono text-slate-200">{snapshot.statistics.tickCount}</span>
            </div>
            <div className="bg-[#0d111a] border border-[#1e293b] p-3 rounded-lg flex flex-col space-y-1 col-span-2">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Cumulative Simulation Time</span>
              <span className="text-base font-bold font-mono text-cyan-400">{formatTime(snapshot.statistics.simulationTime)}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
