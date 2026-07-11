import React, { useState, useEffect, useMemo, useRef } from 'react';
import { FPGAProject, WaveformSignal } from '../ui/panels/FPGAPlatform/types';
import { FPGAToolchainAdapter } from '../core/tal/FPGAToolchainAdapter';
import { BoardLoader } from './BoardLoader';
import { TooltipManager } from './TooltipManager';
import { InteractionManager } from './InteractionManager';
import { BoardController } from './BoardController';
import { BackgroundRenderer } from './BackgroundRenderer';
import { PeripheralRenderer } from './PeripheralRenderer';
import { InteractionRenderer } from './InteractionRenderer';
import { LightingRenderer } from './LightingRenderer';
import { SimulationRenderer } from './SimulationRenderer';
import { SvgLayerRenderer } from './SvgLayerRenderer';
import { BoardDefinition } from './types';
import { EngineeringKernel } from '../core/kernel/EngineeringKernel';

interface BoardRendererProps {
  boardId: string;
  isProgrammed: boolean;
  project: FPGAProject;
  clockCount: number;
  vcdSignals?: WaveformSignal[];
  onVcdUpdate?: (signals: WaveformSignal[]) => void;
}

const getSignalLastValue = (signals: WaveformSignal[], name: string): boolean => {
  let sig = signals.find(s => s.name === name);
  if (!sig) {
    const match = name.match(/^([a-zA-Z_]\w*)(\d+)$/);
    if (match) {
      const baseName = match[1];
      const index = match[2];
      sig = signals.find(s => s.name === `${baseName}[${index}]` || s.name === `${baseName}_${index}`);
    }
  }
  if (!sig) return false;
  if (sig.values.length === 0) return false;
  const lastVal = sig.values[sig.values.length - 1].val;
  return lastVal === 1 || lastVal === '1' || lastVal === 'h1';
};

export const BoardRenderer: React.FC<BoardRendererProps> = ({
  boardId,
  isProgrammed,
  project,
  clockCount,
  vcdSignals,
  onVcdUpdate
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  // Zoom and Pan State (F75)
  const [svgScale, setSvgScale] = useState(1);
  const [svgOffset, setSvgOffset] = useState({ x: 0, y: 0 });
  const [isPanningSvg, setIsPanningSvg] = useState(false);
  const svgDragStart = useRef({ x: 0, y: 0 });

  const [board, setBoard] = useState<BoardDefinition>(() => {
    return BoardLoader.loadBoard(boardId);
  });

  useEffect(() => {
    let active = true;
    BoardLoader.loadBoardAsync(boardId).then(loadedBoard => {
      if (active) {
        setBoard(loadedBoard);
      }
    });
    return () => {
      active = false;
    };
  }, [boardId]);

  // Derived state from vcdSignals for a pure Digital Twin
  const parsedStates = useMemo(() => {
    const sws: Record<string, boolean> = {};
    const btns: Record<string, boolean> = {};
    const outs: Record<string, boolean> = {};

    board.peripherals.forEach(p => {
      const pinName = p.pins[0]?.toLowerCase() || p.id;
      const isActive = getSignalLastValue(vcdSignals || [], pinName);
      
      if (p.type === 'Switch') {
        sws[p.id] = isActive;
      } else if (p.type === 'PushButton') {
        btns[p.id] = isActive;
      } else if (p.type === 'LED') {
        outs[p.id] = isActive;
      } else {
        outs[p.id] = isActive;
      }
    });

    return { sws, btns, outs };
  }, [board, vcdSignals]);

  const switchStates = parsedStates.sws;
  const buttonStates = parsedStates.btns;
  const physicalOutputs = parsedStates.outs;

  const physicalInputs = useMemo(() => {
    const inputs: Record<string, boolean> = {};
    board.peripherals.forEach(p => {
      if (p.type === 'Switch') {
        inputs[p.pins[0].toUpperCase()] = !!switchStates[p.id];
      } else if (p.type === 'PushButton') {
        inputs[p.pins[0].toUpperCase()] = !!buttonStates[p.id];
      }
    });
    return inputs;
  }, [board, switchStates, buttonStates]);

  const handleToggleSwitch = async (id: string) => {
    if (!isProgrammed) return;

    const updatedSignals: Record<string, boolean> = {};
    board.peripherals.forEach(p => {
      if (p.type === 'Switch') {
        const pPinName = p.pins[0]?.toLowerCase() || p.id;
        updatedSignals[pPinName] = p.id === id ? !switchStates[p.id] : !!switchStates[p.id];
      } else if (p.type === 'PushButton') {
        const pPinName = p.pins[0]?.toLowerCase() || p.id;
        updatedSignals[pPinName] = !!buttonStates[p.id];
      }
    });

    const kernel = EngineeringKernel.getInstance();
    try {
      const res = await kernel.simulationService.runLogic({
        projectId: project.id,
        components: [],
        wires: [],
        signals: updatedSignals
      });

      if (res && res.vcdContent) {
        const adapter = new FPGAToolchainAdapter();
        const signals = adapter.parseVcd(res.vcdContent);
        if (onVcdUpdate) {
          onVcdUpdate(signals);
        }
      }
    } catch (err) {
      console.error('Interactive simulation request failed:', err);
    }
  };

  const handlePressButton = async (id: string, isPressed: boolean) => {
    if (!isProgrammed) return;

    const updatedSignals: Record<string, boolean> = {};
    board.peripherals.forEach(p => {
      if (p.type === 'Switch') {
        const pPinName = p.pins[0]?.toLowerCase() || p.id;
        updatedSignals[pPinName] = !!switchStates[p.id];
      } else if (p.type === 'PushButton') {
        const pPinName = p.pins[0]?.toLowerCase() || p.id;
        updatedSignals[pPinName] = p.id === id ? isPressed : !!buttonStates[p.id];
      }
    });

    const kernel = EngineeringKernel.getInstance();
    try {
      const res = await kernel.simulationService.runLogic({
        projectId: project.id,
        components: [],
        wires: [],
        signals: updatedSignals
      });

      if (res && res.vcdContent) {
        const adapter = new FPGAToolchainAdapter();
        const signals = adapter.parseVcd(res.vcdContent);
        if (onVcdUpdate) {
          onVcdUpdate(signals);
        }
      }
    } catch (err) {
      console.error('Interactive simulation request failed:', err);
    }
  };

  // Configure global event listeners for Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isProgrammed) return;
      InteractionManager.handleKeyEvent(
        e,
        board,
        handleToggleSwitch,
        handlePressButton
      );
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (!isProgrammed) return;
      InteractionManager.handleKeyEvent(
        e,
        board,
        handleToggleSwitch,
        handlePressButton
      );
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [board, isProgrammed, switchStates, buttonStates]);

  const tooltipDetails = useMemo(() => {
    return TooltipManager.getTooltipText(board, hoveredId, physicalInputs, physicalOutputs);
  }, [board, hoveredId, physicalInputs, physicalOutputs]);

  // SVG Mouse handlers for Zoom & Pan (F75)
  const handleSvgWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const scaleFactor = e.deltaY < 0 ? 1.15 : 0.85;
    setSvgScale(s => Math.min(4, Math.max(0.7, s * scaleFactor)));
  };

  const handleSvgMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (e.button === 0 && e.shiftKey) {
      setIsPanningSvg(true);
      svgDragStart.current = { x: e.clientX - svgOffset.x, y: e.clientY - svgOffset.y };
    }
  };

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (isPanningSvg) {
      setSvgOffset({
        x: e.clientX - svgDragStart.current.x,
        y: e.clientY - svgDragStart.current.y
      });
    }
  };

  const handleSvgMouseUp = () => {
    setIsPanningSvg(false);
  };

  return (
    <div className="relative w-full max-w-2xl mx-auto flex flex-col gap-2 bg-[#02050a] border border-slate-800 rounded-xl p-4 shadow-2xl overflow-hidden select-none">
      
      {/* Dynamic Header */}
      <div className="flex justify-between items-center text-[10px] font-mono tracking-widest text-slate-500 font-bold border-b border-slate-900 pb-2 mb-2 select-none">
        <span>BOARD EMULATOR TWIN ({board.metadata.vendor})</span>
        <span className={isProgrammed ? "text-emerald-400 font-extrabold" : "text-slate-500"}>
          {isProgrammed ? "● RUNNING" : "○ OFFLINE (UNPROGRAMMED)"}
        </span>
      </div>

      {/* SVG Zoom & Pan Buttons Overlay */}
      <div className="absolute top-14 right-6 flex flex-col gap-1.5 z-20 bg-slate-950/90 border border-slate-800 rounded p-1 shadow-xl">
        <button onClick={() => setSvgScale(s => Math.min(4, s * 1.25))} className="w-5 h-5 flex items-center justify-center hover:bg-slate-800 rounded border-none bg-transparent text-slate-400 hover:text-white cursor-pointer font-black text-xs" title="Zoom In">+</button>
        <button onClick={() => setSvgScale(s => Math.max(0.7, s / 1.25))} className="w-5 h-5 flex items-center justify-center hover:bg-slate-800 rounded border-none bg-transparent text-slate-400 hover:text-white cursor-pointer font-black text-xs" title="Zoom Out">-</button>
        <button onClick={() => { setSvgScale(1); setSvgOffset({ x: 0, y: 0 }); }} className="px-1 py-0.5 hover:bg-slate-800 rounded border-none bg-transparent text-[8px] text-slate-400 hover:text-white cursor-pointer uppercase font-black" title="Reset view">Fit</button>
      </div>

      {/* SVG Canvas Board Engine */}
      <div className="w-full relative overflow-hidden rounded-lg bg-[#050912] border border-slate-900 h-64">
        <svg 
          viewBox={`0 0 ${board.width} ${board.height}`} 
          className="w-full h-full drop-shadow-xl select-none"
          onWheel={handleSvgWheel}
          onMouseDown={handleSvgMouseDown}
          onMouseMove={handleSvgMouseMove}
          onMouseUp={handleSvgMouseUp}
          onMouseLeave={handleSvgMouseUp}
        >
          {/* Zoom and Pan Wrapper Group */}
          <g transform={`translate(${svgOffset.x}, ${svgOffset.y}) scale(${svgScale})`}>
            
            <BackgroundRenderer board={board} />

            <SvgLayerRenderer
              board={board}
              switchStates={switchStates}
              buttonStates={buttonStates}
              physicalOutputs={physicalOutputs}
              hoveredId={hoveredId}
              getSevenSegmentState={(comp) => {
                const rawData = BoardController.getSevenSegmentState(
                  board,
                  comp,
                  physicalOutputs,
                  isProgrammed,
                  clockCount
                );
                const segs = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
                const mapped: Record<string, boolean> = {};
                segs.forEach((char, idx) => {
                  mapped[char] = !!rawData.segments[idx];
                });
                mapped['dp'] = !!rawData.dpActive;
                return mapped;
              }}
              isProgrammed={isProgrammed}
            />

            <defs>
              <filter id="glow_led" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="1.2" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              <filter id="glow_switch" x="-50%" y="-50%" width="200%" height="200%">
                <feDropShadow dx="0" dy="0" stdDeviation="0.8" floodColor="#38bdf8" floodOpacity="0.5" />
              </filter>
            </defs>

            <PeripheralRenderer board={board} hoveredId={hoveredId} />

            <InteractionRenderer
              board={board}
              hoveredId={hoveredId}
              setHoveredId={setHoveredId}
              switchStates={switchStates}
              buttonStates={buttonStates}
              onToggleSwitch={handleToggleSwitch}
              onPressButton={handlePressButton}
            />

            <LightingRenderer
              board={board}
              physicalOutputs={physicalOutputs}
              getSevenSegmentState={(comp) => BoardController.getSevenSegmentState(
                board,
                comp,
                physicalOutputs,
                isProgrammed,
                clockCount
              )}
            />

            <SimulationRenderer
              board={board}
              physicalOutputs={physicalOutputs}
              physicalInputs={physicalInputs}
              hoveredId={hoveredId}
              isProgrammed={isProgrammed}
            />

          </g>
        </svg>
      </div>

      {/* Tooltip component & Signal Probing */}
      {tooltipDetails && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 rounded-lg bg-slate-950 border border-slate-900 text-[10px] font-mono transition-all duration-150 select-none">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1">
              <span className="text-slate-550 font-bold">Comp:</span>
              <span className="text-sky-400 font-black uppercase">{tooltipDetails.name}</span>
            </div>
            <span className="text-slate-800">|</span>
            <div className="flex items-center gap-1">
              <span className="text-slate-550 font-bold">Signal:</span>
              <span className="text-indigo-450 font-black">{tooltipDetails.signal}</span>
            </div>
            <span className="text-slate-800">|</span>
            <div className="flex items-center gap-1">
              <span className="text-slate-550 font-bold">Pin:</span>
              <span className="text-purple-400 font-bold">{tooltipDetails.pin}</span>
            </div>
            <span className="text-slate-800">|</span>
            <div className="flex items-center gap-1 font-bold">
              <span className="text-slate-550">Value:</span>
              <span className={`px-1.5 py-0.5 rounded text-[9px] ${
                tooltipDetails.logicState === '1' 
                  ? "bg-emerald-950/70 text-emerald-400 border border-emerald-900" 
                  : "bg-rose-950/70 text-rose-400 border border-rose-900"
              }`}>
                LOGIC {tooltipDetails.logicState}
              </span>
            </div>
          </div>
          {tooltipDetails.hotkey && (
            <div className="text-slate-500 font-bold">
              Hotkey: <span className="bg-slate-900 px-1 py-0.5 rounded border border-slate-800 text-amber-500 uppercase">{tooltipDetails.hotkey === 'ArrowUp' ? '↑' : tooltipDetails.hotkey === 'ArrowDown' ? '↓' : tooltipDetails.hotkey === 'ArrowLeft' ? '←' : tooltipDetails.hotkey === 'ArrowRight' ? '→' : tooltipDetails.hotkey}</span>
            </div>
          )}
        </div>
      )}

      {/* Keyboard Shortcuts cheat sheet for user */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-1.5 text-[8.5px] font-mono text-slate-500 bg-slate-950/45 p-2 rounded-lg border border-slate-900 mt-1 select-none">
        <div>
          <span className="text-amber-500 font-bold">SW0..15</span>: Keys <kbd className="bg-slate-900 px-1 py-0.5 rounded border border-slate-800 text-slate-450 font-bold">0..9, Q..Y</kbd>
        </div>
        <div>
          <span className="text-amber-500 font-bold">BTNU/D/L/R/C</span>: Keys <kbd className="bg-slate-900 px-1 py-0.5 rounded border border-slate-800 text-slate-450 font-bold">↑ ↓ ← → Enter</kbd>
        </div>
        <div>
          <span className="text-sky-400 font-bold">INTERACTIVE</span>: Shift + Drag to Pan | Scroll wheel to Zoom
        </div>
      </div>
    </div>
  );
};
