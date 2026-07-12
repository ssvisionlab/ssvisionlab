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
  Sparkles
} from 'lucide-react';

interface DeviceTile {
  x: number;
  y: number;
  type: 'CLB' | 'BRAM' | 'DSP' | 'IOB' | 'CLOCK_BUF';
  region: string; // e.g. "X0Y0"
  utilization: number; // 0 to 1.0 (density)
  assignedModule?: string;
}

export const FloorplanStudio: React.FC = () => {
  const { project, setSelectedSignal } = useFPGAContext();
  
  // Resource states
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

  // UI Navigation states
  const [selectedModuleName, setSelectedModuleName] = useState<string>('top');
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set(['top']));
  const [scale, setScale] = useState(1.0);
  const [position, setPosition] = useState({ x: 40, y: 40 });
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState<'name' | 'luts' | 'ffs' | 'percentArea'>('percentArea');
  const [sortAsc, setSortAsc] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isDragging = useRef(false);
  const lastMousePos = useRef({ x: 0, y: 0 });

  const TILE_SIZE = 10;
  const GRID_COLS = 40;
  const GRID_ROWS = 40;

  // 1. Generate device layout fabric CLBs/DSPs/BRAMs
  const deviceTiles = useMemo(() => {
    const tiles: DeviceTile[] = [];
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        // Determine region
        const regX = c < GRID_COLS / 2 ? 0 : 1;
        const regY = r < GRID_ROWS / 2 ? 0 : 1;
        const region = `X${regX}Y${regY}`;

        // Determine cell types (CLB is main fabric, columns of BRAM & DSP, edges for IO)
        let type: DeviceTile['type'] = 'CLB';
        if (c === 0 || c === GRID_COLS - 1) {
          type = 'IOB';
        } else if (c === 10 || c === 30) {
          type = 'BRAM';
        } else if (c === 20) {
          type = 'DSP';
        } else if (r === 20 && c > 15 && c < 25) {
          type = 'CLOCK_BUF';
        }

        // Simulate local utilization overlays from synthesis
        let utilization = 0;
        let assignedModule = undefined;

        if (type === 'CLB') {
          if (regX === 0 && regY === 0) {
            utilization = 0.65; // high density
            assignedModule = 'top.u_adder';
          } else if (regX === 0 && regY === 1) {
            utilization = 0.40;
            assignedModule = 'top.u_control';
          } else if (regX === 1 && regY === 0) {
            utilization = 0.20;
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

  // 2. Load synthesis resources report
  useEffect(() => {
    const reportFile = project ? Object.values(project.files).find(f => f.name.includes('utilization') || f.name.includes('synthesis') || f.name.endsWith('.rpt')) : null;
    const parsed = ResourceParser.parse(reportFile ? reportFile.content : '');
    setResources(parsed);
  }, [project]);

  // Flattened explorer module list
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

  // Filter and sort explorer table
  const sortedInstances = useMemo(() => {
    let list = flatInstanceList;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(item => item.path.toLowerCase().includes(q));
    }

    list.sort((a, b) => {
      let valA = a[sortField];
      let valB = b[sortField];

      if (typeof valA === 'string') {
        return sortAsc 
          ? (valA as string).localeCompare(valB as string) 
          : (valB as string).localeCompare(valA as string);
      } else {
        return sortAsc
          ? (valA as number) - (valB as number)
          : (valB as number) - (valA as number);
      }
    });

    return list;
  }, [flatInstanceList, searchQuery, sortField, sortAsc]);

  // 3. Canvas Drag/Zoom Navigation Handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button === 0) {
      const rect = canvasRef.current!.getBoundingClientRect();
      const clickX = (e.clientX - rect.left - position.x) / scale;
      const clickY = (e.clientY - rect.top - position.y) / scale;

      // Check if clicked on a tile
      const colIdx = Math.floor(clickX / TILE_SIZE);
      const rowIdx = Math.floor(clickY / TILE_SIZE);

      if (colIdx >= 0 && colIdx < GRID_COLS && rowIdx >= 0 && rowIdx < GRID_ROWS) {
        const tile = deviceTiles.find(t => t.x === colIdx && t.y === rowIdx);
        if (tile && tile.assignedModule) {
          setSelectedModuleName(tile.assignedModule);
          setSelectedSignal(tile.assignedModule);
        }
      } else {
        isDragging.current = true;
        lastMousePos.current = { x: e.clientX, y: e.clientY };
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isDragging.current) {
      const dx = e.clientX - lastMousePos.current.x;
      const dy = e.clientY - lastMousePos.current.y;
      setPosition(prev => ({ x: prev.x + dx, y: prev.y + dy }));
      lastMousePos.current = { x: e.clientX, y: e.clientY };
    }
  };

  const handleMouseUp = () => {
    isDragging.current = false;
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const zoomFactor = 1.1;
    if (e.deltaY < 0) {
      setScale(s => Math.min(s * zoomFactor, 4.0));
    } else {
      setScale(s => Math.max(s / zoomFactor, 0.4));
    }
  };

  const handleResetView = () => {
    setScale(1.0);
    setPosition({ x: 40, y: 40 });
  };

  // 4. Draw Device Floorplan Heatmap Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.clientWidth;
    const height = canvas.clientHeight;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr * scale, dpr * scale);

    ctx.translate(position.x / scale, position.y / scale);

    // Clean background
    ctx.fillStyle = '#060811';
    ctx.fillRect(-position.x/scale, -position.y/scale, width/scale, height/scale);

    // Draw Device Silicon substrate
    ctx.fillStyle = '#0a0d18';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.fillRect(0, 0, GRID_COLS * TILE_SIZE, GRID_ROWS * TILE_SIZE);
    ctx.strokeRect(0, 0, GRID_COLS * TILE_SIZE, GRID_ROWS * TILE_SIZE);

    // Draw Fabric Tiles
    deviceTiles.forEach(tile => {
      const isSelected = selectedModuleName && tile.assignedModule === selectedModuleName;

      // Color base on type
      let tileColor = '#111827'; // CLB default empty
      if (tile.type === 'IOB') tileColor = '#7c2d12';
      else if (tile.type === 'BRAM') tileColor = '#451a03';
      else if (tile.type === 'DSP') tileColor = '#1e1b4b';
      else if (tile.type === 'CLOCK_BUF') tileColor = '#064e3b';

      ctx.fillStyle = tileColor;
      ctx.fillRect(tile.x * TILE_SIZE + 0.5, tile.y * TILE_SIZE + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);

      // Heatmap overlay if utilized
      if (tile.utilization > 0) {
        // Red color gradient based on density
        let alpha = tile.utilization * 0.7;
        ctx.fillStyle = `rgba(239, 68, 68, ${alpha})`;
        ctx.fillRect(tile.x * TILE_SIZE + 0.5, tile.y * TILE_SIZE + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
      }

      // Highlight selected module placements
      if (isSelected) {
        ctx.strokeStyle = '#06b6d4';
        ctx.lineWidth = 1;
        ctx.strokeRect(tile.x * TILE_SIZE, tile.y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      }
    });

    // Draw Clock Region Boundaries
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    // Horizontal divider
    ctx.beginPath();
    ctx.moveTo(0, (GRID_ROWS / 2) * TILE_SIZE);
    ctx.lineTo(GRID_COLS * TILE_SIZE, (GRID_ROWS / 2) * TILE_SIZE);
    ctx.stroke();
    // Vertical divider
    ctx.beginPath();
    ctx.moveTo((GRID_COLS / 2) * TILE_SIZE, 0);
    ctx.lineTo((GRID_COLS / 2) * TILE_SIZE, GRID_ROWS * TILE_SIZE);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw region label text
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('CLOCK REG X0Y1', (GRID_COLS / 4) * TILE_SIZE, (GRID_ROWS / 4) * TILE_SIZE);
    ctx.fillText('CLOCK REG X1Y1', (GRID_COLS * 3 / 4) * TILE_SIZE, (GRID_ROWS / 4) * TILE_SIZE);
    ctx.fillText('CLOCK REG X0Y0', (GRID_COLS / 4) * TILE_SIZE, (GRID_ROWS * 3 / 4) * TILE_SIZE);
    ctx.fillText('CLOCK REG X1Y0', (GRID_COLS * 3 / 4) * TILE_SIZE, (GRID_ROWS * 3 / 4) * TILE_SIZE);

  }, [scale, position, deviceTiles, selectedModuleName]);

  // Recursively render Hierarchical module tree sidebar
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
          className={`flex items-center gap-1.5 py-1 px-2 rounded cursor-pointer text-[10px] font-mono hover:bg-slate-800/30 transition-colors ${isSelected ? 'bg-sky-500/10 text-sky-400 font-bold border-l-2 border-sky-500' : 'text-slate-300 border-l-2 border-transparent'}`}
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
              className="p-0 bg-transparent border-none text-slate-500 hover:text-white cursor-pointer"
            >
              {isExpanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
            </button>
          ) : (
            <span className="w-3" />
          )}

          <Folder size={11} className="text-amber-500/70" />
          <span className="truncate flex-1">{node.name}</span>
          <span className="text-[9px] text-slate-500 font-bold">{node.percentArea}%</span>
        </div>

        {hasChildren && isExpanded && (
          <div>
            {node.subNodes.map(sub => renderResourceTree(sub, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  // Export utilization summary to CSV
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
  };

  return (
    <div className="flex-1 flex flex-col bg-[#060811] text-slate-350 h-full overflow-hidden select-none border border-slate-800 rounded-lg">
      
      {/* 1. RESOURCE UTILIZATION DASHBOARD */}
      <div className="p-4 grid grid-cols-2 md:grid-cols-6 gap-3 bg-[#030509]/60 border-b border-slate-800/80 shrink-0">
        
        {/* LUTs Card */}
        <div className="bg-[#0b0f19]/40 border border-slate-850 p-2.5 rounded flex flex-col">
          <span className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">LUT Cells</span>
          <span className="text-lg font-bold font-mono mt-1 text-slate-200">
            {resources.lutsUsed} / {resources.lutsTotal}
          </span>
          <span className="text-[9px] text-sky-400 font-mono mt-0.5">
            {((resources.lutsUsed / resources.lutsTotal) * 100).toFixed(2)}% Utilized
          </span>
        </div>

        {/* Registers Card */}
        <div className="bg-[#0b0f19]/40 border border-slate-850 p-2.5 rounded flex flex-col">
          <span className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">Registers (FF)</span>
          <span className="text-lg font-bold font-mono mt-1 text-slate-200">
            {resources.ffsUsed} / {resources.ffsTotal}
          </span>
          <span className="text-[9px] text-slate-500 font-mono mt-0.5">
            {((resources.ffsUsed / resources.ffsTotal) * 100).toFixed(2)}% Utilized
          </span>
        </div>

        {/* DSP Slices Card */}
        <div className="bg-[#0b0f19]/40 border border-slate-850 p-2.5 rounded flex flex-col">
          <span className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">DSP Slices</span>
          <span className="text-lg font-bold font-mono mt-1 text-slate-200">
            {resources.dspsUsed} / {resources.dspsTotal}
          </span>
          <span className="text-[9px] text-purple-400 font-mono mt-0.5">
            {((resources.dspsUsed / resources.dspsTotal) * 100).toFixed(2)}% Utilized
          </span>
        </div>

        {/* Block RAM Card */}
        <div className="bg-[#0b0f19]/40 border border-slate-850 p-2.5 rounded flex flex-col">
          <span className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">Block RAM (BRAM)</span>
          <span className="text-lg font-bold font-mono mt-1 text-slate-200">
            {resources.bramsUsed} / {resources.bramsTotal}
          </span>
          <span className="text-[9px] text-amber-500 font-mono mt-0.5">
            {((resources.bramsUsed / resources.bramsTotal) * 100).toFixed(2)}% Utilized
          </span>
        </div>

        {/* Global Buffers (BUFG) */}
        <div className="bg-[#0b0f19]/40 border border-slate-850 p-2.5 rounded flex flex-col">
          <span className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">Global Buffers</span>
          <span className="text-lg font-bold font-mono mt-1 text-slate-200">
            {resources.bufgsUsed} / {resources.bufgsTotal}
          </span>
          <span className="text-[9px] text-slate-550 mt-0.5 font-mono">Clock routing resources</span>
        </div>

        {/* Estimated Thermal Power */}
        <div className="bg-[#0b0f19]/40 border border-slate-850 p-2.5 rounded flex flex-col">
          <span className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">Power (Est.)</span>
          <span className="text-lg font-bold font-mono mt-1 text-emerald-400">
            {resources.powerEstimateWatts.toFixed(3)} W
          </span>
          <span className="text-[9px] text-slate-550 mt-0.5 font-mono">Dynamic thermal estimate</span>
        </div>

      </div>

      {/* 2. SPLIT LAYOUT */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* LEFT COLUMN: Hierarchical Resource Tree */}
        <div className="w-60 border-r border-slate-800/80 bg-[#030509]/30 flex flex-col shrink-0">
          <div className="p-2 border-b border-slate-800 bg-[#030509] flex items-center bg-slate-900/10 shrink-0">
            <Search size={11} className="text-slate-500 mr-2" />
            <input 
              type="text"
              placeholder="Search Hierarchy..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-transparent border-none outline-none text-[10px] text-slate-300 w-full font-sans"
            />
          </div>
          
          <div className="flex-1 overflow-y-auto p-2">
            <div className="text-[9px] font-bold text-slate-500 uppercase tracking-widest px-2 mb-1.5">Netlist Contribution</div>
            {renderResourceTree(resources.tree)}
          </div>

          <div className="p-3 border-t border-slate-800/60 bg-[#030509]/30 flex flex-col gap-2 shrink-0">
            <button 
              onClick={exportToCSV}
              className="flex items-center justify-center gap-1.5 bg-slate-950 border border-slate-800 hover:bg-slate-900 text-xs font-bold py-1.5 px-3 rounded text-slate-300 cursor-pointer"
            >
              <Download size={12} className="text-sky-400" />
              <span>Export CSV Utilization</span>
            </button>
          </div>
        </div>

        {/* MIDDLE COLUMN: Interactive BGA Floorplan heatmap */}
        <div className="flex-1 flex flex-col border-r border-slate-850 relative">
          
          {/* Floating View Controls */}
          <div className="absolute top-4 right-4 flex bg-[#0d1117]/90 border border-slate-800 rounded shadow-lg z-10 backdrop-blur-sm">
            <button className="p-2 text-[#8b949e] hover:text-white" onClick={() => setScale(s => Math.min(s * 1.2, 4.0))}><ZoomIn size={14}/></button>
            <button className="p-2 text-[#8b949e] hover:text-white" onClick={() => setScale(s => Math.max(s * 0.8, 0.4))}><ZoomOut size={14}/></button>
            <button className="p-2 text-[#8b949e] hover:text-white" onClick={handleResetView}><Maximize size={14}/></button>
          </div>

          {/* Heatmap Legend */}
          <div className="absolute bottom-4 left-4 flex gap-3 p-2 bg-[#0d1117]/90 border border-slate-800 rounded shadow-lg backdrop-blur-sm text-[8px] font-mono items-center">
            <span className="text-slate-500 font-sans uppercase font-bold">Density:</span>
            <div className="flex items-center gap-1"><div className="w-2.5 h-2.5 bg-[#111827] border border-slate-800"/> <span>Empty</span></div>
            <div className="flex items-center gap-1"><div className="w-2.5 h-2.5 bg-red-500/30"/> <span>Low (20%)</span></div>
            <div className="flex items-center gap-1"><div className="w-2.5 h-2.5 bg-red-500/60"/> <span>Med (50%)</span></div>
            <div className="flex items-center gap-1"><div className="w-2.5 h-2.5 bg-red-500"/> <span>High (90%)</span></div>
          </div>

          {/* Header */}
          <div className="h-8 bg-[#030509] border-b border-slate-800/80 px-4 flex items-center justify-between text-xs font-bold text-slate-400 shrink-0">
            <div className="flex items-center gap-1.5 font-mono">
              <Layers size={13} className="text-sky-400" />
              <span>Silicon Placer Heatmap:</span>
              <span className="text-sky-400">{selectedModuleName}</span>
            </div>
          </div>

          {/* Floorplan Canvas */}
          <div className="flex-1 w-full h-full relative overflow-hidden bg-[#04060c]">
            <canvas 
              ref={canvasRef}
              className="w-full h-full block cursor-grab active:cursor-grabbing"
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
              onWheel={handleWheel}
            />
          </div>
        </div>

        {/* RIGHT COLUMN: Sortable Instance spreadsheet */}
        <div className="w-80 flex flex-col bg-[#030509]/20 shrink-0">
          <div className="h-8 border-b border-slate-800 bg-[#030509] flex items-center px-3 text-[9px] font-bold text-slate-500 uppercase tracking-widest shrink-0">
            <span>Instance Details Table</span>
          </div>

          <div className="flex-1 overflow-auto p-2">
            <table className="w-full border-collapse text-left font-mono text-[9px]">
              <thead>
                <tr className="border-b border-slate-800 text-slate-500 uppercase">
                  <th 
                    className="pb-1 cursor-pointer hover:text-white"
                    onClick={() => { setSortField('name'); setSortAsc(!sortAsc); }}
                  >
                    Module
                  </th>
                  <th 
                    className="pb-1 cursor-pointer hover:text-white text-right"
                    onClick={() => { setSortField('luts'); setSortAsc(!sortAsc); }}
                  >
                    LUT
                  </th>
                  <th 
                    className="pb-1 cursor-pointer hover:text-white text-right"
                    onClick={() => { setSortField('ffs'); setSortAsc(!sortAsc); }}
                  >
                    FF
                  </th>
                  <th 
                    className="pb-1 cursor-pointer hover:text-white text-right"
                    onClick={() => { setSortField('percentArea'); setSortAsc(!sortAsc); }}
                  >
                    Area
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-850/40 text-slate-350">
                {sortedInstances.map(item => (
                  <tr 
                    key={item.path} 
                    onClick={() => {
                      setSelectedModuleName(item.path);
                      setSelectedSignal(item.path);
                    }}
                    className={`hover:bg-slate-800/20 cursor-pointer ${selectedModuleName === item.path ? 'bg-sky-500/10 text-sky-400 font-bold' : ''}`}
                  >
                    <td className="py-1.5 truncate max-w-[110px]" title={item.path}>{item.name}</td>
                    <td className="py-1.5 text-right">{item.luts}</td>
                    <td className="py-1.5 text-right">{item.ffs}</td>
                    <td className="py-1.5 text-right text-sky-400 font-semibold">{item.percentArea}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

      </div>

      {/* Footer Status */}
      <div className="h-6 bg-[#030509] border-t border-slate-800/60 px-4 flex items-center justify-between text-[10px] text-slate-550 shrink-0 font-mono">
        <span className="flex items-center gap-1"><Sparkles size={11}/> Device: Xilinx Artix-7 (XC7A35TFTG256)</span>
        <span>Fabric Placement Map active</span>
      </div>

    </div>
  );
};
export default FloorplanStudio;
