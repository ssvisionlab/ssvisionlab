import React, { useState, useRef, useEffect, useMemo } from 'react';
import { 
  ZoomIn, 
  ZoomOut, 
  MoveLeft, 
  MoveRight, 
  SlidersHorizontal,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  RotateCcw,
  Sparkles,
  Info,
  Maximize,
  Search,
  Hash
} from 'lucide-react';
import { WaveformSignal } from './types';

interface WaveformViewerProps {
  signals: WaveformSignal[];
  durationNs: number;
}

export const WaveformViewer: React.FC<WaveformViewerProps> = ({ signals: initialSignals, durationNs = 1000 }) => {
  const [signals, setSignals] = useState<WaveformSignal[]>(initialSignals);
  const [zoom, setZoom] = useState(1.5); // pixels per ns
  const [scrollOffset, setScrollOffset] = useState(0); // in pixels
  const [cursorA, setCursorA] = useState<number | null>(100); // ns
  const [cursorB, setCursorB] = useState<number | null>(250); // ns
  const [activeCursor, setActiveCursor] = useState<'A' | 'B'>('A');
  const [searchSignalQuery, setSearchSignalQuery] = useState('');
  const [valueFormat, setValueFormat] = useState<'hex' | 'bin' | 'dec' | 'ascii'>('hex');

  const timelineRef = useRef<HTMLDivElement>(null);
  const isDragging = useRef(false);
  const startDragX = useRef(0);
  const startScrollOffset = useRef(0);

  useEffect(() => {
    setSignals(initialSignals);
  }, [initialSignals]);

  const handleZoomIn = () => setZoom(z => Math.min(z * 1.5, 20));
  const handleZoomOut = () => setZoom(z => Math.max(z / 1.5, 0.1));
  const handleResetZoom = () => setZoom(1.5);
  
  // Fit waveform to width of view (F42)
  const handleFitZoom = () => {
    if (timelineRef.current) {
      const viewWidth = timelineRef.current.clientWidth - 10;
      setZoom(Math.max(0.1, viewWidth / durationNs));
      setScrollOffset(0);
    }
  };

  const moveSignal = (idx: number, direction: 'up' | 'down') => {
    setSignals(prev => {
      const next = [...prev];
      if (direction === 'up' && idx > 0) {
        const temp = next[idx];
        next[idx] = next[idx - 1];
        next[idx - 1] = temp;
      } else if (direction === 'down' && idx < next.length - 1) {
        const temp = next[idx];
        next[idx] = next[idx + 1];
        next[idx + 1] = temp;
      }
      return next;
    });
  };

  const handleScrollLeft = () => setScrollOffset(s => Math.max(0, s - 100));
  const handleScrollRight = () => setScrollOffset(s => s + 100);

  // Timeline mouse click/drag handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button === 1 || e.shiftKey) {
      isDragging.current = true;
      startDragX.current = e.clientX;
      startScrollOffset.current = scrollOffset;
    } else {
      updateCursorFromClick(e);
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isDragging.current) {
      const deltaX = e.clientX - startDragX.current;
      setScrollOffset(Math.max(0, startScrollOffset.current - deltaX));
    }
  };

  const handleMouseUp = () => {
    isDragging.current = false;
  };

  const updateCursorFromClick = (e: React.MouseEvent) => {
    if (!timelineRef.current) return;
    const rect = timelineRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left + scrollOffset;
    const timeNs = Math.max(0, Math.min(clickX / zoom, durationNs));
    
    if (activeCursor === 'A') {
      setCursorA(Math.round(timeNs * 10) / 10);
    } else {
      setCursorB(Math.round(timeNs * 10) / 10);
    }
  };

  const toggleSignalExpand = (idx: number) => {
    setSignals(prev => prev.map((sig, i) => {
      if (i === idx) {
        return { ...sig, expanded: !sig.expanded };
      }
      return sig;
    }));
  };

  // Helper to retrieve active raw signal value
  const getValueAtTime = (sig: WaveformSignal, time: number) => {
    const values = sig.values;
    if (values.length === 0) return 'Z';
    
    let activeVal: string | number = values[0].val;
    for (const pt of values) {
      if (pt.time <= time) {
        activeVal = pt.val;
      } else {
        break;
      }
    }
    return activeVal;
  };

  // Formatter for bus values (F41)
  const formatBusValue = (val: string | number, format: 'hex' | 'bin' | 'dec' | 'ascii') => {
    if (typeof val === 'number') {
      if (format === 'bin') return `b${val.toString(2)}`;
      if (format === 'hex') return `h${val.toString(16)}`;
      if (format === 'dec') return val.toString(10);
      if (format === 'ascii') return String.fromCharCode(val) || '?';
    }
    
    const strVal = String(val);
    if (strVal.startsWith('b') || strVal.startsWith('B')) {
      const binaryStr = strVal.substring(1);
      const intVal = parseInt(binaryStr, 2);
      if (isNaN(intVal)) return strVal;
      if (format === 'bin') return `b${binaryStr}`;
      if (format === 'hex') return `h${intVal.toString(16)}`;
      if (format === 'dec') return intVal.toString(10);
      if (format === 'ascii') return String.fromCharCode(intVal) || '?';
    }
    if (strVal.includes("'h") || strVal.includes("'H")) {
      const parts = strVal.split("'h");
      const hexStr = parts[1];
      const intVal = parseInt(hexStr, 16);
      if (isNaN(intVal)) return strVal;
      if (format === 'bin') return `b${intVal.toString(2)}`;
      if (format === 'hex') return `h${hexStr}`;
      if (format === 'dec') return intVal.toString(10);
      if (format === 'ascii') return String.fromCharCode(intVal) || '?';
    }
    return strVal;
  };

  // Format and render digital waves
  const renderWaveformPath = (sig: WaveformSignal) => {
    const pts = sig.values;
    if (pts.length === 0) return null;

    const paths = [];
    const height = 18;
    const yOffset = 10;
    
    let lastY = getValueAtTime(sig, 0) === '1' || getValueAtTime(sig, 0) === 1 ? 2 : height + 2;

    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i];
      const nextTime = i < pts.length - 1 ? pts[i + 1].time : durationNs;
      
      const xStart = pt.time * zoom;
      const xEnd = nextTime * zoom;
      const isHigh = pt.val === '1' || pt.val === 1 || String(pt.val).startsWith('4\'h') && pt.val !== '4\'h0';
      const yVal = isHigh ? 2 : height + 2;

      // Detect if multi-bit bus
      const isBus = String(pt.val).startsWith('b') || String(pt.val).startsWith('B') || String(pt.val).includes("'h");

      if (isBus) {
        // Multi-bit bus hexagon draw
        paths.push(
          <g key={i}>
            <polygon 
              points={`${xStart},${height/2 + yOffset} ${xStart + 3},2 ${xEnd - 3},2 ${xEnd},${height/2 + yOffset} ${xEnd - 3},${height+2} ${xStart + 3},${height+2}`}
              fill="rgba(56, 189, 248, 0.08)"
              stroke="#38bdf8"
              strokeWidth="1.2"
            />
            {xEnd - xStart > 30 && (
              <text 
                x={(xStart + xEnd) / 2} 
                y={height/2 + 5 + yOffset} 
                fontSize="8" 
                fill="#e2e8f0" 
                textAnchor="middle" 
                className="font-mono"
              >
                {formatBusValue(pt.val, valueFormat)}
              </text>
            )}
          </g>
        );
      } else {
        // Single bit high/low standard wave
        paths.push(
          <g key={i}>
            {xStart > 0 && (
              <line 
                x1={xStart} 
                y1={lastY + yOffset} 
                x2={xStart} 
                y2={yVal + yOffset} 
                stroke="#10b981" 
                strokeWidth="1.5" 
              />
            )}
            <line 
              x1={xStart} 
              y1={yVal + yOffset} 
              x2={xEnd} 
              y2={yVal + yOffset} 
              stroke="#10b981" 
              strokeWidth="1.8" 
              strokeLinecap="square"
            />
          </g>
        );
      }
      lastY = yVal;
    }

    return paths;
  };

  // Filter signals list based on search query (F43)
  const filteredSignals = useMemo(() => {
    if (!searchSignalQuery.trim()) return signals;
    const q = searchSignalQuery.toLowerCase();
    return signals.filter(s => s.name.toLowerCase().includes(q));
  }, [signals, searchSignalQuery]);

  const deltaT = cursorA !== null && cursorB !== null ? Math.abs(cursorB - cursorA) : null;
  const deltaFreq = deltaT ? (1000 / deltaT).toFixed(2) : null; // in MHz

  return (
    <div className="flex-1 flex flex-col bg-[#070a13] text-slate-300 h-full overflow-hidden select-none border border-slate-800 rounded-lg">
      
      {/* Top Toolbar */}
      <div className="h-9 bg-[#04060a] border-b border-slate-800 flex items-center justify-between px-3 shrink-0">
        <div className="flex items-center gap-2">
          <SlidersHorizontal size={14} className="text-sky-400" />
          <span className="text-xs font-bold uppercase tracking-wider text-slate-200">Simulation Waveform Visualizer</span>
        </div>

        {/* Search signal input */}
        <div className="flex items-center bg-slate-900 border border-slate-800 rounded px-2 py-0.5 ml-2">
          <Search size={11} className="text-slate-500 mr-1" />
          <input
            type="text"
            value={searchSignalQuery}
            onChange={(e) => setSearchSignalQuery(e.target.value)}
            placeholder="Search signals..."
            className="bg-transparent border-none outline-none text-[10px] text-slate-350 w-28 font-sans"
          />
        </div>

        {/* Signal Bus Radix select (F41) */}
        <div className="flex items-center bg-slate-900 border border-slate-800 rounded p-0.5 text-[9px] font-bold">
          <span className="text-slate-500 px-1 flex items-center"><Hash size={10} className="mr-0.5" /> RADIX:</span>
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

        {/* Cursor Delta Markers info display */}
        <div className="flex items-center gap-4 text-[10px]">
          <div className="flex items-center gap-1.5">
            <span className={`px-1.5 py-0.5 rounded cursor-pointer border ${activeCursor === 'A' ? 'bg-amber-500/20 text-amber-300 border-amber-400' : 'bg-slate-900 text-slate-400 border-slate-800'}`} onClick={() => setActiveCursor('A')}>
              Mkr A: <b className="font-mono">{cursorA !== null ? `${cursorA} ns` : 'None'}</b>
            </span>
            <span className={`px-1.5 py-0.5 rounded cursor-pointer border ${activeCursor === 'B' ? 'bg-indigo-500/20 text-indigo-300 border-indigo-400' : 'bg-slate-900 text-slate-400 border-slate-800'}`} onClick={() => setActiveCursor('B')}>
              Mkr B: <b className="font-mono">{cursorB !== null ? `${cursorB} ns` : 'None'}</b>
            </span>
          </div>

          {deltaT !== null && (
            <div className="flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/10 text-sky-400 font-semibold border border-sky-400/20 font-mono">
              Δt = {deltaT.toFixed(1)} ns ({deltaFreq} MHz)
            </div>
          )}
        </div>

        {/* View Controls */}
        <div className="flex items-center gap-1.5">
          <button onClick={handleZoomOut} className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded border-none bg-transparent cursor-pointer" title="Zoom Out"><ZoomOut size={13} /></button>
          <button onClick={handleZoomIn} className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded border-none bg-transparent cursor-pointer" title="Zoom In"><ZoomIn size={13} /></button>
          <button onClick={handleResetZoom} className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded border-none bg-transparent cursor-pointer" title="Reset Zoom"><RotateCcw size={12} /></button>
          <button onClick={handleFitZoom} className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded border-none bg-transparent cursor-pointer" title="Fit Zoom to Width"><Maximize size={12} /></button>
          <div className="h-3.5 w-[1px] bg-slate-800 mx-1"></div>
          <button onClick={handleScrollLeft} className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded border-none bg-transparent cursor-pointer" title="Scroll Left"><MoveLeft size={13} /></button>
          <button onClick={handleScrollRight} className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded border-none bg-transparent cursor-pointer" title="Scroll Right"><MoveRight size={13} /></button>
        </div>
      </div>

      {/* Main Waveform Grid Layout */}
      <div className="flex-1 flex overflow-hidden">
        {/* LEFT COLUMN: Signal list names and cursor values */}
        <div className="w-56 border-r border-slate-800 bg-[#04060a]/30 flex flex-col shrink-0">
          {/* Header */}
          <div className="h-8 border-b border-slate-800 bg-[#030509] flex items-center justify-between px-3 shrink-0 text-[10px] font-bold text-slate-500">
            <span>SIGNAL NAME</span>
            <span>VAL (A)</span>
          </div>
          {/* List items */}
          <div className="flex-1 flex flex-col divide-y divide-slate-900/50 overflow-y-auto">
            {filteredSignals.map((sig, idx) => {
              const valA = cursorA !== null ? getValueAtTime(sig, cursorA) : '-';
              const isBus = sig.name.includes('[') || sig.name.includes(':') || String(valA).startsWith('b') || String(valA).includes("'h");

              return (
                <div key={idx} className="h-10 px-2.5 flex items-center justify-between hover:bg-slate-850/50 text-xs group relative shrink-0">
                  <div className="flex items-center gap-1.5 font-mono font-medium truncate text-slate-350">
                    {isBus ? (
                      <button 
                        onClick={() => toggleSignalExpand(idx)}
                        className="p-0.5 text-slate-500 hover:text-slate-300 bg-transparent border-none cursor-pointer"
                      >
                        {sig.expanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                      </button>
                    ) : (
                      <span className="w-4 flex items-center justify-center">
                        <div className="flex flex-col opacity-0 group-hover:opacity-100 transition-opacity">
                          {idx > 0 && (
                            <button 
                              onClick={() => moveSignal(idx, 'up')}
                              className="p-0 text-slate-500 hover:text-sky-400 bg-transparent border-none cursor-pointer leading-none flex items-center justify-center"
                              title="Move Up"
                            >
                              <ChevronUp size={9} />
                            </button>
                          )}
                          {idx < signals.length - 1 && (
                            <button 
                              onClick={() => moveSignal(idx, 'down')}
                              className="p-0 text-slate-500 hover:text-sky-400 bg-transparent border-none cursor-pointer leading-none flex items-center justify-center"
                              title="Move Down"
                            >
                              <ChevronDown size={9} />
                            </button>
                          )}
                        </div>
                      </span>
                    )}
                    <span className="truncate" title={sig.hierarchy + '.' + sig.name}>{sig.name}</span>
                  </div>
                  
                  {/* Formatted logic values representation */}
                  <span className={`font-mono text-[10px] font-bold ${valA === '1' || valA === 1 ? 'text-emerald-400' : valA === '0' || valA === 0 ? 'text-slate-500' : 'text-sky-400'}`}>
                    {isBus ? formatBusValue(valA, valueFormat) : valA}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT COLUMN: Interactive waveform drawing */}
        <div 
          ref={timelineRef}
          className="flex-1 overflow-x-auto overflow-y-hidden relative bg-[#060810]/50 h-full scrollbar-thin cursor-crosshair"
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
        >
          {/* Timestamps marker line (Grid divisions) */}
          <div 
            className="h-8 border-b border-slate-800 bg-[#030509]/80 relative shrink-0"
            style={{ width: durationNs * zoom, transform: `translateX(${-scrollOffset}px)` }}
          >
            {Array.from({ length: Math.ceil(durationNs / 50) + 1 }).map((_, i) => {
              const tickTime = i * 50;
              const tickX = tickTime * zoom;
              if (tickX > durationNs * zoom) return null;

              return (
                <div key={i} className="absolute top-0 bottom-0 border-l border-slate-850/60 font-mono text-[9px] text-slate-500 font-bold pt-1.5 pl-1 select-none">
                  {tickTime} ns
                </div>
              );
            })}
          </div>

          {/* SVG Waveforms drawing canvas */}
          <div 
            className="relative"
            style={{ width: durationNs * zoom, transform: `translateX(${-scrollOffset}px)` }}
          >
            {filteredSignals.map((sig, idx) => (
              <div 
                key={idx} 
                className="h-10 border-b border-slate-900 relative"
                style={{ width: durationNs * zoom }}
              >
                <div className="absolute inset-x-0 top-1/2 border-t border-slate-800/10 pointer-events-none"></div>

                <svg 
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  style={{ width: durationNs * zoom }}
                >
                  {renderWaveformPath(sig)}
                </svg>
              </div>
            ))}

            {/* Vertical Marker Lines */}
            {cursorA !== null && (
              <div 
                className="absolute top-0 bottom-0 border-l-2 border-dashed border-amber-500/80 z-10 pointer-events-none"
                style={{ left: cursorA * zoom }}
              >
                <div className="absolute -top-32 left-1 bg-amber-500 text-[#1e1e1e] font-black font-mono text-[8px] px-1 rounded shadow-md">
                  A
                </div>
              </div>
            )}

            {cursorB !== null && (
              <div 
                className="absolute top-0 bottom-0 border-l-2 border-dashed border-indigo-500/80 z-10 pointer-events-none"
                style={{ left: cursorB * zoom }}
              >
                <div className="absolute -top-32 left-1 bg-indigo-500 text-white font-black font-mono text-[8px] px-1 rounded shadow-md">
                  B
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Helper text footer */}
      <div className="h-6 bg-[#030509] border-t border-slate-800/60 px-3 flex items-center justify-between text-[10px] text-slate-500 select-none shrink-0 font-bold">
        <div className="flex items-center gap-1">
          <Info size={10} className="text-slate-500" />
          <span>Click to place active Marker ({activeCursor}). Middle-click/Shift-click and drag to scroll.</span>
        </div>
        <div className="flex items-center gap-1 text-slate-650">
          <Sparkles size={10} />
          <span>VCD Logic Trace Kernel v1.2</span>
        </div>
      </div>
    </div>
  );
};
