import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import { 
  ZoomIn, 
  ZoomOut, 
  RotateCcw, 
  Maximize, 
  Search, 
  Hash, 
  Bookmark, 
  Folder, 
  ChevronRight, 
  ChevronDown, 
  Star,
  Download,
  Activity
} from 'lucide-react';
import { WaveformSignal } from './types';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';

interface ScopeNode {
  name: string;
  fullName: string;
  subScopes: Map<string, ScopeNode>;
  signals: WaveformSignal[];
}

export const WaveformViewer: React.FC = () => {
  const { project } = useFPGAContext();
  const vcdFile = project?.files?.['simulation.vcd'];

  const [parsedData, setParsedData] = useState<{ signals: WaveformSignal[]; durationNs: number }>({
    signals: [],
    durationNs: 1000
  });

  useEffect(() => {
    if (vcdFile && vcdFile.content) {
      try {
        const parsed = VCDParser.parse(vcdFile.content);
        setParsedData({
          signals: parsed.signals || [],
          durationNs: parsed.durationNs || 1000
        });
      } catch (e) {
        console.error('Failed to parse VCD file:', e);
      }
    } else {
      setParsedData({ signals: [], durationNs: 1000 });
    }
  }, [vcdFile]);

  const signals = parsedData.signals;
  const durationNs = parsedData.durationNs;
  const vcdContent = vcdFile?.content || '';

  // Download VCD file
  const handleDownloadVCD = useCallback(() => {
    const content = vcdContent || generateVCDFromSignals(signals, durationNs);
    if (!content) return;
    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project?.name?.replace(/\s+/g, '_') ?? 'simulation'}.vcd`;
    a.click();
    URL.revokeObjectURL(url);
  }, [vcdContent, signals, durationNs, project]);

  if (!vcdFile || !vcdFile.content) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#060811] text-slate-400 font-sans text-xs">
        Compile the project to generate this artifact.
      </div>
    );
  }

  // Navigation & Zoom State
  const [zoom, setZoom] = useState(2.0); // pixels per ns
  const [scrollOffset, setScrollOffset] = useState(0); // horizontal pan in pixels
  const [scrollTop, setScrollTop] = useState(0); // vertical scroll in pixels
  
  // Cursors & Measurements
  const [cursorA, setCursorA] = useState<number | null>(50); // ns
  const [cursorB, setCursorB] = useState<number | null>(150); // ns
  const [activeCursor, setActiveCursor] = useState<'A' | 'B'>('A');
  const [bookmarks, setBookmarks] = useState<number[]>([]);
  
  // Customization State
  const [valueFormat, setValueFormat] = useState<'hex' | 'bin' | 'dec' | 'ascii'>('hex');
  const [searchQuery, setSearchQuery] = useState('');
  
  // Left Column Layout: Tree vs Active list
  const [selectedScopePath, setSelectedScopePath] = useState<string>('');
  const [expandedScopes, setExpandedScopes] = useState<Set<string>>(new Set(['top']));
  const [favorites, setFavorites] = useState<Set<string>>(new Set());

  // Refs
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  
  const ROW_HEIGHT = 28;
  const HEADER_HEIGHT = 32;

  // Build the hierarchical VCD scope tree
  const scopeTree = useMemo(() => {
    const root: ScopeNode = { name: 'Root', fullName: 'top', subScopes: new Map(), signals: [] };
    signals.forEach(sig => {
      const parts = sig.hierarchy ? sig.hierarchy.split('.') : ['top'];
      let current = root;
      const pathParts: string[] = [];
      
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        pathParts.push(part);
        const fullName = pathParts.join('.');
        
        if (!current.subScopes.has(part)) {
          current.subScopes.set(part, {
            name: part,
            fullName,
            subScopes: new Map(),
            signals: []
          });
        }
        current = current.subScopes.get(part)!;
      }
      current.signals.push(sig);
    });
    return root;
  }, [signals]);

  // Filter signals list that are checked as active/visible
  const activeSignals = useMemo(() => {
    return signals.filter(s => s.expanded !== false); // we use "expanded" flag temporarily as "visible"
  }, [signals]);

  // Flattened visible signals for virtual scrolling
  const visibleSignals = useMemo(() => {
    return activeSignals;
  }, [activeSignals]);

  // 1. Zoom/Pan Event Handlers
  const handleZoomIn = () => setZoom(z => Math.min(z * 1.3, 50));
  const handleZoomOut = () => setZoom(z => Math.max(z / 1.3, 0.05));
  const handleResetZoom = () => setZoom(2.0);
  const handleFitZoom = () => {
    if (canvasRef.current) {
      const w = canvasRef.current.clientWidth - 50;
      setZoom(Math.max(0.05, w / durationNs));
      setScrollOffset(0);
    }
  };

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  };

  // Drag horizontal timeline
  const isDragging = useRef(false);
  const startDragX = useRef(0);
  const startScrollOffset = useRef(0);

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (y < HEADER_HEIGHT) {
      // Clicked on timescale header: set cursor A/B
      const timeNs = Math.max(0, Math.min((x + scrollOffset) / zoom, durationNs));
      if (activeCursor === 'A') {
        setCursorA(Math.round(timeNs * 10) / 10);
      } else {
        setCursorB(Math.round(timeNs * 10) / 10);
      }
    } else {
      // Clicked on waveform canvas: drag to scroll or edit
      isDragging.current = true;
      startDragX.current = e.clientX;
      startScrollOffset.current = scrollOffset;
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isDragging.current) {
      const deltaX = e.clientX - startDragX.current;
      setScrollOffset(Math.max(0, startScrollOffset.current - deltaX));
    }
  };

  const handleCanvasMouseUp = () => {
    isDragging.current = false;
  };

  // 2. High-Performance Canvas Rendering Engine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Get true sizes
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    
    // Support high DPI screens
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    // Clean viewport
    ctx.fillStyle = '#060811';
    ctx.fillRect(0, 0, width, height);

    // Render Grid lines & Timescale
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.font = 'bold 9px monospace';
    ctx.fillStyle = '#64748b';

    const tickInterval = zoom > 15 ? 10 : zoom > 5 ? 50 : zoom > 1 ? 100 : 500;
    const startTick = Math.floor(scrollOffset / (zoom * tickInterval)) * tickInterval;
    const endTick = Math.ceil((scrollOffset + width) / (zoom * tickInterval)) * tickInterval;

    for (let t = startTick; t <= endTick; t += tickInterval) {
      if (t > durationNs) break;
      const x = t * zoom - scrollOffset;
      
      // Grid line
      ctx.beginPath();
      ctx.moveTo(x, HEADER_HEIGHT);
      ctx.lineTo(x, height);
      ctx.stroke();

      // Tick Text
      ctx.fillText(`${t} ns`, x + 3, 16);
    }

    // Render Bookmarks
    bookmarks.forEach(bm => {
      const x = bm * zoom - scrollOffset;
      if (x >= 0 && x <= width) {
        ctx.strokeStyle = '#d946ef';
        ctx.setLineDash([2, 4]);
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
        ctx.setLineDash([]);
        
        ctx.fillStyle = '#d946ef';
        ctx.fillRect(x - 3, 0, 6, 8);
      }
    });

    // Virtual Scrolling bounds
    const viewportHeight = height - HEADER_HEIGHT;
    const startIdx = Math.floor(scrollTop / ROW_HEIGHT);
    const endIdx = Math.min(visibleSignals.length - 1, Math.floor((scrollTop + viewportHeight) / ROW_HEIGHT));

    // Render Waveforms
    for (let i = startIdx; i <= endIdx; i++) {
      const sig = visibleSignals[i];
      const yRow = HEADER_HEIGHT + (i * ROW_HEIGHT) - scrollTop;
      
      // Alternating row background
      ctx.fillStyle = i % 2 === 0 ? 'rgba(30, 41, 59, 0.05)' : 'rgba(30, 41, 59, 0.15)';
      ctx.fillRect(0, yRow, width, ROW_HEIGHT);

      const pts = sig.values;
      if (pts.length === 0) continue;

      ctx.save();
      
      const renderHeight = 16;
      const yOffset = yRow + 6;

      // Draw Wave trace segment by segment
      for (let j = 0; j < pts.length; j++) {
        const pt = pts[j];
        const nextTime = j < pts.length - 1 ? pts[j + 1].time : durationNs;
        
        const xStart = pt.time * zoom - scrollOffset;
        const xEnd = nextTime * zoom - scrollOffset;

        // Skip drawing offscreen segments
        if (xEnd < 0 || xStart > width) continue;

        const isBus = String(pt.val).startsWith('b') || String(pt.val).startsWith('B') || String(pt.val).includes("'h");

        if (isBus) {
          // Hexagon Bus shape
          ctx.strokeStyle = '#38bdf8';
          ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
          ctx.lineWidth = 1.2;

          ctx.beginPath();
          ctx.moveTo(Math.max(0, xStart), yOffset + renderHeight / 2);
          ctx.lineTo(Math.max(0, xStart + 3), yOffset);
          ctx.lineTo(Math.min(width, xEnd - 3), yOffset);
          ctx.lineTo(Math.min(width, xEnd), yOffset + renderHeight / 2);
          ctx.lineTo(Math.min(width, xEnd - 3), yOffset + renderHeight);
          ctx.lineTo(Math.max(0, xStart + 3), yOffset + renderHeight);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Bus text value format
          if (xEnd - xStart > 40) {
            ctx.fillStyle = '#e2e8f0';
            ctx.font = '9px monospace';
            ctx.textAlign = 'center';
            const formattedVal = formatBusVal(pt.val, valueFormat);
            ctx.fillText(formattedVal, (xStart + xEnd) / 2, yOffset + 11);
          }
        } else {
          // Single-Bit Wire
          const isHigh = pt.val === 1 || pt.val === '1';
          const yVal = isHigh ? yOffset : yOffset + renderHeight;

          ctx.strokeStyle = '#10b981';
          ctx.lineWidth = 1.8;

          ctx.beginPath();
          ctx.moveTo(Math.max(0, xStart), yVal);
          ctx.lineTo(Math.min(width, xEnd), yVal);
          ctx.stroke();

          // Draw transition line
          if (j > 0 && xStart >= 0 && xStart <= width) {
            const prevIsHigh = pts[j - 1].val === 1 || pts[j - 1].val === '1';
            const prevY = prevIsHigh ? yOffset : yOffset + renderHeight;
            ctx.beginPath();
            ctx.moveTo(xStart, prevY);
            ctx.lineTo(xStart, yVal);
            ctx.stroke();
          }
        }
      }
      ctx.restore();
    }

    // Render Markers A and B
    if (cursorA !== null) {
      const xA = cursorA * zoom - scrollOffset;
      if (xA >= 0 && xA <= width) {
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(xA, 0);
        ctx.lineTo(xA, height);
        ctx.stroke();
        ctx.setLineDash([]);
        
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(xA - 6, 0, 12, 10);
        ctx.fillStyle = '#000';
        ctx.font = 'bold 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('A', xA, 8);
      }
    }

    if (cursorB !== null) {
      const xB = cursorB * zoom - scrollOffset;
      if (xB >= 0 && xB <= width) {
        ctx.strokeStyle = '#6366f1';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(xB, 0);
        ctx.lineTo(xB, height);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#6366f1';
        ctx.fillRect(xB - 6, 0, 12, 10);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('B', xB, 8);
      }
    }

  }, [zoom, scrollOffset, scrollTop, cursorA, cursorB, bookmarks, visibleSignals, valueFormat, durationNs]);

  // 3. Signal Value Formatter
  const formatBusVal = (val: string | number, format: 'hex' | 'bin' | 'dec' | 'ascii') => {
    const rawStr = String(val);
    let intVal = 0;
    
    if (rawStr.startsWith('b') || rawStr.startsWith('B')) {
      intVal = parseInt(rawStr.substring(1), 2);
    } else if (rawStr.startsWith('h') || rawStr.startsWith('H')) {
      intVal = parseInt(rawStr.substring(1), 16);
    } else if (rawStr.includes("'h") || rawStr.includes("'H")) {
      intVal = parseInt(rawStr.split("'h")[1], 16);
    } else {
      intVal = parseInt(rawStr, 10);
    }

    if (isNaN(intVal)) return rawStr;
    if (format === 'bin') return `b${intVal.toString(2)}`;
    if (format === 'hex') return `h${intVal.toString(16).toUpperCase()}`;
    if (format === 'dec') return intVal.toString(10);
    if (format === 'ascii') return String.fromCharCode(intVal) || '?';
    return rawStr;
  };

  const getSignalValueAt = (sig: WaveformSignal, time: number) => {
    if (sig.values.length === 0) return 'Z';
    let currentVal: string | number = 'Z';
    for (const pt of sig.values) {
      if (pt.time <= time) {
        currentVal = pt.val;
      } else {
        break;
      }
    }
    return currentVal;
  };

  // Toggle Signal Visibility Checkbox
  const toggleSignalVisibility = (sigName: string) => {
    setSignals(prev => prev.map(s => {
      if (s.name === sigName) {
        // Toggle expanded flag as visible
        return { ...s, expanded: s.expanded === false ? true : false };
      }
      return s;
    }));
  };

  // Add all signals in a scope
  const addAllSignalsInScope = (scope: ScopeNode) => {
    const names = new Set(scope.signals.map(s => s.name));
    setSignals(prev => prev.map(s => {
      if (names.has(s.name) || s.hierarchy === scope.fullName) {
        return { ...s, expanded: true };
      }
      return s;
    }));
  };

  // Toggle Favorites
  const toggleFavorite = (name: string) => {
    setFavorites(prev => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  // Bookmarks handlers
  const handleAddBookmark = () => {
    const activeTime = activeCursor === 'A' ? cursorA : cursorB;
    if (activeTime !== null && !bookmarks.includes(activeTime)) {
      setBookmarks(prev => [...prev, activeTime].sort((a, b) => a - b));
    }
  };

  // Render Scope Hierarchy recursively
  const renderScopeNode = (node: ScopeNode, depth = 0) => {
    const isExpanded = expandedScopes.has(node.fullName);
    const hasChildren = node.subScopes.size > 0 || node.signals.length > 0;

    return (
      <div key={node.fullName} className="select-none">
        <div 
          className="flex items-center gap-1 py-1 px-2 hover:bg-slate-800/40 cursor-pointer rounded text-[11px] font-mono"
          style={{ paddingLeft: `${depth * 10 + 8}px` }}
          onClick={() => {
            setSelectedScopePath(node.fullName);
            setExpandedScopes(prev => {
              const next = new Set(prev);
              if (next.has(node.fullName)) next.delete(node.fullName);
              else next.add(node.fullName);
              return next;
            });
          }}
        >
          {hasChildren ? (
            isExpanded ? <ChevronDown size={11} className="text-slate-500" /> : <ChevronRight size={11} className="text-slate-500" />
          ) : (
            <span className="w-3" />
          )}
          <Folder size={11} className="text-amber-500/80" />
          <span className={selectedScopePath === node.fullName ? 'text-sky-400 font-bold' : 'text-slate-300'}>{node.name}</span>
          <button 
            onClick={(e) => {
              e.stopPropagation();
              addAllSignalsInScope(node);
            }}
            className="ml-auto opacity-0 hover:opacity-100 p-0.5 bg-slate-900 border border-slate-700 rounded text-[8px] text-slate-400"
          >
            + Add All
          </button>
        </div>

        {isExpanded && (
          <div>
            {Array.from(node.subScopes.values()).map(sub => renderScopeNode(sub, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  // Selected Scope's signals list
  const currentScopeSignals = useMemo(() => {
    const collectSignals = (node: ScopeNode): WaveformSignal[] => {
      if (node.fullName === selectedScopePath) {
        return node.signals;
      }
      for (const sub of Array.from(node.subScopes.values())) {
        const found = collectSignals(sub);
        if (found.length > 0) return found;
      }
      return [];
    };
    return collectSignals(scopeTree);
  }, [scopeTree, selectedScopePath]);

  // Filter signals list based on search/query
  const filteredTreeSignals = useMemo(() => {
    if (!searchQuery.trim()) return currentScopeSignals;
    const q = searchQuery.toLowerCase();
    return signals.filter(s => s.name.toLowerCase().includes(q));
  }, [currentScopeSignals, searchQuery, signals]);

  const deltaT = cursorA !== null && cursorB !== null ? Math.abs(cursorB - cursorA) : null;
  const deltaFreq = deltaT ? (1000 / deltaT).toFixed(2) : null;

  return (
    <div className="flex-1 flex flex-col bg-[#060811] text-slate-300 h-full overflow-hidden select-none border border-slate-800 rounded-lg">
      
      {/* Top Studio Control Bar */}
      <div className="h-9 bg-[#030509] border-b border-slate-800/80 flex items-center justify-between px-3 shrink-0">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-200">Waveform Studio</span>
          </div>

          <div className="h-4 w-[1px] bg-slate-800" />
          
          {/* Radix Switcher */}
          <div className="flex items-center bg-slate-950 border border-slate-800 rounded p-0.5 text-[9px] font-bold">
            <span className="text-slate-500 px-1.5 flex items-center"><Hash size={9} className="mr-0.5" /> RADIX:</span>
            {(['hex', 'bin', 'dec', 'ascii'] as const).map(f => (
              <button
                key={f}
                onClick={() => setValueFormat(f)}
                className={`px-1.5 py-0.5 rounded-sm border-none cursor-pointer uppercase ${valueFormat === f ? 'bg-slate-800 text-sky-400' : 'bg-transparent text-slate-500 hover:text-slate-300'}`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {/* Marker & Delta Measurements */}
        <div className="flex items-center gap-3 text-[10px]">
          <div className="flex items-center gap-1">
            <span 
              className={`px-2 py-0.5 rounded cursor-pointer border ${activeCursor === 'A' ? 'bg-amber-500/20 text-amber-300 border-amber-400' : 'bg-slate-950 text-slate-400 border-slate-800'}`}
              onClick={() => setActiveCursor('A')}
            >
              Marker A: <b className="font-mono">{cursorA !== null ? `${cursorA} ns` : 'None'}</b>
            </span>
            <span 
              className={`px-2 py-0.5 rounded cursor-pointer border ${activeCursor === 'B' ? 'bg-indigo-500/20 text-indigo-300 border-indigo-400' : 'bg-slate-950 text-slate-400 border-slate-800'}`}
              onClick={() => setActiveCursor('B')}
            >
              Marker B: <b className="font-mono">{cursorB !== null ? `${cursorB} ns` : 'None'}</b>
            </span>
          </div>

          {deltaT !== null && (
            <div className="flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/10 text-sky-400 font-semibold border border-sky-400/20 font-mono">
              Δt = {deltaT.toFixed(1)} ns ({deltaFreq} MHz)
            </div>
          )}

          <button onClick={handleAddBookmark} 
            className="flex items-center gap-1 px-2 py-0.5 bg-slate-900 border border-slate-800 rounded hover:text-white text-slate-400 cursor-pointer"
          >
            <Bookmark size={11} className="text-purple-400" /> Book
          </button>

          {/* VCD Download */}
          <button
            onClick={handleDownloadVCD}
            disabled={signals.length === 0}
            title={signals.length === 0 ? 'Run simulation first to generate VCD' : 'Download VCD file'}
            className={`flex items-center gap-1 px-2 py-0.5 rounded border cursor-pointer transition-colors ${
              signals.length === 0
                ? 'text-slate-700 border-slate-900 cursor-not-allowed'
                : 'text-emerald-400 border-emerald-700/50 hover:bg-emerald-500/10 bg-slate-900'
            }`}
          >
            <Download size={11} /> .vcd
          </button>
        </div>

        {/* Zoom & Scroll Utilities */}
        <div className="flex items-center gap-1">
          <button onClick={handleZoomOut} className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded border-none bg-transparent cursor-pointer"><ZoomOut size={13} /></button>
          <button onClick={handleZoomIn} className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded border-none bg-transparent cursor-pointer"><ZoomIn size={13} /></button>
          <button onClick={handleResetZoom} className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded border-none bg-transparent cursor-pointer"><RotateCcw size={12} /></button>
          <button onClick={handleFitZoom} className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded border-none bg-transparent cursor-pointer"><Maximize size={12} /></button>
        </div>
      </div>

      {/* Main Studio Split Area */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* COLUMN 1: GTKWave-style Signal Tree Hierarchy */}
        <div className="w-64 border-r border-slate-800/80 bg-[#030509]/40 flex flex-col shrink-0">
          <div className="p-2 border-b border-slate-800 bg-[#030509] flex items-center bg-slate-900/10">
            <Search size={11} className="text-slate-500 mr-1.5" />
            <input 
              type="text"
              placeholder="Search Signal Tree..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-transparent border-none outline-none text-[10px] text-slate-300 w-full"
            />
          </div>
          
          {/* Top Half: Scopes */}
          <div className="flex-1 overflow-y-auto border-b border-slate-800/60 p-1.5">
            <div className="text-[9px] font-bold text-slate-500 uppercase tracking-widest px-2 mb-1">Module Scopes</div>
            {renderScopeNode(scopeTree)}
          </div>

          {/* Bottom Half: Variables in Scope */}
          <div className="h-48 overflow-y-auto p-1.5 flex flex-col bg-[#030509]/30">
            <div className="text-[9px] font-bold text-slate-500 uppercase tracking-widest px-2 mb-1">Signals in Scope</div>
            {filteredTreeSignals.map(sig => {
              const isChecked = sig.expanded !== false;
              const isFav = favorites.has(sig.name);
              return (
                <div key={sig.name} className="flex items-center justify-between py-0.5 px-2 hover:bg-slate-800/20 rounded font-mono text-[10px]">
                  <label className="flex items-center gap-1.5 cursor-pointer truncate">
                    <input 
                      type="checkbox" 
                      checked={isChecked}
                      onChange={() => toggleSignalVisibility(sig.name)}
                      className="rounded border-slate-700 bg-slate-950 accent-sky-500"
                    />
                    <span className="text-slate-350 truncate">{sig.name}</span>
                  </label>
                  
                  <button 
                    onClick={() => toggleFavorite(sig.name)}
                    className="p-0.5 bg-transparent border-none text-slate-550 hover:text-amber-400 cursor-pointer"
                  >
                    <Star size={10} fill={isFav ? '#fbbf24' : 'none'} className={isFav ? 'text-amber-400' : 'text-slate-500'} />
                  </button>
                </div>
              );
            })}
            {filteredTreeSignals.length === 0 && (
              <div className="text-[10px] text-slate-500 italic p-2">Select a scope above to view signals.</div>
            )}
          </div>
        </div>

        {/* COLUMN 2: Waveform Active List & Cursors Values */}
        <div className="w-48 border-r border-slate-850 bg-[#030509]/20 flex flex-col shrink-0">
          <div className="h-8 border-b border-slate-800 bg-[#030509] flex items-center justify-between px-3 shrink-0 text-[9px] font-bold text-slate-500 uppercase">
            <span>Name</span>
            <span>Val (A)</span>
          </div>

          <div className="flex-1 overflow-hidden" style={{ transform: `translateY(${-scrollTop}px)` }}>
            {visibleSignals.map((sig, idx) => {
              const val = cursorA !== null ? getSignalValueAt(sig, cursorA) : '-';
              const isBus = sig.name.includes('[') || sig.name.includes(':') || String(val).startsWith('b') || String(val).includes("'h");
              return (
                <div 
                  key={idx} 
                  className="h-7 px-3 flex items-center justify-between hover:bg-slate-800/10 text-[10px] font-mono shrink-0 border-b border-slate-900/30"
                >
                  <span className="truncate text-slate-300 font-medium" title={sig.hierarchy + '.' + sig.name}>{sig.name}</span>
                  <span className={`font-bold ${val === 1 || val === '1' ? 'text-emerald-400' : val === 0 || val === '0' ? 'text-slate-500' : 'text-sky-400'}`}>
                    {isBus ? formatBusVal(val, valueFormat) : val}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* COLUMN 3: Virtual Canvas Drawing viewport */}
        <div 
          ref={viewportRef}
          className="flex-1 h-full overflow-y-auto relative bg-[#04060c] scrollbar-thin"
          onScroll={handleScroll}
        >
          {/* Internal spacer to size native vertical scrollbar */}
          <div style={{ height: HEADER_HEIGHT + visibleSignals.length * ROW_HEIGHT }} className="absolute w-full pointer-events-none" />

          {/* Actual Canvas */}
          <canvas
            ref={canvasRef}
            className="absolute left-0 top-0 w-full h-full block cursor-ew-resize"
            onMouseDown={handleCanvasMouseDown}
            onMouseMove={handleCanvasMouseMove}
            onMouseUp={handleCanvasMouseUp}
            onMouseLeave={handleCanvasMouseUp}
          />
        </div>

      </div>

      {/* Footer Info */}
      <div className="h-6 bg-[#030509] border-t border-slate-800/60 px-3 flex items-center justify-between text-[10px] text-slate-500 shrink-0 font-bold">
        <span>Timescale: {durationNs} ns total span | Active Marker: {activeCursor}</span>
        <span className="text-slate-650">Engine: Canvas Logic Trace Studio v2.0</span>
      </div>

      {/* Empty State — overlay when no signals loaded */}
      {signals.length === 0 && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#060811]/90 z-10 pointer-events-none">
          <Activity size={40} className="text-slate-700 mb-4" strokeWidth={1} />
          <div className="text-slate-400 font-semibold text-sm">No Waveform Data</div>
          <div className="text-slate-600 text-[11px] mt-1 text-center max-w-xs">
            Click <span className="text-cyan-400 font-mono font-bold">Simulate</span> in the toolbar to generate signals.
            <br />VCD data will appear here after simulation completes.
          </div>
        </div>
      )}
    </div>
  );
};


// Helper: reconstruct minimal VCD from parsed signals (fallback for download)
function generateVCDFromSignals(signals: WaveformSignal[], durationNs: number): string {
  if (signals.length === 0) return '';
  const lines: string[] = [
    '$timescale 1ns $end',
    '$scope module top $end',
  ];
  signals.forEach((sig, i) => {
    const id = String.fromCharCode(33 + i); // ASCII printable
    lines.push(`$var wire ${sig.name.includes('[') ? 8 : 1} ${id} ${sig.name} $end`);
  });
  lines.push('$upscope $end', '$enddefinitions $end');
  
  // Collect all unique timestamps
  const times = new Set<number>();
  signals.forEach(sig => sig.values.forEach(v => times.add(v.time)));
  const sortedTimes = Array.from(times).sort((a, b) => a - b);
  
  sortedTimes.forEach(t => {
    lines.push(`#${t}`);
    signals.forEach((sig, i) => {
      const id = String.fromCharCode(33 + i);
      const entry = sig.values.find(v => v.time === t);
      if (entry) {
        const v = entry.val;
        if (typeof v === 'number') lines.push(`${v}${id}`);
        else lines.push(`${v} ${id}`);
      }
    });
  });
  lines.push(`#${durationNs}`);
  return lines.join('\n') + '\n';
}
