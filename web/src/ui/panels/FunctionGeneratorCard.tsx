import React, { useMemo } from 'react';
import {
  type FrequencyUnit,
  type WaveformType,
  frequencyToHz,
  normalizeFunctionGeneratorConfig,
  synthesizeFunctionGeneratorSample,
} from '../../core/api/simulateClient';

interface FunctionGeneratorCardProps {
  properties: Record<string, any>;
  onChangeProp: (key: string, value: any) => void;
}

const WAVEFORMS: ReadonlyArray<{ id: WaveformType; label: string; iconPath: string }> = [
  { id: 'sine', label: 'Sine', iconPath: 'M 2 9 C 5 2, 8 2, 11 9 C 14 16, 17 16, 20 9' },
  { id: 'square', label: 'Square', iconPath: 'M 2 14 L 2 4 L 11 4 L 11 14 L 20 14 L 20 4' },
  { id: 'triangle', label: 'Triangle', iconPath: 'M 2 14 L 7 4 L 15 14 L 20 4' },
  { id: 'sawtooth', label: 'Saw', iconPath: 'M 2 14 L 11 4 L 11 14 L 20 4' },
  { id: 'pulse', label: 'Pulse', iconPath: 'M 2 14 L 5 14 L 5 4 L 9 4 L 9 14 L 16 14 L 16 4 L 20 4' },
];

const FREQ_UNITS: readonly FrequencyUnit[] = ['Hz', 'kHz', 'MHz'];

export const FunctionGeneratorCard: React.FC<FunctionGeneratorCardProps> = ({
  properties,
  onChangeProp,
}) => {
  const cfg = useMemo(() => normalizeFunctionGeneratorConfig(properties), [properties]);

  const previewPath = useMemo(() => {
    const w = 224;
    const h = 64;
    const padY = 8;
    const freqHz = Math.max(1e-3, frequencyToHz(cfg.frequency, cfg.frequencyUnit));
    const windowSec = 2 / freqHz; // Show exactly 2 cycles cleanly
    const ampSpan = Math.max(1, cfg.amplitudeVpp * 1.15);
    const points: string[] = [];
    const steps = 120;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * windowSec;
      const v = synthesizeFunctionGeneratorSample(cfg, t);
      const normY = (v - cfg.dcOffsetV) / ampSpan;
      const x = (i / steps) * w;
      const y = h / 2 - normY * (h - padY * 2);
      points.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${Math.min(h - 3, Math.max(3, y)).toFixed(1)}`);
    }
    return points.join(' ');
  }, [cfg]);

  const showDutyHighlighted = cfg.waveform === 'square' || cfg.waveform === 'pulse';

  return (
    <div
      data-testid="function-generator-card"
      className="rounded-lg border border-[#22304a] bg-[#0B1120] p-2.5 flex flex-col gap-2.5"
    >
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#38BDF8]">
          Function Generator
        </span>
        <span className="font-mono text-[10px] text-amber-300 tabular-nums">
          {cfg.frequency} {cfg.frequencyUnit} · {cfg.amplitudeVpp.toFixed(1)} Vpp
        </span>
      </div>

      {/* Live Miniature Waveform Preview */}
      <div className="rounded-md bg-[#060a13] border border-[#1d2840] p-1.5 overflow-hidden">
        <svg viewBox="0 0 224 64" className="w-full h-[64px] block">
          {/* Subtle graticule */}
          <line x1="0" y1="32" x2="224" y2="32" stroke="#1e293b" strokeWidth="1" strokeDasharray="3 3" />
          <line x1="56" y1="0" x2="56" y2="64" stroke="#162033" strokeWidth="1" />
          <line x1="112" y1="0" x2="112" y2="64" stroke="#1e293b" strokeWidth="1" />
          <line x1="168" y1="0" x2="168" y2="64" stroke="#162033" strokeWidth="1" />
          <path d={previewPath} fill="none" stroke="#FBBF24" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
      </div>

      {/* Waveform Selector Pills */}
      <div className="grid grid-cols-5 gap-1">
        {WAVEFORMS.map((wf) => {
          const active = cfg.waveform === wf.id;
          return (
            <button
              key={wf.id}
              type="button"
              onClick={() => onChangeProp('waveform', wf.id)}
              title={wf.label}
              className={`py-1.5 px-0.5 rounded border text-[9px] font-semibold flex flex-col items-center gap-0.5 cursor-pointer transition-colors ${
                active
                  ? 'bg-[#162640] border-[#38BDF8] text-[#38BDF8]'
                  : 'bg-[#080d18] border-[#1d2840] text-slate-400 hover:text-slate-200 hover:border-[#334155]'
              }`}
            >
              <svg viewBox="0 0 22 18" className="w-5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d={wf.iconPath} />
              </svg>
              <span>{wf.label}</span>
            </button>
          );
        })}
      </div>

      {/* Frequency + Unit */}
      <div className="flex flex-col gap-1">
        <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Frequency
        </label>
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            min={0.01}
            step="any"
            value={cfg.frequency}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              if (Number.isFinite(v) && v > 0) onChangeProp('frequency', v);
            }}
            className="flex-1 min-w-0 h-7 px-2 rounded bg-[#060a13] border border-[#1d2840] text-slate-100 font-mono text-[11px] tabular-nums focus:outline-none focus:border-[#38BDF8]"
          />
          <div className="inline-flex rounded bg-[#060a13] border border-[#1d2840] p-0.5 shrink-0">
            {FREQ_UNITS.map((unit) => (
              <button
                key={unit}
                type="button"
                onClick={() => onChangeProp('frequencyUnit', unit)}
                className={`px-1.5 h-6 rounded text-[9.5px] font-mono font-bold border-none cursor-pointer ${
                  cfg.frequencyUnit === unit
                    ? 'bg-[#162640] text-[#38BDF8]'
                    : 'bg-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {unit}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Amplitude (Vpp) + DC Offset (V) */}
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Amplitude (Vpp)
          </span>
          <input
            type="number"
            min={0}
            max={50}
            step={0.1}
            value={cfg.amplitudeVpp}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              if (Number.isFinite(v) && v >= 0) onChangeProp('amplitudeVpp', v);
            }}
            className="h-7 px-2 rounded bg-[#060a13] border border-[#1d2840] text-slate-100 font-mono text-[11px] tabular-nums focus:outline-none focus:border-[#38BDF8]"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            DC Offset (V)
          </span>
          <input
            type="number"
            min={-25}
            max={25}
            step={0.1}
            value={cfg.dcOffsetV}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              if (Number.isFinite(v)) onChangeProp('dcOffsetV', v);
            }}
            className="h-7 px-2 rounded bg-[#060a13] border border-[#1d2840] text-slate-100 font-mono text-[11px] tabular-nums focus:outline-none focus:border-[#38BDF8]"
          />
        </label>
      </div>

      {/* Phase (°) */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between text-[10px]">
          <span className="font-semibold uppercase tracking-wider text-slate-400">Phase (°)</span>
          <span className="font-mono text-slate-200 tabular-nums">{cfg.phaseDeg}°</span>
        </div>
        <input
          type="range"
          min={-180}
          max={180}
          step={1}
          value={cfg.phaseDeg}
          onChange={(e) => onChangeProp('phaseDeg', Number(e.target.value))}
          className="w-full h-1.5 bg-[#1a243b] rounded appearance-none cursor-pointer accent-[#38BDF8]"
        />
      </div>

      {/* Duty Cycle (%) */}
      <div className={`flex flex-col gap-1 ${showDutyHighlighted ? 'opacity-100' : 'opacity-65'}`}>
        <div className="flex items-center justify-between text-[10px]">
          <span className="font-semibold uppercase tracking-wider text-slate-400">Duty Cycle (%)</span>
          <span className="font-mono text-slate-200 tabular-nums">{cfg.dutyCyclePct}%</span>
        </div>
        <input
          type="range"
          min={1}
          max={99}
          step={1}
          value={cfg.dutyCyclePct}
          onChange={(e) => onChangeProp('dutyCyclePct', Number(e.target.value))}
          className="w-full h-1.5 bg-[#1a243b] rounded appearance-none cursor-pointer accent-[#FBBF24]"
        />
      </div>
    </div>
  );
};
