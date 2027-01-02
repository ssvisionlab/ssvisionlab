import { useEffect, useMemo, useState } from 'react';
import { Power } from 'lucide-react';
import type { DmmMode, SimulateResponsePayload } from '../core/api/simulateClient';
import {
  DEFAULT_STOP_FOR_MODE,
  MAS830L_STOPS,
  Mas830lFaceplate,
  formatMas830lDisplay,
  type Mas830lDialStop,
  type Mas830lDisplayValue,
} from '../ui/panels/Mas830lFaceplate';
import type { ActiveProbeTarget } from './LabEsdStage';

interface BenchMultimeterProps {
  dmmMode: DmmMode;
  onSelectDmmMode: (mode: DmmMode) => void;
  result: SimulateResponsePayload | null;
  redPin: string;
  blackPin: string;
  ch1Pin: string;
  activeProbe: ActiveProbeTarget;
  onArmProbe: (target: ActiveProbeTarget) => void;
  beepMuted: boolean;
  onToggleBeepMuted: () => void;
  continuityBeep: boolean;
  showCroPick: boolean;
  probedHfe?: number | null;
  isSolving?: boolean;
}

/**
 * Reuses the exact MASTECH MAS830L green-holster multimeter from the circuit workspace.
 */
export function BenchMultimeterFaceplate({
  dmmMode,
  onSelectDmmMode,
  result,
  redPin,
  blackPin,
  ch1Pin,
  activeProbe,
  onArmProbe,
  beepMuted,
  onToggleBeepMuted,
  continuityBeep,
  showCroPick,
  probedHfe = null,
  isSolving = false,
}: BenchMultimeterProps) {
  const [dialStopId, setDialStopId] = useState<string>(() => DEFAULT_STOP_FOR_MODE[dmmMode] || 'dcv_20');
  const [hold, setHold] = useState(false);
  const [backlight, setBacklight] = useState(true);
  const [heldSnapshot, setHeldSnapshot] = useState<Mas830lDisplayValue | null>(null);

  useEffect(() => {
    setHeldSnapshot(null);
  }, [dmmMode, redPin, blackPin]);

  const activeStop: Mas830lDialStop = useMemo(() => {
    const byId = MAS830L_STOPS.find((s) => s.id === dialStopId && s.mode === dmmMode);
    if (byId) return byId;
    const byOff = dialStopId === 'off' ? MAS830L_STOPS[0] : null;
    if (byOff) return byOff;
    const fallbackId = DEFAULT_STOP_FOR_MODE[dmmMode] || 'dcv_20';
    return MAS830L_STOPS.find((s) => s.id === fallbackId) || MAS830L_STOPS[17];
  }, [dialStopId, dmmMode]);

  const isOff = activeStop.group === 'off';
  const rawValue = (() => {
    if (!redPin || !blackPin || result?.dmm.mode !== dmmMode || result.dmm.value === null) return null;
    const val = result.dmm.value;
    const unit = result.dmm.unit.trim().toLowerCase();
    if (activeStop.group === 'dca') {
      if (unit === 'ma') return val / 1000;
      if (unit === 'µa' || unit === 'ua') return val / 1e6;
      return val;
    }
    if (activeStop.group === 'ohm' || activeStop.group === 'cont') {
      if (unit === 'kω' || unit === 'kohm') return val * 1000;
      if (unit === 'mω' || unit === 'mohm') return val * 1e6;
      return val;
    }
    if (activeStop.group === 'dcv' || activeStop.group === 'acv') {
      if (unit === 'mv') return val / 1000;
      return val;
    }
    return val;
  })();

  const liveDisplay = isSolving || Boolean(result && result.dmm.mode !== dmmMode)
    ? { text: '---', negative: false, unit: '', hv: false, overRange: false }
    : formatMas830lDisplay(
        activeStop,
        rawValue,
        Boolean(redPin && blackPin),
        probedHfe,
        true,
      );
  const shown = hold && !isOff && heldSnapshot ? heldSnapshot : liveDisplay;
  const sourceTag =
    result?.source === 'backend'
      ? 'LIVE'
      : result?.source === 'local_preview'
        ? 'LOCAL'
        : null;

  return (
    <div className="flex flex-col items-center gap-2">
      <Mas830lFaceplate
        className="w-full max-w-[268px]"
        activeStop={activeStop}
        onSelectStop={(stop) => {
          setDialStopId(stop.id);
          setHeldSnapshot(null);
          if (stop.group !== 'off') onSelectDmmMode(stop.mode);
        }}
        shown={shown}
        isHoldOn={hold && !isOff}
        onToggleHold={() => {
          if (isOff) return;
          if (!hold) {
            setHeldSnapshot(liveDisplay);
            setHold(true);
          } else {
            setHeldSnapshot(null);
            setHold(false);
          }
        }}
        isBacklightOn={backlight && !isOff}
        onToggleBacklight={() => {
          if (!isOff) setBacklight((b) => !b);
        }}
        isBeeping={!isOff && activeStop.group === 'cont' && continuityBeep}
        beepEnabled={!beepMuted}
        onToggleBeep={onToggleBeepMuted}
        pickTarget={activeProbe === 'red' || activeProbe === 'black' ? activeProbe : null}
        onPickTargetChange={(target) => {
          onArmProbe(target === 'red' || target === 'black' ? target : null);
        }}
        redLabel={redPin || 'Not set'}
        blackLabel={blackPin || 'Not set'}
        hasRedNode={Boolean(redPin)}
        hasBlackNode={Boolean(blackPin)}
        sourceTag={sourceTag}
      />

      {showCroPick && ch1Pin && (
        <span className="sr-only">CRO CH1 on {ch1Pin}</span>
      )}
    </div>
  );
}

interface BenchPsuStripProps {
  supplyVoltage: number;
  onChangeSupplyVoltage: (v: number) => void;
  currentLimitMa: number;
  measuredCurrentMa: number | null;
  outputEnabled: boolean;
  onToggleOutput: () => void;
}

/**
 * Compact pinned Bench PSU readout strip for the top of the /lab right rail.
 */
export function BenchPsuStrip({
  supplyVoltage,
  onChangeSupplyVoltage,
  currentLimitMa,
  measuredCurrentMa,
  outputEnabled,
  onToggleOutput,
}: BenchPsuStripProps) {
  const actualMa = outputEnabled && measuredCurrentMa !== null ? Math.abs(measuredCurrentMa) : 0;
  const isCcMode = outputEnabled && actualMa >= currentLimitMa * 0.96;
  const displayV = outputEnabled ? supplyVoltage.toFixed(2) : '0.00';
  const displayMa = outputEnabled ? actualMa.toFixed(1) : '0.0';

  const stepVoltage = (delta: number) => {
    const next = Math.min(24, Math.max(0, Math.round((supplyVoltage + delta) * 10) / 10));
    onChangeSupplyVoltage(next);
  };

  return (
    <div
      data-testid="bench-psu-strip"
      className="shrink-0 rounded-lg border border-[#1d2942] bg-[#0b111e] px-2 py-1.5 flex items-center justify-between gap-1.5 font-mono"
    >
      <div className="flex items-center gap-1.5 min-w-0">
        <div className="flex items-center gap-0.5 bg-[#060a13] border border-[#182235] rounded px-1 py-0.5">
          <button
            type="button"
            aria-label="Decrease supply voltage"
            onClick={() => stepVoltage(-0.5)}
            className="w-4 h-4 rounded text-[11px] font-bold text-slate-400 hover:text-amber-200 hover:bg-slate-800 flex items-center justify-center cursor-pointer border-none bg-transparent leading-none"
          >
            −
          </button>
          <span
            className={`text-[11px] font-black tabular-nums px-0.5 ${
              outputEnabled ? 'text-amber-300' : 'text-amber-950'
            }`}
          >
            {displayV}V
          </span>
          <button
            type="button"
            aria-label="Increase supply voltage"
            onClick={() => stepVoltage(0.5)}
            className="w-4 h-4 rounded text-[11px] font-bold text-slate-400 hover:text-amber-200 hover:bg-slate-800 flex items-center justify-center cursor-pointer border-none bg-transparent leading-none"
          >
            +
          </button>
        </div>

        <span
          className={`text-[10.5px] font-bold tabular-nums shrink-0 ${
            outputEnabled ? 'text-cyan-300' : 'text-cyan-950'
          }`}
        >
          {displayMa}mA
        </span>

        <span
          className={`px-1 py-[1px] rounded text-[8.5px] font-black border shrink-0 ${
            !outputEnabled
              ? 'border-slate-800 text-slate-600'
              : isCcMode
                ? 'border-rose-500/50 bg-rose-950/60 text-rose-300'
                : 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300'
          }`}
        >
          {isCcMode ? 'CC' : 'CV'}
        </span>
      </div>

      <button
        type="button"
        aria-pressed={outputEnabled}
        onClick={onToggleOutput}
        className={`h-6 px-1.5 rounded border text-[8.5px] font-black inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors ${
          outputEnabled
            ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
            : 'border-[#1e293b] bg-[#060a13] text-slate-500 hover:text-slate-300'
        }`}
      >
        <Power size={9} />
        <span>{outputEnabled ? 'ON' : 'OFF'}</span>
      </button>
    </div>
  );
}

interface BenchPsuProps {
  supplyVoltage: number;
  onChangeSupplyVoltage: (v: number) => void;
  currentLimitMa: number;
  onChangeCurrentLimitMa: (ma: number) => void;
  seriesResistance: number;
  onChangeSeriesResistance: (r: number) => void;
  measuredCurrentMa: number | null;
  outputEnabled: boolean;
  onToggleOutput: () => void;
}

export function BenchPsuFaceplate({
  supplyVoltage,
  onChangeSupplyVoltage,
  currentLimitMa,
  onChangeCurrentLimitMa,
  seriesResistance,
  onChangeSeriesResistance,
  measuredCurrentMa,
  outputEnabled,
  onToggleOutput,
}: BenchPsuProps) {
  const actualMa = outputEnabled && measuredCurrentMa !== null ? Math.abs(measuredCurrentMa) : 0;
  const isCcMode = outputEnabled && actualMa >= currentLimitMa * 0.96;
  const displayV = outputEnabled ? supplyVoltage.toFixed(2) : '0.00';
  const displayMa = outputEnabled ? actualMa.toFixed(1) : '0.0';

  return (
    <section
      aria-label="DC Bench Power Supply"
      className="rounded-lg border border-[#1d2942] bg-[#0d1424] p-2.5 flex flex-col gap-2"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-mono font-bold uppercase tracking-[0.12em] text-slate-300">
          DC Bench PSU
        </span>
        <div className="flex items-center gap-2 text-[9px] font-mono font-bold">
          <span className={`inline-flex items-center gap-1 ${outputEnabled && !isCcMode ? 'text-emerald-300' : 'text-slate-600'}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${outputEnabled && !isCcMode ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' : 'bg-slate-700'}`} />
            CV
          </span>
          <span className={`inline-flex items-center gap-1 ${isCcMode ? 'text-rose-300' : 'text-slate-600'}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${isCcMode ? 'bg-rose-500 shadow-[0_0_6px_#f43f5e]' : 'bg-slate-700'}`} />
            CC
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <div className="rounded-md border border-[#182235] bg-[#060a13] px-2.5 py-1.5">
          <div className="text-[8px] font-mono uppercase tracking-widest text-amber-500/75">Voltage</div>
          <div className="flex items-baseline justify-end gap-1 font-mono tabular-nums">
            <span className={`text-[20px] font-black leading-none ${outputEnabled ? 'text-amber-300' : 'text-amber-950'}`}>
              {displayV}
            </span>
            <span className="text-[10px] font-bold text-amber-500/80">V</span>
          </div>
        </div>
        <div className="rounded-md border border-[#182235] bg-[#060a13] px-2.5 py-1.5">
          <div className="text-[8px] font-mono uppercase tracking-widest text-cyan-500/75">Current</div>
          <div className="flex items-baseline justify-end gap-1 font-mono tabular-nums">
            <span className={`text-[20px] font-black leading-none ${outputEnabled ? 'text-cyan-300' : 'text-cyan-950'}`}>
              {displayMa}
            </span>
            <span className="text-[10px] font-bold text-cyan-500/80">mA</span>
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="block">
          <div className="flex justify-between text-[9.5px] font-mono text-slate-400 mb-0.5">
            <span>SET V</span>
            <span className="tabular-nums text-amber-200">{supplyVoltage.toFixed(1)} V</span>
          </div>
          <input
            type="range"
            min={0}
            max={24}
            step={0.1}
            value={supplyVoltage}
            onChange={(e) => onChangeSupplyVoltage(Number(e.target.value))}
            className="w-full h-1.5 accent-amber-400 cursor-pointer"
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <div className="flex justify-between text-[9px] font-mono text-slate-400 mb-0.5">
              <span>I-LIM</span>
              <span className="tabular-nums text-cyan-200">{currentLimitMa} mA</span>
            </div>
            <input
              type="range"
              min={10}
              max={1000}
              step={10}
              value={currentLimitMa}
              onChange={(e) => onChangeCurrentLimitMa(Number(e.target.value))}
              className="w-full h-1.5 accent-cyan-400 cursor-pointer"
            />
          </label>
          <label className="block">
            <div className="flex justify-between text-[9px] font-mono text-slate-400 mb-0.5">
              <span>R-SER</span>
              <span className="tabular-nums text-slate-200">{seriesResistance} Ω</span>
            </div>
            <input
              type="range"
              min={0}
              max={1000}
              step={10}
              value={seriesResistance}
              onChange={(e) => onChangeSeriesResistance(Number(e.target.value))}
              className="w-full h-1.5 accent-slate-300 cursor-pointer"
            />
          </label>
        </div>
      </div>

      <button
        type="button"
        aria-pressed={outputEnabled}
        onClick={onToggleOutput}
        className={`w-full h-8 rounded-md border flex items-center justify-center gap-2 text-[10.5px] font-mono font-bold tracking-[0.12em] uppercase cursor-pointer transition-all ${
          outputEnabled
            ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
            : 'border-[#1e293b] bg-[#060a13] text-slate-400 hover:text-slate-200'
        }`}
      >
        <Power size={12} />
        <span>OUTPUT {outputEnabled ? 'ON' : 'OFF'}</span>
      </button>
    </section>
  );
}
