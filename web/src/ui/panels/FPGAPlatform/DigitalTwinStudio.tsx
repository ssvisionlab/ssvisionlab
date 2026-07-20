import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { useSimulationStore } from '../../../core/state/useSimulationStore';
import { useLayoutStore } from '../../../core/state/useLayoutStore';
import { BASYS3_SVG, STM32_SVG, ESP32_SVG, UNO_SVG } from '../../components/BoardSVGs';
import { 
  Crosshair, 
  ZoomIn, 
  ZoomOut, 
  Maximize, 
  AlertCircle,
  Cpu,
  RotateCcw,
  Grid
} from 'lucide-react';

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

// Safely query element by ID inside container, avoiding CSS query syntax errors (e.g. from brackets)
const getElementByIdInContainer = (container: HTMLElement, id: string): SVGElement | null => {
  if (!id) return null;
  const el = document.getElementById(id);
  if (el && container.contains(el)) {
    return el as unknown as SVGElement;
  }
  try {
    return container.querySelector(`[id=${JSON.stringify(id)}]`) as SVGElement | null;
  } catch {
    return null;
  }
};

const SimulationTimeDisplay = () => {
  const time = useSimulationStore(state => state.time);
  return <span className="text-slate-300">{time} ns</span>;
};

export const DigitalTwinStudio: React.FC<{ projectId: string }> = ({ projectId }) => {
  const { selectedSignal, setSelectedSignal, project, setWaveformSignals, setVcdContent, handleProgram, activeJob } = useFPGAContext();
  const { inputs, outputs, setInputs, setOutputs, setTime, setWaveformData, runtimeSession } = useSimulationStore();
  const containerRef = useRef<HTMLDivElement>(null);
  
  // Transform State (Zoom / Pan - Persisted Globally)
  const scale = useLayoutStore(state => state.boardScale);
  const setScale = useLayoutStore(state => state.setBoardScale);
  const position = useLayoutStore(state => state.boardPosition);
  const setPosition = useLayoutStore(state => state.setBoardPosition);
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

  // Infinite Grid and Spacing states
  const [gridEnabled, setGridEnabled] = useState(true);
  const [gridSize, setGridSize] = useState(10);

  // Connection/Status Indicator State
  const sessionLoading = false;
  const sessionId = null;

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

  // Handle Switch/Button Toggling (raise input event to RuntimeSession only)
  const handleToggleInput = useCallback((pinName: string) => {
    const inputs = useSimulationStore.getState().inputs;
    const signalKey = findSessionSignal(pinName, inputs);
    if (!signalKey) return;

    const currentVal = inputs[signalKey];
    const newVal = currentVal === 1 ? 0 : 1;
    const updatedInputs = { ...inputs, [signalKey]: newVal };

    useSimulationStore.getState().setInputs(updatedInputs);
  }, [findSessionSignal]);

  // Quick Action: Reset Board
  const handleResetBoard = () => {
    const store = useSimulationStore.getState();
    const session = store.runtimeSession;
    if (session) {
      // 1. RuntimeSession.reset()
      session.reset();

      // 2. Clear simulation time
      store.setTime(0);

      // 3. Reset all inputs
      const clearedInputs: Record<string, number> = {};
      Object.keys(store.inputs).forEach(key => {
        clearedInputs[key] = 0;
        session.setSignalValue(key, 0);
      });
      store.setInputs(clearedInputs);

      // 4. Reset outputs
      const clearedOutputs: Record<string, number> = {};
      Object.keys(store.outputs).forEach(key => {
        clearedOutputs[key] = 0;
        session.setSignalValue(key, 0);
      });
      store.setOutputs(clearedOutputs);

      // 5. Clear waveform
      store.setWaveformData(null);
      try {
        setWaveformSignals([]);
        setVcdContent('');
      } catch (err) {
        console.warn('Failed to clear waveform signals in context:', err);
      }
    } else {
      const clearedInputs: Record<string, number> = {};
      Object.keys(inputs).forEach(key => {
        clearedInputs[key] = 0;
      });
      setInputs(clearedInputs);
      setOutputs({});
    }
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
    const target = e.target as HTMLElement | SVGElement;
    
    // Robustly determine if we clicked on or inside a pin hitbox, switch, or button
    let pinName: string | null = null;
    
    // 1. Check if clicked directly on or inside a twin-hitbox
    const hitbox = target.closest('.twin-hitbox');
    if (hitbox) {
      const parts = hitbox.id.split('-');
      pinName = parts[parts.length - 1];
    } else if (target.id && target.id.includes('-pin-')) {
      const parts = target.id.split('-');
      pinName = parts[parts.length - 1];
    } else {
      // 2. Check if clicked inside a twin-switch, twin-button, or twin-led group
      const interactiveEl = target.closest('.twin-switch, .twin-button, .twin-led');
      if (interactiveEl && interactiveEl.id) {
        const parts = interactiveEl.id.split('-');
        pinName = parts[parts.length - 1];
      } else {
        // 3. Fallback matching for handles or elements with IDs ending in the pin name
        const idParts = target.id?.split('-');
        if (idParts && idParts.length > 1 && ['handle', 'led', 'switch', 'btn', 'pin'].some(word => target.id.includes(word))) {
          pinName = idParts[idParts.length - 1];
        }
      }
    }

    if (pinName) {
      if (e.button === 2) {
        e.preventDefault();
        const rect = target.getBoundingClientRect();
        const containerRect = containerRef.current?.getBoundingClientRect();
        if (containerRect) {
          setProbes(prev => [...prev.filter(p => p.pin !== pinName), { 
            pin: pinName!, 
            x: (rect.left - containerRect.left) / scale - position.x / scale, 
            y: (rect.top - containerRect.top) / scale - position.y / scale
          }]);
        }
      } else {
        setSelectedSignal(pinName);
        if (pinName.startsWith('SW') || pinName.startsWith('BTN')) {
          handleToggleInput(pinName);
        }
      }
      return;
    }

    if (e.button === 0 || e.button === 1) {
      isDragging.current = true;
      lastMousePos.current = { x: e.clientX, y: e.clientY };
      (target as any).setPointerCapture?.(e.pointerId);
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

  // Real-time DOM Style Updates (LED states, Switches, 7-Segments, Buttons)
  useEffect(() => {
    if (!containerRef.current) return;
    const container = containerRef.current;

    // Cache elements to avoid heavy querySelectorAll inside the animation loop
    const labelElements = container.querySelectorAll('.twin-label');
    const ledElements = container.querySelectorAll('.twin-led');
    const switchElements = container.querySelectorAll('.twin-switch');
    const btnNames = ['BTNU', 'BTND', 'BTNL', 'BTNR', 'BTNC'];

    let animationFrameId: number;

    const renderLoop = () => {
      const state = useSimulationStore.getState();
      const inputs = state.inputs;
      const outputs = state.outputs;

      // 1. Process Labels visibility
      labelElements.forEach(el => {
        (el as SVGElement).style.display = showLabels ? 'block' : 'none';
        (el as SVGElement).style.fill = '';
        (el as SVGElement).style.filter = '';
      });

      // Cross-probing selected signal highlight
      if (selectedSignal && showLabels) {
        const label = getElementByIdInContainer(container, `dt-label-${selectedSignal}`);
        if (label) {
          label.style.fill = '#38bdf8';
          label.style.filter = 'drop-shadow(0 0 2.5px #0ea5e9)';
        }
      }

      // 2. Process LEDs visibility & Active states
      ledElements.forEach(el => {
        const pinName = el.id.replace('dt-led-', '');
        const signalKey = findSessionSignal(pinName, outputs);
        const isActive = signalKey ? outputs[signalKey] === 1 : false;

        // Dynamically update label to show mapped port name
        const label = getElementByIdInContainer(container, `dt-label-${pinName}`);
        if (label) {
          if (signalKey) {
            label.textContent = signalKey;
            label.style.fill = '#ef4444'; // Glowing red for mapped LED outputs
          } else {
            label.textContent = pinName;
            label.style.fill = '#64748b';
          }
        }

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
      switchElements.forEach(el => {
        const pinName = el.id.replace('dt-switch-', '');
        const signalKey = findSessionSignal(pinName, inputs);
        const isActive = signalKey ? inputs[signalKey] === 1 : false;

        // Dynamically update label to show mapped port name
        const label = getElementByIdInContainer(container, `dt-label-${pinName}`);
        if (label) {
          if (signalKey) {
            label.textContent = signalKey;
            label.style.fill = '#818cf8'; // Glowing indigo for mapped switch inputs
          } else {
            label.textContent = pinName;
            label.style.fill = '#64748b';
          }
        }

        const switchGroup = el as SVGElement;
        switchGroup.style.display = showSwitches ? 'block' : 'none';

        const switchHandle = getElementByIdInContainer(container, `dt-switch-handle-${pinName}`);
        if (switchHandle) {
          if (isActive) {
            switchHandle.style.transform = 'translateY(-10px)';
            switchHandle.style.fill = '#e4e4e7';
          } else {
            switchHandle.style.transform = 'translateY(0)';
            switchHandle.style.fill = '#52525b';
          }
        }
      });

      // 4. Process Push Buttons Press Handle states
      btnNames.forEach(btnName => {
        const signalKey = findSessionSignal(btnName, inputs);
        const isActive = signalKey ? inputs[signalKey] === 1 : false;
        const btnHandle = getElementByIdInContainer(container, `dt-btn-handle-${btnName}`);
        if (btnHandle) {
          if (isActive) {
            btnHandle.style.fill = '#818cf8'; // Glowing Indigo Pressed button
            btnHandle.style.filter = 'url(#glow)';
          } else {
            btnHandle.style.fill = '#71717a';
            btnHandle.style.filter = '';
          }
        }
      });

      // 5. Process 7-Segment Display values
      const segmentGroup = (container.querySelector('#dt-7seg-digit-0')?.parentElement as any) as SVGElement;
      if (segmentGroup) {
        segmentGroup.style.display = showSevenSeg ? 'block' : 'none';
      }

      if (showSevenSeg) {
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

          const dpKey = Object.keys(outputs).find(k => k.toLowerCase() === 'dp');
          const dpVal = dpKey ? outputs[dpKey] : 1; // Default to 1 (OFF) if not driven (active-low)

          for (let d = 0; d < 4; d++) {
            const isDigitActive = ((anVal >> d) & 1) === 0;
            ['a', 'b', 'c', 'd', 'e', 'f', 'g'].forEach((segName, idx) => {
              const segElement = container.querySelector(`#dt-7seg-${d}-${segName}`) as SVGElement;
              if (segElement) {
                const isSegOn = isDigitActive && (((segVal >> idx) & 1) === 0);
                segElement.style.fill = isSegOn ? '#ef4444' : '#1c1917';
                segElement.style.filter = isSegOn ? 'url(#glow)' : '';
              }
            });
            const dpElement = container.querySelector(`#dt-7seg-${d}-dp`) as SVGElement;
            if (dpElement) {
              const isDpOn = isDigitActive && (dpVal === 0);
              dpElement.style.fill = isDpOn ? '#ef4444' : '#1c1917';
              dpElement.style.filter = isDpOn ? 'url(#glow)' : '';
            }
          }
        } else {
          // HDL does not drive seg, an, dp -> display remains completely blank!
          for (let d = 0; d < 4; d++) {
            ['a', 'b', 'c', 'd', 'e', 'f', 'g'].forEach((segName) => {
              const segElement = container.querySelector(`#dt-7seg-${d}-${segName}`) as SVGElement;
              if (segElement) {
                segElement.style.fill = '#1c1917';
                segElement.style.filter = '';
              }
            });
            const dpElement = container.querySelector(`#dt-7seg-${d}-dp`) as SVGElement;
            if (dpElement) {
              dpElement.style.fill = '#1c1917';
              dpElement.style.filter = '';
            }
          }
        }
      }

      animationFrameId = requestAnimationFrame(renderLoop);
    };

    animationFrameId = requestAnimationFrame(renderLoop);

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [selectedSignal, findSessionSignal, showLEDs, showSwitches, showButtons, showSevenSeg, showLabels]);

  return (
    <div className="w-full h-full bg-[#0B0F17] flex flex-col relative overflow-hidden text-slate-350 select-none">
      <style>{`
        .twin-hitbox {
          transition: all 120ms ease;
        }
        .twin-hitbox:hover {
          fill: rgba(56, 189, 248, 0.18) !important;
          stroke: #38bdf8 !important;
          stroke-width: 1px !important;
          stroke-dasharray: 2 1;
          filter: drop-shadow(0 0 3px rgba(56, 189, 248, 0.6));
        }
        .twin-pin-group:hover .twin-label {
          fill: #38bdf8 !important;
          text-shadow: 0 0 3px rgba(56, 189, 248, 0.5);
          font-weight: 900 !important;
        }
        /* Active selected signal heartbeat or distinct highlight */
        .twin-pin-group-selected .twin-label {
          fill: #0ea5e9 !important;
          text-shadow: 0 0 4px rgba(14, 165, 233, 0.8);
        }
      `}</style>

      {/* Main Canvas view (Telemetry sub-panel removed completely for clean board canvas focus) */}
      <div 
        ref={containerRef}
        className="flex-1 w-full h-full relative cursor-grab active:cursor-grabbing bg-[#0B0F17]"
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onContextMenu={(e) => e.preventDefault()}
      >
        {/* Sleek Floating Configure Twin removed as it is now integrated into the Right App Rail */}

        {/* Sleek Floating Simulation Status in the top-right */}
        <div className="absolute top-4 right-4 pointer-events-none select-none z-30">
          <div className="flex items-center gap-1.5 bg-[#0c0f16]/90 border border-slate-800/80 rounded-lg px-2.5 py-1 text-[9.5px] font-mono backdrop-blur-sm pointer-events-auto">
            {runtimeSession ? (
              <>
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(52,211,153,0.6)]" />
                <span className="text-emerald-400 font-bold tracking-wider">SIMULATION LIVE</span>
                <span className="text-slate-600">|</span>
                <SimulationTimeDisplay />
              </>
            ) : (
              <>
                <div className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                <span className="text-amber-400 font-bold tracking-wider">STANDBY</span>
              </>
            )}
          </div>
        </div>

        <div 
          className="absolute inset-0 flex items-center justify-center transition-transform duration-75 origin-center will-change-transform"
          style={{ transform: `translate(${position.x}px, ${position.y}px) scale(${scale})` }}
        >
          {/* Infinite Zoomable/Pannable Dot Grid */}
          {gridEnabled && (
            <div 
              className="absolute inset-[-20000px] pointer-events-none opacity-40" 
              style={{
                backgroundImage: `radial-gradient(rgba(99, 102, 241, 0.2) 1.5px, transparent 1.5px)`,
                backgroundSize: `${gridSize}px ${gridSize}px`,
              }}
            />
          )}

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

        {/* Floating Scale Status Info overlay on canvas bottom - styled with pure transparent layouts and icons only */}
        <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-[10px] font-mono text-slate-500 pointer-events-none z-30 select-none">
          <div className="flex items-center bg-transparent gap-4 pointer-events-auto">
            {/* Zoom controls (Icons only) */}
            <div className="flex items-center gap-1">
              <button 
                className="p-1 hover:text-white text-slate-400 bg-transparent border-none cursor-pointer flex items-center justify-center transition-colors" 
                onClick={() => setScale(s => Math.max(s * 0.85, 0.2))}
                title="Zoom Out"
              >
                <ZoomOut size={13} />
              </button>
              <span className="text-indigo-400 font-black min-w-[34px] text-center text-[10px]">{Math.round(scale * 100)}%</span>
              <button 
                className="p-1 hover:text-white text-slate-400 bg-transparent border-none cursor-pointer flex items-center justify-center transition-colors" 
                onClick={() => setScale(s => Math.min(s * 1.15, 4))}
                title="Zoom In"
              >
                <ZoomIn size={13} />
              </button>
            </div>

            <span className="text-slate-800">|</span>

            {/* Fit button (Icon only) */}
            <button 
              onClick={() => { setScale(1); setPosition({x:0, y:0}); }}
              className="hover:text-white text-slate-400 bg-transparent border-none cursor-pointer flex items-center justify-center p-1 transition-colors"
              title="Zoom to Fit"
            >
              <Maximize size={13} />
            </button>

            <span className="text-slate-800">|</span>

            {/* Reset button (Icon only) */}
            <button 
              onClick={handleResetBoard}
              className="hover:text-emerald-400 text-slate-400 bg-transparent border-none cursor-pointer flex items-center justify-center p-1 transition-colors"
              title="Reset Board State"
            >
              <RotateCcw size={13} />
            </button>
          </div>

          <div className="bg-transparent text-slate-500 text-[10px] font-mono select-none">
            X: {position.x.toFixed(1)} &nbsp; Y: {position.y.toFixed(1)}
          </div>

          <div className="bg-transparent pointer-events-auto flex items-center gap-2">
            {/* Grid control (Icon only) */}
            <button 
              className="p-1 hover:text-white bg-transparent border-none cursor-pointer text-slate-400 flex items-center justify-center transition-colors"
              onClick={() => setGridEnabled(!gridEnabled)}
              title="Toggle Grid"
            >
              <Grid size={13} className={gridEnabled ? 'text-indigo-400' : 'text-slate-500'} />
            </button>
            {gridEnabled && (
              <>
                <span className="text-slate-800 font-normal">|</span>
                <select
                  value={gridSize}
                  onChange={(e) => setGridSize(Number(e.target.value))}
                  className="bg-transparent border-none text-[10px] text-indigo-400 font-black focus:outline-none cursor-pointer hover:text-white transition-colors"
                >
                  <option value={10} className="bg-[#0c0f16] text-white">10px</option>
                  <option value={20} className="bg-[#0c0f16] text-white">20px</option>
                  <option value={40} className="bg-[#0c0f16] text-white">40px</option>
                  <option value={80} className="bg-[#0c0f16] text-white">80px</option>
                </select>
              </>
            )}
          </div>
        </div>

      </div>

    </div>
  );
};
export default DigitalTwinStudio;
