import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  Play, 
  Pause, 
  SkipForward, 
  RotateCcw, 
  Plus, 
  Trash2, 
  HelpCircle, 
  ChevronRight, 
  Database, 
  Layers, 
  Sliders, 
  Workflow, 
  ZoomIn, 
  ZoomOut, 
  Maximize2 
} from 'lucide-react';

interface ComponentNode {
  id: string;
  type: 'and' | 'or' | 'not' | 'xor' | 'input' | 'clock' | 'led';
  x: number;
  y: number;
  value: number;
  label: string;
  inputs: string[]; // Component IDs that feed into this node
}

interface WireConnection {
  fromId: string;
  toId: string;
}

export const LogicSimulator: React.FC = () => {
  // State variables
  const [components, setComponents] = useState<ComponentNode[]>([
    { id: 'in_a', type: 'input', x: 80, y: 120, value: 1, label: 'Input A', inputs: [] },
    { id: 'in_b', type: 'input', x: 80, y: 220, value: 0, label: 'Input B', inputs: [] },
    { id: 'gate_and', type: 'and', x: 260, y: 150, value: 0, label: 'AND Gate', inputs: ['in_a', 'in_b'] },
    { id: 'led_out', type: 'led', x: 440, y: 170, value: 0, label: 'LED Output', inputs: ['gate_and'] },
  ]);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [clockTick, setClockTick] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1.0);
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [creatingWireFromId, setCreatingWireFromId] = useState<string | null>(null);
  
  const canvasRef = useRef<SVGSVGElement>(null);

  // Auto logic evaluation loop
  useEffect(() => {
    const interval = setInterval(() => {
      if (isPlaying) {
        setClockTick(prev => prev + 1);
      }
    }, 500);
    return () => clearInterval(interval);
  }, [isPlaying]);

  // Evaluate the entire gate netlist
  const evaluatedComponents = useMemo(() => {
    // Clone nodes to prevent mutations
    const nodes = JSON.parse(JSON.stringify(components)) as ComponentNode[];
    
    // Simple topological solver (since we have standard feed-forward circuits)
    // Run multiple passes to propagate signal values
    for (let pass = 0; pass < 5; pass++) {
      nodes.forEach(node => {
        if (node.type === 'input') {
          // Keep current user-controlled value
          return;
        }
        if (node.type === 'clock') {
          // Clock toggles with clock ticks
          node.value = clockTick % 2 === 0 ? 1 : 0;
          return;
        }

        // Get inputs
        const inputVals = node.inputs.map(inputId => {
          const src = nodes.find(n => n.id === inputId);
          return src ? src.value : 0;
        });

        if (node.type === 'and') {
          node.value = inputVals.length > 0 && inputVals.every(v => v === 1) ? 1 : 0;
        } else if (node.type === 'or') {
          node.value = inputVals.length > 0 && inputVals.some(v => v === 1) ? 1 : 0;
        } else if (node.type === 'not') {
          node.value = inputVals.length > 0 && inputVals[0] === 0 ? 1 : 0;
        } else if (node.type === 'xor') {
          node.value = inputVals.length > 0 && inputVals.filter(v => v === 1).length % 2 === 1 ? 1 : 0;
        } else if (node.type === 'led') {
          node.value = inputVals.length > 0 ? inputVals[0] : 0;
        }
      });
    }

    return nodes;
  }, [components, clockTick]);

  // Synchronize evaluated values back to component list (avoiding infinite loops)
  const handleToggleInput = (id: string) => {
    setComponents(prev => prev.map(node => {
      if (node.id === id && node.type === 'input') {
        return { ...node, value: node.value === 1 ? 0 : 1 };
      }
      return node;
    }));
  };

  // Node Drag Handlers
  const handleNodeMouseDown = (e: React.MouseEvent, node: ComponentNode) => {
    e.stopPropagation();
    setSelectedNodeId(node.id);
    
    // Store drag offset relative to top-left of component box
    const clientX = e.clientX;
    const clientY = e.clientY;
    setDraggingNodeId(node.id);
    setDragOffset({
      x: (clientX / zoom) - node.x,
      y: (clientY / zoom) - node.y
    });
  };

  const handleCanvasMouseMove = (e: React.MouseEvent) => {
    if (draggingNodeId) {
      const clientX = e.clientX;
      const clientY = e.clientY;
      const newX = Math.max(20, Math.min(1200, (clientX / zoom) - dragOffset.x));
      const newY = Math.max(20, Math.min(800, (clientY / zoom) - dragOffset.y));
      
      setComponents(prev => prev.map(n => {
        if (n.id === draggingNodeId) {
          return { ...n, x: Math.round(newX / 10) * 10, y: Math.round(newY / 10) * 10 }; // snap to 10px grid
        }
        return n;
      }));
    }
  };

  const handleCanvasMouseUp = () => {
    setDraggingNodeId(null);
  };

  // Add component helper
  const addComponent = (type: ComponentNode['type']) => {
    const id = `${type}_${Date.now().toString().slice(-4)}`;
    const labelMap: Record<ComponentNode['type'], string> = {
      and: 'AND Gate',
      or: 'OR Gate',
      not: 'NOT Gate',
      xor: 'XOR Gate',
      input: 'Switch Input',
      clock: 'System Clock',
      led: 'LED Pin'
    };
    
    const newNode: ComponentNode = {
      id,
      type,
      x: 180 + Math.random() * 80,
      y: 120 + Math.random() * 120,
      value: 0,
      label: labelMap[type],
      inputs: []
    };

    setComponents(prev => [...prev, newNode]);
    setSelectedNodeId(id);
  };

  // Delete selected component
  const deleteSelected = () => {
    if (!selectedNodeId) return;
    setComponents(prev => {
      // Remove node
      const filtered = prev.filter(n => n.id !== selectedNodeId);
      // Clean up inputs on other nodes pointing to this node
      return filtered.map(n => ({
        ...n,
        inputs: n.inputs.filter(inputId => inputId !== selectedNodeId)
      }));
    });
    setSelectedNodeId(null);
  };

  // Connect wires
  const handlePortClick = (e: React.MouseEvent, nodeId: string, isOutput: boolean) => {
    e.stopPropagation();
    if (isOutput) {
      setCreatingWireFromId(nodeId);
    } else {
      if (creatingWireFromId && creatingWireFromId !== nodeId) {
        // Add creatingWireFromId to this node's inputs
        setComponents(prev => prev.map(n => {
          if (n.id === nodeId) {
            // AND/OR/XOR support 2 inputs, NOT/LED support 1 input
            const maxInputs = (n.type === 'not' || n.type === 'led') ? 1 : 2;
            const updatedInputs = n.inputs.includes(creatingWireFromId)
              ? n.inputs
              : [...n.inputs, creatingWireFromId].slice(-maxInputs);
            return { ...n, inputs: updatedInputs };
          }
          return n;
        }));
      }
      setCreatingWireFromId(null);
    }
  };

  // Template loaders
  const loadTemplate = (templateName: string) => {
    if (templateName === 'half_adder') {
      setComponents([
        { id: 'a', type: 'input', x: 80, y: 100, value: 1, label: 'Input A', inputs: [] },
        { id: 'b', type: 'input', x: 80, y: 240, value: 1, label: 'Input B', inputs: [] },
        { id: 'xor_gate', type: 'xor', x: 260, y: 110, value: 0, label: 'XOR (Sum)', inputs: ['a', 'b'] },
        { id: 'and_gate', type: 'and', x: 260, y: 230, value: 0, label: 'AND (Carry)', inputs: ['a', 'b'] },
        { id: 'sum_led', type: 'led', x: 440, y: 130, value: 0, label: 'Sum S', inputs: ['xor_gate'] },
        { id: 'carry_led', type: 'led', x: 440, y: 250, value: 0, label: 'Carry Cout', inputs: ['and_gate'] },
      ]);
    } else if (templateName === 'mux') {
      setComponents([
        { id: 'd0', type: 'input', x: 80, y: 80, value: 1, label: 'Data D0', inputs: [] },
        { id: 'd1', type: 'input', x: 80, y: 280, value: 0, label: 'Data D1', inputs: [] },
        { id: 'sel', type: 'input', x: 80, y: 180, value: 0, label: 'Select Sel', inputs: [] },
        { id: 'not_sel', type: 'not', x: 180, y: 180, value: 1, label: 'NOT Sel', inputs: ['sel'] },
        { id: 'and0', type: 'and', x: 280, y: 100, value: 0, label: 'AND D0', inputs: ['d0', 'not_sel'] },
        { id: 'and1', type: 'and', x: 280, y: 260, value: 0, label: 'AND D1', inputs: ['d1', 'sel'] },
        { id: 'or_out', type: 'or', x: 400, y: 180, value: 0, label: 'OR Out', inputs: ['and0', 'and1'] },
        { id: 'y_led', type: 'led', x: 520, y: 200, value: 0, label: 'Output Y', inputs: ['or_out'] },
      ]);
    } else if (templateName === 'latch') {
      setComponents([
        { id: 'set_btn', type: 'input', x: 80, y: 100, value: 0, label: 'Set S', inputs: [] },
        { id: 'reset_btn', type: 'input', x: 80, y: 260, value: 0, label: 'Reset R', inputs: [] },
        { id: 'nor1', type: 'or', x: 260, y: 120, value: 0, label: 'Latch Q', inputs: ['set_btn', 'nor2'] },
        { id: 'nor2', type: 'or', x: 260, y: 240, value: 1, label: 'Latch Q_not', inputs: ['reset_btn', 'nor1'] },
        { id: 'q_led', type: 'led', x: 440, y: 140, value: 0, label: 'Output Q', inputs: ['nor1'] },
      ]);
    }
  };

  // Render Wire Bezier Curve
  const drawWirePath = (nodeFrom: ComponentNode, nodeTo: ComponentNode, inputIdx: number) => {
    // Coordinates of output pin (right side of node)
    const fromX = nodeFrom.x + 100;
    const fromY = nodeFrom.y + 25;

    // Coordinates of input pin (left side of node)
    const toX = nodeTo.x;
    // Offset input pins on gates (AND/OR/XOR have two input pins, others have one)
    const isMultiInput = (nodeTo.type === 'and' || nodeTo.type === 'or' || nodeTo.type === 'xor');
    const toY = nodeTo.y + (isMultiInput ? (inputIdx === 0 ? 15 : 35) : 25);

    const controlX1 = fromX + 40;
    const controlY1 = fromY;
    const controlX2 = toX - 40;
    const controlY2 = toY;

    const isActive = nodeFrom.value === 1;

    return (
      <path 
        key={`${nodeFrom.id}-${nodeTo.id}-${inputIdx}`}
        d={`M ${fromX} ${fromY} C ${controlX1} ${controlY1}, ${controlX2} ${controlY2}, ${toX} ${toY}`}
        fill="none"
        stroke={isActive ? '#22D3EE' : '#334155'}
        strokeWidth={isActive ? '3' : '2'}
        strokeDasharray={nodeFrom.type === 'clock' && isPlaying ? '4,4' : undefined}
        className="transition-all duration-150"
      />
    );
  };

  const selectedNode = evaluatedComponents.find(n => n.id === selectedNodeId);

  return (
    <div className="flex-1 flex flex-col h-full bg-[#060811] overflow-hidden select-none relative font-sans">
      
      {/* 1. Logic Simulator Header Action Ribbon */}
      <div className="h-12 border-b border-slate-800/80 px-4 bg-[#0A0D18] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-400">
            <Workflow size={15} />
          </div>
          <div>
            <span className="text-[11px] font-black tracking-wider text-slate-100 uppercase">Logic Simulator Sandbox</span>
            <span className="block text-[8px] text-slate-500 font-mono mt-0.5">Visual gate schematic simulation engine</span>
          </div>
        </div>

        {/* Playback Controls */}
        <div className="flex items-center gap-1.5 bg-[#111622] border border-slate-800/80 rounded-lg p-0.5">
          <button 
            onClick={() => setIsPlaying(!isPlaying)}
            className={`px-3 py-1 rounded border-none cursor-pointer text-[10px] font-extrabold flex items-center gap-1.5 transition-colors ${isPlaying ? 'bg-sky-500/15 text-sky-400' : 'bg-transparent text-slate-400 hover:text-white'}`}
          >
            {isPlaying ? <Pause size={10} /> : <Play size={10} />}
            <span>{isPlaying ? 'ACTIVE' : 'PAUSED'}</span>
          </button>
          <button 
            onClick={() => setClockTick(prev => prev + 1)}
            disabled={isPlaying}
            className="p-1 hover:bg-slate-800 rounded text-slate-400 disabled:opacity-25 border-none bg-transparent cursor-pointer"
            title="Step clock cycle"
          >
            <SkipForward size={11} />
          </button>
          <button 
            onClick={() => {
              setClockTick(0);
              setComponents(prev => prev.map(n => ({ ...n, value: 0 })));
            }}
            className="p-1 hover:bg-slate-800 rounded text-slate-400 border-none bg-transparent cursor-pointer"
            title="Reset simulation state"
          >
            <RotateCcw size={11} />
          </button>
        </div>

        {/* Load Templates Dropdown */}
        <div className="flex items-center gap-1.5">
          <span className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">Presets:</span>
          <button 
            onClick={() => loadTemplate('half_adder')}
            className="px-2 py-1 text-[9.5px] font-bold bg-[#1C2128] border border-slate-800 rounded hover:border-slate-700 text-slate-300 hover:text-white cursor-pointer transition-colors"
          >
            Half Adder
          </button>
          <button 
            onClick={() => loadTemplate('mux')}
            className="px-2 py-1 text-[9.5px] font-bold bg-[#1C2128] border border-slate-800 rounded hover:border-slate-700 text-slate-300 hover:text-white cursor-pointer transition-colors"
          >
            2:1 MUX
          </button>
          <button 
            onClick={() => loadTemplate('latch')}
            className="px-2 py-1 text-[9.5px] font-bold bg-[#1C2128] border border-slate-800 rounded hover:border-slate-700 text-slate-300 hover:text-white cursor-pointer transition-colors"
          >
            SR Latch
          </button>
        </div>
      </div>

      {/* 2. Main split view: left component drawer, middle canvas, right sidebar */}
      <div className="flex-1 flex overflow-hidden min-h-0 w-full">
        
        {/* Left Gate Palette */}
        <div className="w-[180px] bg-[#0A0D18] border-r border-slate-800/80 p-3 flex flex-col gap-3.5 shrink-0 overflow-y-auto">
          <div className="text-[9px] font-black text-slate-500 uppercase tracking-widest leading-none pl-1">Circuit Elements</div>
          
          {/* Section: Inputs */}
          <div className="space-y-1.5">
            <span className="text-[8px] font-bold text-slate-650 uppercase tracking-widest pl-1 block">Input Pins</span>
            <button 
              onClick={() => addComponent('input')}
              className="w-full flex items-center justify-between p-2 rounded-lg bg-[#111622] hover:bg-slate-850 border border-slate-800/80 text-left text-[10px] font-bold text-slate-300 cursor-pointer transition-all"
            >
              <span>Toggle Switch</span>
              <span className="text-[8px] font-mono text-cyan-400 bg-cyan-500/10 px-1 rounded">SW</span>
            </button>
            <button 
              onClick={() => addComponent('clock')}
              className="w-full flex items-center justify-between p-2 rounded-lg bg-[#111622] hover:bg-slate-850 border border-slate-800/80 text-left text-[10px] font-bold text-slate-300 cursor-pointer transition-all"
            >
              <span>Clock Gen (1Hz)</span>
              <span className="text-[8px] font-mono text-indigo-400 bg-indigo-500/10 px-1 rounded">CLK</span>
            </button>
          </div>

          {/* Section: Logic Gates */}
          <div className="space-y-1.5">
            <span className="text-[8px] font-bold text-slate-650 uppercase tracking-widest pl-1 block">Logic Gates</span>
            <button 
              onClick={() => addComponent('and')}
              className="w-full flex items-center justify-between p-2 rounded-lg bg-[#111622] hover:bg-slate-850 border border-slate-800/80 text-left text-[10px] font-bold text-slate-300 cursor-pointer transition-all"
            >
              <span>AND Gate</span>
              <span className="text-[8px] font-mono text-emerald-400 bg-emerald-500/10 px-1 rounded">&</span>
            </button>
            <button 
              onClick={() => addComponent('or')}
              className="w-full flex items-center justify-between p-2 rounded-lg bg-[#111622] hover:bg-slate-850 border border-slate-800/80 text-left text-[10px] font-bold text-slate-300 cursor-pointer transition-all"
            >
              <span>OR Gate</span>
              <span className="text-[8px] font-mono text-rose-400 bg-rose-500/10 px-1 rounded">|</span>
            </button>
            <button 
              onClick={() => addComponent('not')}
              className="w-full flex items-center justify-between p-2 rounded-lg bg-[#111622] hover:bg-slate-850 border border-slate-800/80 text-left text-[10px] font-bold text-slate-300 cursor-pointer transition-all"
            >
              <span>NOT Inverter</span>
              <span className="text-[8px] font-mono text-amber-400 bg-amber-500/10 px-1 rounded">~</span>
            </button>
            <button 
              onClick={() => addComponent('xor')}
              className="w-full flex items-center justify-between p-2 rounded-lg bg-[#111622] hover:bg-slate-850 border border-slate-800/80 text-left text-[10px] font-bold text-slate-300 cursor-pointer transition-all"
            >
              <span>XOR Gate</span>
              <span className="text-[8px] font-mono text-purple-400 bg-purple-500/10 px-1 rounded">^</span>
            </button>
          </div>

          {/* Section: Outputs */}
          <div className="space-y-1.5">
            <span className="text-[8px] font-bold text-slate-650 uppercase tracking-widest pl-1 block">Output Pins</span>
            <button 
              onClick={() => addComponent('led')}
              className="w-full flex items-center justify-between p-2 rounded-lg bg-[#111622] hover:bg-slate-850 border border-slate-800/80 text-left text-[10px] font-bold text-slate-300 cursor-pointer transition-all"
            >
              <span>Chamber LED</span>
              <span className="text-[8px] font-mono text-pink-400 bg-pink-500/10 px-1 rounded">LED</span>
            </button>
          </div>

          {/* Action Footer */}
          <div className="mt-auto border-t border-slate-850 pt-3">
            {selectedNodeId ? (
              <button 
                onClick={deleteSelected}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 text-[10px] font-bold cursor-pointer transition-colors"
              >
                <Trash2 size={11} />
                <span>Remove Selection</span>
              </button>
            ) : (
              <div className="text-[9px] text-slate-600 leading-relaxed font-mono text-center select-none">
                Click element to spawn, drag to position, click output then click input to route wires.
              </div>
            )}
          </div>
        </div>

        {/* Center SVG Circuit Canvas */}
        <div className="flex-1 h-full relative overflow-hidden bg-[#060811] bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:16px_16px]">
          
          {/* Connection prompt */}
          {creatingWireFromId && (
            <div className="absolute top-4 left-4 z-10 px-3 py-1.5 bg-cyan-500/10 border border-cyan-500/30 text-[10px] font-mono text-cyan-400 rounded-lg animate-pulse flex items-center gap-1.5 shadow-lg shadow-cyan-500/5">
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-ping" />
              <span>Selecting connection destination pin... Click input port (gray dot)</span>
            </div>
          )}

          {/* Virtual Canvas */}
          <svg
            ref={canvasRef}
            className="w-full h-full block cursor-crosshair"
            onMouseMove={handleCanvasMouseMove}
            onMouseUp={handleCanvasMouseUp}
            onMouseLeave={handleCanvasMouseUp}
          >
            {/* 1. Wire connections */}
            {evaluatedComponents.map(node => {
              return node.inputs.map((inputId, idx) => {
                const sourceNode = evaluatedComponents.find(n => n.id === inputId);
                if (sourceNode) {
                  return drawWirePath(sourceNode, node, idx);
                }
                return null;
              });
            })}

            {/* 2. Drag/Connection feedback wire */}
            {creatingWireFromId && (() => {
              const srcNode = evaluatedComponents.find(n => n.id === creatingWireFromId);
              if (srcNode) {
                return (
                  <line 
                    x1={srcNode.x + 100}
                    y1={srcNode.y + 25}
                    x2={srcNode.x + 140}
                    y2={srcNode.y + 25}
                    stroke="#22D3EE"
                    strokeWidth="1.5"
                    strokeDasharray="3,3"
                  />
                );
              }
              return null;
            })()}

            {/* 3. Render Nodes */}
            {evaluatedComponents.map(node => {
              const isSelected = selectedNodeId === node.id;
              const hasOutput = node.type !== 'led';
              const isInputNode = node.type === 'input' || node.type === 'clock';

              return (
                <g 
                  key={node.id} 
                  transform={`translate(${node.x}, ${node.y})`}
                  className="cursor-grab active:cursor-grabbing group"
                >
                  {/* Node Box container */}
                  <rect
                    width="100"
                    height="50"
                    rx="8"
                    ry="8"
                    fill={isSelected ? '#1E293B' : '#0F172A'}
                    stroke={isSelected ? '#38BDF8' : '#334155'}
                    strokeWidth={isSelected ? '2' : '1'}
                    onMouseDown={(e) => handleNodeMouseDown(e, node)}
                    className="transition-all hover:stroke-slate-400"
                  />

                  {/* Node Icon/Label text */}
                  <text 
                    x="50" 
                    y="22" 
                    textAnchor="middle" 
                    fill="#F1F5F9" 
                    className="text-[9.5px] font-sans font-bold select-none pointer-events-none"
                  >
                    {node.label}
                  </text>

                  {/* Subtitle/State */}
                  <text 
                    x="50" 
                    y="36" 
                    textAnchor="middle" 
                    fill={node.value === 1 ? '#22D3EE' : '#64748B'} 
                    className="text-[8.5px] font-mono font-black uppercase tracking-wider select-none pointer-events-none"
                  >
                    {node.type === 'input' ? (node.value === 1 ? 'SWITCH ON' : 'SWITCH OFF') : `OUT: ${node.value}`}
                  </text>

                  {/* Input ports indicators (clamped dots on the left) */}
                  {!isInputNode && (
                    <>
                      {/* Port 1 dot */}
                      <circle
                        cx="0"
                        cy={node.type === 'not' || node.type === 'led' ? '25' : '15'}
                        r="4.5"
                        fill={node.inputs.length > 0 ? '#334155' : '#475569'}
                        stroke="#1E293B"
                        strokeWidth="1"
                        onClick={(e) => handlePortClick(e, node.id, false)}
                        className="cursor-pointer hover:fill-sky-400"
                      >
                        <title>Input Pin A</title>
                      </circle>
                      {/* Port 2 dot (only for AND/OR/XOR gates) */}
                      {(node.type === 'and' || node.type === 'or' || node.type === 'xor') && (
                        <circle
                          cx="0"
                          cy="35"
                          r="4.5"
                          fill={node.inputs.length > 1 ? '#334155' : '#475569'}
                          stroke="#1E293B"
                          strokeWidth="1"
                          onClick={(e) => handlePortClick(e, node.id, false)}
                          className="cursor-pointer hover:fill-sky-400"
                        >
                          <title>Input Pin B</title>
                        </circle>
                      )}
                    </>
                  )}

                  {/* Output port indicator (glowing dot on the right) */}
                  {hasOutput && (
                    <circle
                      cx="100"
                      cy="25"
                      r="4.5"
                      fill={node.value === 1 ? '#22D3EE' : '#334155'}
                      stroke="#1E293B"
                      strokeWidth="1"
                      onClick={(e) => handlePortClick(e, node.id, true)}
                      className="cursor-pointer hover:fill-cyan-300"
                    >
                      <title>Route Output wire</title>
                    </circle>
                  )}

                  {/* Toggle Switch Button overlay inside input switches */}
                  {node.type === 'input' && (
                    <rect
                      x="35"
                      y="39"
                      width="30"
                      height="8"
                      rx="3"
                      fill={node.value === 1 ? '#0EA5E9' : '#334155'}
                      className="cursor-pointer transition-colors"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleInput(node.id);
                      }}
                    />
                  )}
                </g>
              );
            })}
          </svg>

          {/* Floating Canvas Tools */}
          <div className="absolute bottom-4 right-4 flex bg-[#0d1117]/90 border border-slate-800 rounded shadow-lg z-10 backdrop-blur-sm p-1 gap-1">
            <button onClick={() => setZoom(prev => Math.min(1.5, prev + 0.1))} className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded border-none bg-transparent cursor-pointer">
              <ZoomIn size={13} />
            </button>
            <button onClick={() => setZoom(prev => Math.max(0.7, prev - 0.1))} className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded border-none bg-transparent cursor-pointer">
              <ZoomOut size={13} />
            </button>
            <button onClick={() => setZoom(1.0)} className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded border-none bg-transparent cursor-pointer" title="Zoom to Fit">
              <Maximize2 size={13} />
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
export default LogicSimulator;
