import React, { useEffect, useRef, useState, useMemo } from 'react';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { RTLParser, RTLModule } from '../../../core/tal/rtlParser';
import {
  ZoomIn,
  ZoomOut,
  Maximize,
  Search,
  Cpu,
  Layers,
  PanelLeft,
  X
} from 'lucide-react';

interface NodeLayout {
  id: string;
  label: string;
  type: 'port_in' | 'port_out' | 'gate' | 'instance';
  subType?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  inputs: string[];
  outputs: string[];
  topologicalLevel: number;
}

export const RTLViewer: React.FC = () => {
  const { project, selectedSignal, setSelectedSignal } = useFPGAContext();

  const [scale, setScale] = useState(1.0);
  const [position, setPosition] = useState({ x: 32, y: 32 });
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [currentModuleIndex, setCurrentModuleIndex] = useState(0);
  const [showTree, setShowTree] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : false
  );
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    const el = containerRef.current;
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

  const parsedModules = useMemo(() => {
    if (!project) return [];
    const allModules: RTLModule[] = [];
    Object.values(project.files).forEach(file => {
      if (file.name.endsWith('.v') || file.name.endsWith('.sv')) {
        const mods = RTLParser.parse(file.content);
        allModules.push(...mods);
      }
    });
    return allModules;
  }, [project]);

  const activeModule = useMemo(() => {
    if (parsedModules.length === 0) return null;
    return parsedModules[currentModuleIndex] || parsedModules[0];
  }, [parsedModules, currentModuleIndex]);

  const nodeLayouts = useMemo(() => {
    if (!activeModule) return [];
    const layouts: NodeLayout[] = [];

    activeModule.ports.filter(p => p.direction === 'input').forEach(p => {
      layouts.push({
        id: p.name, label: p.name, type: 'port_in',
        x: 0, y: 0, width: 84, height: 22,
        inputs: [], outputs: [p.name], topologicalLevel: 0
      });
    });

    activeModule.ports.filter(p => p.direction === 'output').forEach(p => {
      layouts.push({
        id: p.name, label: p.name, type: 'port_out',
        x: 0, y: 0, width: 84, height: 22,
        inputs: [p.name], outputs: [], topologicalLevel: 4
      });
    });

    activeModule.gates.forEach(g => {
      layouts.push({
        id: g.id, label: g.type, type: 'gate', subType: g.type,
        x: 0, y: 0, width: 72, height: 36,
        inputs: g.inputs, outputs: [g.output], topologicalLevel: 1
      });
    });

    activeModule.instances.forEach(inst => {
      const subMod = parsedModules.find(m => m.name === inst.moduleType);
      const topOutNames = new Set(
        activeModule.ports.filter(p => p.direction === 'output').map(p => p.name)
      );
      const instInputs: string[] = [];
      const instOutputs: string[] = [];
      Object.entries(inst.connections).forEach(([portName, sigName]) => {
        if (!sigName) return;
        const subPort = subMod?.ports.find(p => p.name === portName);
        if (subPort) {
          if (subPort.direction === 'output') instOutputs.push(sigName);
          else if (subPort.direction === 'inout') {
            instInputs.push(sigName);
            instOutputs.push(sigName);
          } else {
            instInputs.push(sigName);
          }
        } else if (topOutNames.has(sigName)) {
          instOutputs.push(sigName);
        } else {
          instInputs.push(sigName);
        }
      });
      layouts.push({
        id: inst.name, label: inst.name, type: 'instance', subType: inst.moduleType,
        x: 0, y: 0, width: 132, height: Math.max(58, Math.max(instInputs.length, instOutputs.length, 1) * 16 + 26),
        inputs: Array.from(new Set(instInputs)),
        outputs: Array.from(new Set(instOutputs)),
        topologicalLevel: 2
      });
    });

    let changed = true;
    let iterations = 0;
    while (changed && iterations < 5) {
      changed = false;
      iterations++;
      layouts.forEach(node => {
        if (node.type === 'port_in') return;
        let maxInputLevel = 0;
        node.inputs.forEach(sig => {
          const producer = layouts.find(n => n.outputs.includes(sig));
          if (producer) maxInputLevel = Math.max(maxInputLevel, producer.topologicalLevel);
        });
        const targetLevel = maxInputLevel + 1;
        if (node.type === 'port_out') {
          const next = Math.max(targetLevel, 3);
          if (node.topologicalLevel !== next) {
            node.topologicalLevel = next;
            changed = true;
          }
        } else if (node.topologicalLevel !== targetLevel) {
          node.topologicalLevel = targetLevel;
          changed = true;
        }
      });
    }

    const levelsMap = new Map<number, NodeLayout[]>();
    layouts.forEach(node => {
      if (!levelsMap.has(node.topologicalLevel)) levelsMap.set(node.topologicalLevel, []);
      levelsMap.get(node.topologicalLevel)!.push(node);
    });

    levelsMap.forEach((nodes, level) => {
      nodes.forEach((node, idx) => {
        node.x = level * 220 + 40;
        node.y = idx * 72 + 56;
      });
    });

    return layouts;
  }, [activeModule, parsedModules]);

  const netConnections = useMemo(() => {
    if (!activeModule) return [];
    const conns: Array<{
      from: NodeLayout;
      to: NodeLayout;
      signal: string;
      fromPortIdx: number;
      toPortIdx: number;
    }> = [];
    nodeLayouts.forEach(node => {
      node.inputs.forEach((inputSignal, toPortIdx) => {
        const producer = nodeLayouts.find(p => p.outputs.includes(inputSignal) && p.id !== node.id);
        if (producer) {
          const fromPortIdx = Math.max(0, producer.outputs.indexOf(inputSignal));
          conns.push({ from: producer, to: node, signal: inputSignal, fromPortIdx, toPortIdx });
        }
      });
    });
    return conns;
  }, [nodeLayouts, activeModule]);

  const tracedSignalFlow = useMemo(() => {
    if (!selectedNodeId) return { nodes: new Set<string>(), nets: new Set<string>() };
    const nodes = new Set<string>([selectedNodeId]);
    const nets = new Set<string>();
    const targetNode = nodeLayouts.find(n => n.id === selectedNodeId);
    if (!targetNode) return { nodes, nets };

    const traceInputs = (node: NodeLayout) => {
      node.inputs.forEach(sig => {
        nets.add(sig);
        const producer = nodeLayouts.find(p => p.outputs.includes(sig) && p.id !== node.id);
        if (producer && !nodes.has(producer.id)) {
          nodes.add(producer.id);
          traceInputs(producer);
        }
      });
    };

    const traceOutputs = (node: NodeLayout) => {
      node.outputs.forEach(sig => {
        nets.add(sig);
        nodeLayouts.forEach(dest => {
          if (dest.inputs.includes(sig) && !nodes.has(dest.id)) {
            nodes.add(dest.id);
            traceOutputs(dest);
          }
        });
      });
    };

    traceInputs(targetNode);
    traceOutputs(targetNode);
    return { nodes, nets };
  }, [selectedNodeId, nodeLayouts]);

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
        const nextScale = Math.min(3.0, Math.max(0.2, p.startScale * (curDist / p.startDist)));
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
      const hit = nodeLayouts.find(n =>
        clickX >= n.x && clickX <= n.x + n.width &&
        clickY >= n.y && clickY <= n.y + n.height
      );
      if (hit) {
        setSelectedNodeId(hit.id);
        const matchingSig = hit.outputs[0] || hit.inputs[0];
        if (matchingSig) setSelectedSignal(matchingSig);
      } else {
        setSelectedNodeId(null);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const zoomFactor = 1.1;
    setScale(s => (e.deltaY < 0 ? Math.min(s * zoomFactor, 3.0) : Math.max(s / zoomFactor, 0.2)));
  };

  const handleResetView = () => {
    setScale(1.0);
    setPosition({ x: 32, y: 32 });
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

    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 0.5;
    const gridSize = 40;
    const startGridX = Math.floor((-position.x / scale) / gridSize) * gridSize;
    const endGridX = Math.ceil((width - position.x) / scale / gridSize) * gridSize;
    const startGridY = Math.floor((-position.y / scale) / gridSize) * gridSize;
    const endGridY = Math.ceil((height - position.y) / scale / gridSize) * gridSize;

    for (let x = startGridX; x <= endGridX; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, startGridY);
      ctx.lineTo(x, endGridY);
      ctx.stroke();
    }
    for (let y = startGridY; y <= endGridY; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(startGridX, y);
      ctx.lineTo(endGridX, y);
      ctx.stroke();
    }

    netConnections.forEach(conn => {
      const isHighlighted = tracedSignalFlow.nets.has(conn.signal) || selectedSignal === conn.signal;
      ctx.strokeStyle = isHighlighted ? '#22d3ee' : '#475569';
      ctx.lineWidth = isHighlighted ? 2.0 : 1.1;

      const outCount = Math.max(1, conn.from.outputs.length);
      const inCount = Math.max(1, conn.to.inputs.length);
      const x1 = conn.from.x + conn.from.width;
      const y1 = conn.from.y + ((conn.fromPortIdx + 1) / (outCount + 1)) * conn.from.height;
      const x2 = conn.to.x;
      const y2 = conn.to.y + ((conn.toPortIdx + 1) / (inCount + 1)) * conn.to.height;
      const midX = x1 + (x2 - x1) / 2;

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(midX, y1);
      ctx.lineTo(midX, y2);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.fillStyle = isHighlighted ? '#22d3ee' : '#475569';
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - 5, y2 - 3);
      ctx.lineTo(x2 - 5, y2 + 3);
      ctx.fill();

      if (isHighlighted) {
        ctx.fillStyle = '#67e8f9';
        ctx.font = 'bold 8px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(conn.signal, midX, Math.min(y1, y2) - 4);
      }
    });

    nodeLayouts.forEach(node => {
      const isTraced = tracedSignalFlow.nodes.has(node.id);
      const isSelected = selectedNodeId === node.id;
      ctx.strokeStyle = isSelected ? '#38bdf8' : isTraced ? '#06b6d4' : '#475569';
      ctx.lineWidth = isSelected ? 2 : 1;

      if (node.type === 'port_in') {
        ctx.fillStyle = '#064e3b';
        ctx.fillRect(node.x, node.y, node.width, node.height);
        ctx.strokeRect(node.x, node.y, node.width, node.height);
        ctx.fillStyle = '#34d399';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(node.label, node.x + node.width / 2, node.y + 14);
      } else if (node.type === 'port_out') {
        ctx.fillStyle = '#7c2d12';
        ctx.fillRect(node.x, node.y, node.width, node.height);
        ctx.strokeRect(node.x, node.y, node.width, node.height);
        ctx.fillStyle = '#fb923c';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(node.label, node.x + node.width / 2, node.y + 14);
      } else if (node.type === 'gate') {
        const sub = String(node.subType || node.label || '').trim().toUpperCase();
        const isDff = sub === 'DFF';
        const isMux = sub === 'MUX';
        const isAnd = sub === 'AND' || sub === 'NAND';
        const isOr = sub === 'OR' || sub === 'NOR';
        const isXor = sub === 'XOR' || sub === 'XNOR';
        const isNotOrBuf = sub === 'NOT' || sub === 'INV' || sub === 'BUF' || sub === 'BUFFER';
        const hasBubble = sub === 'NAND' || sub === 'NOR' || sub === 'XNOR' || sub === 'NOT' || sub === 'INV';

        if (!isDff && !isMux && (isAnd || isOr || isXor || isNotOrBuf)) {
          const cy = node.y + node.height / 2;
          const bodyLeft = node.x + 18;
          const bodyRight = hasBubble ? node.x + node.width - 25 : node.x + node.width - 20;
          const bodyTop = node.y + 4;
          const bodyBot = node.y + node.height - 4;
          const r = (bodyBot - bodyTop) / 2;
          const strokeCol = isSelected ? '#38bdf8' : isTraced ? '#06b6d4' : '#cbd5e1';

          ctx.strokeStyle = strokeCol;
          ctx.fillStyle = '#0f172a';
          ctx.lineWidth = isSelected ? 2.2 : 1.6;
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';

          // Straight input leads connecting exact net anchor positions to gate body
          const inCount = Math.max(1, node.inputs.length);
          for (let i = 0; i < inCount; i++) {
            const iy = node.y + ((i + 1) / (inCount + 1)) * node.height;
            const leadEndX = isXor ? bodyLeft + 2 : isOr ? bodyLeft + 4 : bodyLeft;
            ctx.beginPath();
            ctx.moveTo(node.x, iy);
            ctx.lineTo(leadEndX, iy);
            ctx.stroke();
          }

          // Straight output lead (18-20px clear past body/bubble)
          const outLeadStart = hasBubble ? bodyRight + 6 : bodyRight;
          ctx.beginPath();
          ctx.moveTo(outLeadStart, cy);
          ctx.lineTo(node.x + node.width, cy);
          ctx.stroke();

          // Standard IEEE gate shape
          if (isAnd) {
            ctx.beginPath();
            ctx.moveTo(bodyLeft, bodyTop);
            ctx.lineTo(bodyRight - r, bodyTop);
            ctx.arc(bodyRight - r, cy, r, -Math.PI / 2, Math.PI / 2, false);
            ctx.lineTo(bodyLeft, bodyBot);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          } else if (isOr || isXor) {
            if (isXor) {
              ctx.beginPath();
              ctx.moveTo(bodyLeft - 3, bodyTop);
              ctx.quadraticCurveTo(bodyLeft + 5, cy, bodyLeft - 3, bodyBot);
              ctx.stroke();
            }
            const oLeft = isXor ? bodyLeft + 2 : bodyLeft;
            ctx.beginPath();
            ctx.moveTo(oLeft, bodyTop);
            ctx.quadraticCurveTo(oLeft + 8, cy, oLeft, bodyBot);
            ctx.quadraticCurveTo(oLeft + (bodyRight - oLeft) * 0.62, bodyBot, bodyRight, cy);
            ctx.quadraticCurveTo(oLeft + (bodyRight - oLeft) * 0.62, bodyTop, oLeft, bodyTop);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          } else {
            ctx.beginPath();
            ctx.moveTo(bodyLeft, bodyTop);
            ctx.lineTo(bodyRight, cy);
            ctx.lineTo(bodyLeft, bodyBot);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }

          if (hasBubble) {
            ctx.beginPath();
            ctx.arc(bodyRight + 3, cy, 3, 0, Math.PI * 2);
            ctx.fillStyle = '#0f172a';
            ctx.fill();
            ctx.stroke();
          }

          // Clean gate caption above symbol (no unit fractions, no DIP pins)
          ctx.fillStyle = '#94a3b8';
          ctx.font = 'bold 8px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(sub === 'BUFFER' ? 'BUF' : sub, node.x + node.width / 2, node.y - 3);
        } else {
          ctx.fillStyle = isDff ? '#1e1b4b' : isMux ? '#172554' : '#1e293b';
          ctx.fillRect(node.x, node.y, node.width, node.height);
          ctx.strokeRect(node.x, node.y, node.width, node.height);
          if (isDff) {
            ctx.beginPath();
            ctx.moveTo(node.x, node.y + node.height - 12);
            ctx.lineTo(node.x + 7, node.y + node.height - 8);
            ctx.lineTo(node.x, node.y + node.height - 4);
            ctx.stroke();
          }
          ctx.fillStyle = isDff ? '#c7d2fe' : isMux ? '#bfdbfe' : '#e2e8f0';
          ctx.font = 'bold 9px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(node.label, node.x + node.width / 2, node.y + node.height / 2 + 3);
        }
      } else if (node.type === 'instance') {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(node.x, node.y, node.width, node.height);
        ctx.strokeRect(node.x, node.y, node.width, node.height);
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(node.x, node.y, node.width, 18);
        ctx.strokeRect(node.x, node.y, node.width, 18);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(node.label, node.x + 6, node.y + 12);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '8px sans-serif';
        ctx.fillText(node.subType || '', node.x + 6, node.y + 34);
      }
    });
  }, [scale, position, nodeLayouts, netConnections, tracedSignalFlow, selectedNodeId, selectedSignal, viewportSize]);

  const filteredTreeModules = useMemo(() => {
    if (!searchQuery.trim()) return parsedModules;
    const q = searchQuery.toLowerCase();
    return parsedModules.filter(m => m.name.toLowerCase().includes(q));
  }, [parsedModules, searchQuery]);

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#030509] select-none">
      <div className="p-2 border-b border-slate-800 flex items-center gap-1.5 shrink-0">
        <Search size={12} className="text-slate-500 shrink-0" />
        <input
          type="text"
          placeholder="Modules..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="bg-transparent border-none outline-none text-xs text-slate-200 w-full"
        />
        <button
          onClick={() => setShowTree(false)}
          className="md:hidden w-10 h-10 flex items-center justify-center rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white bg-transparent border-none cursor-pointer shrink-0"
          aria-label="Close modules"
        >
          <X size={16} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1">
        {filteredTreeModules.map((m, idx) => {
          const isActive = idx === currentModuleIndex;
          return (
            <button
              key={m.name}
              onClick={() => {
                setCurrentModuleIndex(idx);
                setSelectedNodeId(null);
                if (typeof window !== 'undefined' && window.innerWidth < 768) {
                  setShowTree(false);
                }
              }}
              className={`w-full flex items-center gap-2 py-2 px-2.5 rounded cursor-pointer transition-colors text-xs font-mono text-left ${
                isActive
                  ? 'bg-sky-500/15 text-sky-400 font-bold border border-sky-500/30'
                  : 'hover:bg-slate-800/40 text-slate-300 border border-transparent bg-transparent'
              }`}
            >
              <Cpu size={13} className={isActive ? 'text-sky-400 shrink-0' : 'text-slate-500 shrink-0'} />
              <span className="truncate">{m.name}</span>
            </button>
          );
        })}
      </div>

      {activeModule && (
        <div className="p-3 border-t border-slate-800 text-[11px] font-mono text-slate-400 grid grid-cols-2 gap-y-1 tabular-nums">
          <span>In</span>
          <span className="text-right text-slate-200">{activeModule.ports.filter(p => p.direction === 'input').length}</span>
          <span>Out</span>
          <span className="text-right text-slate-200">{activeModule.ports.filter(p => p.direction === 'output').length}</span>
          <span>Inst</span>
          <span className="text-right text-slate-200">{activeModule.instances.length}</span>
          <span>Gates</span>
          <span className="text-right text-slate-200">{activeModule.gates.length}</span>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex-1 flex bg-[#060811] text-slate-300 h-full overflow-hidden select-none border border-slate-800 rounded-lg relative">
      {/* Desktop sidebar */}
      {showTree && (
        <div className="hidden md:flex w-56 border-r border-slate-800/80 flex-col shrink-0">
          {sidebarContent}
        </div>
      )}

      {/* Mobile drawer */}
      {showTree && (
        <div className="md:hidden absolute inset-0 z-30 flex">
          <div className="w-60 max-w-[80%] h-full border-r border-slate-800 shadow-2xl">
            {sidebarContent}
          </div>
          <div
            className="flex-1 bg-black/50 backdrop-blur-[1px]"
            onClick={() => setShowTree(false)}
          />
        </div>
      )}

      {/* Schematic Viewport */}
      <div className="flex-1 flex flex-col overflow-hidden relative min-w-0">
        {/* Compact Header */}
        <div className="h-11 sm:h-9 bg-[#030509] border-b border-slate-800/80 px-2 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={() => setShowTree(v => !v)}
              className={`w-10 h-10 sm:w-7 sm:h-7 flex items-center justify-center rounded border shrink-0 cursor-pointer transition-colors ${
                showTree
                  ? 'bg-sky-500/15 text-sky-400 border-sky-500/30'
                  : 'bg-transparent text-slate-400 border-transparent hover:bg-slate-800 hover:text-white'
              }`}
              title="Modules"
              aria-label="Toggle modules panel"
            >
              <PanelLeft size={14} />
            </button>
            <Layers size={13} className="text-sky-400 shrink-0" />
            <span className="text-sky-400 text-xs font-mono font-bold truncate">
              {activeModule?.name || 'None'}
            </span>
          </div>

          {selectedSignal && (
            <button
              onClick={() => {
                setSelectedSignal('');
                setSelectedNodeId(null);
              }}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/10 border border-sky-500/30 text-[10px] font-mono text-sky-400 cursor-pointer shrink-0 max-w-[45%]"
              title="Clear selected net"
            >
              <span className="truncate">{selectedSignal}</span>
              <X size={10} className="shrink-0" />
            </button>
          )}
        </div>

        {/* Canvas */}
        <div ref={containerRef} className="flex-1 w-full h-full relative overflow-hidden min-h-0">
          <canvas
            ref={canvasRef}
            className="w-full h-full block cursor-grab active:cursor-grabbing touch-none"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
          />

          {/* Floating Zoom Controls */}
          <div className="absolute bottom-3 right-3 flex bg-[#0d1117]/95 border border-slate-800 rounded-md shadow-lg z-10 backdrop-blur-sm">
            <button
              className="w-11 h-11 sm:w-9 sm:h-9 flex items-center justify-center text-slate-400 hover:text-white bg-transparent border-none cursor-pointer touch-manipulation"
              onClick={() => setScale(s => Math.max(s * 0.8, 0.2))}
              title="Zoom out"
              aria-label="Zoom out"
            >
              <ZoomOut size={16} />
            </button>
            <button
              className="w-11 h-11 sm:w-9 sm:h-9 flex items-center justify-center text-slate-400 hover:text-white bg-transparent border-none cursor-pointer touch-manipulation"
              onClick={() => setScale(s => Math.min(s * 1.2, 3.0))}
              title="Zoom in"
              aria-label="Zoom in"
            >
              <ZoomIn size={16} />
            </button>
            <button
              className="w-11 h-11 sm:w-9 sm:h-9 flex items-center justify-center text-slate-400 hover:text-white bg-transparent border-none cursor-pointer touch-manipulation"
              onClick={handleResetView}
              title="Fit view"
              aria-label="Fit view"
            >
              <Maximize size={16} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
export default RTLViewer;
