import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useFPGAContext } from './FPGAWorkbenchContext';
import { useLayoutStore } from '../../../core/state/useLayoutStore';
import { ConstraintParser } from '../../../core/tal/constraintParser';
import { ProjectManager } from '../../../core/tal/ProjectManager';
import { 
  ChevronDown, 
  ChevronUp, 
  Terminal, 
  Loader2,
  Pin
} from 'lucide-react';

interface BGAPin {
  name: string;
  row: string;
  col: number;
  bank: number;
  voltage: number;
}

export const JobMonitor: React.FC = () => {
  const { activeJob, setActiveJob, project } = useFPGAContext();
  const { 
    bottomConsoleOpen, 
    bottomConsoleHeight, 
    bottomConsolePinned, 
    setBottomConsoleHeight, 
    setBottomConsolePinned 
  } = useLayoutStore();
  
  const [isExpanded, setIsExpanded] = useState(false); // Default to collapsed (40px) as requested
  const [activeTab, setActiveTab] = useState<'All' | 'Compile' | 'Simulate' | 'Synthesize' | 'Program' | 'System' | 'DRC'>('All');
  const consoleEndRef = useRef<HTMLDivElement>(null);

  const ROWS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L', 'M', 'N', 'P', 'R', 'T', 'U', 'V', 'W'];
  const COLS = Array.from({ length: 19 }, (_, i) => i + 1);

  // Generate BGA pin mapping for live DRC
  const bgaPins = useMemo(() => {
    const pins: BGAPin[] = [];
    ROWS.forEach((r, rIdx) => {
      COLS.forEach((c, cIdx) => {
        let bank = 14;
        let voltage = 3.3;
        
        if (rIdx < 4 && cIdx < 8) {
          bank = 14;
          voltage = 3.3;
        } else if (rIdx < 4 && cIdx >= 8) {
          bank = 15;
          voltage = 2.5;
        } else if (rIdx >= 4 && rIdx < 8) {
          bank = 34;
          voltage = 3.3;
        } else {
          bank = 35;
          voltage = 1.8;
        }

        pins.push({
          name: `${r}${c}`,
          row: r,
          col: c,
          bank,
          voltage
        });
      });
    });
    return pins;
  }, []);

  // Compute DRC validation errors
  const validationErrors = useMemo(() => {
    const errors: string[] = [];
    const pinsMap = new Map<string, string[]>();
    const bankVoltages = new Map<number, Set<string>>();

    const model = ProjectManager.getInstance().getProjectModel();
    const xdcFile = model?.constraints[0];
    const constraintsList = xdcFile ? ConstraintParser.parse(xdcFile.content) : [];

    constraintsList.forEach(c => {
      if (!c.packagePin) return;

      if (!pinsMap.has(c.packagePin)) {
        pinsMap.set(c.packagePin, []);
      }
      pinsMap.get(c.packagePin)!.push(c.portName);

      const bga = bgaPins.find(p => p.name === c.packagePin);
      if (bga) {
        if (!bankVoltages.has(bga.bank)) {
          bankVoltages.set(bga.bank, new Set());
        }
        
        let inferredV = '3.3';
        if (c.ioStandard.includes('18')) inferredV = '1.8';
        else if (c.ioStandard.includes('25')) inferredV = '2.5';
        else if (c.ioStandard.includes('15')) inferredV = '1.5';
        
        bankVoltages.get(bga.bank)!.add(inferredV);
      } else {
        errors.push(`Invalid package pin ${c.packagePin} assigned to ${c.portName}`);
      }
    });

    pinsMap.forEach((ports, pin) => {
      if (ports.length > 1) {
        errors.push(`Duplicate pin assignment: Pin ${pin} is assigned to multiple ports [${ports.join(', ')}]`);
      }
    });

    bankVoltages.forEach((voltages, bank) => {
      if (voltages.size > 1) {
        errors.push(`Voltage conflict in Bank ${bank}: conflicting IO Standard voltages [${Array.from(voltages).map(v => v + 'V').join(', ')}] are mapped together.`);
      }
    });

    return errors;
  }, [project, bgaPins]);

  const hasAssignments = useMemo(() => {
    const model = ProjectManager.getInstance().getProjectModel();
    const xdcFile = model?.constraints[0];
    const constraintsList = xdcFile ? ConstraintParser.parse(xdcFile.content) : [];
    return constraintsList.some(c => !!c.packagePin);
  }, [project]);

  const analysisDiagnostics = useMemo(() => {
    if (!project?.files) return [];
    const filesList = Object.values(project.files) as any[];
    const file = filesList.find(f => f.name === 'analysis.json');
    if (!file || !file.content) return [];
    try {
      const parsed = JSON.parse(file.content);
      return parsed.diagnostics || [];
    } catch (e) {
      console.error('[JobMonitor] Failed to parse analysis.json', e);
      return [];
    }
  }, [project]);

  // Auto-expand when a job starts running
  useEffect(() => {
    if (activeJob.status === 'running') {
      setIsExpanded(true);
      if (bottomConsoleHeight <= 100) {
        setBottomConsoleHeight(200);
      }
      if (activeJob.stage === 'Compile') setActiveTab('Compile');
      if (activeJob.stage === 'Simulation') setActiveTab('Simulate');
      if (activeJob.stage === 'Synthesis') setActiveTab('Synthesize');
      if (activeJob.stage === 'Programming') setActiveTab('Program');
    }
  }, [activeJob.status, activeJob.stage]);

  // Auto-collapse 2.5s after job finishes, unless pinned or manual override
  useEffect(() => {
    if (activeJob.status === 'completed' || activeJob.status === 'failed') {
      if (!bottomConsolePinned) {
        const timer = setTimeout(() => {
          setIsExpanded(false);
        }, 2500);
        return () => clearTimeout(timer);
      }
    }
  }, [activeJob.status, bottomConsolePinned]);

  // Auto-scroll logs
  useEffect(() => {
    if (isExpanded) {
      consoleEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeJob.logs, isExpanded, activeTab]);

  // Generate Live DRC log entries dynamically
  const drcLogs = useMemo(() => {
    const logs: any[] = [];
    const timestamp = new Date().toISOString();
    
    const hasConstraintErrors = validationErrors.length > 0;
    const hasCompilerDrc = analysisDiagnostics.length > 0;
    const hasAnalysisFile = Object.values(project?.files || {}).some((f: any) => f.name === 'analysis.json');

    if (!hasAnalysisFile && !hasConstraintErrors) {
      logs.push({
        timestamp,
        tabId: 'drc',
        type: 'info',
        text: 'DRC: No analysis reports loaded. Run Compile or Synthesize to execute Design Rule Checks.'
      });
      if (!hasAssignments) {
        logs.push({
          timestamp,
          tabId: 'drc',
          type: 'warning',
          text: 'WARNING: No physical pin assignments mapped in .xdc file.'
        });
      }
      return logs;
    }
    
    // If there is no DRC (no constraint errors and no compiler DRC diagnostics):
    // "if no drc then write no data, insted of fack messages"
    if (!hasConstraintErrors && !hasCompilerDrc) {
      if (!hasAssignments) {
        logs.push({
          timestamp,
          tabId: 'drc',
          type: 'warning',
          text: 'WARNING: No physical pin assignments mapped in .xdc file.'
        });
      } else {
        logs.push({
          timestamp,
          tabId: 'drc',
          type: 'info',
          text: 'No DRC warnings or errors found.'
        });
      }
      return logs;
    }

    logs.push({
      timestamp,
      tabId: 'drc',
      type: 'info',
      text: 'Initializing Live Design Rule Checker (DRC) with Artix-7 Ruleset...'
    });
    
    if (hasConstraintErrors) {
      logs.push({
        timestamp,
        tabId: 'drc',
        type: 'error',
        text: `ERROR: Pin Assignment Conflicts Detected (${validationErrors.length} conflict(s)):`
      });
      validationErrors.forEach((err, i) => {
        logs.push({
          timestamp,
          tabId: 'drc',
          type: 'error',
          text: `[CONFLICT #${i + 1}] ${err}`
        });
      });
    }

    if (hasCompilerDrc) {
      logs.push({
        timestamp,
        tabId: 'drc',
        type: 'info',
        text: `Compiler DRC Diagnostics: Found ${analysisDiagnostics.length} issue(s):`
      });
      analysisDiagnostics.forEach((diag: any) => {
        const severity = diag.severity === 'error' ? 'error' : (diag.severity === 'info' ? 'info' : 'warning');
        const fileLine = diag.file ? `${diag.file}:${diag.line}` : '';
        const prefix = fileLine ? `[${fileLine}] ` : '';
        logs.push({
          timestamp,
          tabId: 'drc',
          type: severity,
          text: `${prefix}${diag.severity.toUpperCase()}: ${diag.message} (${diag.code})`
        });
      });
    }

    return logs;
  }, [validationErrors, hasAssignments, analysisDiagnostics]);

  // Filter logs contextually
  const filteredLogs = useMemo(() => {
    if (activeTab === 'DRC') return drcLogs;
    
    const logs = activeJob.logs;
    if (activeTab === 'All') return logs;
    
    const mapping: Record<string, string> = {
      Compile: 'compile',
      Simulate: 'simulation',
      Synthesize: 'synthesis',
      Program: 'programming',
      System: 'system'
    };
    
    const targetTabId = mapping[activeTab];
    return logs.filter(l => l.tabId === targetTabId);
  }, [activeJob.logs, activeTab, drcLogs]);

  const clearLogs = () => {
    setActiveJob(prev => ({
      ...prev,
      logs: []
    }));
  };

  // Drag handler to resize bottom console
  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = bottomConsoleHeight;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const deltaY = moveEvent.clientY - startY;
      const newHeight = Math.max(120, Math.min(600, startHeight - deltaY));
      setBottomConsoleHeight(newHeight);
      if (!isExpanded) {
        setIsExpanded(true);
      }
    };

    const handleMouseUp = () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  // Helper to colorize lines matching mockup
  const renderLogLine = (log: any, index: number) => {
    const time = new Date(log.timestamp).toLocaleTimeString();
    let textStyle = 'text-slate-350';
    let stageLabel = '';
    let stageColor = 'text-slate-500';

    if (log.tabId === 'compile') {
      stageLabel = '[Compile]';
      stageColor = log.type === 'error' ? 'text-rose-500' : 'text-emerald-500';
    } else if (log.tabId === 'simulation') {
      stageLabel = '[Simulate]';
      stageColor = 'text-emerald-500';
    } else if (log.tabId === 'synthesis') {
      stageLabel = '[Synthesize]';
      stageColor = 'text-emerald-500';
    } else if (log.tabId === 'programming') {
      stageLabel = '[Program]';
      stageColor = 'text-indigo-400';
    } else if (log.tabId === 'drc') {
      stageLabel = '[DRC]';
      stageColor = log.type === 'error' ? 'text-rose-500' : 'text-emerald-500';
    }

    if (log.type === 'error') textStyle = 'text-rose-400 font-bold';
    else if (log.type === 'warning') textStyle = 'text-amber-400';
    else if (log.type === 'success') textStyle = 'text-emerald-400';

    return (
      <div key={index} className="flex gap-2 mb-0.5 py-0.5 rounded px-1 font-mono text-[9.5px]">
        <span className="text-slate-600 select-none shrink-0">{time}</span>
        {stageLabel && <span className={`${stageColor} font-bold shrink-0`}>{stageLabel}</span>}
        <span className={`${textStyle} flex-1`}>{log.text}</span>
      </div>
    );
  };

  if (!bottomConsoleOpen) return null;

  return (
    <div 
      className="flex flex-col bg-[#07090e] border-t border-[#1f2937]/40 shrink-0 font-sans z-10 transition-all duration-200 relative" 
      style={{ height: isExpanded ? `${bottomConsoleHeight}px` : '40px' }}
    >
      {/* Resize Handle */}
      <div 
        onMouseDown={handleMouseDown}
        className="absolute top-0 left-0 right-0 h-1.5 cursor-ns-resize hover:bg-sky-500/50 transition-colors z-30"
        title="Drag to resize console"
      />

      {/* Slim dynamic progress bar with no text */}
      {activeJob.status === 'running' && (
        <div className="absolute top-0 left-0 right-0 h-[2.5px] bg-[#1a2335] overflow-hidden z-20">
          <div 
            className="h-full bg-gradient-to-r from-indigo-500 via-cyan-400 to-indigo-500 shadow-[0_0_6px_#6366f1] transition-all duration-300"
            style={{ width: `${activeJob.progress}%` }}
          />
        </div>
      )}

      {/* 1. Header Toolbar */}
      <div className="h-10 px-4 flex items-center justify-between border-b border-[#1f2937]/35 shrink-0 bg-[#0c0f16] select-none">
        
        {/* Left Side: Tabs */}
        <div className="flex items-center gap-1 h-full">
          <div className="flex items-center gap-1.5 text-slate-500 font-extrabold uppercase tracking-widest text-[9.5px] mr-3">
            <Terminal size={11} className="text-slate-500" />
            <span>Console</span>
          </div>

          {(['All', 'Compile', 'Simulate', 'Synthesize', 'Program', 'System', 'DRC'] as const).map(tab => {
            const isActive = activeTab === tab;
            const hasDrcErrors = tab === 'DRC' && (
              validationErrors.length > 0 || 
              analysisDiagnostics.some((d: any) => d.severity === 'error')
            );
            const hasDrcWarnings = tab === 'DRC' && (
              !hasAssignments || 
              analysisDiagnostics.some((d: any) => d.severity === 'warning' || d.severity === 'info')
            );
            return (
              <button
                key={tab}
                onClick={() => {
                  setActiveTab(tab);
                  if (!isExpanded) {
                    setIsExpanded(true);
                    if (bottomConsoleHeight <= 100) {
                      setBottomConsoleHeight(200);
                    }
                  }
                }}
                className={`h-[24px] px-2.5 rounded text-[10px] font-semibold border-none cursor-pointer transition-colors flex items-center gap-1.5 ${
                  isActive 
                    ? 'bg-[#1a2335]/70 text-white' 
                    : 'text-slate-500 hover:text-slate-350 hover:bg-slate-800/20'
                }`}
              >
                <span>{tab}</span>
                {tab === 'DRC' && (
                  hasDrcErrors ? (
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                  ) : hasDrcWarnings ? (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  ) : (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  )
                )}
              </button>
            );
          })}
        </div>

        {/* Right Side: Clear & Expansion controls */}
        <div className="flex items-center gap-2">
          {activeJob.status === 'running' && (
            <div className="flex items-center gap-1.5 mr-2">
              <Loader2 size={11} className="animate-spin text-indigo-400" />
              <span className="text-[9px] font-mono text-indigo-400 font-bold">{activeJob.stage} ({activeJob.progress}%)</span>
            </div>
          )}

          <button onClick={clearLogs} className="h-[22px] px-2 bg-transparent hover:bg-slate-800/40 border border-slate-800 rounded text-[9.5px] font-bold text-slate-450 hover:text-slate-200 flex items-center gap-1 cursor-pointer transition-colors">
            Clear
          </button>

          <button 
            onClick={() => setBottomConsolePinned(!bottomConsolePinned)} 
            className={`h-[22px] px-2 rounded text-[9.5px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
              bottomConsolePinned 
                ? 'bg-sky-500/25 text-sky-400 border border-sky-500/40' 
                : 'bg-transparent hover:bg-slate-800/40 border border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
            title={bottomConsolePinned ? "Pinned: Console stays expanded" : "Unpinned: Console auto-collapses on completion"}
          >
            <Pin size={10} className={bottomConsolePinned ? "fill-sky-450/30" : ""} />
            {bottomConsolePinned ? "Pinned" : "Pin"}
          </button>
          
          <div className="w-[1px] h-3 bg-slate-800 mx-1" />

          <button 
            onClick={() => {
              const nextState = !isExpanded;
              if (nextState && bottomConsoleHeight <= 100) {
                setBottomConsoleHeight(200);
              }
              setIsExpanded(nextState);
            }}
            className="p-1 hover:bg-slate-800/45 rounded text-slate-500 hover:text-slate-200 bg-transparent border-none cursor-pointer transition-colors"
          >
            {isExpanded ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
          </button>
        </div>

      </div>

      {/* 2. Logs Console Section */}
      {isExpanded && (
        <div className="flex-1 flex flex-col overflow-hidden min-h-0 bg-[#07090e]">
          <div className="flex-1 p-3 overflow-y-auto select-text scrollbar-thin bg-[#07090e]">
            {filteredLogs.map((log, i) => renderLogLine(log, i))}
            {filteredLogs.length === 0 && (
              <div className="text-slate-700 italic text-[9.5px] font-mono pl-1">No console output.</div>
            )}
            <div ref={consoleEndRef} />
          </div>
        </div>
      )}

    </div>
  );
};
export default JobMonitor;
