import React, { useState, useRef, useEffect } from 'react';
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
  Info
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

  const timelineRef = useRef<HTMLDivElement>(null);
  const isDragging = useRef(false);
  const startDragX = useRef(0);
  const startScrollOffset = useRef(0);

  useEffect(() => {
    setSignals(initialSignals);
  }, [initialSignals]);

  const handleZoomIn = () => setZoom(z => Math.min(z * 1.5, 10));
  const handleZoomOut = () => setZoom(z => Math.max(z / 1.5, 0.2));
  const handleResetZoom = () => setZoom(1.5);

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

  // Timeline mouse handlers for scrolling and cursor selection
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button === 1 || e.shiftKey) {
      // Middle click or shift click for drag scrolling
      isDragging.current = true;
      startDragX.current = e.clientX;
      startScrollOffset.current = scrollOffset;
    } else {
      // Regular click to set cursor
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

  // Helper to determine active value of a signal at a given time point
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

  // Render digital wave segments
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

      if (typeof pt.val === 'string' && pt.val.startsWith('4\'h')) {
        // Multi-bit bus: render hexagon crossover shape
        paths.push(
          <g key={i}>
            {/* Hexagon outline */}
            <polygon 
              points={`${xStart},${height/2 + yOffset} ${xStart + 4},2 ${xEnd - 4},2 ${xEnd},${height/2 + yOffset} ${xEnd - 4},${height+2} ${xStart + 4},${height+2}`}
              fill="rgba(56, 189, 248, 0.08)"
              stroke="#38bdf8"
              strokeWidth="1.2"
            />
            {/* Hex value text */}
            {xEnd - xStart > 30 && (
              <text 
                x={(xStart + xEnd) / 2} 
                y={height/2 + 5 + yOffset} 
                fontSize="8" 
                fill="#e2e8f0" 
                textAnchor="middle" 
                className="font-mono"
              >
                {pt.val}
              </text>
            )}
          </g>
        );
      } else {
        // Single bit high/low: standard digital square wave
        paths.push(
          <g key={i}>
            {/* Transition line */}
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
            {/* Horizontal state line */}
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

  // Delta calculation
  const deltaT = cursorA !== null && cursorB !== null ? Math.abs(cursorB - cursorA) : null;
  const deltaFreq = deltaT ? (1000 / deltaT).toFixed(2) : null; // in MHz

  return (
    <div className="flex-1 flex flex-col bg-[#070a13] text-slate-300 h-full overflow-hidden select-none">
      {/* Top Toolbar */}
      <div className="h-9 bg-[#04060a] border-b border-slate-800 flex items-center justify-between px-3 shrink-0">
        <div className="flex items-center gap-2">
          <SlidersHorizontal size={14} className="text-sky-400" />
          <span className="text-xs font-bold uppercase tracking-wider text-slate-200">Behavioral Simulation Waveform Viewer</span>
        </div>

        {/* Cursor Info Display */}
        <div className="flex items-center gap-4 text-[10px]">
          <div className="flex items-center gap-1.5">
            <span className={`px-1.5 py-0.5 rounded cursor-pointer border ${activeCursor === 'A' ? 'bg-amber-500/20 text-amber-300 border-amber-400' : 'bg-slate-900 text-slate-400 border-slate-800'}`} onClick={() => setActiveCursor('A')}>
              Marker A: <b className="font-mono">{cursorA !== null ? `${cursorA} ns` : 'None'}</b>
            </span>
            <span className={`px-1.5 py-0.5 rounded cursor-pointer border ${activeCursor === 'B' ? 'bg-indigo-500/20 text-indigo-300 border-indigo-400' : 'bg-slate-900 text-slate-400 border-slate-800'}`} onClick={() => setActiveCursor('B')}>
              Marker B: <b className="font-mono">{cursorB !== null ? `${cursorB} ns` : 'None'}</b>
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
          <button onClick={handleZoomOut} className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded border-none bg-transparent cursor-pointer" title="Zoom Out"><ZoomOut size={14} /></button>
          <button onClick={handleZoomIn} className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded border-none bg-transparent cursor-pointer" title="Zoom In"><ZoomIn size={14} /></button>
          <button onClick={handleResetZoom} className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded border-none bg-transparent cursor-pointer" title="Reset Zoom to 1.5x"><RotateCcw size={13} /></button>
          <div className="h-3.5 w-[1px] bg-slate-800 mx-1"></div>
          <button onClick={handleScrollLeft} className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded border-none bg-transparent cursor-pointer" title="Scroll Left"><MoveLeft size={14} /></button>
          <button onClick={handleScrollRight} className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded border-none bg-transparent cursor-pointer" title="Scroll Right"><MoveRight size={14} /></button>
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
          <div className="flex-1 flex flex-col divide-y divide-slate-900/50">
            {signals.map((sig, idx) => {
              const valA = cursorA !== null ? getValueAtTime(sig, cursorA) : '-';
              const isBus = sig.name.includes('[') || sig.name.includes(':');

              return (
                <div key={idx} className="h-10 px-2.5 flex items-center justify-between hover:bg-slate-850/50 text-xs group relative">
                  <div className="flex items-center gap-1.5 font-mono font-medium truncate text-slate-300">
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
                              title="Move Signal Up"
                            >
                              <ChevronUp size={9} />
                            </button>
                          )}
                          {idx < signals.length - 1 && (
                            <button 
                              onClick={() => moveSignal(idx, 'down')}
                              className="p-0 text-slate-500 hover:text-sky-400 bg-transparent border-none cursor-pointer leading-none flex items-center justify-center"
                              title="Move Signal Down"
                            >
                              <ChevronDown size={9} />
                            </button>
                          )}
                        </div>
                      </span>
                    )}
                    <span className="truncate" title={sig.hierarchy + '.' + sig.name}>{sig.name}</span>
                  </div>
                  <span className={`font-mono text-[10px] font-bold ${valA === '1' || valA === 1 ? 'text-emerald-400' : valA === '0' || valA === 0 ? 'text-slate-500' : 'text-sky-400'}`}>
                    {valA}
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
            {/* Division Ticks */}
            {Array.from({ length: Math.ceil(durationNs / 50) + 1 }).map((_, i) => {
              const tickTime = i * 50;
              const tickX = tickTime * zoom;
              if (tickX > durationNs * zoom) return null;

              return (
                <div key={i} className="absolute top-0 bottom-0 border-l border-slate-800/60 font-mono text-[9px] text-slate-500 font-bold pt-1.5 pl-1 select-none">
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
            {signals.map((sig, idx) => (
              <div 
                key={idx} 
                className="h-10 border-b border-slate-900 relative"
                style={{ width: durationNs * zoom }}
              >
                {/* Visual horizontal guide lines */}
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
        <div className="flex items-center gap-1 text-slate-600">
          <Sparkles size={10} />
          <span>VCD Logic Trace Kernel v1.2</span>
        </div>
      </div>
    </div>
  );
};
