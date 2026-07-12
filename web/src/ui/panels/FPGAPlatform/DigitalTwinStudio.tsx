import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { BASYS3_SVG, STM32_SVG, ESP32_SVG, UNO_SVG } from '../../components/BoardSVGs';
import { Crosshair, ZoomIn, ZoomOut, Maximize, Power, AlertCircle } from 'lucide-react';
import { EngineeringKernel } from '../../../core/kernel/EngineeringKernel';
import { FPGAToolchainAdapter } from '../../../core/tal/FPGAToolchainAdapter';

export const DigitalTwinStudio: React.FC<{ projectId: string }> = ({ projectId }) => {
  const { selectedSignal, setSelectedSignal, project } = useFPGAContext();
  const containerRef = useRef<HTMLDivElement>(null);
  
  // Transform State (Zoom / Pan)
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const isDragging = useRef(false);
  const lastMousePos = useRef({ x: 0, y: 0 });
  
  // Probes System
  const [probes, setProbes] = useState<{ pin: string; x: number; y: number }[]>([]);

  // Interactive Session State
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [inputs, setInputs] = useState<Record<string, number>>({});
  const [outputs, setOutputs] = useState<Record<string, number>>({});
  const [sessionLoading, setSessionLoading] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);

  const toolchain = useRef(new FPGAToolchainAdapter());

  // 1. Map physical board pin to session signals (case-insensitive, supporting bus notation)
  // E.g. "SW3" -> "sw[3]" or "sw3" or "SW3"
  const findSessionSignal = useCallback((pinName: string, signalsMap: Record<string, number>) => {
    const lowerPin = pinName.toLowerCase();
    
    // Check direct match
    if (lowerPin in Object.keys(signalsMap).reduce((acc, k) => ({ ...acc, [k.toLowerCase()]: k }), {})) {
      return Object.keys(signalsMap).find(k => k.toLowerCase() === lowerPin);
    }

    // Check bus pattern (e.g. SW3 -> sw[3] or sw3)
    const match = lowerPin.match(/^([a-z]+)(\d+)$/);
    if (match) {
      const prefix = match[1]; // e.g. "sw" or "ld"
      const index = match[2];  // e.g. "3"
      
      const normalizedPrefix = prefix === 'ld' ? 'led' : prefix; // handle LD -> led mapping

      // Look for bus notation like normalizedPrefix[index] or prefix[index]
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

  // 2. Initialize Interactive Simulation Session
  useEffect(() => {
    if (!project) return;
    let active = true;
    let keepAliveInterval: any = null;
    let currentSessionId: string | null = null;

    const startSession = async () => {
      setSessionLoading(true);
      setSessionError(null);
      try {
        const kernel = EngineeringKernel.getInstance();
        
        // Ensure project has server ID and files are synchronized
        const serverId = await toolchain.current.ensureProject(project);
        await toolchain.current.syncFilesToBackend({ ...project, id: serverId });

        if (!active) return;

        // Create interactive session
        const session = await kernel.api.createSession(serverId);
        if (!active) {
          // If unmounted during API call, destroy it
          await kernel.api.destroySession(session.sessionId);
          return;
        }

        setSessionId(session.sessionId);
        currentSessionId = session.sessionId;
        setInputs(session.inputs || {});
        setOutputs(session.outputs || {});

        // Setup keep alive
        keepAliveInterval = setInterval(async () => {
          try {
            await kernel.api.keepAlive(session.sessionId);
          } catch (err) {
            console.warn('[DigitalTwin] Keep alive failed', err);
          }
        }, 10000);

      } catch (err: any) {
        console.error('[DigitalTwin] Failed to initialize session', err);
        setSessionError(err.message || 'Failed to initialize session');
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
  }, [project]);

  // 3. Handle Switch Toggling
  const handleToggleInput = useCallback(async (pinName: string) => {
    if (!sessionId) return;
    
    // Find matching signal in session inputs
    const signalKey = findSessionSignal(pinName, inputs);
    if (!signalKey) {
      console.warn(`[DigitalTwin] No matching input signal found for pin ${pinName}`);
      return;
    }

    const currentVal = inputs[signalKey];
    const newVal = currentVal === 1 ? 0 : 1;
    const updatedInputs = { ...inputs, [signalKey]: newVal };

    // Optimistic UI update
    setInputs(updatedInputs);

    try {
      const kernel = EngineeringKernel.getInstance();
      const response = await kernel.api.toggleInputs(sessionId, updatedInputs);
      setOutputs(response.outputs || {});
    } catch (err) {
      console.error('[DigitalTwin] Failed to toggle input', err);
      // Revert on error
      setInputs(inputs);
    }
  }, [sessionId, inputs, findSessionSignal]);

  // 4. Board Selection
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

  // 5. Hardware Accelerated Pan & Zoom
  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const zoomSensitivity = 0.001;
    const delta = -e.deltaY * zoomSensitivity;
    setScale(s => Math.min(Math.max(0.2, s + delta), 4));
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    // If clicking on a hitbox, handle interactions instead of panning
    if ((e.target as Element).classList?.contains('twin-hitbox')) {
      const pinName = (e.target as Element).id.replace('dt-pin-', '');
      if (e.button === 2) {
        // Right click: Add logic probe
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
        // Left click: Select signal (Cross-Probing) or toggle input
        setSelectedSignal(pinName);
        if (pinName.startsWith('SW')) {
          handleToggleInput(pinName);
        }
      }
      return;
    }

    if (e.button === 0 || e.button === 1) { // Left or Middle click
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

  // 6. Signal state and style updater
  useEffect(() => {
    if (!containerRef.current) return;
    const container = containerRef.current;

    // Reset all highlights
    container.querySelectorAll('.twin-label').forEach(el => {
      (el as SVGElement).style.fill = '';
      (el as SVGElement).style.filter = '';
    });

    // Cross-probing: Highlight selected signal
    if (selectedSignal) {
      const label = container.querySelector(`#dt-label-${selectedSignal}`) as SVGElement;
      if (label) {
        label.style.fill = '#0ea5e9'; // Cyan highlight
        label.style.filter = 'drop-shadow(0 0 2px #0ea5e9)';
      }
    }

    // Process LEDs based on interactive outputs
    const ledElements = container.querySelectorAll('.twin-led');
    ledElements.forEach(el => {
      const pinName = el.id.replace('dt-led-', '');
      const signalKey = findSessionSignal(pinName, outputs);
      const isActive = signalKey ? outputs[signalKey] === 1 : false;

      const led = el as SVGElement;
      if (isActive) {
        led.style.fill = '#22c55e'; // Green LED ON
        led.style.filter = 'url(#glow)';
      } else {
        led.style.fill = '#1f2937'; // LED OFF
        led.style.filter = '';
      }
    });

    // Process Switch Handles based on interactive inputs
    const switchElements = container.querySelectorAll('.twin-switch');
    switchElements.forEach(el => {
      const pinName = el.id.replace('dt-switch-', '');
      const signalKey = findSessionSignal(pinName, inputs);
      const isActive = signalKey ? inputs[signalKey] === 1 : false;

      const switchHandle = container.querySelector(`#dt-switch-handle-${pinName}`) as SVGElement;
      if (switchHandle) {
        if (isActive) {
          switchHandle.style.transform = 'translateY(-4px)';
          switchHandle.style.fill = '#f4f4f5';
        } else {
          switchHandle.style.transform = 'translateY(0)';
          switchHandle.style.fill = '#9ca3af';
        }
      }
    });

  }, [inputs, outputs, selectedSignal, findSessionSignal]);

  return (
    <div className="w-full h-full bg-[#010409] flex flex-col relative overflow-hidden">
      
      {/* Simulation status bar overlay */}
      <div className="absolute top-4 left-4 flex items-center gap-2 bg-[#0d1117]/95 border border-[#30363d] rounded-md px-3 py-1.5 z-20 text-[10px] font-mono shadow-xl">
        {sessionLoading ? (
          <>
            <div className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
            <span className="text-amber-400 font-bold">Initializing Interactive Simulation...</span>
          </>
        ) : sessionError ? (
          <>
            <AlertCircle size={12} className="text-rose-500" />
            <span className="text-rose-400 font-bold">Offline Fallback Mode ({sessionError})</span>
          </>
        ) : sessionId ? (
          <>
            <Power size={12} className="text-emerald-500 animate-pulse" />
            <span className="text-emerald-400 font-bold">Simulation Session Active</span>
            <span className="text-slate-500">|</span>
            <span className="text-slate-400">ID: {sessionId.substring(0, 8)}...</span>
          </>
        ) : (
          <>
            <AlertCircle size={12} className="text-slate-500" />
            <span className="text-slate-500 font-bold">Inactive Session</span>
          </>
        )}
      </div>

      {/* Overlay Toolbar */}
      <div className="absolute top-4 right-4 flex bg-[#0d1117] border border-[#30363d] rounded-md shadow-lg z-20">
        <button className="p-2 text-[#8b949e] hover:text-white" onClick={() => setScale(s => s * 1.2)} title="Zoom In"><ZoomIn size={16}/></button>
        <button className="p-2 text-[#8b949e] hover:text-white" onClick={() => setScale(s => s * 0.8)} title="Zoom Out"><ZoomOut size={16}/></button>
        <div className="w-[1px] bg-[#30363d] mx-1"></div>
        <button className="p-2 text-[#8b949e] hover:text-white" onClick={() => { setScale(1); setPosition({x:0, y:0}); }} title="Fit to Screen"><Maximize size={16}/></button>
      </div>

      {/* Main Studio Canvas */}
      <div 
        ref={containerRef}
        className="flex-1 w-full h-full relative cursor-grab active:cursor-grabbing"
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

          {/* Logic Probes Overlay */}
          {probes.map(probe => {
            // Check session inputs or outputs first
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
      </div>

    </div>
  );
};
