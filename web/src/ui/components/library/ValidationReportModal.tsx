import React, { useState } from 'react';
import { 
  X, CheckCircle2, AlertTriangle, AlertCircle, FileCode, 
  ShieldAlert, Search, Ruler, Compass, ShieldCheck,
  ChevronDown, ChevronUp, Cpu, Gauge, Star, Zap, Info
} from 'lucide-react';
import { GenericComponentDefinitionLoader } from '../../../core/registry/GenericComponentDefinitionLoader';

interface ValidationReportModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
}

export const ValidationReportModal: React.FC<ValidationReportModalProps> = ({ isOpen, onClose }) => {
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'all' | 'error' | 'warning' | 'clean'>('all');
  const [expandedComponentId, setExpandedComponentId] = useState<string | null>(null);

  if (!isOpen) return null;

  const loader = GenericComponentDefinitionLoader.getInstance();
  const reports = loader.getValidationReports();

  // Compute overall stats
  const total = reports.length;
  const criticalCount = reports.filter(r => r.errors.some(e => e.severity === 'error')).length;
  const warningCount = reports.filter(r => r.errors.some(e => e.severity === 'warning') && !r.errors.some(e => e.severity === 'error')).length;
  const cleanCount = reports.filter(r => r.errors.length === 0).length;

  const averageHealth = total > 0 
    ? Math.round(reports.reduce((acc, r) => acc + (r.overallHealth ?? (r.isValid ? 100 : 70)), 0) / total)
    : 100;

  const averageAlignment = total > 0
    ? Math.round(reports.reduce((acc, r) => acc + (r.pinAlignmentScore ?? 100), 0) / total)
    : 100;

  // Process and group categories
  const categoriesSummary: Record<string, {
    total: number;
    passed: number;
    warnings: number;
    errors: number;
    avgHealth: number;
    missingRequiredSet: Set<string>;
    missingOptionalSet: Set<string>;
  }> = {};

  for (const r of reports) {
    const cat = r.category || 'Passive';
    if (!categoriesSummary[cat]) {
      categoriesSummary[cat] = {
        total: 0,
        passed: 0,
        warnings: 0,
        errors: 0,
        avgHealth: 0,
        missingRequiredSet: new Set<string>(),
        missingOptionalSet: new Set<string>()
      };
    }
    const catSummary = categoriesSummary[cat];
    catSummary.total++;
    catSummary.avgHealth += r.overallHealth ?? (r.isValid ? 100 : 70);

    const hasErrors = r.errors.some(e => e.severity === 'error');
    const hasWarnings = r.errors.some(e => e.severity === 'warning');

    if (hasErrors) {
      catSummary.errors++;
    } else if (hasWarnings) {
      catSummary.warnings++;
    } else {
      catSummary.passed++;
    }

    const mandatoryFiles = ['manifest.json', 'metadata.json', 'pins.json', 'component.svg', 'icon.svg'];
    const optionalFiles = ['properties.json', 'simulation.json'];

    for (const err of r.errors) {
      if (mandatoryFiles.includes(err.file)) {
        catSummary.missingRequiredSet.add(err.file);
      } else if (optionalFiles.includes(err.file)) {
        catSummary.missingOptionalSet.add(err.file);
      }
    }
  }

  // Finalize average category healths
  Object.keys(categoriesSummary).forEach(cat => {
    const sum = categoriesSummary[cat];
    if (sum.total > 0) {
      sum.avgHealth = Math.round(sum.avgHealth / sum.total);
    }
  });

  const categoryNames = Object.keys(categoriesSummary).sort();

  // Filter reports
  const filteredReports = reports.filter(r => {
    // 1. Category Filter
    if (selectedCategory && r.category !== selectedCategory) return false;

    // 2. Search Query Filter
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const matchesId = r.componentId.toLowerCase().includes(q);
      const matchesPath = r.folderPath.toLowerCase().includes(q);
      const matchesCat = (r.category || '').toLowerCase().includes(q);
      if (!matchesId && !matchesPath && !matchesCat) return false;
    }

    // 3. Severity Filter
    const hasErrors = r.errors.some(e => e.severity === 'error');
    const hasWarnings = r.errors.some(e => e.severity === 'warning');
    if (severityFilter === 'error') return hasErrors;
    if (severityFilter === 'warning') return hasWarnings && !hasErrors;
    if (severityFilter === 'clean') return r.errors.length === 0;

    return true;
  });

  const toggleExpand = (id: string) => {
    setExpandedComponentId(prev => prev === id ? null : id);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm select-none">
      <div className="relative w-full max-w-4xl h-[88vh] flex flex-col bg-[#070b14] border border-[#1e293b] rounded-lg shadow-2xl overflow-hidden font-sans text-slate-300">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#1e293b] bg-[#04070e]">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-cyan-950/40 border border-cyan-800/30 rounded-lg">
              <ShieldAlert className="w-5 h-5 text-cyan-400 animate-pulse" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-100 uppercase tracking-widest font-mono flex items-center">
                SSVisionLab Geometrical & Spec Verification
                <span className="ml-2.5 px-2 py-0.5 text-[9px] bg-cyan-900/30 border border-cyan-500/20 text-cyan-400 rounded-full font-mono normal-case tracking-normal">
                  v1.2 Pipeline
                </span>
              </h2>
              <p className="text-[10px] text-slate-500 mt-0.5 font-mono">
                Real-time alignment, physical scale validation, and package compliance matrices
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-300 hover:bg-[#1e293b]/50 rounded transition-colors cursor-pointer border-none bg-transparent"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Bento Dashboard Stats */}
        <div className="grid grid-cols-4 gap-4 p-5 border-b border-[#1e293b]/60 bg-[#0c111e]/50 font-mono shrink-0 select-none">
          <div className="p-3.5 bg-[#09101d] border border-cyan-950/50 rounded-lg relative overflow-hidden group">
            <div className="absolute top-0 right-0 p-3 opacity-10 group-hover:opacity-20 transition-opacity">
              <Gauge className="w-12 h-12 text-cyan-400" />
            </div>
            <span className="text-[9px] font-bold text-slate-500 uppercase">Library Health Index</span>
            <div className="flex items-baseline mt-1 space-x-2">
              <span className="text-2xl font-bold text-cyan-400">{averageHealth}%</span>
              <span className="text-[9px] text-emerald-500 font-bold">Stable</span>
            </div>
            <div className="w-full bg-[#16253b] h-1 rounded-full mt-2.5 overflow-hidden">
              <div className="bg-cyan-400 h-full rounded-full transition-all duration-500" style={{ width: `${averageHealth}%` }}></div>
            </div>
          </div>

          <div className="p-3.5 bg-[#09101d] border border-cyan-950/50 rounded-lg relative overflow-hidden group">
            <div className="absolute top-0 right-0 p-3 opacity-10 group-hover:opacity-20 transition-opacity">
              <Ruler className="w-12 h-12 text-emerald-400" />
            </div>
            <span className="text-[9px] font-bold text-slate-500 uppercase">Pin-Circle Alignment</span>
            <div className="flex items-baseline mt-1 space-x-2">
              <span className="text-2xl font-bold text-emerald-400">{averageAlignment}%</span>
              <span className="text-[9px] text-emerald-500 font-bold">Perfect</span>
            </div>
            <div className="w-full bg-[#16253b] h-1 rounded-full mt-2.5 overflow-hidden">
              <div className="bg-emerald-400 h-full rounded-full transition-all duration-500" style={{ width: `${averageAlignment}%` }}></div>
            </div>
          </div>

          <div className="p-3.5 bg-[#09101d] border border-cyan-950/50 rounded-lg relative overflow-hidden group">
            <div className="absolute top-0 right-0 p-3 opacity-10 group-hover:opacity-20 transition-opacity">
              <ShieldCheck className="w-12 h-12 text-teal-400" />
            </div>
            <span className="text-[9px] font-bold text-slate-500 uppercase">Compliance Score</span>
            <div className="flex items-baseline mt-1 space-x-2">
              <span className="text-2xl font-bold text-teal-400">{total > 0 ? Math.round((cleanCount / total) * 100) : 100}%</span>
              <span className="text-[9px] text-slate-400">{cleanCount} / {total} clean</span>
            </div>
            <div className="w-full bg-[#16253b] h-1 rounded-full mt-2.5 overflow-hidden">
              <div className="bg-teal-400 h-full rounded-full transition-all duration-500" style={{ width: `${total > 0 ? (cleanCount / total) * 100 : 100}%` }}></div>
            </div>
          </div>

          <div className="p-3.5 bg-[#09101d] border border-cyan-950/50 rounded-lg relative overflow-hidden group">
            <div className="absolute top-0 right-0 p-3 opacity-10 group-hover:opacity-20 transition-opacity">
              <Zap className="w-12 h-12 text-rose-400" />
            </div>
            <span className="text-[9px] font-bold text-slate-500 uppercase">Detected Issues</span>
            <div className="flex items-baseline mt-1 space-x-2.5">
              <span className="text-2xl font-bold text-rose-400">{criticalCount + warningCount}</span>
              <span className="text-[9px] text-rose-500 font-bold flex items-center">
                {criticalCount} Critical
              </span>
            </div>
            <div className="text-[8px] text-slate-500 mt-2.5 flex items-center justify-between">
              <span>Warnings: {warningCount}</span>
              <span>Errors: {criticalCount}</span>
            </div>
          </div>
        </div>

        {/* Filters and Search Bar */}
        <div className="px-6 py-3 bg-[#090d16] border-b border-[#1e293b]/50 flex items-center justify-between shrink-0 select-none space-x-4">
          {/* Search */}
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search components, categories or paths..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[#0d121f] border border-[#1e293b] rounded pl-9 pr-4 py-1.5 text-xs text-slate-300 placeholder-slate-500 focus:outline-none focus:border-cyan-500 font-mono"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2.5 text-slate-500 hover:text-slate-300 bg-transparent border-none cursor-pointer font-mono text-[9px]"
              >
                Clear
              </button>
            )}
          </div>

          {/* Severity Filters */}
          <div className="flex space-x-1 bg-[#0d121f] p-0.5 border border-[#1e293b] rounded font-mono text-[10px]">
            <button
              onClick={() => setSeverityFilter('all')}
              className={`px-2.5 py-1 rounded transition-all cursor-pointer border-none ${
                severityFilter === 'all' ? 'bg-cyan-950/80 text-cyan-400 font-bold' : 'text-slate-400 hover:text-slate-200 bg-transparent'
              }`}
            >
              All ({total})
            </button>
            <button
              onClick={() => setSeverityFilter('error')}
              className={`px-2.5 py-1 rounded transition-all cursor-pointer border-none ${
                severityFilter === 'error' ? 'bg-rose-950/60 text-rose-400 font-bold' : 'text-slate-400 hover:text-slate-200 bg-transparent'
              }`}
            >
              Errors ({criticalCount})
            </button>
            <button
              onClick={() => setSeverityFilter('warning')}
              className={`px-2.5 py-1 rounded transition-all cursor-pointer border-none ${
                severityFilter === 'warning' ? 'bg-amber-950/60 text-amber-400 font-bold' : 'text-slate-400 hover:text-slate-200 bg-transparent'
              }`}
            >
              Warnings ({warningCount})
            </button>
            <button
              onClick={() => setSeverityFilter('clean')}
              className={`px-2.5 py-1 rounded transition-all cursor-pointer border-none ${
                severityFilter === 'clean' ? 'bg-emerald-950/60 text-emerald-400 font-bold' : 'text-slate-400 hover:text-slate-200 bg-transparent'
              }`}
            >
              Clean ({cleanCount})
            </button>
          </div>
        </div>

        {/* Category List */}
        <div className="px-6 py-3.5 bg-[#0a0f19]/30 border-b border-[#1e293b]/40 shrink-0 select-none">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-widest flex items-center space-x-1.5">
              <Compass className="w-3.5 h-3.5 text-cyan-500" />
              <span>Category Compliance Matrices</span>
            </span>
            {selectedCategory && (
              <button 
                onClick={() => setSelectedCategory(null)}
                className="text-[9px] font-mono font-bold text-cyan-400 hover:text-cyan-300 transition-colors bg-transparent border-none cursor-pointer"
              >
                [Clear Category Filter]
              </button>
            )}
          </div>
          <div className="flex space-x-3 overflow-x-auto pb-2 scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent">
            <button
              onClick={() => setSelectedCategory(null)}
              className={`flex-none p-2.5 rounded-lg border text-left font-mono min-w-[130px] transition-all cursor-pointer bg-transparent ${
                selectedCategory === null 
                  ? 'border-cyan-500 bg-cyan-950/10' 
                  : 'border-[#1e293b] hover:border-slate-700 bg-[#0c101b]/50'
              }`}
            >
              <div className="text-[10px] font-bold text-slate-300">All Packages</div>
              <div className="text-xs font-bold text-cyan-400 mt-1">{total} packages</div>
              <div className="text-[8.5px] text-slate-500 mt-0.5">{cleanCount} clean</div>
            </button>

             {categoryNames.map(cat => {
              const summary = categoriesSummary[cat];
              const isSelected = selectedCategory === cat;
              const missingReq = Array.from(summary.missingRequiredSet);

              return (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`flex-none p-2.5 rounded-lg border text-left font-mono min-w-[170px] max-w-[210px] transition-all cursor-pointer bg-transparent ${
                    isSelected 
                      ? 'border-cyan-500 bg-cyan-950/10' 
                      : summary.errors > 0
                        ? 'border-rose-950/60 hover:border-rose-900/50 bg-[#0c101b]/40'
                        : summary.warnings > 0
                          ? 'border-amber-950/60 hover:border-amber-900/50 bg-[#0c101b]/40'
                          : 'border-[#1e293b] hover:border-slate-700 bg-[#0c101b]/40'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10.5px] font-bold text-slate-200 capitalize truncate pr-2">{cat}</span>
                    <span className="text-[9px] text-slate-500 font-mono">H: {summary.avgHealth}%</span>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-x-2 text-[9px] text-slate-400">
                    <div>Size: <span className="text-slate-200 font-bold">{summary.total}</span></div>
                    <div>Pass: <span className="text-emerald-400 font-bold">{summary.passed}</span></div>
                    <div>Warn: <span className="text-amber-400 font-bold">{summary.warnings}</span></div>
                    <div>Err: <span className="text-rose-400 font-bold">{summary.errors}</span></div>
                  </div>
                  
                  {missingReq.length > 0 && (
                    <div className="mt-1.5 pt-1 border-t border-[#1e293b]/30 text-[7.5px] text-rose-400/80 truncate">
                      Missing: {missingReq.join(', ')}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Reports List */}
        <div className="flex-1 overflow-y-auto p-6 space-y-3.5 bg-[#05080f]">
          {filteredReports.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center text-slate-500 font-mono">
              <FileCode className="w-10 h-10 mb-3 text-slate-700" />
              <span className="text-xs">No dynamic packages match the active filter criteria.</span>
            </div>
          ) : (
            filteredReports.map(report => {
              const isExpanded = expandedComponentId === report.componentId;
              const hasErrors = report.errors.some(e => e.severity === 'error');

              // File checklist states
              const mandatoryFiles = ['manifest.json', 'metadata.json', 'pins.json', 'component.svg', 'icon.svg'];
              const optionalFiles = ['properties.json', 'simulation.json'];

              const fileStatus = (fileName: string) => {
                const err = report.errors.find(e => e.file === fileName);
                if (err) {
                  return err.severity === 'error' ? 'error' : 'warning';
                }
                return 'present';
              };

              return (
                <div 
                  key={report.componentId}
                  className={`border rounded-lg overflow-hidden bg-[#0a0e19]/90 transition-all ${
                    isExpanded 
                      ? 'border-cyan-500/50 shadow-md ring-1 ring-cyan-500/10' 
                      : report.errors.length === 0
                        ? 'border-[#1e293b]/50 hover:border-emerald-500/20' 
                        : hasErrors 
                          ? 'border-rose-950 hover:border-rose-800/40' 
                          : 'border-amber-950 hover:border-amber-800/40'
                  }`}
                >
                  {/* Item Summary Header Row */}
                  <div 
                    onClick={() => toggleExpand(report.componentId)}
                    className="flex items-center justify-between px-4 py-3 bg-[#05080e]/95 font-mono text-xs cursor-pointer hover:bg-[#0c1223]/50 select-none"
                  >
                    <div className="flex items-center space-x-3 min-w-0 flex-1">
                      {report.errors.length === 0 ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : hasErrors ? (
                        <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                      )}
                      
                      <div className="min-w-0">
                        <div className="flex items-center space-x-2">
                          <span className="font-bold text-slate-100 truncate text-[12px]">
                            {report.componentId}
                          </span>
                          <span className="text-[9px] text-slate-600 truncate hidden sm:inline">
                            {report.folderPath}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center space-x-3 shrink-0">
                      {/* Metric summary badges */}
                      {report.geometryChecked && (
                        <div className="hidden md:flex items-center space-x-2 text-[9px] px-2 py-0.5 bg-slate-900/60 border border-slate-800/60 text-slate-400 rounded">
                          <span>Pins: {report.pinCount}</span>
                          <span className="text-slate-600">|</span>
                          <span className={report.pinAlignmentScore === 100 ? 'text-emerald-400' : 'text-amber-400'}>
                            Align: {report.pinAlignmentScore}%
                          </span>
                        </div>
                      )}

                      <span className={`text-[9.5px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider font-mono ${
                        report.errors.length === 0
                          ? 'bg-emerald-950/50 text-emerald-400 border border-emerald-900/40' 
                          : hasErrors 
                            ? 'bg-rose-950/50 text-rose-400 border border-rose-900/40' 
                            : 'bg-amber-950/50 text-amber-400 border border-amber-900/40'
                      }`}>
                        {report.errors.length === 0 ? 'Compliant' : hasErrors ? 'Critical Error' : 'Warnings'}
                      </span>

                      {isExpanded ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />}
                    </div>
                  </div>

                  {/* Expanded Inspector Panel */}
                  {isExpanded && (
                    <div className="border-t border-[#1e293b]/50 bg-[#080d19]/40 p-4 space-y-4 font-mono">
                      
                      {/* Grid containing checklists and stats */}
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                        
                        {/* Column 1: Verification Scorecard (4 cols) */}
                        <div className="md:col-span-4 bg-[#050912] border border-[#1e293b]/60 rounded-lg p-3.5 space-y-3">
                          <h4 className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider border-b border-[#1e293b]/40 pb-1 flex items-center justify-between">
                            <span>Scorecard Dashboard</span>
                            <Star className="w-3.5 h-3.5 text-cyan-500" />
                          </h4>
                          
                          <div className="space-y-2.5">
                            <div>
                              <div className="flex items-center justify-between text-[10px] mb-1">
                                <span className="text-slate-500">Overall Package Health:</span>
                                <span className="text-cyan-400 font-bold">{report.overallHealth ?? (report.isValid ? 100 : 70)}%</span>
                              </div>
                              <div className="w-full bg-[#111a2e] h-1.5 rounded-full overflow-hidden">
                                <div className="bg-cyan-500 h-full rounded-full" style={{ width: `${report.overallHealth ?? (report.isValid ? 100 : 70)}%` }}></div>
                              </div>
                            </div>

                            <div>
                              <div className="flex items-center justify-between text-[10px] mb-1">
                                <span className="text-slate-500">Geometry Score:</span>
                                <span className="text-emerald-400 font-bold">{report.pinAlignmentScore ?? 100}%</span>
                              </div>
                              <div className="w-full bg-[#111a2e] h-1.5 rounded-full overflow-hidden">
                                <div className="bg-emerald-500 h-full rounded-full" style={{ width: `${report.pinAlignmentScore ?? 100}%` }}></div>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2 text-[9px] pt-1 text-slate-400">
                              <div className="p-1.5 bg-[#0e1525]/80 border border-[#1e293b]/40 rounded text-center">
                                <div className="text-slate-500 font-bold text-[8px] uppercase">Visual Score</div>
                                <div className="text-slate-200 font-bold mt-0.5">{report.visualScore ?? 100}%</div>
                              </div>
                              <div className="p-1.5 bg-[#0e1525]/80 border border-[#1e293b]/40 rounded text-center">
                                <div className="text-slate-500 font-bold text-[8px] uppercase">Render Score</div>
                                <div className="text-slate-200 font-bold mt-0.5">{report.renderScore ?? 100}%</div>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Column 2: Physical & Scale Parameters (4 cols) */}
                        <div className="md:col-span-4 bg-[#050912] border border-[#1e293b]/60 rounded-lg p-3.5 space-y-2.5 text-[10px]">
                          <h4 className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider border-b border-[#1e293b]/40 pb-1 flex items-center justify-between">
                            <span>Physical Specifications</span>
                            <Ruler className="w-3.5 h-3.5 text-emerald-500" />
                          </h4>
                          
                          <div className="space-y-1.5 text-slate-400">
                            <div className="flex justify-between">
                              <span className="text-slate-500">ViewBox Scope (Manual):</span>
                              <span className="text-slate-200 font-semibold">{report.viewBox || 'none'}</span>
                            </div>
                            {report.visibleBounds && (
                              <div className="flex justify-between">
                                <span className="text-emerald-500 font-semibold">ASGNE Visible Bounds:</span>
                                <span className="text-emerald-400 font-semibold">
                                  {`[${report.visibleBounds.x}, ${report.visibleBounds.y}, ${report.visibleBounds.width.toFixed(1)}, ${report.visibleBounds.height.toFixed(1)}]`}
                                </span>
                              </div>
                            )}
                            {report.normalizedBounds && (
                              <div className="flex justify-between">
                                <span className="text-cyan-500 font-semibold">ASGNE Expanded:</span>
                                <span className="text-cyan-400 font-semibold">
                                  {`[${report.normalizedBounds.x.toFixed(1)}, ${report.normalizedBounds.y.toFixed(1)}, ${report.normalizedBounds.width.toFixed(1)}, ${report.normalizedBounds.height.toFixed(1)}]`}
                                </span>
                              </div>
                            )}
                            <div className="flex justify-between">
                              <span className="text-slate-500">Boundary Bounds:</span>
                              <span className="text-slate-200 font-semibold">
                                {report.boundingBox ? `${report.boundingBox.width}px x ${report.boundingBox.height}px` : '50px x 50px'}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-500">Origin Anchor:</span>
                              <span className="text-slate-200 font-semibold">
                                {report.svgOrigin ? `(${report.svgOrigin.x}, ${report.svgOrigin.y})` : '(0, 0)'}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-500">Center Rotation:</span>
                              <span className="text-slate-200 font-semibold">
                                {report.rotationCenter ? `(${report.rotationCenter.x.toFixed(1)}, ${report.rotationCenter.y.toFixed(1)})` : '(25, 25)'}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-500">Package Style:</span>
                              <span className="text-cyan-400 font-semibold uppercase">{report.category || 'Passive'}</span>
                            </div>
                          </div>
                        </div>

                        {/* Column 3: Spec Files Checklist (4 cols) */}
                        <div className="md:col-span-4 bg-[#050912] border border-[#1e293b]/60 rounded-lg p-3.5 space-y-2.5">
                          <h4 className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider border-b border-[#1e293b]/40 pb-1 flex items-center justify-between">
                            <span>Manifest Compliance</span>
                            <FileCode className="w-3.5 h-3.5 text-teal-500" />
                          </h4>
                          
                          <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-[9px]">
                            {mandatoryFiles.map(file => {
                              const status = fileStatus(file);
                              return (
                                <div key={file} className="flex items-center space-x-1.5">
                                  {status === 'present' ? (
                                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></div>
                                  ) : status === 'warning' ? (
                                    <div className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0 animate-pulse"></div>
                                  ) : (
                                    <div className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0 animate-pulse"></div>
                                  )}
                                  <span className={`truncate ${status === 'present' ? 'text-slate-400' : status === 'warning' ? 'text-amber-400/90 font-bold' : 'text-rose-400 font-bold'}`}>
                                    {file}
                                  </span>
                                </div>
                              );
                            })}
                            {optionalFiles.map(file => {
                              const status = fileStatus(file);
                              return (
                                <div key={file} className="flex items-center space-x-1.5">
                                  {status === 'present' ? (
                                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></div>
                                  ) : (
                                    <div className="w-1.5 h-1.5 rounded-full bg-slate-700 shrink-0"></div>
                                  )}
                                  <span className="text-slate-500 truncate">{file}</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                      </div>

                      {/* Diagnostic Logs & Validation Failures */}
                      {report.errors.length > 0 && (
                        <div className="bg-[#12070a]/30 border border-rose-950/40 rounded-lg p-3.5 space-y-2">
                          <div className="text-[10px] font-bold text-rose-400 uppercase tracking-wide flex items-center space-x-1.5">
                            <AlertCircle className="w-3.5 h-3.5" />
                            <span>Verification Diagnostic Logs</span>
                          </div>
                          
                          <div className="space-y-1.5 pl-5 text-[10px] text-slate-400 max-h-[140px] overflow-y-auto scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent">
                            {report.errors.map((err, idx) => (
                              <div key={idx} className="flex items-start space-x-2">
                                <span className={`select-none mt-0.5 font-bold ${err.severity === 'error' ? 'text-rose-500' : 'text-amber-500'}`}>▪</span>
                                <span>
                                  <strong className="text-slate-300">[{err.file}]</strong>{' '}
                                  <span className={err.severity === 'error' ? 'text-rose-300/90' : 'text-amber-300/90'}>
                                    {err.message}
                                  </span>
                                  {err.path && <span className="text-[#64748b] ml-1.5 font-mono">({err.path})</span>}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Success summary if perfect */}
                      {report.errors.length === 0 && (
                        <div className="bg-emerald-950/10 border border-emerald-900/30 rounded-lg p-3 text-[10px] text-emerald-400/90 flex items-center space-x-2">
                          <Info className="w-4 h-4 text-emerald-500 shrink-0" />
                          <span>All 5 mandatory specification files and 2 optional schemas match perfect layout bounds. Golden geometry standard validated!</span>
                        </div>
                      )}

                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4.5 bg-[#04070e] border-t border-[#1e293b] flex items-center justify-between text-[10px] text-slate-500 font-mono shrink-0 select-none">
          <span className="flex items-center space-x-1.5">
            <Cpu className="w-3.5 h-3.5 text-cyan-500" />
            <span>Golden Geometry Alignment Engine Enabled</span>
          </span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-[#121b2d] hover:bg-[#1a2640] text-slate-200 font-bold rounded-lg border border-[#334155]/40 cursor-pointer transition-colors"
          >
            Close Pipeline Dashboard
          </button>
        </div>
      </div>
    </div>
  );
};
