import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Maximize,
  Search,
  Bookmark,
  Folder,
  ChevronRight,
  ChevronDown,
  Star,
  Download,
  Activity,
  PanelLeft,
  X,
  Plus
} from 'lucide-react';
import { WaveformSignal } from './types';
import { useFPGAContextSafe } from '../../workspaces/fpga/FPGAWorkbenchContext';

export interface WaveformViewerProps {
  signals?: WaveformSignal[];
  durationNs?: number;
}

interface ScopeNode {
  name: string;
  fullName: string;
  subScopes: Map<string, ScopeNode>;
  signals: WaveformSignal[];
}

export const WaveformViewer: React.FC<WaveformViewerProps> = (props) => {
  const ctx = useFPGAContextSafe();
  const [localSignals, setLocalSignals] = useState<WaveformSignal[]>(props.signals ?? []);

  useEffect(() => {
    if (props.signals !== undefined) {
      const next = props.signals;
      setLocalSignals((prev) => (prev === next ? prev : next));
    }
  }, [props.signals]);

  const signals: WaveformSignal[] = props.signals !== undefined
    ? localSignals
    : (ctx?.waveformSignals ?? []);
  const setSignals: React.Dispatch<React.SetStateAction<WaveformSignal[]>> = props.signals !== undefined
    ? setLocalSignals
    : ((ctx?.setWaveformSignals as React.Dispatch<React.SetStateAction<WaveformSignal[]>>) ?? (() => {}));
  const durationNs = props.durationNs ?? ctx?.waveformDurationNs ?? 1000;
  const vcdContent = ctx?.vcdContent ?? '';
  const project = ctx?.project ?? null;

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

  const [zoom, setZoom] = useState(2.0);
  const [scrollOffset, setScrollOffset] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });

  const [cursorA, setCursorA] = useState<number | null>(50);
  const [cursorB, setCursorB] = useState<number | null>(150);
  const [activeCursor, setActiveCursor] = useState<'A' | 'B'>('A');
  const [bookmarks, setBookmarks] = useState<number[]>([]);

  const [valueFormat, setValueFormat] = useState<'hex' | 'bin' | 'dec' | 'ascii'>('hex');
  const [searchQuery, setSearchQuery] = useState('');

  const [showTree, setShowTree] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false
  );
  const [selectedScopePath, setSelectedScopePath] = useState<string>('');
  const [expandedScopes, setExpandedScopes] = useState<Set<string>>(new Set(['top']));
  const [favorites, setFavorites] = useState<Set<string>>(new Set());

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);

  const ROW_HEIGHT = 32;
  const HEADER_HEIGHT = 32;

  // Track viewport size for crisp redraws on mobile/resize/drawer toggles
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        const nextW = Math.floor(entry.contentRect.width);
        const nextH = Math.floor(entry.contentRect.height);
        setViewportSize((prev) =>
          prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH }
        );
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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

  const visibleSignals = useMemo(() => signals.filter(s => s.expanded !== false), [signals]);

  const handleZoomIn = () => setZoom(z => Math.min(z * 1.3, 50));
  const handleZoomOut = () => setZoom(z => Math.max(z / 1.3, 0.05));
  const handleResetZoom = () => setZoom(2.0);
  const handleFitZoom = () => {
    if (canvasRef.current) {
      const w = Math.max(100, canvasRef.current.clientWidth - 24);
      setZoom(Math.max(0.05, w / durationNs));
      setScrollOffset(0);
    }
  };

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  };

  const isDragging = useRef(false);
  const startDragX = useRef(0);
  const startScrollOffset = useRef(0);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (y < HEADER_HEIGHT) {
      const timeNs = Math.max(0, Math.min((x + scrollOffset) / zoom, durationNs));
      if (activeCursor === 'A') {
        setCursorA(Math.round(timeNs * 10) / 10);
      } else {
        setCursorB(Math.round(timeNs * 10) / 10);
      }
    } else {
      isDragging.current = true;
      startDragX.current = e.clientX;
      startScrollOffset.current = scrollOffset;
      canvas.setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDragging.current) return;
    const deltaX = e.clientX - startDragX.current;
    setScrollOffset(Math.max(0, startScrollOffset.current - deltaX));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    isDragging.current = false;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture already released
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#060811';
    ctx.fillRect(0, 0, width, height);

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

      ctx.beginPath();
      ctx.moveTo(x, HEADER_HEIGHT);
      ctx.lineTo(x, height);
      ctx.stroke();

      ctx.fillText(`${t}ns`, x + 3, 18);
    }

    // Header divider
    ctx.strokeStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(0, HEADER_HEIGHT);
    ctx.lineTo(width, HEADER_HEIGHT);
    ctx.stroke();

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

    const viewportHeight = height - HEADER_HEIGHT;
    const startIdx = Math.floor(scrollTop / ROW_HEIGHT);
    const endIdx = Math.min(visibleSignals.length - 1, Math.floor((scrollTop + viewportHeight) / ROW_HEIGHT));

    for (let i = startIdx; i <= endIdx; i++) {
      const sig = visibleSignals[i];
      const yRow = HEADER_HEIGHT + (i * ROW_HEIGHT) - scrollTop;

      ctx.fillStyle = i % 2 === 0 ? 'rgba(30, 41, 59, 0.05)' : 'rgba(30, 41, 59, 0.14)';
      ctx.fillRect(0, yRow, width, ROW_HEIGHT);

      const pts = sig.values;
      if (pts.length === 0) continue;

      ctx.save();
      const renderHeight = 18;
      const yOffset = yRow + 7;

      for (let j = 0; j < pts.length; j++) {
        const pt = pts[j];
        const nextTime = j < pts.length - 1 ? pts[j + 1].time : durationNs;
        const xStart = pt.time * zoom - scrollOffset;
        const xEnd = nextTime * zoom - scrollOffset;
        if (xEnd < 0 || xStart > width) continue;

        const isBus = String(pt.val).startsWith('b') || String(pt.val).startsWith('B') || String(pt.val).includes("'h");

        if (isBus) {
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

          if (xEnd - xStart > 40) {
            ctx.fillStyle = '#e2e8f0';
            ctx.font = '9px monospace';
            ctx.textAlign = 'center';
            ctx.fillText(formatBusVal(pt.val, valueFormat), (xStart + xEnd) / 2, yOffset + 12);
          }
        } else {
          const isHigh = pt.val === 1 || pt.val === '1';
          const yVal = isHigh ? yOffset : yOffset + renderHeight;

          ctx.strokeStyle = '#10b981';
          ctx.lineWidth = 2;

          ctx.beginPath();
          ctx.moveTo(Math.max(0, xStart), yVal);
          ctx.lineTo(Math.min(width, xEnd), yVal);
          ctx.stroke();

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
        ctx.fillRect(xA - 6, 0, 12, 11);
        ctx.fillStyle = '#000';
        ctx.font = 'bold 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('A', xA, 9);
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
        ctx.fillRect(xB - 6, 0, 12, 11);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('B', xB, 9);
      }
    }
  }, [zoom, scrollOffset, scrollTop, cursorA, cursorB, bookmarks, visibleSignals, valueFormat, durationNs, viewportSize]);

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
      if (pt.time <= time) currentVal = pt.val;
      else break;
    }
    return currentVal;
  };

  const toggleSignalVisibility = (sigName: string) => {
    setSignals(prev => prev.map(s => (s.name === sigName ? { ...s, expanded: s.expanded === false } : s)));
  };

  const addAllSignalsInScope = (scope: ScopeNode) => {
    const names = new Set(scope.signals.map(s => s.name));
    setSignals(prev => prev.map(s => (names.has(s.name) || s.hierarchy === scope.fullName ? { ...s, expanded: true } : s)));
  };

  const toggleFavorite = (name: string) => {
    setFavorites(prev => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const handleAddBookmark = () => {
    const activeTime = activeCursor === 'A' ? cursorA : cursorB;
    if (activeTime !== null && !bookmarks.includes(activeTime)) {
      setBookmarks(prev => [...prev, activeTime].sort((a, b) => a - b));
    }
  };

  const renderScopeNode = (node: ScopeNode, depth = 0) => {
    const isExpanded = expandedScopes.has(node.fullName);
    const hasChildren = node.subScopes.size > 0 || node.signals.length > 0;

    return (
      <div key={node.fullName} className="select-none">
        <div
          className="flex items-center gap-1.5 py-1.5 px-2 group hover:bg-slate-800/40 cursor-pointer rounded text-[11px] font-mono"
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
            isExpanded ? <ChevronDown size={12} className="text-slate-500" /> : <ChevronRight size={12} className="text-slate-500" />
          ) : (
            <span className="w-3" />
          )}
          <Folder size={12} className="text-amber-500/80 shrink-0" />
          <span className={`truncate ${selectedScopePath === node.fullName ? 'text-sky-400 font-bold' : 'text-slate-300'}`}>
            {node.name}
          </span>
          <button
            onClick={(e) => {
              e.stopPropagation();
              addAllSignalsInScope(node);
            }}
            title="Show all signals"
            aria-label="Show all signals"
            className="ml-auto p-1 opacity-70 lg:opacity-0 lg:group-hover:opacity-100 bg-slate-900 border border-slate-700 rounded text-slate-300 hover:text-white cursor-pointer"
          >
            <Plus size={10} />
          </button>
        </div>

        {isExpanded && (
          <div>{Array.from(node.subScopes.values()).map(sub => renderScopeNode(sub, depth + 1))}</div>
        )}
      </div>
    );
  };

  const currentScopeSignals = useMemo(() => {
    const collectSignals = (node: ScopeNode): WaveformSignal[] => {
      if (node.fullName === selectedScopePath) return node.signals;
      for (const sub of Array.from(node.subScopes.values())) {
        const found = collectSignals(sub);
        if (found.length > 0) return found;
      }
      return [];
    };
    return collectSignals(scopeTree);
  }, [scopeTree, selectedScopePath]);

  const filteredTreeSignals = useMemo(() => {
    if (!searchQuery.trim()) return currentScopeSignals;
    const q = searchQuery.toLowerCase();
    return signals.filter(s => s.name.toLowerCase().includes(q));
  }, [currentScopeSignals, searchQuery, signals]);

  const deltaT = cursorA !== null && cursorB !== null ? Math.abs(cursorB - cursorA) : null;
  const deltaFreq = deltaT && deltaT > 0 ? (1000 / deltaT).toFixed(1) : null;

  const treePanel = (
    <div className="flex flex-col h-full bg-[#030509] select-none">
      <div className="p-2 border-b border-slate-800 flex items-center gap-1.5 shrink-0">
        <Search size={12} className="text-slate-500 shrink-0" />
        <input
          type="text"
          placeholder="Signals..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="bg-transparent border-none outline-none text-xs text-slate-200 w-full"
        />
        <button
          onClick={() => setShowTree(false)}
          className="lg:hidden p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white bg-transparent border-none cursor-pointer"
          aria-label="Close signals"
        >
          <X size={14} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto border-b border-slate-800/60 p-1.5">
        <div className="text-[9px] font-bold text-slate-500 uppercase tracking-wider px-2 mb-1">Scopes</div>
        {renderScopeNode(scopeTree)}
      </div>

      <div className="h-44 overflow-y-auto p-1.5 flex flex-col shrink-0">
        <div className="text-[9px] font-bold text-slate-500 uppercase tracking-wider px-2 mb-1">Signals</div>
        {filteredTreeSignals.map(sig => {
          const isChecked = sig.expanded !== false;
          const isFav = favorites.has(sig.name);
          return (
            <div key={sig.name} className="flex items-center justify-between py-1 px-2 hover:bg-slate-800/30 rounded font-mono text-[11px]">
              <label className="flex items-center gap-2 cursor-pointer truncate">
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={() => toggleSignalVisibility(sig.name)}
                  className="rounded border-slate-700 bg-slate-950 accent-sky-500"
                />
                <span className="text-slate-300 truncate">{sig.name}</span>
              </label>
              <button
                onClick={() => toggleFavorite(sig.name)}
                aria-label="Favorite signal"
                className="p-1 bg-transparent border-none text-slate-500 hover:text-amber-400 cursor-pointer"
              >
                <Star size={11} fill={isFav ? '#fbbf24' : 'none'} className={isFav ? 'text-amber-400' : ''} />
              </button>
            </div>
          );
        })}
        {filteredTreeSignals.length === 0 && (
          <div className="text-[11px] text-slate-500 p-2">Select scope</div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex-1 flex flex-col bg-[#060811] text-slate-300 h-full overflow-hidden select-none border border-slate-800 rounded-lg relative">
      {/* Compact Icon-Driven Toolbar */}
      <div className="h-10 sm:h-9 bg-[#030509] border-b border-slate-800/80 flex items-center gap-2 px-2 shrink-0 overflow-x-auto scrollbar-none whitespace-nowrap">
        <button
          onClick={() => setShowTree(v => !v)}
          className={`w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center rounded border shrink-0 cursor-pointer transition-colors ${
            showTree
              ? 'bg-sky-500/15 text-sky-400 border-sky-500/30'
              : 'bg-transparent text-slate-400 border-transparent hover:bg-slate-800 hover:text-white'
          }`}
          title="Signals"
          aria-label="Toggle signals panel"
        >
          <PanelLeft size={14} />
        </button>

        <div className="h-4 w-px bg-slate-800 shrink-0" />

        {/* Radix */}
        <div className="flex items-center bg-slate-950 border border-slate-800 rounded p-0.5 text-[10px] font-bold shrink-0">
          {(['hex', 'bin', 'dec', 'ascii'] as const).map(f => (
            <button
              key={f}
              onClick={() => setValueFormat(f)}
              className={`px-2 py-0.5 rounded-sm border-none cursor-pointer uppercase ${
                valueFormat === f ? 'bg-slate-800 text-sky-400' : 'bg-transparent text-slate-500 hover:text-slate-300'
              }`}
            >
              {f === 'ascii' ? 'asc' : f}
            </button>
          ))}
        </div>

        <div className="h-4 w-px bg-slate-800 shrink-0" />

        {/* Cursors */}
        <div className="flex items-center gap-1 text-[10px] tabular-nums shrink-0">
          <button
            onClick={() => setActiveCursor('A')}
            className={`px-2 py-1 rounded cursor-pointer border font-mono ${
              activeCursor === 'A'
                ? 'bg-amber-500/20 text-amber-300 border-amber-400/60'
                : 'bg-slate-950 text-slate-400 border-slate-800'
            }`}
            title="Active cursor A"
          >
            A {cursorA !== null ? `${cursorA}ns` : '-'}
          </button>
          <button
            onClick={() => setActiveCursor('B')}
            className={`px-2 py-1 rounded cursor-pointer border font-mono ${
              activeCursor === 'B'
                ? 'bg-indigo-500/20 text-indigo-300 border-indigo-400/60'
                : 'bg-slate-950 text-slate-400 border-slate-800'
            }`}
            title="Active cursor B"
          >
            B {cursorB !== null ? `${cursorB}ns` : '-'}
          </button>
          {deltaT !== null && (
            <span className="px-2 py-1 text-sky-400 font-mono font-semibold">
              Δ {deltaT.toFixed(0)}ns{deltaFreq ? ` · ${deltaFreq}MHz` : ''}
            </span>
          )}
        </div>

        <div className="ml-auto flex items-center gap-1 shrink-0">
          <button
            onClick={handleAddBookmark}
            className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center rounded hover:bg-slate-800 text-purple-400 border-none bg-transparent cursor-pointer"
            title="Bookmark cursor"
            aria-label="Add bookmark"
          >
            <Bookmark size={14} />
          </button>
          <button
            onClick={handleDownloadVCD}
            disabled={signals.length === 0}
            title="Download VCD"
            aria-label="Download VCD"
            className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center rounded hover:bg-slate-800 text-emerald-400 disabled:text-slate-700 border-none bg-transparent cursor-pointer disabled:cursor-not-allowed"
          >
            <Download size={14} />
          </button>

          <div className="h-4 w-px bg-slate-800 mx-0.5 shrink-0" />

          <button
            onClick={handleZoomOut}
            className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center hover:bg-slate-800 text-slate-400 hover:text-white rounded border-none bg-transparent cursor-pointer"
            title="Zoom out"
            aria-label="Zoom out"
          >
            <ZoomOut size={14} />
          </button>
          <button
            onClick={handleZoomIn}
            className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center hover:bg-slate-800 text-slate-400 hover:text-white rounded border-none bg-transparent cursor-pointer"
            title="Zoom in"
            aria-label="Zoom in"
          >
            <ZoomIn size={14} />
          </button>
          <button
            onClick={handleResetZoom}
            className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center hover:bg-slate-800 text-slate-400 hover:text-white rounded border-none bg-transparent cursor-pointer"
            title="Reset zoom"
            aria-label="Reset zoom"
          >
            <RotateCcw size={13} />
          </button>
          <button
            onClick={handleFitZoom}
            className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center hover:bg-slate-800 text-slate-400 hover:text-white rounded border-none bg-transparent cursor-pointer"
            title="Fit waveform"
            aria-label="Fit waveform"
          >
            <Maximize size={13} />
          </button>
        </div>
      </div>

      {/* Main Split Viewport */}
      <div className="flex-1 flex overflow-hidden relative min-h-0">
        {/* Desktop Signal Tree */}
        {showTree && (
          <div className="hidden lg:flex w-56 border-r border-slate-800/80 flex-col shrink-0">
            {treePanel}
          </div>
        )}

        {/* Mobile/Tablet Signal Tree Drawer */}
        {showTree && (
          <div className="lg:hidden absolute inset-0 z-30 flex">
            <div className="w-64 max-w-[82%] h-full border-r border-slate-800 shadow-2xl">
              {treePanel}
            </div>
            <div
              className="flex-1 bg-black/50 backdrop-blur-[1px]"
              onClick={() => setShowTree(false)}
            />
          </div>
        )}

        {/* Active Signal List */}
        <div className="w-28 sm:w-36 lg:w-44 border-r border-slate-800 bg-[#030509]/40 flex flex-col shrink-0">
          <div className="h-8 border-b border-slate-800 bg-[#030509] flex items-center justify-between px-2.5 shrink-0 text-[9px] font-bold text-slate-500 uppercase">
            <span>Signal</span>
            <span>A</span>
          </div>

          <div className="flex-1 overflow-hidden">
            <div style={{ transform: `translateY(${-scrollTop}px)` }}>
              {visibleSignals.map((sig, idx) => {
                const val = cursorA !== null ? getSignalValueAt(sig, cursorA) : '-';
                const isBus = sig.name.includes('[') || sig.name.includes(':') || String(val).startsWith('b') || String(val).includes("'h");
                return (
                  <div
                    key={idx}
                    className="h-8 px-2.5 flex items-center justify-between gap-1.5 hover:bg-slate-800/20 text-[10px] font-mono shrink-0 border-b border-slate-900/40"
                  >
                    <span className="truncate text-slate-300" title={`${sig.hierarchy}.${sig.name}`}>{sig.name}</span>
                    <span className={`font-bold tabular-nums shrink-0 ${val === 1 || val === '1' ? 'text-emerald-400' : val === 0 || val === '0' ? 'text-slate-500' : 'text-sky-400'}`}>
                      {isBus ? formatBusVal(val, valueFormat) : val}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Waveform Canvas */}
        <div
          ref={viewportRef}
          className="flex-1 h-full overflow-y-auto relative bg-[#04060c] min-w-0 scrollbar-thin"
          onScroll={handleScroll}
        >
          <div style={{ height: HEADER_HEIGHT + visibleSignals.length * ROW_HEIGHT }} className="absolute w-full pointer-events-none" />
          <canvas
            ref={canvasRef}
            className="absolute left-0 top-0 w-full h-full block cursor-ew-resize touch-none"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          />
        </div>
      </div>

      {/* Empty State */}
      {signals.length === 0 && (
        <div className="absolute inset-x-0 bottom-0 top-10 sm:top-9 flex flex-col items-center justify-center bg-[#060811]/92 z-10 pointer-events-none gap-2">
          <Activity size={36} className="text-slate-700" strokeWidth={1.25} />
          <div className="text-slate-400 font-semibold text-xs">No waveform</div>
        </div>
      )}
    </div>
  );
};

function generateVCDFromSignals(signals: WaveformSignal[], durationNs: number): string {
  if (signals.length === 0) return '';
  const lines: string[] = [
    '$timescale 1ns $end',
    '$scope module top $end',
  ];
  signals.forEach((sig, i) => {
    const id = String.fromCharCode(33 + i);
    lines.push(`$var wire ${sig.name.includes('[') ? 8 : 1} ${id} ${sig.name} $end`);
  });
  lines.push('$upscope $end', '$enddefinitions $end');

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
