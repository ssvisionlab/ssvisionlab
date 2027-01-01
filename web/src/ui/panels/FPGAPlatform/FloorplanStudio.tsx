import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { ResourceParser, ResourceSummary, ResourceTreeNode } from '../../../core/tal/resourceParser';
import {
  ZoomIn,
  ZoomOut,
  Maximize,
  Search,
  Download,
  Folder,
  ChevronRight,
  ChevronDown,
  Layers,
  PanelLeft,
  Table2,
  Grid
} from 'lucide-react';

interface DeviceTile {
  x: number;
  y: number;
  type: 'CLB' | 'BRAM' | 'DSP' | 'IOB' | 'CLOCK_BUF';
  region: string;
  utilization: number;
  assignedModule?: string;
}

export const FloorplanStudio: React.FC = () => {
  const { project, setSelectedSignal } = useFPGAContext();

  const [resources, setResources] = useState<ResourceSummary>({
    lutsUsed: 0, lutsTotal: 20800,
    ffsUsed: 0, ffsTotal: 41600,
    dspsUsed: 0, dspsTotal: 90,
    bramsUsed: 0, bramsTotal: 50,
    iobsUsed: 0, iobsTotal: 106,
    bufgsUsed: 0, bufgsTotal: 32,
    powerEstimateWatts: 0.12,
    tree: { name: 'top', fullName: 'top', luts: 0, ffs: 0, dsps: 0, brams: 0, percentArea: 0, subNodes: [] }
  });

  const [selectedModuleName, setSelectedModuleName] = useState<string>('top');
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set(['top']));
  const [scale, setScale] = useState(0.95);
  const [position, setPosition] = useState({ x: 24, y: 24 });
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState<'name' | 'luts' | 'ffs' | 'percentArea'>('percentArea');
  const [sortAsc, setSortAsc] = useState(false);

  // Mobile segmented switcher & desktop collapsible sidebars
  const [mobilePane, setMobilePane] = useState<'map' | 'tree' | 'table'>('map');
  const [showTree, setShowTree] = useState(true);
  const [showTable, setShowTable] = useState(true);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const isDragging = useRef(false);
  const didDrag = useRef(false);
  const lastPointerPos = useRef({ x: 0, y: 0 });
  const activeTouchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStateRef = useRef<{
    startDist: number;
    startScale: number;
    worldX: number;
    worldY: number;
  } | null>(null);

  const TILE_SIZE = 10;
  const GRID_COLS = 40;
  const GRID_ROWS = 40;

  useEffect(() => {
    const el = canvasWrapRef.current;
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

  const deviceTiles = useMemo(() => {
    const tiles: DeviceTile[] = [];
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const regX = c < GRID_COLS / 2 ? 0 : 1;
        const regY = r < GRID_ROWS / 2 ? 0 : 1;
        const region = `X${regX}Y${regY}`;

        let type: DeviceTile['type'] = 'CLB';
        if (c === 0 || c === GRID_COLS - 1) type = 'IOB';
        else if (c === 10 || c === 30) type = 'BRAM';
        else if (c === 20) type = 'DSP';
        else if (r === 20 && c > 15 && c < 25) type = 'CLOCK_BUF';

        let utilization = 0;
        let assignedModule: string | undefined;

        if (type === 'CLB') {
          if (regX === 0 && regY === 0) {
            utilization = 0.65;
            assignedModule = 'top.u_adder';
          } else if (regX === 0 && regY === 1) {
            utilization = 0.4;
            assignedModule = 'top.u_control';
          } else if (regX === 1 && regY === 0) {
            utilization = 0.2;
            assignedModule = 'top.u_buffer_ram';
          }
        } else if (type === 'BRAM' && r > 10 && r < 30) {
          utilization = 0.8;
          assignedModule = 'top.u_buffer_ram';
        } else if (type === 'DSP' && r > 15 && r < 25) {
          utilization = 0.9;
          assignedModule = 'top.u_dsp_mult';
        }

        tiles.push({ x: c, y: r, type, region, utilization, assignedModule });
      }
    }
    return tiles;
  }, []);

  useEffect(() => {
    const reportFile = project
      ? Object.values(project.files).find(f => f.name.includes('utilization') || f.name.includes('synthesis') || f.name.endsWith('.rpt'))
      : null;
    setResources(ResourceParser.parse(reportFile ? reportFile.content : ''));
  }, [project]);

  const flatInstanceList = useMemo(() => {
    const list: Array<{ name: string; path: string; luts: number; ffs: number; dsps: number; brams: number; percentArea: number }> = [];
    const recurse = (node: ResourceTreeNode) => {
      list.push({
        name: node.name,
        path: node.fullName,
        luts: node.luts,
        ffs: node.ffs,
        dsps: node.dsps,
        brams: node.brams,
        percentArea: node.percentArea
      });
      node.subNodes.forEach(recurse);
    };
    recurse(resources.tree);
    return list;
  }, [resources]);

  const sortedInstances = useMemo(() => {
    let list = [...flatInstanceList];
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(item => item.path.toLowerCase().includes(q));
    }
    list.sort((a, b) => {
      const valA = a[sortField];
      const valB = b[sortField];
      if (typeof valA === 'string') {
        return sortAsc ? valA.localeCompare(valB as string) : (valB as string).localeCompare(valA);
      }
      return sortAsc ? (valA as number) - (valB as number) : (valB as number) - (valA as number);
    });
    return list;
  }, [flatInstanceList, searchQuery, sortField, sortAsc]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    canvasRef.current?.setPointerCapture(e.pointerId);
    if (e.pointerType === 'touch') {
      activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouchesRef.current.size === 2 && canvasRef.current) {
        const pts = Array.from(activeTouchesRef.current.values());
        const rect = canvasRef.current.getBoundingClientRect();
        const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
        const midY = (pts[0].y + pts[1].y) / 2 - rect.top;
        pinchStateRef.current = {
          startDist: Math.max(1, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
          startScale: scale,
          worldX: (midX - position.x) / scale,
          worldY: (midY - position.y) / scale,
        };
        isDragging.current = false;
        didDrag.current = true;
        return;
      }
    }
    isDragging.current = true;
    didDrag.current = false;
    lastPointerPos.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch' && activeTouchesRef.current.has(e.pointerId)) {
      activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouchesRef.current.size === 2 && pinchStateRef.current && canvasRef.current) {
        const pts = Array.from(activeTouchesRef.current.values());
        const rect = canvasRef.current.getBoundingClientRect();
        const curDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
        const midY = (pts[0].y + pts[1].y) / 2 - rect.top;
        const p = pinchStateRef.current;
        const nextScale = Math.min(4.0, Math.max(0.4, p.startScale * (curDist / p.startDist)));
        setScale(nextScale);
        setPosition({
          x: midX - p.worldX * nextScale,
          y: midY - p.worldY * nextScale,
        });
        return;
      }
    }
    if (!isDragging.current) return;
    const dx = e.clientX - lastPointerPos.current.x;
    const dy = e.clientY - lastPointerPos.current.y;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) didDrag.current = true;
    setPosition(prev => ({ x: prev.x + dx, y: prev.y + dy }));
    lastPointerPos.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') {
      activeTouchesRef.current.delete(e.pointerId);
      if (activeTouchesRef.current.size < 2) {
        pinchStateRef.current = null;
      }
    }
    const wasDrag = didDrag.current;
    isDragging.current = false;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    if (!wasDrag && canvasRef.current && e.type !== 'pointercancel') {
      const rect = canvasRef.current.getBoundingClientRect();
      const clickX = (e.clientX - rect.left - position.x) / scale;
      const clickY = (e.clientY - rect.top - position.y) / scale;
      const colIdx = Math.floor(clickX / TILE_SIZE);
      const rowIdx = Math.floor(clickY / TILE_SIZE);
      if (colIdx >= 0 && colIdx < GRID_COLS && rowIdx >= 0 && rowIdx < GRID_ROWS) {
        const tile = deviceTiles.find(t => t.x === colIdx && t.y === rowIdx);
        if (tile?.assignedModule) {
          setSelectedModuleName(tile.assignedModule);
          setSelectedSignal(tile.assignedModule);
        }
      }
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const zoomFactor = 1.1;
    setScale(s => (e.deltaY < 0 ? Math.min(s * zoomFactor, 4.0) : Math.max(s / zoomFactor, 0.4)));
  };

  const handleResetView = () => {
    const w = canvasWrapRef.current?.clientWidth || 400;
    const h = canvasWrapRef.current?.clientHeight || 400;
    const fitScale = Math.max(0.4, Math.min(2.0, Math.min(w - 32, h - 32) / (GRID_COLS * TILE_SIZE)));
    setScale(fitScale);
    setPosition({
      x: (w - GRID_COLS * TILE_SIZE * fitScale) / 2,
      y: (h - GRID_ROWS * TILE_SIZE * fitScale) / 2
    });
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
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * position.x, dpr * position.y);

    ctx.fillStyle = '#060811';
    ctx.fillRect(-position.x / scale, -position.y / scale, width / scale, height / scale);

    ctx.fillStyle = '#0a0d18';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.fillRect(0, 0, GRID_COLS * TILE_SIZE, GRID_ROWS * TILE_SIZE);
    ctx.strokeRect(0, 0, GRID_COLS * TILE_SIZE, GRID_ROWS * TILE_SIZE);

    deviceTiles.forEach(tile => {
      const isSelected = selectedModuleName && tile.assignedModule === selectedModuleName;
      let tileColor = '#111827';
      if (tile.type === 'IOB') tileColor = '#7c2d12';
      else if (tile.type === 'BRAM') tileColor = '#451a03';
      else if (tile.type === 'DSP') tileColor = '#1e1b4b';
      else if (tile.type === 'CLOCK_BUF') tileColor = '#064e3b';

      ctx.fillStyle = tileColor;
      ctx.fillRect(tile.x * TILE_SIZE + 0.5, tile.y * TILE_SIZE + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);

      if (tile.utilization > 0) {
        ctx.fillStyle = `rgba(239, 68, 68, ${tile.utilization * 0.7})`;
        ctx.fillRect(tile.x * TILE_SIZE + 0.5, tile.y * TILE_SIZE + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
      }

      if (isSelected) {
        ctx.strokeStyle = '#06b6d4';
        ctx.lineWidth = 1;
        ctx.strokeRect(tile.x * TILE_SIZE, tile.y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      }
    });

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, (GRID_ROWS / 2) * TILE_SIZE);
    ctx.lineTo(GRID_COLS * TILE_SIZE, (GRID_ROWS / 2) * TILE_SIZE);
    ctx.moveTo((GRID_COLS / 2) * TILE_SIZE, 0);
    ctx.lineTo((GRID_COLS / 2) * TILE_SIZE, GRID_ROWS * TILE_SIZE);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('X0Y1', (GRID_COLS / 4) * TILE_SIZE, (GRID_ROWS / 4) * TILE_SIZE);
    ctx.fillText('X1Y1', (GRID_COLS * 3 / 4) * TILE_SIZE, (GRID_ROWS / 4) * TILE_SIZE);
    ctx.fillText('X0Y0', (GRID_COLS / 4) * TILE_SIZE, (GRID_ROWS * 3 / 4) * TILE_SIZE);
    ctx.fillText('X1Y0', (GRID_COLS * 3 / 4) * TILE_SIZE, (GRID_ROWS * 3 / 4) * TILE_SIZE);
  }, [scale, position, deviceTiles, selectedModuleName, viewportSize, mobilePane]);

  const renderResourceTree = (node: ResourceTreeNode, depth = 0) => {
    const isExpanded = expandedNodes.has(node.fullName);
    const hasChildren = node.subNodes.length > 0;
    const isSelected = selectedModuleName === node.fullName;

    return (
      <div key={node.fullName} className="select-none">
        <div
          onClick={() => {
            setSelectedModuleName(node.fullName);
            setSelectedSignal(node.fullName);
          }}
          className={`flex items-center gap-1.5 py-1.5 px-2 rounded cursor-pointer text-[11px] font-mono transition-colors ${
            isSelected ? 'bg-sky-500/15 text-sky-400 font-bold' : 'text-slate-300 hover:bg-slate-800/40'
          }`}
          style={{ paddingLeft: `${depth * 10 + 8}px` }}
        >
          {hasChildren ? (
            <button
              onClick={(e) => {
                e.stopPropagation();
                setExpandedNodes(prev => {
                  const next = new Set(prev);
                  if (next.has(node.fullName)) next.delete(node.fullName);
                  else next.add(node.fullName);
                  return next;
                });
              }}
              className="p-0.5 bg-transparent border-none text-slate-500 hover:text-white cursor-pointer"
            >
              {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </button>
          ) : (
            <span className="w-4" />
          )}
          <Folder size={12} className="text-amber-500/80 shrink-0" />
          <span className="truncate flex-1">{node.name}</span>
          <span className="text-[10px] text-slate-500 font-bold tabular-nums">{node.percentArea}%</span>
        </div>
        {hasChildren && isExpanded && (
          <div>{node.subNodes.map(sub => renderResourceTree(sub, depth + 1))}</div>
        )}
      </div>
    );
  };

  const exportToCSV = () => {
    let csv = 'Instance Path,LUTs,FFs,DSPs,BRAMs,Contribution\n';
    flatInstanceList.forEach(item => {
      csv += `"${item.path}",${item.luts},${item.ffs},${item.dsps},${item.brams},${item.percentArea}%\n`;
    });
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `resource_utilization_${project?.name || 'project'}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 flex flex-col bg-[#060811] text-slate-300 h-full overflow-hidden select-none border border-slate-800 rounded-lg">
      {/* Compact Resource KPIs */}
      <div className="p-2.5 sm:p-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 bg-[#030509]/80 border-b border-slate-800/80 shrink-0 tabular-nums">
        {[
          { label: 'LUT', val: `${resources.lutsUsed}/${resources.lutsTotal}`, sub: `${((resources.lutsUsed / resources.lutsTotal) * 100).toFixed(1)}%`, color: 'text-sky-400' },
          { label: 'FF', val: `${resources.ffsUsed}/${resources.ffsTotal}`, sub: `${((resources.ffsUsed / resources.ffsTotal) * 100).toFixed(1)}%`, color: 'text-slate-400' },
          { label: 'DSP', val: `${resources.dspsUsed}/${resources.dspsTotal}`, sub: `${((resources.dspsUsed / resources.dspsTotal) * 100).toFixed(1)}%`, color: 'text-purple-400' },
          { label: 'BRAM', val: `${resources.bramsUsed}/${resources.bramsTotal}`, sub: `${((resources.bramsUsed / resources.bramsTotal) * 100).toFixed(1)}%`, color: 'text-amber-400' },
          { label: 'BUFG', val: `${resources.bufgsUsed}/${resources.bufgsTotal}`, sub: `${((resources.bufgsUsed / resources.bufgsTotal) * 100).toFixed(1)}%`, color: 'text-slate-400' },
          { label: 'Power', val: `${resources.powerEstimateWatts.toFixed(2)} W`, sub: 'est.', color: 'text-emerald-400' },
        ].map(stat => (
          <div key={stat.label} className="bg-[#0b0f19]/60 border border-slate-800/80 px-2.5 py-2 rounded-md">
            <div className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">{stat.label}</div>
            <div className="text-sm font-bold font-mono text-slate-100 truncate mt-0.5">{stat.val}</div>
            <div className={`text-[10px] font-mono ${stat.color}`}>{stat.sub}</div>
          </div>
        ))}
      </div>

      {/* Mobile View Switcher (< lg) */}
      <div className="lg:hidden h-12 bg-[#030509] border-b border-slate-800 px-2 flex items-center gap-1 shrink-0">
        {([
          { id: 'map', label: 'Map', icon: Grid },
          { id: 'tree', label: 'Tree', icon: Folder },
          { id: 'table', label: 'Table', icon: Table2 }
        ] as const).map(item => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              onClick={() => setMobilePane(item.id)}
              className={`flex-1 h-10 rounded-lg flex items-center justify-center gap-1.5 text-[11px] font-semibold border-none cursor-pointer transition-colors ${
                mobilePane === item.id ? 'bg-slate-800 text-sky-400' : 'bg-transparent text-slate-500'
              }`}
            >
              <Icon size={14} />
              {item.label}
            </button>
          );
        })}
        <button
          onClick={exportToCSV}
          title="Export CSV"
          aria-label="Export CSV"
          className="w-10 h-10 flex items-center justify-center rounded-lg text-sky-400 bg-transparent border-none cursor-pointer shrink-0"
        >
          <Download size={15} />
        </button>
      </div>

      {/* Responsive Split Workspace */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* Left Tree */}
        <div
          className={`${mobilePane === 'tree' ? 'flex w-full' : 'hidden'} ${
            showTree ? 'lg:flex lg:w-56' : 'lg:hidden'
          } lg:border-r border-slate-800/80 bg-[#030509]/40 flex-col shrink-0 min-h-0`}
        >
          <div className="p-2 border-b border-slate-800 bg-[#030509] flex items-center gap-1.5 shrink-0">
            <Search size={12} className="text-slate-500 shrink-0" />
            <input
              type="text"
              placeholder="Modules..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-transparent border-none outline-none text-xs text-slate-200 w-full"
            />
          </div>
          <div className="flex-1 overflow-y-auto p-2">{renderResourceTree(resources.tree)}</div>
          <div className="hidden lg:block p-2 border-t border-slate-800 shrink-0">
            <button
              onClick={exportToCSV}
              className="w-full h-8 flex items-center justify-center gap-1.5 bg-slate-900 border border-slate-800 hover:bg-slate-800 text-[11px] font-semibold rounded text-slate-200 cursor-pointer"
            >
              <Download size={13} className="text-sky-400" />
              CSV
            </button>
          </div>
        </div>

        {/* Center Heatmap Canvas */}
        <div
          className={`${mobilePane === 'map' ? 'flex' : 'hidden'} lg:flex flex-1 flex-col relative min-w-0 min-h-0`}
        >
          <div className="h-9 bg-[#030509] border-b border-slate-800/80 px-2 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                onClick={() => setShowTree(v => !v)}
                className={`hidden lg:flex w-7 h-7 items-center justify-center rounded border cursor-pointer ${
                  showTree ? 'bg-sky-500/15 text-sky-400 border-sky-500/30' : 'bg-transparent text-slate-400 border-transparent hover:bg-slate-800'
                }`}
                title="Toggle tree"
                aria-label="Toggle tree"
              >
                <PanelLeft size={14} />
              </button>
              <Layers size={13} className="text-sky-400 shrink-0" />
              <span className="text-xs font-mono font-bold text-sky-400 truncate">{selectedModuleName}</span>
            </div>
            <button
              onClick={() => setShowTable(v => !v)}
              className={`hidden lg:flex w-7 h-7 items-center justify-center rounded border cursor-pointer ${
                showTable ? 'bg-sky-500/15 text-sky-400 border-sky-500/30' : 'bg-transparent text-slate-400 border-transparent hover:bg-slate-800'
              }`}
              title="Toggle table"
              aria-label="Toggle table"
            >
              <Table2 size={14} />
            </button>
          </div>

          <div ref={canvasWrapRef} className="flex-1 w-full h-full relative overflow-hidden bg-[#04060c] min-h-0">
            <canvas
              ref={canvasRef}
              className="w-full h-full block cursor-grab active:cursor-grabbing touch-none"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheel}
            />

            {/* Floating Legend */}
            <div className="absolute bottom-3 left-3 flex gap-2 px-2.5 py-1.5 bg-[#0d1117]/95 border border-slate-800 rounded-md text-[10px] font-mono items-center pointer-events-none">
              <div className="flex items-center gap-1"><div className="w-2.5 h-2.5 bg-[#111827] border border-slate-700" /><span>0%</span></div>
              <div className="flex items-center gap-1"><div className="w-2.5 h-2.5 bg-red-500/35" /><span>20%</span></div>
              <div className="flex items-center gap-1"><div className="w-2.5 h-2.5 bg-red-500/65" /><span>50%</span></div>
              <div className="flex items-center gap-1"><div className="w-2.5 h-2.5 bg-red-500" /><span>90%</span></div>
            </div>

            {/* Floating Zoom Controls */}
            <div className="absolute bottom-3 right-3 flex bg-[#0d1117]/95 border border-slate-800 rounded-md shadow-lg z-10">
              <button
                className="w-11 h-11 sm:w-9 sm:h-9 flex items-center justify-center text-slate-400 hover:text-white bg-transparent border-none cursor-pointer touch-manipulation"
                onClick={() => setScale(s => Math.max(s * 0.8, 0.4))}
                title="Zoom out"
                aria-label="Zoom out"
              >
                <ZoomOut size={16} />
              </button>
              <button
                className="w-11 h-11 sm:w-9 sm:h-9 flex items-center justify-center text-slate-400 hover:text-white bg-transparent border-none cursor-pointer touch-manipulation"
                onClick={() => setScale(s => Math.min(s * 1.2, 4.0))}
                title="Zoom in"
                aria-label="Zoom in"
              >
                <ZoomIn size={16} />
              </button>
              <button
                className="w-11 h-11 sm:w-9 sm:h-9 flex items-center justify-center text-slate-400 hover:text-white bg-transparent border-none cursor-pointer touch-manipulation"
                onClick={handleResetView}
                title="Fit map"
                aria-label="Fit map"
              >
                <Maximize size={16} />
              </button>
            </div>
          </div>
        </div>

        {/* Right Table */}
        <div
          className={`${mobilePane === 'table' ? 'flex w-full' : 'hidden'} ${
            showTable ? 'lg:flex lg:w-72' : 'lg:hidden'
          } lg:border-l border-slate-800/80 flex-col bg-[#030509]/30 shrink-0 min-h-0`}
        >
          <div className="h-9 border-b border-slate-800 bg-[#030509] flex items-center px-3 text-[10px] font-bold text-slate-400 uppercase tracking-wider shrink-0">
            Instances
          </div>
          <div className="flex-1 overflow-auto p-2 scrollbar-thin">
            <table className="w-full border-collapse text-left font-mono text-[11px] tabular-nums">
              <thead>
                <tr className="border-b border-slate-800 text-slate-500 uppercase text-[9px]">
                  <th className="pb-2 cursor-pointer hover:text-white" onClick={() => { setSortField('name'); setSortAsc(!sortAsc); }}>Mod</th>
                  <th className="pb-2 cursor-pointer hover:text-white text-right" onClick={() => { setSortField('luts'); setSortAsc(!sortAsc); }}>LUT</th>
                  <th className="pb-2 cursor-pointer hover:text-white text-right" onClick={() => { setSortField('ffs'); setSortAsc(!sortAsc); }}>FF</th>
                  <th className="pb-2 cursor-pointer hover:text-white text-right" onClick={() => { setSortField('percentArea'); setSortAsc(!sortAsc); }}>%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/40 text-slate-300">
                {sortedInstances.map(item => (
                  <tr
                    key={item.path}
                    onClick={() => {
                      setSelectedModuleName(item.path);
                      setSelectedSignal(item.path);
                    }}
                    className={`hover:bg-slate-800/30 cursor-pointer ${selectedModuleName === item.path ? 'bg-sky-500/15 text-sky-400 font-bold' : ''}`}
                  >
                    <td className="py-2 truncate max-w-[110px]" title={item.path}>{item.name}</td>
                    <td className="py-2 text-right">{item.luts}</td>
                    <td className="py-2 text-right">{item.ffs}</td>
                    <td className="py-2 text-right text-sky-400 font-semibold">{item.percentArea}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
export default FloorplanStudio;
