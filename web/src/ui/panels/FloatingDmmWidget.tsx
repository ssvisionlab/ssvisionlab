import React, { useEffect, useRef } from 'react';
import { Volume2, VolumeX, X, GripHorizontal } from 'lucide-react';
import type { DmmMode } from '../../core/api/simulateClient';
import {
  refreshLabSimulationLocal,
  setDmmOpen,
  updateDmmState,
  useLabInstruments,
} from './labInstrumentsStore';

const DMM_MODES: ReadonlyArray<{ id: DmmMode; label: string; title: string }> = [
  { id: 'vdc', label: 'V⎓', title: 'DC Voltage' },
  { id: 'vac', label: 'V~', title: 'AC Voltage (RMS)' },
  { id: 'a', label: 'A', title: 'Current' },
  { id: 'ohm', label: 'Ω', title: 'Resistance' },
  { id: 'diode', label: 'Diode', title: 'Diode Forward Drop' },
  { id: 'continuity', label: 'Cont', title: 'Continuity Beeper' },
];

export const FloatingDmmWidget: React.FC<{ workspace?: any }> = ({ workspace }) => {
  const lab = useLabInstruments();
  const dmm = lab.dmm;
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  useEffect(() => {
    if (!dmm.open || !workspace) return;
    refreshLabSimulationLocal(workspace);
  }, [dmm.open, dmm.mode, dmm.redNode, dmm.blackNode, workspace]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!dragRef.current) return;
      const nx = Math.max(8, Math.min(window.innerWidth - 268, dragRef.current.origX + (e.clientX - dragRef.current.startX)));
      const ny = Math.max(8, Math.min(window.innerHeight - 210, dragRef.current.origY + (e.clientY - dragRef.current.startY)));
      updateDmmState({ position: { x: nx, y: ny } });
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  if (!dmm.open) return null;

  const readout = lab.lastResponse?.dmm;
  const isBeeping = dmm.mode === 'continuity' && Boolean(readout?.continuityBeep);

  return (
    <div
      data-testid="floating-dmm-widget"
      style={{ left: dmm.position.x, top: dmm.position.y }}
      className="fixed z-40 w-[256px] rounded-xl border border-[#334155] bg-[#0B1120] shadow-2xl shadow-black/60 select-none text-slate-100 overflow-hidden"
    >
      {/* Draggable Header */}
      <div
        onPointerDown={(e) => {
          dragRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            origX: dmm.position.x,
            origY: dmm.position.y,
          };
        }}
        className="px-2.5 py-1.5 bg-[#080d18] border-b border-[#1d2840] flex items-center justify-between cursor-grab active:cursor-grabbing"
      >
        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-amber-300">
          <GripHorizontal className="w-3.5 h-3.5 text-slate-500" />
          Digital Multimeter
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => updateDmmState({ beepEnabled: !dmm.beepEnabled })}
            title={dmm.beepEnabled ? 'Mute continuity beep' : 'Enable continuity beep'}
            className="w-6 h-5 rounded bg-transparent hover:bg-[#162038] text-slate-400 hover:text-slate-100 flex items-center justify-center border-none cursor-pointer"
          >
            {dmm.beepEnabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
          </button>
          <button
            type="button"
            onClick={() => setDmmOpen(false)}
            aria-label="Close Digital Multimeter"
            className="w-6 h-5 rounded bg-transparent hover:bg-[#162038] text-slate-400 hover:text-slate-100 flex items-center justify-center border-none cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* LCD Readout */}
      <div className="p-2.5 flex flex-col gap-2">
        <div className="rounded-lg bg-[#0d1f1b] border border-[#1f3d35] px-3 py-2 flex items-center justify-between">
          <div className="flex flex-col">
            <span className="text-[9px] font-mono uppercase tracking-wider text-emerald-400/75">
              {DMM_MODES.find((m) => m.id === dmm.mode)?.title}
            </span>
            <span className="font-mono text-[22px] leading-tight font-bold tracking-tight text-emerald-300 tabular-nums">
              {readout?.display || (dmm.redNode && dmm.blackNode ? '0.000' : '---')}
            </span>
          </div>
          {isBeeping && (
            <span
              data-testid="dmm-continuity-indicator"
              className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/60 text-emerald-300 text-[9px] font-mono font-bold uppercase"
            >
              BEEP
            </span>
          )}
        </div>

        {/* Mode Selector Pills */}
        <div className="grid grid-cols-6 gap-1">
          {DMM_MODES.map((m) => {
            const active = dmm.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                title={m.title}
                onClick={() => updateDmmState({ mode: m.id })}
                className={`h-6 rounded border text-[9.5px] font-mono font-bold cursor-pointer transition-colors ${
                  active
                    ? 'bg-amber-500/20 border-amber-400/60 text-amber-300'
                    : 'bg-[#060a13] border-[#1d2840] text-slate-400 hover:text-slate-200'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        {/* Red (+) / Black (COM) Probe Placement */}
        <div className="grid grid-cols-2 gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={() => updateDmmState({ pickTarget: dmm.pickTarget === 'red' ? null : 'red' })}
            className={`px-2 py-1.5 rounded border text-left cursor-pointer transition-colors ${
              dmm.pickTarget === 'red'
                ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                : 'bg-[#060a13] border-[#1d2840] text-slate-300 hover:border-rose-500/50'
            }`}
          >
            <div className="text-[9px] font-bold uppercase tracking-wider text-rose-400">
              {dmm.pickTarget === 'red' ? 'Click Pin...' : 'Red (+)'}
            </div>
            <div className="font-mono text-[10px] truncate tabular-nums">
              {dmm.redNode || 'Place'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => updateDmmState({ pickTarget: dmm.pickTarget === 'black' ? null : 'black' })}
            className={`px-2 py-1.5 rounded border text-left cursor-pointer transition-colors ${
              dmm.pickTarget === 'black'
                ? 'bg-slate-600/30 border-slate-300 text-white'
                : 'bg-[#060a13] border-[#1d2840] text-slate-300 hover:border-slate-500'
            }`}
          >
            <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
              {dmm.pickTarget === 'black' ? 'Click Pin...' : 'Black (COM)'}
            </div>
            <div className="font-mono text-[10px] truncate tabular-nums">
              {dmm.blackNode || 'Place'}
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
