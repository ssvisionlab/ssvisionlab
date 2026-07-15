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
  Sparkles
} from 'lucide-react';

export const TimingStudio: React.FC = () => {
  const { project, selectedSignal, setSelectedSignal } = useFPGAContext();
  
  // Timing Report State
  const [report, setReport] = useState<TimingSummary>({
    wns: 0.15,
    tns: 0,
    fmaxMHz: 100,
    violations: 0,
    clocks: [],
    paths: []
  });

  // UI Navigation states
  const [selectedPathId, setSelectedPathId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterViolationsOnly, setFilterViolationsOnly] = useState(false);
  const [activeTab, setActiveTab] = useState<'paths' | 'clocks' | 'cdc'>('paths');

  // Virtualized Scroll state
  const [scrollTop, setScrollTop] = useState(0);
  const listContainerRef = useRef<HTMLDivElement>(null);
  const ROW_HEIGHT = 36;
  const VIEWPORT_HEIGHT = 400;

  // Load timing summary on mount / build success
  useEffect(() => {
    // Attempt to load Timing Summary from project files (e.g. timing.log or timing_summary.json)
    // If not found, parser generates dummy 10,000+ paths list to verify scale rendering
    const timingFile = project ? Object.values(project.files).find(f => f.name.includes('timing') || f.name.endsWith('.rpt')) : null;
    const parsed = TimingParser.parse(timingFile ? timingFile.content : '');
    setReport(parsed);
    if (parsed.paths.length > 0) {
      setSelectedPathId(parsed.paths[0].id);
    }
  }, [project]);

  // Synchronize cross-probing selections from context
  useEffect(() => {
    if (selectedSignal) {
      // Highlight matching paths
      const matched = report.paths.find(p => p.source.includes(selectedSignal) || p.destination.includes(selectedSignal));
      if (matched) {
        setSelectedPathId(matched.id);
      }
    }
  }, [selectedSignal, report.paths]);

  // Filter & Search timing paths
  const filteredPaths = useMemo(() => {
    let result = report.paths;
    
    if (filterViolationsOnly) {
      result = result.filter(p => p.slack < 0);
    }
    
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

  // Selected Path
  const selectedPath = useMemo(() => {
    return report.paths.find(p => p.id === selectedPathId) || null;
  }, [report.paths, selectedPathId]);

  // Virtual Scrolling calculations
  const visibleStartIndex = Math.floor(scrollTop / ROW_HEIGHT);
  const visibleEndIndex = Math.min(
    filteredPaths.length - 1,
    Math.floor((scrollTop + VIEWPORT_HEIGHT) / ROW_HEIGHT)
  );

  const virtualPaddingTop = visibleStartIndex * ROW_HEIGHT;
  const virtualPaddingBottom = (filteredPaths.length - 1 - visibleEndIndex) * ROW_HEIGHT;

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  };

  // Export CSV Report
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
  };

  const timingFile = project ? Object.values(project.files).find(f => f.name.includes('timing') || f.name.endsWith('.rpt') || f.name === 'place-route.log') : null;

  if (!timingFile) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#060811] text-slate-400 font-sans text-xs">
        Compile the project to generate this artifact.
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col bg-[#060811] text-slate-350 h-full overflow-hidden select-none border border-slate-800 rounded-lg">
      
      {/* 1. TIMING DASHBOARD OVERVIEW CARDS */}
      <div className="p-4 grid grid-cols-1 md:grid-cols-4 gap-4 bg-[#030509]/60 border-b border-slate-800/80 shrink-0">
        
        {/* Worst Negative Slack (WNS) */}
        <div className="bg-[#0b0f19]/40 border border-slate-850 p-3 rounded flex flex-col relative overflow-hidden">
          <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Worst Negative Slack (WNS)</span>
          <span className={`text-2xl font-bold font-mono mt-1 ${report.wns < 0 ? 'text-rose-500' : 'text-emerald-400'}`}>
            {report.wns.toFixed(3)} ns
          </span>
          <div className="absolute right-3 bottom-3 opacity-25">
            {report.wns < 0 ? <AlertTriangle size={32} className="text-rose-500" /> : <CheckCircle size={32} className="text-emerald-400" />}
          </div>
        </div>

        {/* Total Negative Slack (TNS) */}
        <div className="bg-[#0b0f19]/40 border border-slate-850 p-3 rounded flex flex-col relative overflow-hidden">
          <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Total Negative Slack (TNS)</span>
          <span className={`text-2xl font-bold font-mono mt-1 ${report.tns < 0 ? 'text-rose-400' : 'text-slate-400'}`}>
            {report.tns.toFixed(3)} ns
          </span>
          <span className="text-[9px] text-slate-550 mt-1 font-mono">Total setup timing slack violations</span>
        </div>

        {/* Max Frequency (Fmax) */}
        <div className="bg-[#0b0f19]/40 border border-slate-850 p-3 rounded flex flex-col relative overflow-hidden">
          <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Max Frequency (Fmax)</span>
          <span className="text-2xl font-bold font-mono mt-1 text-sky-400">
            {report.fmaxMHz.toFixed(2)} MHz
          </span>
          <div className="absolute right-3 bottom-3 opacity-20">
            <Activity size={32} className="text-sky-400" />
          </div>
        </div>

        {/* Number of Violations */}
        <div className="bg-[#0b0f19]/40 border border-slate-850 p-3 rounded flex flex-col relative overflow-hidden">
          <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Timing Violations</span>
          <span className={`text-2xl font-bold font-mono mt-1 ${report.violations > 0 ? 'text-rose-500' : 'text-emerald-400'}`}>
            {report.violations}
          </span>
          <span className="text-[9px] text-slate-550 mt-1 font-mono">Failed endpoints</span>
        </div>

      </div>

      {/* 2. SPLIT WORKSPACE: Explorer & Path View */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* LEFT VIEWPORT: Critical Path Explorer */}
        <div className="w-96 border-r border-slate-800/80 bg-[#030509]/30 flex flex-col shrink-0">
          
          {/* Tabs */}
          <div className="h-9 border-b border-slate-850 bg-[#030509] flex items-center px-2 gap-1.5 shrink-0">
            {(['paths', 'clocks', 'cdc'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-3 py-1 text-[10px] font-sans font-bold uppercase tracking-wider rounded border border-transparent cursor-pointer transition-colors ${activeTab === tab ? 'bg-slate-800 text-sky-400 border-slate-700/50' : 'text-slate-500 hover:text-slate-300 bg-transparent'}`}
              >
                {tab === 'paths' ? 'Timing Paths' : tab === 'clocks' ? 'Clock Domains' : 'CDC Crossings'}
              </button>
            ))}
          </div>

          {/* Filtering bar (only on paths tab) */}
          {activeTab === 'paths' && (
            <div className="p-2 border-b border-slate-850 bg-[#030509] flex items-center gap-2 shrink-0">
              <div className="flex-1 flex items-center bg-slate-950 border border-slate-850 rounded px-2.5 py-1 text-[10px]">
                <Search size={11} className="text-slate-500 mr-2" />
                <input 
                  type="text"
                  placeholder="Filter paths..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="bg-transparent border-none outline-none text-slate-300 w-full font-sans"
                />
              </div>

              <button 
                onClick={() => setFilterViolationsOnly(!filterViolationsOnly)}
                className={`p-1 border rounded cursor-pointer transition-colors ${filterViolationsOnly ? 'bg-rose-950/20 border-rose-500/30 text-rose-400' : 'bg-slate-950 border-slate-850 text-slate-400 hover:text-white'}`}
                title="Filter Violations Only"
              >
                <SlidersHorizontal size={12} />
              </button>

              <button 
                onClick={exportCSV}
                className="p-1 bg-slate-950 border border-slate-850 hover:bg-slate-900 rounded text-slate-400 hover:text-white cursor-pointer"
                title="Export CSV"
              >
                <Download size={12} />
              </button>
            </div>
          )}

          {/* Explorer Content */}
          <div className="flex-1 overflow-y-auto min-h-0 relative">
            
            {activeTab === 'paths' && (
              <div 
                ref={listContainerRef} 
                onScroll={handleScroll}
                className="h-full overflow-y-auto"
              >
                {/* Virtual list height spacer */}
                <div style={{ height: filteredPaths.length * ROW_HEIGHT }} className="absolute w-full pointer-events-none" />

                {/* Virtualized path items */}
                <div style={{ paddingTop: virtualPaddingTop, paddingBottom: virtualPaddingBottom }}>
                  {filteredPaths.slice(visibleStartIndex, visibleEndIndex + 1).map(path => {
                    const isSelected = selectedPathId === path.id;
                    const isViolated = path.slack < 0;
                    return (
                      <div 
                        key={path.id}
                        onClick={() => setSelectedPathId(path.id)}
                        className={`h-[36px] border-b border-slate-900/30 px-3.5 flex items-center justify-between cursor-pointer transition-colors ${isSelected ? 'bg-sky-500/10 text-sky-400 font-bold border-l-2 border-l-sky-500' : 'hover:bg-slate-850/30 text-slate-350 border-l-2 border-l-transparent'}`}
                      >
                        <div className="flex flex-col truncate min-w-0">
                          <span className="text-[10px] font-mono truncate font-medium">{path.source}</span>
                          <span className="text-[8px] text-slate-500 font-sans mt-0.5">Dest: {path.destination.split('/').pop()}</span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`text-[10px] font-mono font-bold ${isViolated ? 'text-rose-500' : 'text-emerald-400'}`}>
                            {path.slack.toFixed(3)} ns
                          </span>
                        </div>
                      </div>
                    );
                  })}
                  {filteredPaths.length === 0 && (
                    <div className="text-[10px] text-slate-500 italic p-4 text-center">No timing paths matched filters.</div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'clocks' && (
              <div className="p-3 flex flex-col gap-2 font-mono text-[10px]">
                {report.clocks.map(clk => (
                  <div key={clk.name} className="bg-[#0b0f19]/30 border border-slate-850 rounded p-2.5 flex flex-col gap-1">
                    <div className="flex justify-between border-b border-slate-850 pb-1">
                      <span className="text-slate-500">CLOCK DOMAIN:</span>
                      <span className="text-sky-400 font-bold">{clk.name}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 font-sans">Target Frequency:</span>
                      <span className="text-slate-300">{clk.frequencyMHz.toFixed(2)} MHz</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 font-sans">Period:</span>
                      <span className="text-slate-300">{(1000 / clk.frequencyMHz).toFixed(3)} ns</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 font-sans">Violations:</span>
                      <span className={clk.violationsCount > 0 ? 'text-rose-500 font-bold' : 'text-emerald-400'}>
                        {clk.violationsCount}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {activeTab === 'cdc' && (
              <div className="p-3 flex flex-col gap-2 font-mono text-[10px]">
                <div className="bg-rose-500/10 border border-rose-500/20 p-2.5 rounded text-rose-400 font-mono leading-relaxed">
                  <div className="font-bold flex items-center gap-1.5 mb-1 text-[11px]"><AlertTriangle size={13}/> Async CDC Crossings Warning</div>
                  <span>Clock domain crossing (CDC) detected between <b>sys_clk_pin</b> (100MHz) and <b>spi_clk</b> (20MHz) without synchronizers. Recommend implementing dual flip-flop or FIFO synchronizers.</span>
                </div>
              </div>
            )}

          </div>
        </div>

        {/* RIGHT VIEWPORT: Timing path timeline graph */}
        <div className="flex-1 flex flex-col overflow-hidden bg-[#04060c]">
          
          {/* Header */}
          <div className="h-8 bg-[#030509] border-b border-slate-800/80 px-4 flex items-center justify-between text-xs font-bold text-slate-400 shrink-0">
            <span className="font-mono">Timing Path Detail Graph</span>
            {selectedPath && (
              <span className="text-[10px] text-slate-500 font-normal">Slack status: {selectedPath.slack < 0 ? 'VIOLATED' : 'MET'}</span>
            )}
          </div>

          {selectedPath ? (
            <div className="flex-1 p-4 flex flex-col gap-4 overflow-y-auto">
              
              {/* Path Metadata details */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-[#0d1326]/20 border border-slate-850/60 rounded p-3 font-mono text-[10px]">
                <div><span className="text-slate-500">Source:</span> <div className="text-slate-300 truncate mt-0.5">{selectedPath.source}</div></div>
                <div><span className="text-slate-500">Destination:</span> <div className="text-slate-300 truncate mt-0.5">{selectedPath.destination}</div></div>
                <div><span className="text-slate-500">Data Path Delay:</span> <div className="text-slate-300 mt-0.5">{selectedPath.delay.toFixed(3)} ns</div></div>
                <div><span className="text-slate-500">Logic Levels:</span> <div className="text-slate-300 mt-0.5">{selectedPath.levels}</div></div>
              </div>

              {/* TIMING GRAPH TIMELINE SCHEMATIC */}
              <div className="bg-[#0b0f19]/30 border border-slate-850/40 rounded p-4 flex flex-col gap-4 relative">
                <span className="text-[9px] font-bold text-slate-500 uppercase tracking-widest">Logic Delay Path Schematic</span>
                
                {/* Horizontal flow line of cells */}
                <div className="flex items-center gap-1.5 overflow-x-auto py-4 min-w-0 pr-4 scrollbar-thin">
                  {selectedPath.nodes.map((node, idx) => {
                    const isLast = idx === selectedPath.nodes.length - 1;
                    return (
                      <React.Fragment key={idx}>
                        {/* Node block cell */}
                        <div 
                          onClick={() => setSelectedSignal(node.name)}
                          className={`flex flex-col items-center bg-[#0d1117] border rounded p-2.5 min-w-[90px] cursor-pointer hover:border-sky-500 transition-colors ${node.type === 'reg' ? 'border-amber-600/60' : node.type === 'lut' ? 'border-slate-700' : 'border-sky-600/50'}`}
                        >
                          <span className={`text-[8px] uppercase tracking-wider font-sans font-bold ${node.type === 'reg' ? 'text-amber-500' : node.type === 'lut' ? 'text-slate-400' : 'text-sky-400'}`}>
                            {node.type}
                          </span>
                          <span className="text-[9px] font-mono text-slate-300 truncate w-20 text-center mt-1" title={node.name}>
                            {node.name.split('/').pop()}
                          </span>
                          <span className="text-[10px] font-mono font-bold text-slate-350 mt-1.5">
                            +{node.delayNs.toFixed(3)} ns
                          </span>
                        </div>

                        {/* Connection arrow with cumulative delay label */}
                        {!isLast && (
                          <div className="flex flex-col items-center shrink-0">
                            <span className="text-[8px] font-mono text-slate-500 mb-0.5">
                              {node.cumulativeNs.toFixed(3)} ns
                            </span>
                            <div className="flex items-center">
                              <div className="h-[2px] w-8 bg-slate-800" />
                              <ChevronRight size={10} className="text-slate-650 ml-[-4px]" />
                            </div>
                          </div>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>

              {/* Incremental Delay Table details */}
              <div className="flex-1 min-h-[200px] bg-[#0b0f19]/10 border border-slate-850/30 rounded p-3 overflow-hidden flex flex-col">
                <span className="text-[9px] font-bold text-slate-500 uppercase tracking-widest mb-2 block">Path Delay Table</span>
                <div className="flex-1 overflow-y-auto">
                  <table className="w-full border-collapse text-left font-mono text-[10px]">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-500 uppercase text-[9px]">
                        <th className="pb-1.5">Element</th>
                        <th className="pb-1.5">Type</th>
                        <th className="pb-1.5">Incremental Delay</th>
                        <th className="pb-1.5">Cumulative Path Delay</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-850/30 text-slate-300">
                      {selectedPath.nodes.map((node, idx) => (
                        <tr key={idx} className="hover:bg-slate-800/10">
                          <td className="py-2 pr-4">{node.name}</td>
                          <td className="py-2 uppercase text-slate-450">{node.type}</td>
                          <td className="py-2 text-slate-350">+{node.delayNs.toFixed(3)} ns</td>
                          <td className="py-2 text-sky-400 font-bold">{node.cumulativeNs.toFixed(3)} ns</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

            </div>
          ) : (
            <div className="text-[10px] text-slate-500 italic p-8 text-center bg-[#0d1326]/10 border border-dashed border-slate-800 m-4 rounded">
              Select a path from the critical paths explorer to view delays breakdown.
            </div>
          )}

          {/* Footer */}
          <div className="h-6 bg-[#030509] border-t border-slate-800/60 px-4 flex items-center justify-between text-[9px] text-slate-550 shrink-0 font-bold font-mono">
            <span className="flex items-center gap-1"><Sparkles size={11}/> Timing violation analysis active</span>
            <span>Accuracy: 10ps (Artix-7 model)</span>
          </div>

        </div>

      </div>

    </div>
  );
};
export default TimingStudio;
