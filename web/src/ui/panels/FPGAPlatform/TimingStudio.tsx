import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { TimingParser, TimingSummary } from '../../../core/tal/timingParser';
import {
  AlertTriangle,
  CheckCircle,
  Activity,
  Download,
  Search,
  SlidersHorizontal,
  ChevronRight,
  ArrowLeft,
  Clock,
  GitBranch,
  Shuffle
} from 'lucide-react';

export const TimingStudio: React.FC = () => {
  const { project, selectedSignal, setSelectedSignal } = useFPGAContext();

  const [report, setReport] = useState<TimingSummary>({
    wns: 0.15,
    tns: 0,
    fmaxMHz: 100,
    violations: 0,
    clocks: [],
    paths: []
  });

  const [selectedPathId, setSelectedPathId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterViolationsOnly, setFilterViolationsOnly] = useState(false);
  const [activeTab, setActiveTab] = useState<'paths' | 'clocks' | 'cdc'>('paths');
  const [mobilePane, setMobilePane] = useState<'list' | 'detail'>('list');

  const [scrollTop, setScrollTop] = useState(0);
  const [listHeight, setListHeight] = useState(400);
  const listContainerRef = useRef<HTMLDivElement>(null);
  const ROW_HEIGHT = 42;

  useEffect(() => {
    const el = listContainerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry && entry.contentRect.height > 0) {
        const nextH = Math.ceil(entry.contentRect.height);
        setListHeight((prev) => (prev === nextH ? prev : nextH));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [activeTab, mobilePane]);

  useEffect(() => {
    const timingFile = project ? Object.values(project.files).find(f => f.name.includes('timing') || f.name.endsWith('.rpt')) : null;
    const parsed = TimingParser.parse(timingFile ? timingFile.content : '');
    setReport(parsed);
    if (parsed.paths.length > 0) {
      setSelectedPathId(parsed.paths[0].id);
    }
  }, [project]);

  useEffect(() => {
    if (selectedSignal) {
      const matched = report.paths.find(p => p.source.includes(selectedSignal) || p.destination.includes(selectedSignal));
      if (matched) setSelectedPathId(matched.id);
    }
  }, [selectedSignal, report.paths]);

  const filteredPaths = useMemo(() => {
    let result = report.paths;
    if (filterViolationsOnly) result = result.filter(p => p.slack < 0);
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(p =>
        p.source.toLowerCase().includes(q) ||
        p.destination.toLowerCase().includes(q) ||
        p.clockDomain.toLowerCase().includes(q)
      );
    }
    return result;
  }, [report.paths, searchQuery, filterViolationsOnly]);

  const selectedPath = useMemo(
    () => report.paths.find(p => p.id === selectedPathId) || null,
    [report.paths, selectedPathId]
  );

  const visibleStartIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT));
  const visibleEndIndex = Math.min(
    filteredPaths.length - 1,
    Math.floor((scrollTop + listHeight) / ROW_HEIGHT) + 1
  );

  const virtualPaddingTop = visibleStartIndex * ROW_HEIGHT;
  const virtualPaddingBottom = Math.max(0, (filteredPaths.length - 1 - visibleEndIndex) * ROW_HEIGHT);

  const exportCSV = () => {
    let csv = 'Path ID,Slack (ns),Delay (ns),Levels,Fanout,Source,Destination,Clock\n';
    filteredPaths.forEach(p => {
      csv += `${p.id},${p.slack},${p.delay},${p.levels},${p.fanout},"${p.source}","${p.destination}",${p.clockDomain}\n`;
    });
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `timing_report_${project?.name || 'project'}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 flex flex-col bg-[#060811] text-slate-300 h-full overflow-hidden select-none border border-slate-800 rounded-lg">
      {/* Compact KPI Strip */}
      <div className="p-2.5 sm:p-3 grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 bg-[#030509]/80 border-b border-slate-800/80 shrink-0 tabular-nums">
        <div className="bg-[#0b0f19]/60 border border-slate-800/80 px-3 py-2 rounded-md flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">WNS</div>
            <div className={`text-lg sm:text-xl font-bold font-mono truncate ${report.wns < 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
              {report.wns.toFixed(3)} ns
            </div>
          </div>
          {report.wns < 0 ? <AlertTriangle size={20} className="text-rose-500/70 shrink-0" /> : <CheckCircle size={20} className="text-emerald-400/70 shrink-0" />}
        </div>

        <div className="bg-[#0b0f19]/60 border border-slate-800/80 px-3 py-2 rounded-md">
          <div className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">TNS</div>
          <div className={`text-lg sm:text-xl font-bold font-mono truncate ${report.tns < 0 ? 'text-rose-400' : 'text-slate-300'}`}>
            {report.tns.toFixed(3)} ns
          </div>
        </div>

        <div className="bg-[#0b0f19]/60 border border-slate-800/80 px-3 py-2 rounded-md flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Fmax</div>
            <div className="text-lg sm:text-xl font-bold font-mono text-sky-400 truncate">
              {report.fmaxMHz.toFixed(1)} MHz
            </div>
          </div>
          <Activity size={20} className="text-sky-400/60 shrink-0" />
        </div>

        <div className="bg-[#0b0f19]/60 border border-slate-800/80 px-3 py-2 rounded-md">
          <div className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Violations</div>
          <div className={`text-lg sm:text-xl font-bold font-mono truncate ${report.violations > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
            {report.violations}
          </div>
        </div>
      </div>

      {/* Responsive Split Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden min-h-0">
        {/* Left Explorer (full width on mobile when mobilePane === 'list') */}
        <div
          className={`${
            mobilePane === 'detail' ? 'hidden lg:flex' : 'flex'
          } w-full lg:w-80 xl:w-96 lg:border-r border-slate-800/80 bg-[#030509]/40 flex-col flex-1 lg:flex-none min-h-0 shrink-0`}
        >
          {/* Icon Tabs */}
          <div className="h-10 sm:h-9 border-b border-slate-800 bg-[#030509] flex items-center px-2 gap-1 shrink-0 overflow-x-auto scrollbar-none">
            {([
              { id: 'paths', label: 'Paths', icon: GitBranch },
              { id: 'clocks', label: 'Clocks', icon: Clock },
              { id: 'cdc', label: 'CDC', icon: Shuffle }
            ] as const).map(tab => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded cursor-pointer border-none whitespace-nowrap transition-colors ${
                    activeTab === tab.id ? 'bg-slate-800 text-sky-400' : 'text-slate-500 hover:text-slate-300 bg-transparent'
                  }`}
                >
                  <Icon size={13} />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {activeTab === 'paths' && (
            <div className="p-2 border-b border-slate-800 bg-[#030509] flex items-center gap-1.5 shrink-0">
              <div className="flex-1 flex items-center bg-slate-950 border border-slate-800 rounded px-2.5 h-8 sm:h-7 text-xs">
                <Search size={12} className="text-slate-500 mr-1.5 shrink-0" />
                <input
                  type="text"
                  placeholder="Paths..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="bg-transparent border-none outline-none text-slate-200 w-full"
                />
              </div>

              <button
                onClick={() => setFilterViolationsOnly(!filterViolationsOnly)}
                className={`w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center border rounded cursor-pointer transition-colors ${
                  filterViolationsOnly
                    ? 'bg-rose-950/30 border-rose-500/40 text-rose-400'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                }`}
                title="Violations only"
                aria-label="Filter violations only"
              >
                <SlidersHorizontal size={13} />
              </button>

              <button
                onClick={exportCSV}
                className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center bg-slate-950 border border-slate-800 hover:bg-slate-900 rounded text-slate-400 hover:text-white cursor-pointer"
                title="Export CSV"
                aria-label="Export CSV"
              >
                <Download size={13} />
              </button>
            </div>
          )}

          <div className="flex-1 overflow-hidden min-h-0 relative">
            {activeTab === 'paths' && (
              <div ref={listContainerRef} onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)} className="h-full overflow-y-auto relative">
                <div style={{ paddingTop: virtualPaddingTop, paddingBottom: virtualPaddingBottom }}>
                  {filteredPaths.slice(visibleStartIndex, visibleEndIndex + 1).map(path => {
                    const isSelected = selectedPathId === path.id;
                    const isViolated = path.slack < 0;
                    return (
                      <button
                        key={path.id}
                        type="button"
                        onClick={() => {
                          setSelectedPathId(path.id);
                          setMobilePane('detail');
                        }}
                        className={`w-full h-[42px] border-b border-slate-900/50 border-x-0 border-t-0 px-3 flex items-center justify-between gap-2 cursor-pointer transition-colors text-left ${
                          isSelected ? 'bg-sky-500/15 text-sky-300' : 'bg-transparent hover:bg-slate-800/30 text-slate-300'
                        }`}
                      >
                        <div className="flex flex-col truncate min-w-0">
                          <span className="text-[11px] font-mono truncate font-medium">{path.source}</span>
                          <span className="text-[9px] text-slate-500 truncate">{path.destination.split('/').pop()}</span>
                        </div>
                        <span className={`text-[11px] font-mono font-bold tabular-nums shrink-0 ${isViolated ? 'text-rose-400' : 'text-emerald-400'}`}>
                          {path.slack.toFixed(3)} ns
                        </span>
                      </button>
                    );
                  })}
                  {filteredPaths.length === 0 && (
                    <div className="text-xs text-slate-500 p-6 text-center">No paths</div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'clocks' && (
              <div className="p-3 flex flex-col gap-2 font-mono text-[11px] overflow-y-auto h-full tabular-nums">
                {report.clocks.map(clk => (
                  <div key={clk.name} className="bg-[#0b0f19]/50 border border-slate-800 rounded-md p-3 flex flex-col gap-1.5">
                    <div className="flex justify-between items-center border-b border-slate-800 pb-1.5">
                      <span className="text-sky-400 font-bold">{clk.name}</span>
                      <span className={clk.violationsCount > 0 ? 'text-rose-400 font-bold' : 'text-emerald-400'}>
                        {clk.violationsCount} err
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-400">
                      <span>Freq</span>
                      <span className="text-slate-200">{clk.frequencyMHz.toFixed(1)} MHz</span>
                    </div>
                    <div className="flex justify-between text-slate-400">
                      <span>Period</span>
                      <span className="text-slate-200">{(1000 / clk.frequencyMHz).toFixed(3)} ns</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {activeTab === 'cdc' && (
              <div className="p-3 flex flex-col gap-2 font-mono text-[11px] overflow-y-auto h-full">
                <div className="bg-rose-500/10 border border-rose-500/25 p-3 rounded-md text-rose-300 flex items-start gap-2">
                  <AlertTriangle size={15} className="shrink-0 mt-0.5 text-rose-400" />
                  <div>
                    <div className="font-bold">sys_clk_pin → spi_clk</div>
                    <div className="text-rose-300/80 text-[10px] mt-0.5">100MHz / 20MHz · Sync missing</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Path Detail */}
        <div
          className={`${
            mobilePane === 'list' ? 'hidden lg:flex' : 'flex'
          } flex-1 flex-col overflow-hidden bg-[#04060c] min-w-0 min-h-0`}
        >
          <div className="h-10 sm:h-9 bg-[#030509] border-b border-slate-800/80 px-3 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <button
                onClick={() => setMobilePane('list')}
                className="lg:hidden w-8 h-8 flex items-center justify-center rounded hover:bg-slate-800 text-slate-300 bg-transparent border-none cursor-pointer"
                aria-label="Back to paths"
              >
                <ArrowLeft size={15} />
              </button>
              <span className="font-mono text-xs font-bold text-slate-200 truncate">Path Detail</span>
            </div>
            {selectedPath && (
              <span className={`text-[11px] font-mono font-bold tabular-nums shrink-0 ${selectedPath.slack < 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                {selectedPath.slack < 0 ? 'FAIL' : 'MET'}
              </span>
            )}
          </div>

          {selectedPath ? (
            <div className="flex-1 p-3 sm:p-4 flex flex-col gap-3 sm:gap-4 overflow-y-auto min-h-0">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-[#0b0f19]/50 border border-slate-800/80 rounded-md p-3 font-mono text-[11px] tabular-nums">
                <div className="min-w-0">
                  <span className="text-slate-500 text-[9px] uppercase">Src</span>
                  <div className="text-slate-200 truncate mt-0.5">{selectedPath.source}</div>
                </div>
                <div className="min-w-0">
                  <span className="text-slate-500 text-[9px] uppercase">Dst</span>
                  <div className="text-slate-200 truncate mt-0.5">{selectedPath.destination}</div>
                </div>
                <div>
                  <span className="text-slate-500 text-[9px] uppercase">Delay</span>
                  <div className="text-slate-200 mt-0.5">{selectedPath.delay.toFixed(3)} ns</div>
                </div>
                <div>
                  <span className="text-slate-500 text-[9px] uppercase">Levels</span>
                  <div className="text-slate-200 mt-0.5">{selectedPath.levels}</div>
                </div>
              </div>

              {/* Delay Flow Schematic */}
              <div className="bg-[#0b0f19]/40 border border-slate-800/70 rounded-md p-3 overflow-x-auto scrollbar-thin">
                <div className="flex items-center gap-1.5 py-2 min-w-max">
                  {selectedPath.nodes.map((node, idx) => {
                    const isLast = idx === selectedPath.nodes.length - 1;
                    return (
                      <React.Fragment key={idx}>
                        <button
                          type="button"
                          onClick={() => setSelectedSignal(node.name)}
                          className={`flex flex-col items-center bg-[#0d1117] border rounded p-2 min-w-[84px] cursor-pointer hover:border-sky-500 transition-colors ${
                            node.type === 'reg' ? 'border-amber-500/60' : node.type === 'lut' ? 'border-slate-700' : 'border-sky-500/50'
                          }`}
                        >
                          <span className={`text-[9px] uppercase font-bold ${
                            node.type === 'reg' ? 'text-amber-400' : node.type === 'lut' ? 'text-slate-400' : 'text-sky-400'
                          }`}>
                            {node.type}
                          </span>
                          <span className="text-[10px] font-mono text-slate-200 truncate max-w-[78px] mt-0.5" title={node.name}>
                            {node.name.split('/').pop()}
                          </span>
                          <span className="text-[10px] font-mono font-bold text-slate-300 mt-1 tabular-nums">
                            +{node.delayNs.toFixed(3)}
                          </span>
                        </button>
                        {!isLast && (
                          <div className="flex flex-col items-center shrink-0">
                            <span className="text-[8px] font-mono text-slate-500 tabular-nums">{node.cumulativeNs.toFixed(2)}</span>
                            <div className="flex items-center">
                              <div className="h-[2px] w-6 bg-slate-700" />
                              <ChevronRight size={11} className="text-slate-500 -ml-1" />
                            </div>
                          </div>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>

              {/* Delay Table */}
              <div className="flex-1 min-h-[180px] bg-[#0b0f19]/20 border border-slate-800/70 rounded-md p-3 overflow-auto scrollbar-thin">
                <table className="w-full min-w-[420px] border-collapse text-left font-mono text-[11px] tabular-nums">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-500 uppercase text-[9px]">
                      <th className="pb-2 pr-3">Node</th>
                      <th className="pb-2 pr-3">Type</th>
                      <th className="pb-2 pr-3 text-right">Incr</th>
                      <th className="pb-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/40 text-slate-300">
                    {selectedPath.nodes.map((node, idx) => (
                      <tr key={idx} className="hover:bg-slate-800/20">
                        <td className="py-2 pr-3 truncate max-w-[200px]" title={node.name}>{node.name}</td>
                        <td className="py-2 pr-3 uppercase text-slate-400">{node.type}</td>
                        <td className="py-2 pr-3 text-right">+{node.delayNs.toFixed(3)}</td>
                        <td className="py-2 text-right text-sky-400 font-bold">{node.cumulativeNs.toFixed(3)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-500 p-6">
              Select a path
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
export default TimingStudio;
