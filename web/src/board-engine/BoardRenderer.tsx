import React, { useState, useEffect, useMemo } from 'react';
import { FPGAProject, WaveformSignal } from '../ui/panels/FPGAPlatform/types';
import { FPGAToolchainAdapter } from '../core/tal/FPGAToolchainAdapter';
import { BoardLoader } from './BoardLoader';
import { SimulationBridge } from './SimulationBridge';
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

interface BoardRendererProps {
  boardId: string;
  isProgrammed: boolean;
  project: FPGAProject;
  clockCount: number;
  vcdSignals?: WaveformSignal[];
}

export const BoardRenderer: React.FC<BoardRendererProps> = ({
  boardId,
  isProgrammed,
  project,
  clockCount,
  vcdSignals
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  // Load the board profile dynamically using BoardLoader (initially sync fallback, then enhanced async load)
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

  // Keep track of active switch states dynamically by their peripheral IDs
  const [switchStates, setSwitchStates] = useState<Record<string, boolean>>({});

  // Keep track of active push button states dynamically by their peripheral IDs
  const [buttonStates, setButtonStates] = useState<Record<string, boolean>>({});

  // Reset switch & button state dictionaries when the board profile changes
  useEffect(() => {
    const sws: Record<string, boolean> = {};
    const btns: Record<string, boolean> = {};

    board.peripherals.forEach(p => {
      if (p.type === 'Switch') {
        sws[p.id] = false;
      } else if (p.type === 'PushButton') {
        btns[p.id] = false;
      }
    });

    setSwitchStates(sws);
    setButtonStates(btns);
  }, [board]);

  // Translate interactive components into high/low physical inputs for the simulator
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

  // Connect simulator outcomes via Simulation Bridge
  const physicalOutputs = useMemo(() => {
    if (!isProgrammed || !project) {
      return {} as Record<string, boolean>;
    }
    let activeSignals = vcdSignals;
    if (!activeSignals || activeSignals.length === 0) {
      const vcdFile = project.files['waveforms/top_behavioral.vcd'];
      if (vcdFile && vcdFile.content) {
        try {
          const adapter = new FPGAToolchainAdapter();
          activeSignals = adapter.parseVcd(vcdFile.content);
        } catch (e) {
          console.warn('Failed to parse VCD content from project files:', e);
        }
      }
    }
    return SimulationBridge.simulate(board, project, physicalInputs, clockCount, activeSignals);
  }, [board, project, physicalInputs, clockCount, isProgrammed, vcdSignals]);

  // Configure global event listeners for Keyboard short-cuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isProgrammed) return;
      InteractionManager.handleKeyEvent(
        e,
        board,
        (swId) => setSwitchStates(prev => ({ ...prev, [swId]: !prev[swId] })),
        (btnId, isPressed) => setButtonStates(prev => ({ ...prev, [btnId]: isPressed }))
      );
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      InteractionManager.handleKeyEvent(
        e,
        board,
        () => {},
        (btnId, isPressed) => setButtonStates(prev => ({ ...prev, [btnId]: isPressed }))
      );
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [board, isProgrammed]);

  const handleToggleSwitch = (id: string) => {
    if (!isProgrammed) return;
    setSwitchStates(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  const handlePressButton = (id: string, isPressed: boolean) => {
    if (!isProgrammed) return;
    setButtonStates(prev => ({
      ...prev,
      [id]: isPressed
    }));
  };

  // Get mapped details of the hovered component to render rich tooltips
  const tooltipDetails = useMemo(() => {
    return TooltipManager.getTooltipText(board, hoveredId, physicalInputs, physicalOutputs);
  }, [board, hoveredId, physicalInputs, physicalOutputs]);

  return (
    <div className="relative w-full max-w-2xl mx-auto flex flex-col gap-2 bg-[#02050a] border border-slate-800 rounded-xl p-4 shadow-2xl">
      {/* Dynamic Header */}
      <div className="flex justify-between items-center text-[10px] font-mono tracking-widest text-slate-500 font-bold border-b border-slate-900 pb-2 mb-2">
        <span>BOARD ENGINE CORE ({board.metadata.vendor})</span>
        <span className={isProgrammed ? "text-emerald-400" : "text-slate-500"}>
          {isProgrammed ? "● EMULATOR ACTIVE" : "○ OFFLINE (UNPROGRAMMED)"}
        </span>
      </div>

      {/* SVG Canvas Board Engine */}
      <div className="w-full relative select-none touch-none overflow-hidden rounded-lg bg-[#050912] border border-slate-900">
        <svg 
          viewBox={`0 0 ${board.width} ${board.height}`} 
          className="w-full h-auto drop-shadow-xl select-none"
        >
          {/* Layer 1: Background board artwork and static overlays (legacy fallback) */}
          <BackgroundRenderer board={board} />

          {/* Dynamic Vector Layers pipeline (the new architecture) */}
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

          {/* Glowing Filters Definitions */}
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

          {/* Layer 2: Core structural housing base layout (legacy fallback) */}
          <PeripheralRenderer board={board} hoveredId={hoveredId} />

          {/* Layer 3: Interactive hotspots layer */}
          <InteractionRenderer
            board={board}
            hoveredId={hoveredId}
            setHoveredId={setHoveredId}
            switchStates={switchStates}
            buttonStates={buttonStates}
            onToggleSwitch={handleToggleSwitch}
            onPressButton={handlePressButton}
          />

          {/* Layer 4: Lighting effects - glows, LED blooms, illuminated segment vectors (legacy fallback) */}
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

          {/* Layer 5: Simulation mapping overlays and logic analyzer probe readings */}
          <SimulationRenderer
            board={board}
            physicalOutputs={physicalOutputs}
            physicalInputs={physicalInputs}
            hoveredId={hoveredId}
            isProgrammed={isProgrammed}
          />
        </svg>
      </div>

      {/* Dynamic Hotkey and Twin Status Inspector */}
      {tooltipDetails && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-slate-950 border border-slate-900 text-[11px] font-mono transition-all duration-150">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500">Name:</span>
              <span className="text-sky-400 font-bold uppercase">{tooltipDetails.name}</span>
            </div>
            <span className="text-slate-800">|</span>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500">Signal:</span>
              <span className="text-indigo-400 font-semibold">{tooltipDetails.signal}</span>
            </div>
            <span className="text-slate-800">|</span>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500">XDC Pin:</span>
              <span className="text-purple-400 font-bold">{tooltipDetails.pin}</span>
            </div>
            <span className="text-slate-800">|</span>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500">State:</span>
              <span className={`font-bold px-1.5 py-0.5 rounded text-[10px] ${
                tooltipDetails.logicState === '1' 
                  ? "bg-emerald-950/80 text-emerald-400 border border-emerald-900" 
                  : "bg-rose-950/80 text-rose-400 border border-rose-900"
              }`}>
                LOGIC {tooltipDetails.logicState}
              </span>
            </div>
          </div>
          {tooltipDetails.hotkey && (
            <div className="text-slate-500">
              Hotkey: <span className="bg-slate-900 px-1.5 py-0.5 rounded border border-slate-800 text-amber-500 font-bold uppercase">{tooltipDetails.hotkey === 'ArrowUp' ? '↑' : tooltipDetails.hotkey === 'ArrowDown' ? '↓' : tooltipDetails.hotkey === 'ArrowLeft' ? '←' : tooltipDetails.hotkey === 'ArrowRight' ? '→' : tooltipDetails.hotkey}</span>
            </div>
          )}
        </div>
      )}

      {/* Keyboard Shortcuts cheat sheet for user */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[9px] font-mono text-slate-500 bg-slate-950/40 p-2.5 rounded-lg border border-slate-900 mt-1">
        <div>
          <span className="text-amber-400 font-bold">SW0..SW9</span>: Keys <kbd className="bg-slate-900 px-1 py-0.5 rounded border border-slate-800 text-slate-400 font-extrabold font-mono">0..9</kbd>
        </div>
        <div>
          <span className="text-amber-400 font-bold">SW10..SW15</span>: Keys <kbd className="bg-slate-900 px-1 py-0.5 rounded border border-slate-800 text-slate-400 font-extrabold font-mono">Q..Y</kbd>
        </div>
        <div>
          <span className="text-amber-400 font-bold">BTNU/D/L/R</span>: Keys <kbd className="bg-slate-900 px-1 py-0.5 rounded border border-slate-800 text-slate-400 font-extrabold font-mono">↑ ↓ ← →</kbd>
        </div>
        <div>
          <span className="text-amber-400 font-bold">BTNC</span>: Key <kbd className="bg-slate-900 px-1 py-0.5 rounded border border-slate-800 text-slate-400 font-extrabold font-mono">Enter</kbd>
        </div>
      </div>
    </div>
  );
};
