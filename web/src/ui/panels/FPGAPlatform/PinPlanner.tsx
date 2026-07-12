import React, { useEffect, useRef, useState, useMemo } from 'react';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { ConstraintParser, ParsedConstraint } from '../../../core/tal/constraintParser';
import { 
  ZoomIn, 
  ZoomOut, 
  Maximize, 
  AlertTriangle, 
  CheckCircle, 
  Download, 
  Eye, 
  Sliders,
  FileSpreadsheet
} from 'lucide-react';

interface BGAPin {
  name: string; // e.g. "A1", "T16"
  row: string;  // e.g. "A"
  col: number;  // e.g. 1
  bank: number;
  voltage: number; // Volts e.g. 3.3
  x: number;
  y: number;
}

export const PinPlanner: React.FC = () => {
  const { project, setProject, selectedSignal, setSelectedSignal } = useFPGAContext();
  
  // Interactive view states
  const [scale, setScale] = useState(1.0);
  const [position, setPosition] = useState({ x: 50, y: 50 });
  const [selectedPinName, setSelectedPinName] = useState<string | null>(null);
  const [hoveredPinName, setHoveredPinName] = useState<string | null>(null);
  
  // Edit & Custom constraints state
  const [localConstraints, setLocalConstraints] = useState<ParsedConstraint[]>([]);
  const [editingPort, setEditingPort] = useState('');
  const [editingStd, setEditingStd] = useState('LVCMOS33');
  
  // Reports
  const [showReport, setShowReport] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isDragging = useRef(false);
  const lastMousePos = useRef({ x: 0, y: 0 });

  const ROWS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L', 'M', 'N', 'P', 'R', 'T'];
  const COLS = Array.from({ length: 16 }, (_, i) => i + 1);
  const PIN_SPACING = 30;

  // 1. Generate BGA-256 package pins mapping
  const bgaPins = useMemo(() => {
    const pins: BGAPin[] = [];
    ROWS.forEach((r, rIdx) => {
      COLS.forEach((c, cIdx) => {
        // Assign banks based on quadrants/sectors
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
          voltage,
          x: cIdx * PIN_SPACING + 40,
          y: rIdx * PIN_SPACING + 40
        });
      });
    });
    return pins;
  }, []);

  // 2. Parse XDC constraints from files on load
  useEffect(() => {
    if (!project) return;
    // Find xdc file
    const xdcFile = Object.values(project.files).find(f => f.name.endsWith('.xdc'));
    if (xdcFile) {
      const parsed = ConstraintParser.parse(xdcFile.content);
      setLocalConstraints(parsed);
    }
  }, [project]);

  // Synchronize context selected signal with pin selection
  useEffect(() => {
    if (selectedSignal) {
      const matched = localConstraints.find(c => c.portName === selectedSignal);
      if (matched && matched.packagePin) {
        setSelectedPinName(matched.packagePin);
      }
    }
  }, [selectedSignal, localConstraints]);

  // 3. Live Validation Engine
  const validationErrors = useMemo(() => {
    const errors: string[] = [];
    const pinsMap = new Map<string, string[]>(); // pin -> ports mapping
    const bankVoltages = new Map<number, Set<string>>(); // bank -> IOStandard voltages

    localConstraints.forEach(c => {
      if (!c.packagePin) return;

      // Duplicate pin check
      if (!pinsMap.has(c.packagePin)) {
        pinsMap.set(c.packagePin, []);
      }
      pinsMap.get(c.packagePin)!.push(c.portName);

      // Bank voltage conflict check
      const bga = bgaPins.find(p => p.name === c.packagePin);
      if (bga) {
        if (!bankVoltages.has(bga.bank)) {
          bankVoltages.set(bga.bank, new Set());
        }
        
        // Infer voltage from standard
        let inferredV = '3.3';
        if (c.ioStandard.includes('18')) inferredV = '1.8';
        else if (c.ioStandard.includes('25')) inferredV = '2.5';
        else if (c.ioStandard.includes('15')) inferredV = '1.5';
        
        bankVoltages.get(bga.bank)!.add(inferredV);
      } else {
        errors.push(`Invalid package pin ${c.packagePin} assigned to ${c.portName}`);
      }
    });

    // Check duplicate pins
    pinsMap.forEach((ports, pin) => {
      if (ports.length > 1) {
        errors.push(`Duplicate pin assignment: Pin ${pin} is assigned to multiple ports [${ports.join(', ')}]`);
      }
    });

    // Check Bank Voltage conflicts
    bankVoltages.forEach((voltages, bank) => {
      if (voltages.size > 1) {
        errors.push(`Bank voltage conflict in Bank ${bank}: Multiple conflicting IO Standard voltages [${Array.from(voltages).map(v => v + 'V').join(', ')}] are mapped together.`);
      }
    });

    return errors;
  }, [localConstraints, bgaPins]);

  // Selected Pin properties
  const selectedPinDetails = useMemo(() => {
    if (!selectedPinName) return null;
    const bga = bgaPins.find(p => p.name === selectedPinName);
    const constr = localConstraints.find(c => c.packagePin === selectedPinName);
    
    return {
      bga,
      constr
    };
  }, [selectedPinName, bgaPins, localConstraints]);

  const serializeConstraints = (constrs: any[]) => {
    return constrs.map(c => {
      let out = '';
      if (c.packagePin) {
        out += `set_property PACKAGE_PIN ${c.packagePin} [get_ports {${c.portName}}]\n`;
      }
      if (c.ioStandard) {
        out += `set_property IOSTANDARD ${c.ioStandard} [get_ports {${c.portName}}]\n`;
      }
      return out;
    }).filter(Boolean).join('\n');
  };

  // Handle Edit/Save Constraint
  const handleSaveConstraint = () => {
    if (!selectedPinName || !editingPort.trim() || !project) return;

    const next = [
      ...localConstraints.filter(c => c.portName !== editingPort && c.packagePin !== selectedPinName),
      {
        portName: editingPort,
        packagePin: selectedPinName,
        ioStandard: editingStd,
        isClock: editingPort.toLowerCase().includes('clk')
      }
    ];

    setLocalConstraints(next);

    // Save to project files
    const xdcContent = serializeConstraints(next);
    const xdcPath = Object.keys(project.files).find(p => p.endsWith('.xdc')) || 'constraints/top.xdc';
    
    setProject({
      ...project,
      files: {
        ...project.files,
        [xdcPath]: {
          ...project.files[xdcPath],
          content: xdcContent,
          isDirty: true
        }
      }
    });

    // Notify context of selected signal
    setSelectedSignal(editingPort);
  };

  const handleClearConstraint = () => {
    if (!selectedPinName || !project) return;
    const next = localConstraints.filter(c => c.packagePin !== selectedPinName);
    setLocalConstraints(next);
    setEditingPort('');

    // Save to project files
    const xdcContent = serializeConstraints(next);
    const xdcPath = Object.keys(project.files).find(p => p.endsWith('.xdc')) || 'constraints/top.xdc';

    setProject({
      ...project,
      files: {
        ...project.files,
        [xdcPath]: {
          ...project.files[xdcPath],
          content: xdcContent,
          isDirty: true
        }
      }
    });
  };

  // 4. Package Canvas Interaction
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button === 0) {
      const rect = canvasRef.current!.getBoundingClientRect();
      const clickX = (e.clientX - rect.left - position.x) / scale;
      const clickY = (e.clientY - rect.top - position.y) / scale;

      const hit = bgaPins.find(p => {
        const dx = clickX - p.x;
        const dy = clickY - p.y;
        return Math.sqrt(dx*dx + dy*dy) <= 9; // radius check
      });

      if (hit) {
        setSelectedPinName(hit.name);
        const constr = localConstraints.find(c => c.packagePin === hit.name);
        if (constr) {
          setEditingPort(constr.portName);
          setEditingStd(constr.ioStandard);
          setSelectedSignal(constr.portName);
        } else {
          setEditingPort('');
          setEditingStd('LVCMOS33');
        }
      } else {
        isDragging.current = true;
        lastMousePos.current = { x: e.clientX, y: e.clientY };
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const moveX = (e.clientX - rect.left - position.x) / scale;
    const moveY = (e.clientY - rect.top - position.y) / scale;

    const hit = bgaPins.find(p => {
      const dx = moveX - p.x;
      const dy = moveY - p.y;
      return Math.sqrt(dx*dx + dy*dy) <= 9;
    });

    setHoveredPinName(hit ? hit.name : null);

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
      setScale(s => Math.max(s / zoomFactor, 0.3));
    }
  };

  const handleResetView = () => {
    setScale(1.0);
    setPosition({ x: 50, y: 50 });
  };

  // 5. Draw Package Viewer Canvas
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

    // Draw BGA substrate package body
    ctx.fillStyle = '#0b1329';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.5;
    ctx.fillRect(10, 10, 520, 520);
    ctx.strokeRect(10, 10, 520, 520);

    // Label Columns (1 to 16)
    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'center';
    COLS.forEach((c, idx) => {
      ctx.fillText(String(c), idx * PIN_SPACING + 40, 26);
    });

    // Label Rows (A to T)
    ctx.textAlign = 'right';
    ROWS.forEach((r, idx) => {
      ctx.fillText(r, 26, idx * PIN_SPACING + 43);
    });

    // Draw Pins
    bgaPins.forEach(pin => {
      const constr = localConstraints.find(c => c.packagePin === pin.name);
      const isSelected = selectedPinName === pin.name;
      const isHovered = hoveredPinName === pin.name;

      // Color coding by Bank
      let pinColor = '#3b82f6'; // Bank 14 (blue)
      if (pin.bank === 15) pinColor = '#a855f7'; // Bank 15 (purple)
      else if (pin.bank === 34) pinColor = '#eab308'; // Bank 34 (yellow)
      else if (pin.bank === 35) pinColor = '#10b981'; // Bank 35 (green)

      // Draw outer BGA pad ring
      ctx.strokeStyle = isSelected ? '#38bdf8' : isHovered ? '#22d3ee' : 'rgba(255,255,255,0.08)';
      ctx.lineWidth = isSelected ? 2 : 1;
      ctx.beginPath();
      ctx.arc(pin.x, pin.y, 8, 0, 2 * Math.PI);
      ctx.stroke();

      // Draw inner pin ball
      ctx.fillStyle = constr ? '#ef4444' : pinColor; // Red if assigned to port
      ctx.beginPath();
      ctx.arc(pin.x, pin.y, 5, 0, 2 * Math.PI);
      ctx.fill();

      // Draw text labeling inside pin on high zoom levels
      if (scale > 1.2) {
        ctx.fillStyle = '#000';
        ctx.font = '6px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(pin.name, pin.x, pin.y + 2);
      }
    });

  }, [scale, position, bgaPins, localConstraints, selectedPinName, hoveredPinName]);

  // Export reports
  const exportToCSV = () => {
    let csv = 'Pin,Port,IO Standard,Bank,Voltage\n';
    bgaPins.forEach(p => {
      const constr = localConstraints.find(c => c.packagePin === p.name);
      csv += `${p.name},${constr?.portName || 'Unassigned'},${constr?.ioStandard || 'N/A'},Bank ${p.bank},${p.voltage}V\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${project?.name || 'project'}_pins.csv`;
    link.click();
  };

  return (
    <div className="flex-1 flex bg-[#060811] text-slate-350 h-full overflow-hidden select-none border border-slate-800 rounded-lg">
      
      {/* PIN INSPECTOR & LIVE EDITOR PANEL */}
      <div className="w-72 border-r border-slate-800/80 bg-[#030509]/30 flex flex-col shrink-0">
        
        {/* Validation Errors Overlay header */}
        <div className="p-3 border-b border-slate-800 bg-[#030509]">
          <div className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1.5 flex items-center gap-1.5">
            <Sliders size={12} className="text-sky-400" />
            <span>Pin Config Validation</span>
          </div>

          <div className="max-h-24 overflow-y-auto flex flex-col gap-1 pr-1">
            {validationErrors.map((err, i) => (
              <div key={i} className="flex gap-1.5 items-start p-1.5 bg-rose-500/10 border border-rose-500/20 rounded text-[9px] text-rose-400 font-mono leading-tight">
                <AlertTriangle size={11} className="shrink-0 mt-0.5" />
                <span>{err}</span>
              </div>
            ))}
            {validationErrors.length === 0 && (
              <div className="flex gap-1.5 items-center p-1.5 bg-emerald-500/10 border border-emerald-500/20 rounded text-[9px] text-emerald-400 font-mono">
                <CheckCircle size={11} />
                <span>Zero DRC warnings detected.</span>
              </div>
            )}
          </div>
        </div>

        {/* Selected Pin Details Display */}
        <div className="flex-1 p-3 flex flex-col gap-3 overflow-y-auto">
          <div className="text-[9px] font-bold text-slate-500 uppercase tracking-widest">Pin Inspector</div>
          
          {selectedPinDetails ? (
            <div className="flex flex-col gap-2 bg-[#0d1326]/30 border border-slate-800/40 rounded p-2.5 font-mono text-[10px]">
              <div className="flex justify-between border-b border-slate-850 pb-1">
                <span className="text-slate-500">PACKAGE PIN:</span>
                <span className="text-sky-400 font-bold">{selectedPinDetails.bga?.name}</span>
              </div>
              <div className="flex justify-between border-b border-slate-850 pb-1">
                <span className="text-slate-500">I/O BANK:</span>
                <span className="text-slate-300">Bank {selectedPinDetails.bga?.bank}</span>
              </div>
              <div className="flex justify-between border-b border-slate-850 pb-1">
                <span className="text-slate-500">VOLTAGE:</span>
                <span className="text-slate-350">{selectedPinDetails.bga?.voltage}V</span>
              </div>
              <div className="flex justify-between border-b border-slate-850 pb-1">
                <span className="text-slate-500">MAPPED PORT:</span>
                <span className="text-amber-500 font-bold">{selectedPinDetails.constr?.portName || 'Unassigned'}</span>
              </div>
              <div className="flex justify-between border-b border-slate-850 pb-1">
                <span className="text-slate-500">I/O STANDARD:</span>
                <span className="text-slate-300">{selectedPinDetails.constr?.ioStandard || 'N/A'}</span>
              </div>
            </div>
          ) : (
            <div className="text-[10px] text-slate-500 italic p-3 text-center bg-[#0d1326]/10 border border-dashed border-slate-800 rounded">
              Select a ball on the BGA package grid to inspect / configure constraints.
            </div>
          )}

          {/* Edit Constraint form */}
          {selectedPinName && (
            <div className="flex flex-col gap-2.5 mt-2 bg-[#0c0d19]/20 border border-slate-800/50 rounded p-3">
              <div className="text-[9px] font-bold text-slate-500 uppercase tracking-widest">Configure Constraint</div>
              
              <div className="flex flex-col gap-1">
                <span className="text-[9px] text-slate-500 uppercase font-bold">Port Name:</span>
                <input 
                  type="text"
                  value={editingPort}
                  onChange={(e) => setEditingPort(e.target.value)}
                  placeholder="e.g. led[0] or clk"
                  className="bg-slate-950 border border-slate-800 rounded px-2.5 py-1 text-xs text-slate-300 outline-none focus:border-sky-500 font-mono"
                />
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-[9px] text-slate-500 uppercase font-bold">I/O Standard:</span>
                <select 
                  value={editingStd}
                  onChange={(e) => setEditingStd(e.target.value)}
                  className="bg-slate-950 border border-slate-800 rounded px-2 py-1 text-xs text-slate-300 outline-none focus:border-sky-500"
                >
                  <option value="LVCMOS33">LVCMOS33 (3.3V)</option>
                  <option value="LVCMOS25">LVCMOS25 (2.5V)</option>
                  <option value="LVCMOS18">LVCMOS18 (1.8V)</option>
                  <option value="SSTL15">SSTL15 (1.5V)</option>
                </select>
              </div>

              <div className="flex gap-2 mt-1">
                <button 
                  onClick={handleSaveConstraint}
                  className="flex-1 bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold py-1 px-3 rounded cursor-pointer transition-colors"
                >
                  Assign
                </button>
                <button 
                  onClick={handleClearConstraint}
                  className="bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-400 text-xs py-1 px-2.5 rounded cursor-pointer transition-colors"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

        </div>

        {/* Generate / Export Constraint Report */}
        <div className="p-3 border-t border-slate-800/80 bg-[#030509]/30 flex flex-col gap-2">
          <button 
            onClick={() => setShowReport(!showReport)}
            className="flex items-center justify-center gap-1.5 bg-slate-950 border border-slate-800 hover:bg-slate-900 text-xs font-bold py-1.5 px-3 rounded text-slate-300 cursor-pointer"
          >
            <Eye size={12} className="text-sky-400" />
            <span>Generate Pin Report</span>
          </button>
          <button 
            onClick={exportToCSV}
            className="flex items-center justify-center gap-1.5 bg-slate-950 border border-slate-800 hover:bg-slate-900 text-xs font-bold py-1.5 px-3 rounded text-slate-300 cursor-pointer"
          >
            <Download size={12} className="text-amber-500" />
            <span>Export CSV</span>
          </button>
        </div>

      </div>

      {/* BGA CANVAS VIEWPORT */}
      <div className="flex-1 flex flex-col overflow-hidden relative">
        
        {/* Floating View Controls */}
        <div className="absolute top-4 right-4 flex bg-[#0d1117]/90 border border-slate-800 rounded shadow-lg z-10 backdrop-blur-sm">
          <button className="p-2 text-[#8b949e] hover:text-white" onClick={() => setScale(s => Math.min(s * 1.2, 3.0))}><ZoomIn size={14}/></button>
          <button className="p-2 text-[#8b949e] hover:text-white" onClick={() => setScale(s => Math.max(s * 0.8, 0.3))}><ZoomOut size={14}/></button>
          <button className="p-2 text-[#8b949e] hover:text-white" onClick={handleResetView}><Maximize size={14}/></button>
        </div>

        {/* Color Code Banks Legend */}
        <div className="absolute bottom-12 left-4 flex flex-col gap-1.5 p-2.5 bg-[#0d1117]/90 border border-slate-800 rounded shadow-lg backdrop-blur-sm text-[9px] font-mono">
          <span className="text-slate-500 uppercase tracking-widest font-sans font-bold">Banks Legend</span>
          <div className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-blue-500"/> <span>Bank 14 (3.3V)</span></div>
          <div className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-purple-500"/> <span>Bank 15 (2.5V)</span></div>
          <div className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-yellow-500"/> <span>Bank 34 (3.3V)</span></div>
          <div className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-emerald-500"/> <span>Bank 35 (1.8V)</span></div>
          <div className="flex items-center gap-2"><div className="w-2 h-2 rounded-full bg-red-500"/> <span>Constraint Set</span></div>
        </div>

        {/* Header */}
        <div className="h-8 bg-[#030509] border-b border-slate-800/80 px-4 flex items-center justify-between text-xs font-bold text-slate-400 shrink-0">
          <div className="flex items-center gap-1.5 font-mono">
            <FileSpreadsheet size={13} className="text-sky-400" />
            <span>FPGA Pin Package Editor: FTG256 (Artix-7)</span>
          </div>

          {hoveredPinName && (
            <span className="text-[10px] text-sky-400 font-mono">Hovering: Pin {hoveredPinName}</span>
          )}
        </div>

        {/* Canvas Area */}
        <div className="flex-1 w-full h-full relative overflow-hidden">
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

        {/* Bottom Status */}
        <div className="h-6 bg-[#030509] border-t border-slate-800/60 px-4 flex items-center justify-between text-[10px] text-slate-500 shrink-0 font-mono">
          <span>Click Ball to configure physical board pinout</span>
          <span>Voltage domain check active</span>
        </div>

      </div>

      {/* REPORT MODAL OVERLAY */}
      {showReport && (
        <div className="absolute inset-0 bg-[#000]/60 flex items-center justify-center p-8 z-35 backdrop-blur-sm">
          <div className="bg-[#0d1117] border border-slate-800 w-full max-w-2xl rounded-lg shadow-2xl flex flex-col overflow-hidden max-h-[80%]">
            <div className="p-4 border-b border-slate-800 flex justify-between items-center bg-[#060810]/40">
              <span className="text-xs font-bold uppercase tracking-widest text-slate-300">FPGA Pin Report</span>
              <button 
                onClick={() => setShowReport(false)}
                className="text-slate-500 hover:text-white text-xs bg-transparent border-none cursor-pointer"
              >
                Close
              </button>
            </div>
            
            <div className="flex-1 overflow-auto p-4 font-mono text-[10px]">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-500 uppercase text-[9px]">
                    <th className="pb-2">Pin</th>
                    <th className="pb-2">Port</th>
                    <th className="pb-2">IO Standard</th>
                    <th className="pb-2">Bank</th>
                    <th className="pb-2">Voltage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-850/40 text-slate-350">
                  {bgaPins.map(p => {
                    const constr = localConstraints.find(c => c.packagePin === p.name);
                    return (
                      <tr key={p.name} className="hover:bg-slate-800/10">
                        <td className="py-1.5 text-sky-400 font-bold">{p.name}</td>
                        <td className="py-1.5 text-amber-500 font-semibold">{constr?.portName || '-'}</td>
                        <td className="py-1.5">{constr?.ioStandard || '-'}</td>
                        <td className="py-1.5">Bank {p.bank}</td>
                        <td className="py-1.5">{p.voltage}V</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="p-3 border-t border-slate-800 flex justify-end">
              <button 
                onClick={exportToCSV}
                className="bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold py-1 px-3 rounded cursor-pointer transition-colors"
              >
                Download CSV Report
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
export default PinPlanner;
