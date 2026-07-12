import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { useSimulationStore } from '../../../core/state/useSimulationStore';
import { BASYS3_SVG, STM32_SVG, ESP32_SVG, UNO_SVG } from '../../components/BoardSVGs';
import { 
  Crosshair, 
  ZoomIn, 
  ZoomOut, 
  Maximize, 
  Power, 
  AlertCircle,
  Thermometer,
  Zap,
  RotateCcw,
  Sparkles,
  Download
} from 'lucide-react';
import { EngineeringKernel } from '../../../core/kernel/EngineeringKernel';
import { FPGAToolchainAdapter } from '../../../core/tal/FPGAToolchainAdapter';
import { RTLParser } from '../../../core/tal/rtlParser';

// Segment mappings for hex display
const SEGMENTS_MAP: Record<string, number[]> = {
  '0': [1, 1, 1, 1, 1, 1, 0],
  '1': [0, 1, 1, 0, 0, 0, 0],
  '2': [1, 1, 0, 1, 1, 0, 1],
  '3': [1, 1, 1, 1, 0, 0, 1],
  '4': [0, 1, 1, 0, 0, 1, 1],
  '5': [1, 0, 1, 1, 0, 1, 1],
  '6': [1, 0, 1, 1, 1, 1, 1],
  '7': [1, 1, 1, 0, 0, 0, 0],
  '8': [1, 1, 1, 1, 1, 1, 1],
  '9': [1, 1, 1, 1, 0, 1, 1],
  'a': [1, 1, 1, 0, 1, 1, 1],
  'b': [0, 0, 1, 1, 1, 1, 1],
  'c': [1, 0, 0, 1, 1, 1, 0],
  'd': [0, 1, 1, 1, 1, 0, 1],
  'e': [1, 0, 0, 1, 1, 1, 1],
  'f': [1, 0, 0, 0, 1, 1, 1],
  ' ': [0, 0, 0, 0, 0, 0, 0],
};

export const DigitalTwinStudio: React.FC<{ projectId: string }> = ({ projectId }) => {
  const { selectedSignal, setSelectedSignal, project } = useFPGAContext();
  const { inputs, setInputs, outputs, setOutputs } = useSimulationStore();
  const containerRef = useRef<HTMLDivElement>(null);
  
  // Transform State (Zoom / Pan)
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const isDragging = useRef(false);
  const lastMousePos = useRef({ x: 0, y: 0 });
  
  // Probes System
  const [probes, setProbes] = useState<{ pin: string; x: number; y: number }[]>([]);

  // Toggles matching mockup
  const [showLEDs, setShowLEDs] = useState(true);
  const [showSwitches, setShowSwitches] = useState(true);
  const [showButtons, setShowButtons] = useState(true);
  const [showSevenSeg, setShowSevenSeg] = useState(true);
  const [showLabels, setShowLabels] = useState(true);

  // Interactive Session State
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionLoading, setSessionLoading] = useState(false);
  const [allLedsActive, setAllLedsActive] = useState(false);

  const toolchain = useRef(new FPGAToolchainAdapter());

  // Parse active module to support offline local evaluation
  const activeModule = useMemo(() => {
    if (!project) return null;
    const topFile = Object.values(project.files).find(f => f.path.endsWith('top.v') || f.name === 'top.v');
    if (!topFile) return null;
    try {
      const parsed = RTLParser.parse(topFile.content);
      return parsed ? parsed[0] : null;
    } catch {
      return null;
    }
  }, [project]);

  // Map physical board pin to session signals (case-insensitive, supporting bus notation)
  const findSessionSignal = useCallback((pinName: string, signalsMap: Record<string, number>) => {
    const lowerPin = pinName.toLowerCase();
    
    // Check direct match
    if (lowerPin in Object.keys(signalsMap).reduce((acc, k) => ({ ...acc, [k.toLowerCase()]: k }), {})) {
      return Object.keys(signalsMap).find(k => k.toLowerCase() === lowerPin);
    }

    // Check bus pattern (e.g. SW3 -> sw[3])
    const match = lowerPin.match(/^([a-z]+)(\d+)$/);
    if (match) {
      const prefix = match[1]; // e.g. "sw" or "ld"
      const index = match[2];  // e.g. "3"
      
      const normalizedPrefix = prefix === 'ld' ? 'led' : prefix; // handle LD -> led mapping

      // Look for bus notation like normalizedPrefix[index]
      const keys = Object.keys(signalsMap);
      const foundKey = keys.find(k => {
        const lk = k.toLowerCase();
        return lk === `${normalizedPrefix}[${index}]` || 
               lk === `${prefix}[${index}]` ||
               lk === `${normalizedPrefix}${index}` ||
               lk === `${prefix}${index}`;
      });
      if (foundKey) return foundKey;
    }
    return null;
  }, []);

  // Client-Side Fallback Combinator Evaluator
  const evaluateLocalOutputs = useCallback((currInputs: Record<string, number>) => {
    if (!activeModule) return {};
    const currOutputs: Record<string, number> = {};

    activeModule.gates.forEach((gate: any) => {
      const getVal = (sig: string) => {
        if (sig in currInputs) return currInputs[sig];
        if (sig in currOutputs) return currOutputs[sig];
        
        // Match bus element
        const match = sig.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\[(\d+)\]$/);
        if (match) {
          const busName = match[1];
          const idx = parseInt(match[2]);
          const key = Object.keys(currInputs).find(k => k.toLowerCase() === `${busName}[${idx}]`);
          if (key) return currInputs[key];
        }
        return 0;
      };

      let result = 0;
      if (gate.type === 'BUF') {
        result = getVal(gate.inputs[0]);
      } else if (gate.type === 'NOT') {
        result = getVal(gate.inputs[0]) === 1 ? 0 : 1;
      } else if (gate.type === 'AND') {
        result = gate.inputs.every((ip: string) => getVal(ip) === 1) ? 1 : 0;
      } else if (gate.type === 'OR') {
        result = gate.inputs.some((ip: string) => getVal(ip) === 1) ? 1 : 0;
      } else if (gate.type === 'XOR') {
        result = gate.inputs.reduce((acc: number, ip: string) => acc ^ getVal(ip), 0);
      }

      const outSig = gate.output;
      const port = activeModule.ports.find((p: any) => p.name === outSig);
      if (port && port.size > 1) {
        for (let i = 0; i < port.size; i++) {
          const srcKey = gate.inputs[0];
          const srcBitVal = getVal(`${srcKey}[${i}]`) || getVal(`${srcKey}${i}`);
          currOutputs[`${outSig}[${i}]`] = srcBitVal;
        }
      } else {
        currOutputs[outSig] = result;
      }
    });

    return currOutputs;
  }, [activeModule]);

  // Initialize Interactive Simulation Session
  useEffect(() => {
    if (!project) return;
    let active = true;
    let keepAliveInterval: any = null;
    let currentSessionId: string | null = null;

    const startSession = async () => {
      setSessionLoading(true);
      try {
        const kernel = EngineeringKernel.getInstance();
        const serverId = await toolchain.current.ensureProject(project);
        await toolchain.current.syncFilesToBackend({ ...project, id: serverId });

        if (!active) return;

        const session = await kernel.api.createSession(serverId);
        if (!active) {
          await kernel.api.destroySession(session.sessionId);
          return;
        }

        setSessionId(session.sessionId);
        currentSessionId = session.sessionId;
        setInputs(session.inputs || {});
        setOutputs(session.outputs || {});

        keepAliveInterval = setInterval(async () => {
          try {
            await kernel.api.keepAlive(session.sessionId);
          } catch (err) {
            console.warn('[DigitalTwin] Keep alive failed', err);
          }
        }, 10000);

      } catch (err: any) {
        console.warn('[DigitalTwin] Offline mode active. Utilizing local combinational evaluator.', err);
        
        // Initialize offline states based on ports
        const defaultInputs: Record<string, number> = {};
        if (activeModule) {
          activeModule.ports.filter(p => p.direction === 'input').forEach(p => {
            if (p.size > 1) {
              for (let i = 0; i < p.size; i++) defaultInputs[`${p.name}[${i}]`] = 0;
            } else {
              defaultInputs[p.name] = 0;
            }
          });
        }
        setInputs(defaultInputs);
        setOutputs(evaluateLocalOutputs(defaultInputs));
      } finally {
        if (active) setSessionLoading(false);
      }
    };

    startSession();

    return () => {
      active = false;
      if (keepAliveInterval) clearInterval(keepAliveInterval);
      if (currentSessionId) {
        const kernel = EngineeringKernel.getInstance();
        kernel.api.destroySession(currentSessionId).catch(err => {
          console.warn('[DigitalTwin] Failed to destroy session on unmount', err);
        });
      }
    };
  }, [project, setInputs, setOutputs, evaluateLocalOutputs]);

  // Handle Switch Toggling (both online and offline)
  const handleToggleInput = useCallback(async (pinName: string) => {
    const signalKey = findSessionSignal(pinName, inputs);
    if (!signalKey) return;

    const currentVal = inputs[signalKey];
    const newVal = currentVal === 1 ? 0 : 1;
    const updatedInputs = { ...inputs, [signalKey]: newVal };

    setInputs(updatedInputs);

    if (sessionId) {
      try {
        const kernel = EngineeringKernel.getInstance();
        const response = await kernel.api.toggleInputs(sessionId, updatedInputs);
        setOutputs(response.outputs || {});
      } catch (err) {
        console.error('[DigitalTwin] Failed to toggle input', err);
        setInputs(inputs);
      }
    } else {
      setOutputs(evaluateLocalOutputs(updatedInputs));
    }
  }, [sessionId, inputs, setInputs, setOutputs, findSessionSignal, evaluateLocalOutputs]);

  // Quick Action: Reset Board
  const handleResetBoard = async () => {
    const clearedInputs: Record<string, number> = {};
    Object.keys(inputs).forEach(key => {
      clearedInputs[key] = 0;
    });
    setInputs(clearedInputs);
    if (sessionId) {
      try {
        const kernel = EngineeringKernel.getInstance();
        const response = await kernel.api.toggleInputs(sessionId, clearedInputs);
        setOutputs(response.outputs || {});
      } catch (err) {
        console.error('[DigitalTwin] Failed to reset inputs', err);
      }
    } else {
      setOutputs(evaluateLocalOutputs(clearedInputs));
    }
  };

  // Quick Action: Toggle All LEDs
  const handleToggleAllLeds = () => {
    const nextActive = !allLedsActive;
    setAllLedsActive(nextActive);
    const newOutputs = { ...outputs };
    Object.keys(outputs).forEach(key => {
      if (key.toLowerCase().startsWith('led')) {
        newOutputs[key] = nextActive ? 1 : 0;
      }
    });
    setOutputs(newOutputs);
  };

  // Quick Action: Export SVG Screenshot
  const handleExportScreenshot = () => {
    const svgEl = containerRef.current?.querySelector('svg');
    if (!svgEl) return;
    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(svgEl);
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ssvisionlab_${project?.name || 'board'}_twin.svg`;
    link.click();
  };

  // Board Selection Renderer
  const renderBoard = () => {
    const pid = projectId || '';
    if (pid.includes('stm32') || pid.includes('f103') || pid.includes('f401') || pid.includes('f446')) {
      return <STM32_SVG width={400} height={800} compId="dt" />;
    } else if (pid.includes('uno') || pid.includes('avr')) {
      return <UNO_SVG width={600} height={500} compId="dt" />;
    } else if (pid.includes('esp32')) {
      return <ESP32_SVG width={400} height={800} compId="dt" />;
    } else {
      return <BASYS3_SVG width={800} height={600} compId="dt" />;
    }
  };

  // Zoom / Pan mouse wheel handler
  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const zoomSensitivity = 0.001;
    const delta = -e.deltaY * zoomSensitivity;
    setScale(s => Math.min(Math.max(0.2, s + delta), 4));
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if ((e.target as Element).classList?.contains('twin-hitbox')) {
      const pinName = (e.target as Element).id.replace('dt-pin-', '');
      if (e.button === 2) {
        e.preventDefault();
        const rect = (e.target as Element).getBoundingClientRect();
        const containerRect = containerRef.current?.getBoundingClientRect();
        if (containerRect) {
          setProbes(prev => [...prev.filter(p => p.pin !== pinName), { 
            pin: pinName, 
            x: (rect.left - containerRect.left) / scale - position.x / scale, 
            y: (rect.top - containerRect.top) / scale - position.y / scale
          }]);
        }
      } else {
        setSelectedSignal(pinName);
        if (pinName.startsWith('SW')) {
          handleToggleInput(pinName);
        }
      }
      return;
    }

    if (e.button === 0 || e.button === 1) {
      isDragging.current = true;
      lastMousePos.current = { x: e.clientX, y: e.clientY };
      (e.target as Element).setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging.current) return;
    const dx = e.clientX - lastMousePos.current.x;
    const dy = e.clientY - lastMousePos.current.y;
    setPosition(prev => ({ x: prev.x + dx, y: prev.y + dy }));
    lastMousePos.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    isDragging.current = false;
    (e.target as Element).releasePointerCapture(e.pointerId);
  };

  // Real-time DOM Style Updates (LED states, Switches, 7-Segments)
  useEffect(() => {
    if (!containerRef.current) return;
    const container = containerRef.current;

    // 1. Process Labels visibility
    container.querySelectorAll('.twin-label').forEach(el => {
      (el as SVGElement).style.display = showLabels ? 'block' : 'none';
      (el as SVGElement).style.fill = '';
      (el as SVGElement).style.filter = '';
    });

    // Cross-probing selected signal highlight
    if (selectedSignal && showLabels) {
      const label = container.querySelector(`#dt-label-${selectedSignal}`) as SVGElement;
      if (label) {
        label.style.fill = '#38bdf8';
        label.style.filter = 'drop-shadow(0 0 2.5px #0ea5e9)';
      }
    }

    // 2. Process LEDs visibility & Active states
    const ledElements = container.querySelectorAll('.twin-led');
    ledElements.forEach(el => {
      const pinName = el.id.replace('dt-led-', '');
      const signalKey = findSessionSignal(pinName, outputs);
      const isActive = signalKey ? outputs[signalKey] === 1 : false;

      const led = el as SVGElement;
      led.style.display = showLEDs ? 'block' : 'none';
      if (isActive && showLEDs) {
        led.style.fill = '#ef4444'; // Glowing Red LED
        led.style.filter = 'url(#glow)';
      } else {
        led.style.fill = '#1c1917'; // LED OFF
        led.style.filter = '';
      }
    });

    // 3. Process Switch Handles
    const switchElements = container.querySelectorAll('.twin-switch');
    switchElements.forEach(el => {
      const pinName = el.id.replace('dt-switch-', '');
      const signalKey = findSessionSignal(pinName, inputs);
      const isActive = signalKey ? inputs[signalKey] === 1 : false;

      const switchGroup = el as SVGElement;
      switchGroup.style.display = showSwitches ? 'block' : 'none';

      const switchHandle = container.querySelector(`#dt-switch-handle-${pinName}`) as SVGElement;
      if (switchHandle) {
        if (isActive) {
          switchHandle.style.transform = 'translateY(-4px)';
          switchHandle.style.fill = '#e4e4e7';
        } else {
          switchHandle.style.transform = 'translateY(0)';
          switchHandle.style.fill = '#52525b';
        }
      }
    });

    // 4. Process 7-Segment Display values
    const segmentGroup = (container.querySelector('#dt-7seg-digit-0')?.parentElement as any) as SVGElement;
    if (segmentGroup) {
      segmentGroup.style.display = showSevenSeg ? 'block' : 'none';
    }

    if (showSevenSeg) {
      let digitChars = [' ', ' ', ' ', ' '];
      
      const anKey = Object.keys(outputs).find(k => k.toLowerCase().startsWith('an'));
      const segKey = Object.keys(outputs).find(k => k.toLowerCase().startsWith('seg'));

      if (anKey && segKey) {
        let anVal = 0;
        for (let i = 0; i < 4; i++) {
          const key = Object.keys(outputs).find(k => k.toLowerCase() === `an[${i}]` || k.toLowerCase() === `an${i}`);
          if (key && outputs[key] === 1) anVal |= (1 << i);
        }

        let segVal = 0;
        for (let i = 0; i < 7; i++) {
          const key = Object.keys(outputs).find(k => k.toLowerCase() === `seg[${i}]` || k.toLowerCase() === `seg${i}`);
          if (key && outputs[key] === 1) segVal |= (1 << i);
        }

        for (let d = 0; d < 4; d++) {
          const isDigitActive = ((anVal >> d) & 1) === 0;
          if (isDigitActive) {
            ['a', 'b', 'c', 'd', 'e', 'f', 'g'].forEach((segName, idx) => {
              const segElement = container.querySelector(`#dt-7seg-${d}-${segName}`) as SVGElement;
              if (segElement) {
                const isSegOn = ((segVal >> idx) & 1) === 0;
                segElement.style.fill = isSegOn ? '#ef4444' : '#1c1917';
                segElement.style.filter = isSegOn ? 'url(#glow)' : '';
              }
            });
          }
        }
      } else {
        let swVal = 0;
        for (let i = 0; i < 16; i++) {
          const key = Object.keys(inputs).find(k => k.toLowerCase() === `sw[${i}]` || k.toLowerCase() === `sw${i}`);
          if (key && inputs[key] === 1) swVal |= (1 << i);
        }

        digitChars = [
          ((swVal >> 12) & 0xF).toString(16),
          ((swVal >> 8) & 0xF).toString(16),
          ((swVal >> 4) & 0xF).toString(16),
          (swVal & 0xF).toString(16),
        ];

        for (let d = 0; d < 4; d++) {
          const char = digitChars[d];
          const segConfig = SEGMENTS_MAP[char] || SEGMENTS_MAP[' '];
          ['a', 'b', 'c', 'd', 'e', 'f', 'g'].forEach((segName, idx) => {
            const segElement = container.querySelector(`#dt-7seg-${d}-${segName}`) as SVGElement;
            if (segElement) {
              const isSegOn = segConfig[idx] === 1;
              segElement.style.fill = isSegOn ? '#ef4444' : '#1c1917';
              segElement.style.filter = isSegOn ? 'url(#glow)' : '';
            }
          });
        }
      }
    }

  }, [inputs, outputs, selectedSignal, findSessionSignal, showLEDs, showSwitches, showButtons, showSevenSeg, showLabels]);

  return (
    <div className="w-full h-full bg-[#0B0F17] flex flex-col relative overflow-hidden text-slate-350 select-none">
      
      {/* Top Controls Overlay ribbon matching mockup */}
      <div className="h-10 border-b border-[#1f2937]/40 px-4 bg-[#121826]/70 flex items-center justify-between shrink-0 z-20 select-none">
        
        {/* Toggle tools */}
        <div className="flex items-center gap-1.5">
          <div className="flex bg-[#0b0f17] border border-[#1f2937]/45 rounded-lg p-0.5">
            <button className="px-2.5 py-0.5 rounded text-[10px] bg-[#1a2335] text-white font-bold border-none cursor-pointer">View</button>
            <button className="px-2.5 py-0.5 rounded text-[10px] text-slate-500 hover:text-white border-none cursor-pointer bg-transparent">Edit</button>
          </div>
          <div className="w-[1px] h-4 bg-slate-800 mx-1" />
          <button className="p-1 hover:bg-[#1a2335] rounded-md text-slate-400 hover:text-white bg-transparent border-none cursor-pointer transition-colors" onClick={() => { setScale(1); setPosition({x:0, y:0}); }} title="Zoom Fit"><Maximize size={13}/></button>
          <button className="p-1 hover:bg-[#1a2335] rounded-md text-slate-400 hover:text-white bg-transparent border-none cursor-pointer transition-colors" onClick={() => setScale(s => s * 1.15)} title="Zoom In"><ZoomIn size={13}/></button>
          <button className="p-1 hover:bg-[#1a2335] rounded-md text-slate-400 hover:text-white bg-transparent border-none cursor-pointer transition-colors" onClick={() => setScale(s => s * 0.85)} title="Zoom Out"><ZoomOut size={13}/></button>
        </div>

        {/* Feature visibility toggles */}
        <div className="flex items-center gap-4 text-[10px] font-semibold text-slate-400">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={showLEDs} onChange={e => setShowLEDs(e.target.checked)} className="rounded border-slate-800 bg-[#0b0f17] accent-indigo-500" />
            LEDs
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={showSwitches} onChange={e => setShowSwitches(e.target.checked)} className="rounded border-slate-800 bg-[#0b0f17] accent-indigo-500" />
            Switches
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={showButtons} onChange={e => setShowButtons(e.target.checked)} className="rounded border-slate-800 bg-[#0b0f17] accent-indigo-500" />
            Buttons
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={showSevenSeg} onChange={e => setShowSevenSeg(e.target.checked)} className="rounded border-slate-800 bg-[#0b0f17] accent-indigo-500" />
            7-Seg
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={showLabels} onChange={e => setShowLabels(e.target.checked)} className="rounded border-slate-800 bg-[#0b0f17] accent-indigo-500" />
            IO Labels
          </label>
        </div>

        {/* Connection status overlay */}
        <div className="flex items-center gap-1.5 bg-[#0b0f17] border border-[#1f2937]/45 rounded-lg px-2 py-0.5 text-[9.5px] font-mono select-none">
          {sessionLoading ? (
            <>
              <div className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
              <span className="text-amber-400 font-bold">Initializing...</span>
            </>
          ) : sessionId ? (
            <>
              <Power size={10} className="text-emerald-500 animate-pulse" />
              <span className="text-emerald-400 font-bold">ONLINE</span>
            </>
          ) : (
            <>
              <AlertCircle size={10} className="text-amber-500" />
              <span className="text-amber-450 font-bold">LOCAL EMULATOR</span>
            </>
          )}
        </div>

      </div>

      {/* Main split: left sub-panel and right board canvas */}
      <div className="flex-1 w-full flex overflow-hidden min-h-0 bg-[#0B0F17]">
        
        {/* Left Sub-Panel: Board Overview & Quick Actions */}
        <div className="w-[190px] border-r border-[#1f2937]/45 bg-[#121826]/30 p-3.5 flex flex-col justify-between shrink-0 select-none overflow-y-auto">
          
          <div className="flex flex-col gap-4">
            {/* Title */}
            <div>
              <span className="text-[9px] uppercase tracking-widest text-slate-500 font-extrabold block">Board Overview</span>
              {/* Thumbnail of Basys3 */}
              <div className="mt-2 rounded bg-slate-950 border border-slate-800/80 p-1 bg-gradient-to-br from-[#0c142c] to-[#04060c] flex items-center justify-center overflow-hidden h-24 relative">
                <BASYS3_SVG width={160} height={120} compId="overview-thumb" />
                <div className="absolute inset-0 bg-transparent" />
              </div>
            </div>

            {/* Telemetry info */}
            <div className="flex flex-col gap-2.5">
              <div>
                <span className="text-[8.5px] font-semibold text-slate-500 uppercase tracking-wider block">FPGA Chip</span>
                <span className="text-[10px] font-bold text-white mt-0.5 block select-all">Xilinx Artix-7</span>
                <span className="text-[9.5px] font-mono text-slate-400 block select-all">XC7A35T-1CPG236</span>
              </div>
              
              <div>
                <span className="text-[8.5px] font-semibold text-slate-500 uppercase tracking-wider block">System Clock</span>
                <span className="text-[10px] font-mono font-bold text-slate-300 block select-all">100.000 MHz</span>
              </div>

              <div>
                <span className="text-[8.5px] font-semibold text-slate-500 uppercase tracking-wider block">Core Voltage</span>
                <div className="flex items-center gap-1.5 mt-1 bg-[#10b981]/10 border border-[#10b981]/25 rounded px-2 py-0.5 w-fit">
                  <Zap size={9.5} className="text-emerald-400 animate-pulse" />
                  <span className="text-[9.5px] font-mono font-black text-emerald-400">1.018 V</span>
                </div>
              </div>

              <div>
                <span className="text-[8.5px] font-semibold text-slate-500 uppercase tracking-wider block">Core Temperature</span>
                <div className="flex items-center gap-1.5 mt-1 bg-[#f59e0b]/10 border border-[#f59e0b]/25 rounded px-2 py-0.5 w-fit">
                  <Thermometer size={9.5} className="text-amber-400" />
                  <span className="text-[9.5px] font-mono font-black text-amber-400">37.8 °C</span>
                </div>
              </div>
            </div>
          </div>

          {/* Quick Actions buttons */}
          <div className="flex flex-col gap-2 pt-4 border-t border-[#1f2937]/30">
            <span className="text-[8.5px] font-bold text-slate-550 uppercase tracking-widest block pl-0.5">Quick Actions</span>
            
            <button 
              onClick={handleResetBoard}
              className="w-full py-1.5 rounded-md bg-[#0b0f17] border border-[#1f2937] hover:bg-[#1a2335]/40 text-[9.5px] font-bold text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer transition-colors shadow-sm"
            >
              <RotateCcw size={10} />
              Reset Board
            </button>
            
            <button 
              onClick={handleToggleAllLeds}
              className="w-full py-1.5 rounded-md bg-[#581c87]/30 border border-[#581c87]/40 hover:bg-[#581c87]/50 text-[9.5px] font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer transition-colors shadow-sm"
            >
              <Sparkles size={10} />
              Toggle All LEDs
            </button>

            <button 
              onClick={handleExportScreenshot}
              className="w-full py-1.5 rounded-md bg-[#0b0f17] border border-[#1f2937] hover:bg-[#1a2335]/40 text-[9.5px] font-bold text-slate-400 hover:text-white flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Download size={10} />
              Export Screenshot
            </button>
          </div>

        </div>

        {/* Right Area: Interactive Canvas */}
        <div 
          ref={containerRef}
          className="flex-1 h-full relative cursor-grab active:cursor-grabbing bg-[#0B0F17]"
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div 
            className="absolute inset-0 flex items-center justify-center transition-transform duration-75 origin-center will-change-transform"
            style={{ transform: `translate(${position.x}px, ${position.y}px) scale(${scale})` }}
          >
            {renderBoard()}

            {/* Probes */}
            {probes.map(probe => {
              const signalKeyIn = findSessionSignal(probe.pin, inputs);
              const signalKeyOut = findSessionSignal(probe.pin, outputs);
              const val = signalKeyIn ? inputs[signalKeyIn] : (signalKeyOut ? outputs[signalKeyOut] : 'Z');
              
              return (
                <div 
                  key={probe.pin}
                  className="absolute flex items-center gap-1 bg-[#161b22] border border-[#30363d] shadow-xl rounded px-1.5 py-0.5 pointer-events-none"
                  style={{ 
                    left: `calc(50% + ${probe.x}px + 10px)`, 
                    top: `calc(50% + ${probe.y}px - 20px)`,
                    transform: `scale(${1/scale})`,
                    transformOrigin: 'top left'
                  }}
                >
                  <Crosshair size={10} className="text-rose-500" />
                  <span className="text-[9px] font-mono font-bold text-white">{probe.pin}:</span>
                  <span className={`text-[10px] font-mono font-black ${val === 1 ? 'text-emerald-400' : val === 0 ? 'text-sky-400' : 'text-amber-500'}`}>
                    {val}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Floating Scale Status Info overlay on canvas bottom matching mockup */}
          <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-[9px] font-mono text-slate-500 pointer-events-none">
            <div className="flex items-center bg-[#0c0f16]/90 border border-slate-800 rounded px-2 py-0.5 gap-2 backdrop-blur-sm pointer-events-auto">
              <span>Zoom</span>
              <button className="p-0.5 hover:text-white bg-transparent border-none cursor-pointer" onClick={() => setScale(s => Math.max(s - 0.1, 0.2))}>-</button>
              <span className="text-white font-bold">{Math.round(scale * 100)}%</span>
              <button className="p-0.5 hover:text-white bg-transparent border-none cursor-pointer" onClick={() => setScale(s => Math.min(s + 0.1, 4))}>+</button>
            </div>
            <div className="bg-[#0c0f16]/90 border border-slate-800 rounded px-2.5 py-0.5 backdrop-blur-sm">
              X: {position.x.toFixed(1)} &nbsp; Y: {position.y.toFixed(1)}
            </div>
            <div className="bg-[#0c0f16]/90 border border-slate-800 rounded px-2.5 py-0.5 backdrop-blur-sm">
              Grid: <span className="text-indigo-400 font-bold">ON (10px)</span>
            </div>
          </div>

        </div>

      </div>

    </div>
  );
};
export default DigitalTwinStudio;
