import React, { useEffect, useRef, useState, useMemo } from 'react';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { RTLParser, RTLModule } from '../../../core/tal/rtlParser';
import { 
  ZoomIn, 
  ZoomOut, 
  Maximize, 
  Search, 
  GitFork, 
  Cpu, 
  Layers
} from 'lucide-react';

interface NodeLayout {
  id: string; // port name, gate id, or instance name
  label: string;
  type: 'port_in' | 'port_out' | 'gate' | 'instance';
  subType?: string; // gate type or module type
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
  
  // View states
  const [scale, setScale] = useState(1.0);
  const [position, setPosition] = useState({ x: 50, y: 50 });
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  
  // Scoping
  const [currentModuleIndex, setCurrentModuleIndex] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isDragging = useRef(false);
  const lastMousePos = useRef({ x: 0, y: 0 });

  const [viewMode, setViewMode] = useState<'behavioral' | 'netlist' | 'graph'>('behavioral');

  const selectedArtifact = useMemo(() => {
    switch (viewMode) {
      case 'behavioral':
        return project?.files?.['BehavioralRTL.json'];
      case 'netlist':
        return project?.files?.['netlist.json'];
      case 'graph':
        return project?.files?.['rtl_graph.json'];
      default:
        return undefined;
    }
  }, [project, viewMode]);

  // 1. Load and parse the selected backend artifact model
  const parsedModules = useMemo(() => {
    if (!project) return [];
    
    const file = selectedArtifact;
    if (!file || !file.content) return [];

    try {
      const model = JSON.parse(file.content);
      if (!model || !Array.isArray(model.modules)) return [];

      return model.modules.map((mod: any) => {
        const inputsSet = new Set<string>();
        const outputsSet = new Set<string>();
        const allSignals = new Set<string>();

        // Reconstruct ports, gates, instances based on mode
        const ports: RTLPort[] = [];
        const instances: RTLInstance[] = [];
        const gates: RTLGate[] = [];

        if (viewMode === 'graph') {
          // RTL Graph Viewer (rtl_graph.json)
          const nodes = mod.nodes || [];
          nodes.forEach((node: any) => {
            const isInst = node.cellType === 'Instance';
            const bbox = node.boundingBox || { x: 50, y: 50, width: 80, height: 40 };

            // Collect signals for wires list
            Object.values(node.inputs || {}).forEach((conn: any) => {
              if (conn.signal) allSignals.add(conn.signal);
            });
            Object.values(node.outputs || {}).forEach((conn: any) => {
              if (conn.signal) allSignals.add(conn.signal);
            });

            if (isInst) {
              const conns: Record<string, string> = {};
              Object.entries(node.inputs || {}).forEach(([p, c]: any) => { conns[p] = c.signal; });
              Object.entries(node.outputs || {}).forEach(([p, c]: any) => { conns[p] = c.signal; });
              instances.push({
                name: node.id,
                moduleType: node.displayLabel || 'Submodule',
                connections: conns,
                boundingBox: bbox
              } as any);
            } else if (node.cellType === 'InputPort' || node.cellType === 'OutputPort') {
              ports.push({
                name: node.id,
                direction: node.cellType === 'InputPort' ? 'input' : 'output',
                size: 1,
                boundingBox: bbox
              } as any);
            } else {
              const inputs: string[] = Object.values(node.inputs || {}).map((c: any) => c.signal);
              const outputs: string[] = Object.values(node.outputs || {}).map((c: any) => c.signal);
              gates.push({
                id: node.id,
                type: node.cellType || 'BUF',
                inputs,
                output: outputs[0] || '',
                boundingBox: bbox
              } as any);
            }
          });
        } 
        else if (viewMode === 'netlist') {
          // Netlist Viewer (netlist.json)
          const cells = mod.cells || [];
          cells.forEach((cell: any) => {
            Object.values(cell.inputs || {}).forEach((conn: any) => {
              if (conn.signal) { inputsSet.add(conn.signal); allSignals.add(conn.signal); }
            });
            Object.values(cell.outputs || {}).forEach((conn: any) => {
              if (conn.signal) { outputsSet.add(conn.signal); allSignals.add(conn.signal); }
            });
          });

          // Infer ports
          inputsSet.forEach(sig => {
            if (!outputsSet.has(sig)) ports.push({ name: sig, direction: 'input', size: 1 });
          });
          outputsSet.forEach(sig => {
            const isRead = inputsSet.has(sig);
            const isTypicalOutput = /^(led|seg|lights|out_)/i.test(sig);
            if (!isRead || isTypicalOutput) ports.push({ name: sig, direction: 'output', size: 1 });
          });

          // Map instances vs primitive cells
          cells.forEach((cell: any) => {
            const isInst = cell.type === 'Instance';
            if (isInst) {
              const conns: Record<string, string> = {};
              Object.entries(cell.inputs || {}).forEach(([p, c]: any) => { conns[p] = c.signal; });
              Object.entries(cell.outputs || {}).forEach(([p, c]: any) => { conns[p] = c.signal; });
              instances.push({
                name: cell.id,
                moduleType: cell.parameters?.moduleType || cell.parameters?.type || 'Submodule',
                connections: conns
              });
            } else {
              const inputs: string[] = Object.values(cell.inputs || {}).map((c: any) => c.signal);
              const outputs: string[] = Object.values(cell.outputs || {}).map((c: any) => c.signal);
              gates.push({
                id: cell.id,
                type: cell.type || 'BUF',
                inputs,
                output: outputs[0] || ''
              });
            }
          });
        } 
        else {
          // Behavioral RTL Viewer (BehavioralRTL.json)
          const blocks = mod.blocks || [];
          blocks.forEach((block: any) => {
            Object.values(block.inputs || {}).forEach((conn: any) => {
              if (conn.signal) { inputsSet.add(conn.signal); allSignals.add(conn.signal); }
            });
            Object.values(block.outputs || {}).forEach((conn: any) => {
              if (conn.signal) { outputsSet.add(conn.signal); allSignals.add(conn.signal); }
            });
          });

          // Infer ports
          inputsSet.forEach(sig => {
            if (!outputsSet.has(sig)) ports.push({ name: sig, direction: 'input', size: 1 });
          });
          outputsSet.forEach(sig => {
            const isRead = inputsSet.has(sig);
            const isTypicalOutput = /^(led|seg|lights|out_)/i.test(sig);
            if (!isRead || isTypicalOutput) ports.push({ name: sig, direction: 'output', size: 1 });
          });

          // Map blocks
          blocks.forEach((b: any) => {
            const isInst = b.type === 'Instance';
            if (isInst) {
              const conns: Record<string, string> = {};
              Object.entries(b.inputs || {}).forEach(([p, c]: any) => { conns[p] = c.signal; });
              Object.entries(b.outputs || {}).forEach(([p, c]: any) => { conns[p] = c.signal; });
              instances.push({
                name: b.id,
                moduleType: b.parameters?.moduleType || b.parameters?.type || 'Submodule',
                connections: conns
              });
            } else {
              let gateType = b.type;
              if (b.type === 'LogicUnit') {
                gateType = b.parameters?.operator || 'AND';
              } else if (b.type === 'Inverter') {
                gateType = 'NOT';
              } else if (b.type === 'Buffer') {
                gateType = 'BUF';
              } else if (b.type === 'Multiplexer') {
                gateType = 'MUX';
              }

              const inputs: string[] = Object.values(b.inputs || {}).map((c: any) => c.signal);
              const outputs: string[] = Object.values(b.outputs || {}).map((c: any) => c.signal);
              
              gates.push({
                id: b.id,
                type: gateType as any,
                inputs,
                output: outputs[0] || ''
              });
            }
          });
        }

        return {
          name: mod.name,
          ports,
          instances,
          gates,
          wires: Array.from(allSignals)
        };
      });
    } catch (e) {
      console.error('Failed to parse active artifact:', e);
      return [];
    }
  }, [project, selectedArtifact, viewMode]);

  // Selected active module
  const activeModule = useMemo(() => {
    if (parsedModules.length === 0) return null;
    return parsedModules[currentModuleIndex] || parsedModules[0];
  }, [parsedModules, currentModuleIndex]);

  // 2. Auto-Layout Netlist Nodes
  const nodeLayouts = useMemo(() => {
    if (!activeModule) return [];

    const layouts: NodeLayout[] = [];
    
    if (viewMode === 'graph') {
      // Use pre-computed layout coordinates from the RTL Graph model
      // Inputs/Outputs
      activeModule.ports.forEach(p => {
        const bbox = (p as any).boundingBox || { x: 50, y: 50, width: 80, height: 20 };
        layouts.push({
          id: p.name,
          label: p.name,
          type: p.direction === 'input' ? 'port_in' : 'port_out',
          x: bbox.x,
          y: bbox.y,
          width: bbox.width,
          height: bbox.height,
          inputs: p.direction === 'output' ? [p.name] : [],
          outputs: p.direction === 'input' ? [p.name] : [],
          topologicalLevel: 0
        });
      });

      // Gates
      activeModule.gates.forEach(g => {
        const bbox = (g as any).boundingBox || { x: 150, y: 150, width: 50, height: 35 };
        layouts.push({
          id: g.id,
          label: g.type,
          type: 'gate',
          subType: g.type,
          x: bbox.x,
          y: bbox.y,
          width: bbox.width,
          height: bbox.height,
          inputs: g.inputs,
          outputs: [g.output],
          topologicalLevel: 0
        });
      });

      // Instances
      activeModule.instances.forEach(inst => {
        const bbox = (inst as any).boundingBox || { x: 250, y: 250, width: 120, height: 60 };
        const inputs = Object.values(inst.connections);
        const outputs = Object.keys(inst.connections);
        layouts.push({
          id: inst.name,
          label: inst.name,
          type: 'instance',
          subType: inst.moduleType,
          x: bbox.x,
          y: bbox.y,
          width: bbox.width,
          height: bbox.height,
          inputs,
          outputs,
          topologicalLevel: 0
        });
      });

      return layouts;
    }

    // Create Layout nodes (Auto-layout)
    // Inputs
    activeModule.ports.filter(p => p.direction === 'input').forEach(p => {
      layouts.push({
        id: p.name,
        label: p.name,
        type: 'port_in',
        x: 0, y: 0, width: 80, height: 20,
        inputs: [],
        outputs: [p.name],
        topologicalLevel: 0
      });
    });

    // Outputs (preliminary placement at high level)
    activeModule.ports.filter(p => p.direction === 'output').forEach(p => {
      layouts.push({
        id: p.name,
        label: p.name,
        type: 'port_out',
        x: 0, y: 0, width: 80, height: 20,
        inputs: [p.name],
        outputs: [],
        topologicalLevel: 4 // default target
      });
    });

    // Gates
    activeModule.gates.forEach(g => {
      layouts.push({
        id: g.id,
        label: g.type,
        type: 'gate',
        subType: g.type,
        x: 0, y: 0, width: 50, height: 35,
        inputs: g.inputs,
        outputs: [g.output],
        topologicalLevel: 1 // dependency logic will adjust
      });
    });

    // Instances
    activeModule.instances.forEach(inst => {
      const inputs = Object.values(inst.connections); // simplified representation
      const outputs = Object.keys(inst.connections);

      layouts.push({
        id: inst.name,
        label: inst.name,
        type: 'instance',
        subType: inst.moduleType,
        x: 0, y: 0, width: 120, height: 60,
        inputs,
        outputs,
        topologicalLevel: 2
      });
    });

    // Topological Levels Calculation
    let changed = true;
    let iterations = 0;
    while (changed && iterations < 5) {
      changed = false;
      iterations++;
      
      layouts.forEach(node => {
        if (node.type === 'port_in') return;
        
        let maxInputLevel = 0;
        node.inputs.forEach(inputSignal => {
          const producer = layouts.find(n => n.outputs.includes(inputSignal));
          if (producer) {
            maxInputLevel = Math.max(maxInputLevel, producer.topologicalLevel);
          }
        });

        const targetLevel = maxInputLevel + 1;
        if (node.type === 'port_out') {
          if (node.topologicalLevel !== targetLevel) {
            node.topologicalLevel = Math.max(targetLevel, 3);
            changed = true;
          }
        } else {
          if (node.topologicalLevel !== targetLevel) {
            node.topologicalLevel = targetLevel;
            changed = true;
          }
        }
      });
    }

    // Assign X and Y coordinates based on Level spacing
    const levelsMap = new Map<number, NodeLayout[]>();
    layouts.forEach(node => {
      if (!levelsMap.has(node.topologicalLevel)) {
        levelsMap.set(node.topologicalLevel, []);
      }
      levelsMap.get(node.topologicalLevel)!.push(node);
    });

    const colWidth = 240;
    const rowGap = 80;

    levelsMap.forEach((nodes, level) => {
      nodes.forEach((node, idx) => {
        node.x = level * colWidth + 50;
        node.y = idx * rowGap + 80;
      });
    });

    return layouts;
  }, [activeModule, viewMode]);

  // Find all wires and connections in the layout
  const netConnections = useMemo(() => {
    if (!activeModule) return [];
    
    const conns: Array<{ from: NodeLayout; to: NodeLayout; signal: string }> = [];

    nodeLayouts.forEach(node => {
      node.inputs.forEach(inputSignal => {
        // Find who produces this input signal
        const producer = nodeLayouts.find(p => p.outputs.includes(inputSignal) && p.id !== node.id);
        if (producer) {
          conns.push({
            from: producer,
            to: node,
            signal: inputSignal
          });
        }
      });
    });

    return conns;
  }, [nodeLayouts, activeModule]);

  // Tracing Fan-in and Fan-out paths for Signal Flow highlighting
  const tracedSignalFlow = useMemo(() => {
    if (!selectedNodeId) return { nodes: new Set<string>(), nets: new Set<string>() };
    const nodes = new Set<string>([selectedNodeId]);
    const nets = new Set<string>();

    const targetNode = nodeLayouts.find(n => n.id === selectedNodeId);
    if (!targetNode) return { nodes, nets };

    // Highlight inputs (Fan-in)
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

    // Highlight outputs (Fan-out)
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

  // 3. Canvas Drag/Zoom Navigation
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button === 0) {
      // Check if clicked on a node
      const rect = canvasRef.current!.getBoundingClientRect();
      const clickX = (e.clientX - rect.left - position.x) / scale;
      const clickY = (e.clientY - rect.top - position.y) / scale;

      const hit = nodeLayouts.find(n => 
        clickX >= n.x && clickX <= n.x + n.width &&
        clickY >= n.y && clickY <= n.y + n.height
      );

      if (hit) {
        setSelectedNodeId(hit.id);
        // Cross Probing trigger: select matching signal
        const matchingSig = hit.outputs[0] || hit.inputs[0];
        if (matchingSig) setSelectedSignal(matchingSig);
      } else {
        // Drag background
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
      setScale(s => Math.min(s * zoomFactor, 3.0));
    } else {
      setScale(s => Math.max(s / zoomFactor, 0.2));
    }
  };

  const handleResetView = () => {
    setScale(1.0);
    setPosition({ x: 50, y: 50 });
  };

  // 4. Draw RTL Schematics Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    
    // Scale for high pixel density displays
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr * scale, dpr * scale);

    // Apply translation matrix offset
    ctx.translate(position.x / scale, position.y / scale);

    // Clear background
    ctx.fillStyle = '#060811';
    ctx.fillRect(-position.x/scale, -position.y/scale, width/scale, height/scale);

    // Draw Grid patterns
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 0.5;
    const gridSize = 40;
    const startGridX = Math.floor((-position.x/scale) / gridSize) * gridSize;
    const endGridX = Math.ceil((width - position.x)/scale / gridSize) * gridSize;
    const startGridY = Math.floor((-position.y/scale) / gridSize) * gridSize;
    const endGridY = Math.ceil((height - position.y)/scale / gridSize) * gridSize;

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

    // 5. Orthogonal Routing Wire Lines
    netConnections.forEach(conn => {
      const isHighlighted = tracedSignalFlow.nets.has(conn.signal) || selectedSignal === conn.signal;
      ctx.strokeStyle = isHighlighted ? '#22d3ee' : '#334155';
      ctx.lineWidth = isHighlighted ? 1.8 : 1.0;

      // Start pin (Middle right of node)
      const x1 = conn.from.x + conn.from.width;
      const y1 = conn.from.y + conn.from.height / 2;

      // End pin (Middle left of node)
      const x2 = conn.to.x;
      const y2 = conn.to.y + conn.to.height / 2;

      // Orthogonal (3 segment 90-deg route)
      const midX = x1 + (x2 - x1) / 2;

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(midX, y1);
      ctx.lineTo(midX, y2);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // Draw arrow tip on connection end
      ctx.fillStyle = isHighlighted ? '#22d3ee' : '#334155';
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - 4, y2 - 3);
      ctx.lineTo(x2 - 4, y2 + 3);
      ctx.fill();
    });

    // 6. Draw Block Schematic Nodes
    nodeLayouts.forEach(node => {
      const isTraced = tracedSignalFlow.nodes.has(node.id);
      const isSelected = selectedNodeId === node.id;
      
      // Node border color based on focus
      ctx.strokeStyle = isSelected ? '#38bdf8' : isTraced ? '#06b6d4' : '#475569';
      ctx.lineWidth = isSelected ? 2 : 1;

      // Fill node backgrounds
      if (node.type === 'port_in') {
        ctx.fillStyle = '#064e3b';
        ctx.fillRect(node.x, node.y, node.width, node.height);
        ctx.strokeRect(node.x, node.y, node.width, node.height);

        ctx.fillStyle = '#10b981';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(node.label, node.x + node.width / 2, node.y + 13);
      } 
      else if (node.type === 'port_out') {
        ctx.fillStyle = '#7c2d12';
        ctx.fillRect(node.x, node.y, node.width, node.height);
        ctx.strokeRect(node.x, node.y, node.width, node.height);

        ctx.fillStyle = '#f97316';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(node.label, node.x + node.width / 2, node.y + 13);
      } 
      else if (node.type === 'gate') {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(node.x, node.y, node.width, node.height);
        ctx.strokeRect(node.x, node.y, node.width, node.height);

        ctx.fillStyle = '#94a3b8';
        ctx.font = 'bold 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(node.label, node.x + node.width / 2, node.y + 16);
        ctx.font = '7px monospace';
        ctx.fillText(node.subType || '', node.x + node.width / 2, node.y + 26);
      } 
      else if (node.type === 'instance') {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(node.x, node.y, node.width, node.height);
        ctx.strokeRect(node.x, node.y, node.width, node.height);

        // Header bar on module
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(node.x, node.y, node.width, 16);
        ctx.strokeRect(node.x, node.y, node.width, 16);

        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(node.label, node.x + 6, node.y + 11);

        ctx.fillStyle = '#64748b';
        ctx.font = '8px sans-serif';
        ctx.fillText(`type: ${node.subType}`, node.x + 6, node.y + 30);
      }
    });

  }, [scale, position, nodeLayouts, netConnections, tracedSignalFlow, selectedNodeId, selectedSignal]);

  // Sidebar Filter Tree
  const filteredTreeModules = useMemo(() => {
    if (!searchQuery.trim()) return parsedModules;
    const q = searchQuery.toLowerCase();
    return parsedModules.filter(m => m.name.toLowerCase().includes(q));
  }, [parsedModules, searchQuery]);

  return (
    <div className="flex-1 flex bg-[#060811] text-slate-350 h-full overflow-hidden select-none border border-slate-800 rounded-lg">
      
      {/* MODULE TREE SIDEBAR */}
      <div className="w-64 border-r border-slate-800/80 bg-[#030509]/30 flex flex-col shrink-0">
        
        {/* Search */}
        <div className="p-2 border-b border-slate-800 bg-[#030509] flex items-center">
          <Search size={11} className="text-slate-500 mr-2" />
          <input 
            type="text"
            placeholder="Search Modules Tree..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="bg-transparent border-none outline-none text-[10px] text-slate-300 w-full font-sans"
          />
        </div>

        {/* Modules List */}
        <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1">
          <div className="text-[9px] font-bold text-slate-500 uppercase tracking-widest px-2 mb-1">RTL Hierarchy Modules</div>
          
          {filteredTreeModules.map((m, idx) => {
            const isActive = idx === currentModuleIndex;
            return (
              <div 
                key={m.name}
                onClick={() => {
                  setCurrentModuleIndex(idx);
                  setSelectedNodeId(null);
                }}
                className={`flex items-center gap-2 py-1.5 px-3 rounded cursor-pointer transition-colors text-[11px] font-mono ${isActive ? 'bg-sky-500/10 text-sky-400 font-bold border border-sky-500/30' : 'hover:bg-slate-800/20 text-slate-300 border border-transparent'}`}
              >
                <Cpu size={12} className={isActive ? 'text-sky-400' : 'text-slate-500'} />
                <span>{m.name}</span>
              </div>
            );
          })}
        </div>

        {/* Netlist Stats */}
        {activeModule && (
          <div className="p-3 border-t border-slate-800 bg-[#030509]/40 text-[10px] font-mono text-slate-500">
            <div className="flex justify-between"><span>Inputs:</span> <span className="text-slate-350">{activeModule.ports.filter(p => p.direction === 'input').length}</span></div>
            <div className="flex justify-between"><span>Outputs:</span> <span className="text-slate-350">{activeModule.ports.filter(p => p.direction === 'output').length}</span></div>
            <div className="flex justify-between"><span>Insts:</span> <span className="text-slate-350">{activeModule.instances.length}</span></div>
            <div className="flex justify-between"><span>Logic Gates:</span> <span className="text-slate-350">{activeModule.gates.length}</span></div>
          </div>
        )}
      </div>

      {/* SCHEMATIC GRAPH WINDOW */}
      <div className="flex-1 flex flex-col overflow-hidden relative">
        
        {/* Floating Toolbar */}
        <div className="absolute top-4 right-4 flex bg-[#0d1117]/90 border border-slate-800 rounded shadow-lg z-10 backdrop-blur-sm">
          <button className="p-2 text-[#8b949e] hover:text-white" onClick={() => setScale(s => Math.min(s * 1.2, 3.0))}><ZoomIn size={14}/></button>
          <button className="p-2 text-[#8b949e] hover:text-white" onClick={() => setScale(s => Math.max(s * 0.8, 0.2))}><ZoomOut size={14}/></button>
          <button className="p-2 text-[#8b949e] hover:text-white" onClick={handleResetView}><Maximize size={14}/></button>
        </div>

        {/* Active Module Header */}
        <div className="h-8 bg-[#030509] border-b border-slate-800/80 px-4 flex items-center justify-between text-xs font-bold text-slate-400">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1.5 font-mono">
              <Layers size={13} className="text-sky-400" />
              <span>Active Module:</span>
              <span className="text-sky-400 text-xs">{activeModule?.name || 'None'}</span>
            </div>

            <div className="flex bg-[#0d1117] rounded border border-slate-800 p-0.5 ml-2">
              <button
                onClick={() => setViewMode('behavioral')}
                className={`px-2 py-0.5 rounded-[3px] text-[9px] uppercase font-bold cursor-pointer transition-colors ${viewMode === 'behavioral' ? 'bg-sky-500/20 text-sky-400' : 'text-slate-500 hover:text-slate-350'}`}
              >
                Behavioral RTL
              </button>
              <button
                onClick={() => setViewMode('netlist')}
                className={`px-2 py-0.5 rounded-[3px] text-[9px] uppercase font-bold cursor-pointer transition-colors ${viewMode === 'netlist' ? 'bg-sky-500/20 text-sky-400' : 'text-slate-500 hover:text-slate-350'}`}
              >
                Netlist
              </button>
              <button
                onClick={() => setViewMode('graph')}
                className={`px-2 py-0.5 rounded-[3px] text-[9px] uppercase font-bold cursor-pointer transition-colors ${viewMode === 'graph' ? 'bg-sky-500/20 text-sky-400' : 'text-slate-500 hover:text-slate-350'}`}
              >
                RTL Graph
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 text-[10px] text-slate-500 font-normal font-sans">
            <GitFork size={12} className="text-amber-500" />
            <span>Click node to trace Fan-in / Fan-out flow path</span>
          </div>
        </div>

        {/* Canvas Area */}
        <div className="flex-1 w-full h-full relative overflow-hidden">
          {!selectedArtifact ? (
            <div className="absolute inset-0 flex items-center justify-center bg-[#060811] text-slate-400 font-sans text-xs">
              Compile the project to generate this artifact.
            </div>
          ) : (
            <canvas 
              ref={canvasRef}
              className="w-full h-full block cursor-grab active:cursor-grabbing"
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
              onWheel={handleWheel}
            />
          )}
        </div>

        {/* Bottom Status bar */}
        <div className="h-6 bg-[#030509] border-t border-slate-800/60 px-4 flex items-center justify-between text-[10px] text-slate-500 shrink-0 font-mono">
          <span>Netlist Router: Orthogonal segments solver</span>
          {selectedSignal && (
            <span className="text-sky-400 font-bold">Selected net: {selectedSignal}</span>
          )}
        </div>

      </div>

    </div>
  );
};
export default RTLViewer;
