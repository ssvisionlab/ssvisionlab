import React, { useEffect, useRef } from 'react';
import { GripHorizontal, Volume2, VolumeX, X } from 'lucide-react';
import type { DmmMode } from '../../core/api/simulateClient';

export type DialGroup = 'off' | 'dcv' | 'acv' | 'dca' | 'hfe' | 'cont' | 'ohm' | 'diode';

export interface Mas830lDialStop {
  id: string;
  label: string;
  subLabel?: string;
  angleDeg: number; // 0 = 12 o'clock (OFF), clockwise positive
  group: DialGroup;
  mode: DmmMode;
  maxRange?: number;
  unitLabel: string;
  use10AJack?: boolean;
  labelColor?: string;
}

// 20-position rotary dial matching the MASTECH MAS830L faceplate clockwise from OFF (12 o'clock)
export const MAS830L_STOPS: ReadonlyArray<Mas830lDialStop> = [
  { id: 'off', label: 'OFF', angleDeg: 0, group: 'off', mode: 'vdc', unitLabel: '', labelColor: '#f87171' },
  { id: 'acv_600', label: '600', angleDeg: 18, group: 'acv', mode: 'vac', maxRange: 600, unitLabel: 'V' },
  { id: 'acv_200', label: '200', angleDeg: 36, group: 'acv', mode: 'vac', maxRange: 200, unitLabel: 'V' },
  { id: 'dca_200u', label: '200µ', angleDeg: 54, group: 'dca', mode: 'a', maxRange: 2e-4, unitLabel: 'µA', labelColor: '#86efac' },
  { id: 'dca_2m', label: '2m', angleDeg: 72, group: 'dca', mode: 'a', maxRange: 2e-3, unitLabel: 'mA', labelColor: '#86efac' },
  { id: 'dca_20m', label: '20m', angleDeg: 90, group: 'dca', mode: 'a', maxRange: 2e-2, unitLabel: 'mA', labelColor: '#86efac' },
  { id: 'dca_200m', label: '200m', angleDeg: 108, group: 'dca', mode: 'a', maxRange: 0.2, unitLabel: 'mA', labelColor: '#86efac' },
  { id: 'dca_10a', label: '10A', angleDeg: 126, group: 'dca', mode: 'a', maxRange: 10, unitLabel: 'A', use10AJack: true, labelColor: '#e2e8f0' },
  { id: 'hfe', label: 'hFE', angleDeg: 144, group: 'hfe', mode: 'ohm', unitLabel: 'hFE', labelColor: '#7dd3fc' },
  { id: 'cont', label: '•)))', angleDeg: 162, group: 'cont', mode: 'continuity', maxRange: 200, unitLabel: 'Ω', labelColor: '#fde68a' },
  { id: 'ohm_200', label: '200', angleDeg: 180, group: 'ohm', mode: 'ohm', maxRange: 200, unitLabel: 'Ω' },
  { id: 'ohm_2k', label: '2k', subLabel: '→|', angleDeg: 198, group: 'diode', mode: 'diode', maxRange: 2000, unitLabel: 'Ω' },
  { id: 'ohm_20k', label: '20k', angleDeg: 216, group: 'ohm', mode: 'ohm', maxRange: 20_000, unitLabel: 'kΩ' },
  { id: 'ohm_200k', label: '200k', angleDeg: 234, group: 'ohm', mode: 'ohm', maxRange: 200_000, unitLabel: 'kΩ' },
  { id: 'ohm_2m', label: '2M', angleDeg: 252, group: 'ohm', mode: 'ohm', maxRange: 2_000_000, unitLabel: 'MΩ' },
  { id: 'dcv_200m', label: '200m', angleDeg: 270, group: 'dcv', mode: 'vdc', maxRange: 0.2, unitLabel: 'mV' },
  { id: 'dcv_2', label: '2', angleDeg: 288, group: 'dcv', mode: 'vdc', maxRange: 2, unitLabel: 'V' },
  { id: 'dcv_20', label: '20', angleDeg: 306, group: 'dcv', mode: 'vdc', maxRange: 20, unitLabel: 'V' },
  { id: 'dcv_200', label: '200', angleDeg: 324, group: 'dcv', mode: 'vdc', maxRange: 200, unitLabel: 'V' },
  { id: 'dcv_600', label: '600', angleDeg: 342, group: 'dcv', mode: 'vdc', maxRange: 600, unitLabel: 'V' },
];

export const DEFAULT_STOP_FOR_MODE: Record<DmmMode, string> = {
  vdc: 'dcv_20',
  vac: 'acv_200',
  a: 'dca_200m',
  ohm: 'ohm_20k',
  diode: 'ohm_2k',
  continuity: 'cont',
};

export interface Mas830lDisplayValue {
  text: string;
  negative: boolean;
  unit: string;
  hv: boolean;
  overRange: boolean;
}

export function formatMas830lDisplay(
  stop: Mas830lDialStop,
  rawValue: number | null,
  hasBothProbes: boolean,
  probedHfe: number | null,
  hasCurrentWire: boolean,
): Mas830lDisplayValue {
  if (stop.group === 'off') {
    return { text: '', negative: false, unit: '', hv: false, overRange: false };
  }
  if (stop.group === 'hfe') {
    const beta = probedHfe !== null && Number.isFinite(probedHfe) ? Math.round(probedHfe) : 0;
    return {
      text: String(Math.max(0, Math.min(1000, beta))).padStart(3, '0'),
      negative: false,
      unit: 'hFE',
      hv: false,
      overRange: false,
    };
  }
  if (stop.group === 'ohm' || stop.group === 'cont' || stop.group === 'diode') {
    if (!hasBothProbes || rawValue === null || !Number.isFinite(rawValue)) {
      return { text: '1', negative: false, unit: stop.unitLabel, hv: false, overRange: true };
    }
    if (stop.group === 'diode') {
      if (rawValue < 0 || rawValue > 2.0) {
        return { text: '1', negative: false, unit: 'V', hv: false, overRange: true };
      }
      return { text: rawValue.toFixed(3), negative: false, unit: 'V', hv: false, overRange: false };
    }
    if (stop.group === 'cont') {
      if (rawValue >= 1e5) {
        return { text: '1', negative: false, unit: 'Ω', hv: false, overRange: true };
      }
      return { text: Math.max(0, rawValue).toFixed(1), negative: false, unit: 'Ω', hv: false, overRange: false };
    }
    const maxR = stop.maxRange ?? 20_000;
    if (rawValue >= maxR || rawValue >= 1e7) {
      return { text: '1', negative: false, unit: stop.unitLabel, hv: false, overRange: true };
    }
    if (stop.id === 'ohm_200') return { text: Math.max(0, rawValue).toFixed(1), negative: false, unit: 'Ω', hv: false, overRange: false };
    if (stop.id === 'ohm_2k') return { text: (Math.max(0, rawValue) / 1000).toFixed(3), negative: false, unit: 'kΩ', hv: false, overRange: false };
    if (stop.id === 'ohm_20k') return { text: (Math.max(0, rawValue) / 1000).toFixed(2), negative: false, unit: 'kΩ', hv: false, overRange: false };
    if (stop.id === 'ohm_200k') return { text: (Math.max(0, rawValue) / 1000).toFixed(1), negative: false, unit: 'kΩ', hv: false, overRange: false };
    return { text: (Math.max(0, rawValue) / 1e6).toFixed(3), negative: false, unit: 'MΩ', hv: false, overRange: false };
  }

  if (stop.group === 'dca' && (!hasCurrentWire || rawValue === null)) {
    return { text: '----', negative: false, unit: stop.unitLabel, hv: false, overRange: false };
  }

  const val = rawValue !== null && Number.isFinite(rawValue) ? rawValue : 0;
  const isNeg = stop.group !== 'acv' && val < -1e-6;
  const abs = Math.abs(val);
  const hv = (stop.group === 'dcv' || stop.group === 'acv') && abs >= 30;
  const max = stop.maxRange ?? 20;

  if (abs >= max) {
    return { text: '1', negative: isNeg, unit: stop.unitLabel, hv, overRange: true };
  }

  switch (stop.id) {
    case 'dcv_200m':
      return { text: (abs * 1000).toFixed(1), negative: isNeg, unit: 'mV', hv, overRange: false };
    case 'dcv_2':
      return { text: abs.toFixed(3), negative: isNeg, unit: 'V', hv, overRange: false };
    case 'dcv_20':
      return { text: abs.toFixed(2), negative: isNeg, unit: 'V', hv, overRange: false };
    case 'dcv_200':
    case 'acv_200':
      return { text: abs.toFixed(1), negative: isNeg, unit: 'V', hv, overRange: false };
    case 'dcv_600':
    case 'acv_600':
      return { text: abs.toFixed(0), negative: isNeg, unit: 'V', hv, overRange: false };
    case 'dca_200u':
      return { text: (abs * 1e6).toFixed(1), negative: isNeg, unit: 'µA', hv: false, overRange: false };
    case 'dca_2m':
      return { text: (abs * 1e3).toFixed(3), negative: isNeg, unit: 'mA', hv: false, overRange: false };
    case 'dca_20m':
      return { text: (abs * 1e3).toFixed(2), negative: isNeg, unit: 'mA', hv: false, overRange: false };
    case 'dca_200m':
      return { text: (abs * 1e3).toFixed(1), negative: isNeg, unit: 'mA', hv: false, overRange: false };
    case 'dca_10a':
      return { text: abs.toFixed(2), negative: isNeg, unit: 'A', hv: false, overRange: false };
    default:
      return { text: abs.toFixed(2), negative: isNeg, unit: stop.unitLabel, hv, overRange: false };
  }
}

export interface Mas830lFaceplateProps {
  activeStop: Mas830lDialStop;
  onSelectStop: (stop: Mas830lDialStop) => void;
  shown: Mas830lDisplayValue;
  isHoldOn: boolean;
  onToggleHold: () => void;
  isBacklightOn: boolean;
  onToggleBacklight: () => void;
  isBeeping: boolean;
  beepEnabled: boolean;
  onToggleBeep: () => void;
  pickTarget: 'red' | 'black' | 'current' | null;
  onPickTargetChange: (target: 'red' | 'black' | 'current' | null) => void;
  redLabel: string;
  blackLabel: string;
  hasRedNode: boolean;
  hasBlackNode: boolean;
  onClearRed?: () => void;
  onClearBlack?: () => void;
  hasCurrentWire?: boolean;
  currentWireLabel?: string | null;
  onClearCurrentWire?: () => void;
  showSeriesWirePicker?: boolean;
  sourceTag?: 'LOCAL' | 'LIVE' | null;
  onClose?: () => void;
  onHeaderPointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
  className?: string;
}

export const Mas830lFaceplate: React.FC<Mas830lFaceplateProps> = ({
  activeStop,
  onSelectStop,
  shown,
  isHoldOn,
  onToggleHold,
  isBacklightOn,
  onToggleBacklight,
  isBeeping,
  beepEnabled,
  onToggleBeep,
  pickTarget,
  onPickTargetChange,
  redLabel,
  blackLabel,
  hasRedNode,
  hasBlackNode,
  onClearRed,
  onClearBlack,
  hasCurrentWire = false,
  currentWireLabel = null,
  onClearCurrentWire,
  showSeriesWirePicker = false,
  sourceTag = null,
  onClose,
  onHeaderPointerDown,
  className = '',
}) => {
  const dialSvgRef = useRef<SVGSVGElement | null>(null);
  const dialDraggingRef = useRef<boolean>(false);

  const isOff = activeStop.group === 'off';
  const redIn10A = Boolean(activeStop.use10AJack);

  const stepDial = (delta: number) => {
    const idx = MAS830L_STOPS.findIndex((s) => s.id === activeStop.id);
    const nextIdx = (idx + delta + MAS830L_STOPS.length) % MAS830L_STOPS.length;
    onSelectStop(MAS830L_STOPS[nextIdx]);
  };

  const snapDialFromPointer = (clientX: number, clientY: number) => {
    const svg = dialSvgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    let deg = (Math.atan2(dx, -dy) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    const snappedIdx = Math.round(deg / 18) % MAS830L_STOPS.length;
    onSelectStop(MAS830L_STOPS[snappedIdx]);
  };

  const snapDialRef = useRef(snapDialFromPointer);
  snapDialRef.current = snapDialFromPointer;

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!dialDraggingRef.current) return;
      snapDialRef.current(e.clientX, e.clientY);
    };
    const onUp = () => {
      dialDraggingRef.current = false;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  return (
    <div
      className={`rounded-[26px] p-[9px] shadow-[0_22px_50px_rgba(0,0,0,0.72),inset_0_2px_3px_rgba(134,239,172,0.35),inset_0_-4px_8px_rgba(6,44,32,0.85)] border border-[#0b5c45] select-none font-sans ${className}`}
      style={{
        background:
          'linear-gradient(155deg, #169470 0%, #0d7758 38%, #0a6349 75%, #074f3b 100%)',
      }}
    >
      {/* Inner dark charcoal molded body */}
      <div
        className="rounded-[18px] overflow-hidden border border-[#0b0e12] shadow-[inset_0_1px_1px_rgba(255,255,255,0.08)]"
        style={{
          background:
            'linear-gradient(180deg, #1e2329 0%, #15191f 55%, #12151a 100%)',
        }}
      >
        {/* Top Rim (optional drag grip + audio mute + optional close) */}
        <div
          onPointerDown={onHeaderPointerDown}
          className={`px-3 pt-1.5 pb-1 flex items-center justify-between ${
            onHeaderPointerDown ? 'cursor-grab active:cursor-grabbing' : ''
          }`}
        >
          <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.12em] text-slate-400">
            {onHeaderPointerDown && <GripHorizontal className="w-3 h-3 text-slate-500" />}
            <span>MAS830L</span>
            {sourceTag && (
              <span
                className={`text-[8px] font-mono px-1 rounded ${
                  sourceTag === 'LIVE'
                    ? 'text-emerald-300 bg-emerald-950/70'
                    : 'text-amber-300 bg-amber-950/70'
                }`}
              >
                {sourceTag}
              </span>
            )}
          </div>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onToggleBeep}
              title={beepEnabled ? 'Mute continuity beep' : 'Enable continuity beep'}
              aria-label={beepEnabled ? 'Mute continuity beep' : 'Enable continuity beep'}
              className="w-5 h-5 rounded bg-transparent hover:bg-white/10 text-slate-400 hover:text-slate-100 flex items-center justify-center border-none cursor-pointer"
            >
              {beepEnabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
            </button>
            {onClose && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={onClose}
                aria-label="Close Digital Multimeter"
                className="w-5 h-5 rounded bg-transparent hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center border-none cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* Recessed Silver-Bezeled 3.5-Digit LCD */}
        <div className="px-3 pb-1.5">
          <div
            className="rounded-[12px] p-[4px] shadow-[inset_0_2px_4px_rgba(0,0,0,0.65),0_1px_0_rgba(255,255,255,0.12)]"
            style={{
              background:
                'linear-gradient(180deg, #cfd6dc 0%, #98a2ac 48%, #77818b 100%)',
            }}
          >
            <div
              data-testid="dmm-lcd-screen"
              className={`rounded-[8px] h-[54px] px-2.5 py-1.5 flex flex-col justify-between transition-all duration-150 border border-black/35 shadow-[inset_0_2px_6px_rgba(0,0,0,0.35)] ${
                isBacklightOn
                  ? 'bg-[#c5f3dd] shadow-[inset_0_0_16px_rgba(52,211,153,0.45),0_0_10px_rgba(52,211,153,0.35)]'
                  : 'bg-[#8f9f8e]'
              }`}
            >
              {/* Top LCD Annunciator Row */}
              <div className="flex items-center justify-between text-[8px] font-mono font-bold leading-none text-[#18241d]">
                <div className="flex items-center gap-1.5">
                  {!isOff && (
                    <>
                      <span className={activeStop.group === 'dcv' || activeStop.group === 'dca' ? 'opacity-100' : 'opacity-15'}>
                        DC
                      </span>
                      <span className={activeStop.group === 'acv' ? 'opacity-100' : 'opacity-15'}>
                        AC
                      </span>
                      {shown.hv && (
                        <span className="px-1 rounded-[2px] bg-[#18241d] text-[#c5f3dd]">
                          HV
                        </span>
                      )}
                    </>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  {isHoldOn && (
                    <span
                      data-testid="dmm-hold-indicator"
                      className="px-1 rounded-[2px] bg-[#18241d] text-[#c5f3dd]"
                    >
                      H
                    </span>
                  )}
                  {isBeeping && (
                    <span
                      data-testid="dmm-continuity-indicator"
                      className="font-bold text-[#0e1a13] animate-pulse"
                    >
                      •)))
                    </span>
                  )}
                </div>
              </div>

              {/* Main 3.5-Digit Value Row */}
              <div className="flex items-baseline justify-between leading-none">
                <span className="font-mono text-[18px] font-bold text-[#142019] w-3">
                  {!isOff && shown.negative ? '−' : ''}
                </span>
                <div className="flex items-baseline gap-1 min-w-0">
                  <span
                    data-testid="dmm-lcd-value"
                    className={`font-mono text-[28px] leading-none font-bold tracking-[0.04em] tabular-nums text-[#111c16] ${
                      shown.overRange && !isOff ? 'pr-4' : ''
                    }`}
                  >
                    {isOff ? '' : shown.text}
                  </span>
                  {!isOff && shown.unit && (
                    <span className="font-mono text-[10px] font-bold text-[#1a2920] shrink-0">
                      {shown.unit}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* HOLD (White, left) & BACK LIGHT (Yellow, right) Buttons */}
        <div className="px-3.5 pt-0.5 pb-0.5 flex items-center justify-between">
          <button
            type="button"
            data-testid="dmm-hold-btn"
            onClick={onToggleHold}
            disabled={isOff}
            title="Hold / freeze LCD reading"
            className={`h-[20px] px-2.5 rounded-[7px] text-[8.5px] font-bold tracking-wider uppercase border cursor-pointer transition-transform active:translate-y-[1px] disabled:opacity-50 ${
              isHoldOn
                ? 'bg-amber-200 border-amber-400 text-[#1e2329] shadow-[0_1px_0_#92400e]'
                : 'bg-[#d8dde2] hover:bg-white border-[#9aa3ad] text-[#27303a] shadow-[0_2px_0_#475569]'
            }`}
          >
            HOLD
          </button>

          <div className="flex items-center gap-1.5">
            <span className="text-[7px] font-bold tracking-[0.06em] uppercase text-slate-300">
              BACK LIGHT
            </span>
            <button
              type="button"
              data-testid="dmm-backlight-btn"
              onClick={onToggleBacklight}
              disabled={isOff}
              aria-label="Toggle LCD backlight"
              title="Toggle LCD backlight"
              className={`w-[20px] h-[20px] rounded-full border cursor-pointer transition-all active:translate-y-[1px] disabled:opacity-50 ${
                isBacklightOn
                  ? 'bg-[#fde047] border-[#fef08a] shadow-[0_0_8px_rgba(250,204,21,0.75)]'
                  : 'bg-[#eab308] hover:bg-[#facc15] border-[#a16207] shadow-[0_2px_0_#713f12]'
              }`}
            />
          </div>
        </div>

        {/* Central 20-Position MAS830L Rotary Selector Dial + hFE ECBE Socket */}
        <div className="relative px-1 flex items-center justify-center">
          <svg
            ref={dialSvgRef}
            viewBox="0 0 218 196"
            className="w-[218px] h-[196px] overflow-visible"
            onWheel={(e) => {
              e.preventDefault();
              stepDial(e.deltaY > 0 ? 1 : -1);
            }}
          >
            <defs>
              <radialGradient id="mas830lKnobBody" cx="35%" cy="30%" r="72%">
                <stop offset="0%" stopColor="#353b44" />
                <stop offset="65%" stopColor="#1b1f25" />
                <stop offset="100%" stopColor="#0f1216" />
              </radialGradient>
              <linearGradient id="mas830lRidge" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#14171c" />
                <stop offset="50%" stopColor="#3b424c" />
                <stop offset="100%" stopColor="#121519" />
              </linearGradient>
            </defs>

            <g transform="translate(106, 98)">
              <path d="M 11 -53 A 54 54 0 0 1 35 -41" fill="none" stroke="#e2e8f0" strokeWidth="2.5" strokeLinecap="round" />
              <path d="M 41 -35 A 54 54 0 0 1 53 11" fill="none" stroke="#22c55e" strokeWidth="2.5" strokeLinecap="round" />
              <path d="M 47 26 A 54 54 0 0 1 26 47" fill="none" stroke="#38bdf8" strokeWidth="1.6" strokeDasharray="3 2" />
              <path d="M 2 54 A 54 54 0 0 1 -52 14" fill="none" stroke="#e2e8f0" strokeWidth="2" strokeLinecap="round" />
              <path d="M -54 -2 A 54 54 0 0 1 -18 -51" fill="none" stroke="#f1f5f9" strokeWidth="2.5" strokeLinecap="round" />

              <circle r="48" fill="#101317" stroke="#2f3640" strokeWidth="1.5" />

              <text x="-76" y="-58" fill="#f1f5f9" fontSize="9.5" fontWeight="800" textAnchor="middle" fontFamily="ui-monospace, monospace">V⎓</text>
              <text x="69" y="-66" fill="#f1f5f9" fontSize="9.5" fontWeight="800" textAnchor="middle" fontFamily="ui-monospace, monospace">V~</text>
              <text x="84" y="-43" fill="#4ade80" fontSize="9" fontWeight="800" textAnchor="middle" fontFamily="ui-monospace, monospace">A⎓</text>
              <text x="-79" y="57" fill="#f1f5f9" fontSize="10" fontWeight="800" textAnchor="middle" fontFamily="ui-monospace, monospace">Ω</text>
              <text x="-82" y="81" fill="#e2e8f0" fontSize="12" fontWeight="800" textAnchor="middle" fontFamily="ui-sans-serif, sans-serif">CE</text>

              {MAS830L_STOPS.map((stop) => {
                const rad = ((stop.angleDeg - 90) * Math.PI) / 180;
                const x1 = Math.cos(rad) * 49;
                const y1 = Math.sin(rad) * 49;
                const x2 = Math.cos(rad) * 55;
                const y2 = Math.sin(rad) * 55;
                const lx = Math.cos(rad) * 70;
                const ly = Math.sin(rad) * 70;
                const isActive = stop.id === activeStop.id;

                return (
                  <g
                    key={stop.id}
                    className="cursor-pointer"
                    onClick={() => onSelectStop(stop)}
                  >
                    <title>{stop.id === 'off' ? 'OFF' : `${stop.group.toUpperCase()} ${stop.label}`}</title>
                    <circle cx={lx} cy={ly} r={11} fill="transparent" />
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={isActive ? '#38bdf8' : stop.labelColor || '#cbd5e1'}
                      strokeWidth={isActive ? 2.6 : 1.3}
                      strokeLinecap="round"
                    />
                    <text
                      x={lx}
                      y={ly + (stop.subLabel ? -1 : 3)}
                      textAnchor="middle"
                      fontSize={stop.label.length >= 4 ? '7.2' : '8.2'}
                      fontWeight={isActive ? '800' : '600'}
                      fontFamily="ui-monospace, monospace"
                      fill={isActive ? '#38bdf8' : stop.labelColor || '#e2e8f0'}
                    >
                      {stop.label}
                    </text>
                    {stop.subLabel && (
                      <text
                        x={lx}
                        y={ly + 7.5}
                        textAnchor="middle"
                        fontSize="6.5"
                        fontWeight="700"
                        fontFamily="ui-monospace, monospace"
                        fill={isActive ? '#38bdf8' : '#cbd5e1'}
                      >
                        {stop.subLabel}
                      </text>
                    )}
                  </g>
                );
              })}

              <g
                data-testid="dmm-rotary-knob"
                className="cursor-grab active:cursor-grabbing"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  dialDraggingRef.current = true;
                  snapDialFromPointer(e.clientX, e.clientY);
                }}
              >
                <circle r="44" fill="url(#mas830lKnobBody)" stroke="#090b0e" strokeWidth="1.5" />
                <circle r="40" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
                <g
                  transform={`rotate(${activeStop.angleDeg})`}
                  style={{ transition: dialDraggingRef.current ? 'none' : 'transform 140ms cubic-bezier(0.22, 1, 0.36, 1)' }}
                >
                  <rect x="-8" y="-39" width="16" height="78" rx="7" fill="url(#mas830lRidge)" stroke="#0d1014" strokeWidth="1" />
                  <rect x="-3.5" y="-33" width="7" height="66" rx="3.5" fill="#232830" opacity="0.65" />
                  <polygon points="0,-42 -4.5,-30 4.5,-30" fill="#e2e8f0" />
                  <line x1="0" y1="-41" x2="0" y2="-28" stroke={activeStop.id === 'off' ? '#ef4444' : '#38bdf8'} strokeWidth="2.2" strokeLinecap="round" />
                </g>
              </g>
            </g>

            {/* Compact hFE NPN/PNP ECBE 8-Hole Socket */}
            <g transform="translate(182, 160)">
              <text x="12" y="-12" fontSize="6.2" fontWeight="700" fill="#7dd3fc" fontFamily="ui-monospace, monospace" textAnchor="middle">
                ECBE
              </text>
              <text x="-8" y="-2" fontSize="5.4" fontWeight="700" fill="#cbd5e1" fontFamily="ui-monospace, monospace" textAnchor="end">
                NPN
              </text>
              <text x="-8" y="8" fontSize="5.4" fontWeight="700" fill="#cbd5e1" fontFamily="ui-monospace, monospace" textAnchor="end">
                PNP
              </text>
              <rect x="-2" y="-9" width="27" height="22" rx="4" fill="#0b0e12" stroke="#3f4752" strokeWidth="1" />
              {[0, 1, 2, 3].map((col) => (
                <g key={col}>
                  <rect x={1.5 + col * 5.8} y={-5} width="3.5" height="3.5" rx="0.8" fill="#1e293b" stroke="#64748b" strokeWidth="0.6" />
                  <rect x={1.5 + col * 5.8} y={3.5} width="3.5" height="3.5" rx="0.8" fill="#1e293b" stroke="#64748b" strokeWidth="0.6" />
                </g>
              ))}
            </g>
          </svg>
        </div>

        {/* Lower Banana Jack Panel (10ADC / COM / VΩmA) + Probe Pickers */}
        <div className="mx-2.5 mt-0.5 mb-2 rounded-[12px] border border-[#2f3640] bg-[#14181e] px-2 pt-1.5 pb-2 shadow-[inset_0_2px_6px_rgba(0,0,0,0.45)]">
          <div className="text-center text-[6px] font-bold tracking-[0.08em] text-slate-400 uppercase leading-none mb-1">
            CAT II 600V
          </div>

          <div className="grid grid-cols-3 gap-1 items-center justify-items-center">
            <button
              type="button"
              onClick={() => onSelectStop(MAS830L_STOPS[7])}
              title="10A DC unfused jack (selects 10A range)"
              className="flex flex-col items-center gap-0.5 bg-transparent border-none p-0 cursor-pointer group"
            >
              <span
                className={`w-[26px] h-[26px] rounded-full flex items-center justify-center border-2 transition-colors shadow-[inset_0_3px_6px_rgba(0,0,0,0.9)] ${
                  redIn10A
                    ? 'bg-[#2a0a0a] border-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.45),inset_0_3px_6px_rgba(0,0,0,0.9)]'
                    : 'bg-[#090b0f] border-[#434c59] group-hover:border-rose-400/60'
                }`}
              >
                <span
                  className={`w-[12px] h-[12px] rounded-full border ${
                    redIn10A ? 'bg-rose-500 border-rose-200' : 'bg-[#1a1f27] border-[#000]'
                  }`}
                />
              </span>
              <span className="text-[7px] font-bold tracking-wide text-slate-300 font-mono">
                10ADC
              </span>
            </button>

            <button
              type="button"
              data-testid="dmm-pick-black-btn"
              onClick={() => onPickTargetChange(pickTarget === 'black' ? null : 'black')}
              title={pickTarget === 'black' ? 'Click a pin to attach Black (COM)' : 'Attach Black (COM) probe'}
              className="flex flex-col items-center gap-0.5 bg-transparent border-none p-0 cursor-pointer group"
            >
              <span
                className={`w-[26px] h-[26px] rounded-full flex items-center justify-center border-2 transition-colors shadow-[inset_0_3px_6px_rgba(0,0,0,0.9)] ${
                  pickTarget === 'black'
                    ? 'bg-slate-800 border-sky-400 ring-2 ring-sky-400/40'
                    : 'bg-[#090b0f] border-[#64748b] group-hover:border-slate-300'
                }`}
              >
                <span className="w-[12px] h-[12px] rounded-full bg-[#27303c] border border-slate-500" />
              </span>
              <span className="text-[7px] font-bold tracking-wide text-slate-200 font-mono">
                {pickTarget === 'black' ? 'PICK...' : 'COM'}
              </span>
            </button>

            <button
              type="button"
              data-testid="dmm-pick-red-btn"
              onClick={() => onPickTargetChange(pickTarget === 'red' ? null : 'red')}
              title={pickTarget === 'red' ? 'Click a pin to attach Red (+)' : 'Attach Red (+) probe'}
              className="flex flex-col items-center gap-0.5 bg-transparent border-none p-0 cursor-pointer group"
            >
              <span
                className={`w-[26px] h-[26px] rounded-full flex items-center justify-center border-2 transition-colors shadow-[inset_0_3px_6px_rgba(0,0,0,0.9)] ${
                  pickTarget === 'red'
                    ? 'bg-[#3b0a0a] border-rose-400 ring-2 ring-rose-400/50'
                    : !redIn10A
                      ? 'bg-[#2a0a0a] border-rose-500/80 group-hover:border-rose-300'
                      : 'bg-[#090b0f] border-[#434c59] group-hover:border-rose-400/70'
                }`}
              >
                <span
                  className={`w-[12px] h-[12px] rounded-full border ${
                    !redIn10A ? 'bg-rose-500 border-rose-200' : 'bg-[#1a1f27] border-[#000]'
                  }`}
                />
              </span>
              <span className="text-[7px] font-bold tracking-wide text-slate-200 font-mono">
                {pickTarget === 'red' ? 'PICK...' : 'VΩmA'}
              </span>
            </button>
          </div>

          <div className="flex items-center justify-between px-1 mt-0.5 text-[5.4px] font-mono text-amber-300/85 leading-none">
            <span>▲ 10A MAX</span>
            <span className="text-slate-500">FUSED 200mA</span>
            <span>▲ 600V MAX</span>
          </div>

          {showSeriesWirePicker && activeStop.group === 'dca' && (
            <div className="mt-1.5 flex items-center gap-1">
              <button
                type="button"
                data-testid="dmm-pick-series-wire-btn"
                onClick={() => onPickTargetChange(pickTarget === 'current' ? null : 'current')}
                className={`flex-1 rounded border px-1.5 py-1 text-[8px] font-mono cursor-pointer ${
                  pickTarget === 'current'
                    ? 'border-amber-400/70 bg-amber-500/15 text-amber-200'
                    : 'border-slate-600 bg-slate-800/60 text-slate-200'
                }`}
              >
                {pickTarget === 'current'
                  ? 'Click a wire...'
                  : hasCurrentWire
                    ? `Series wire: ${currentWireLabel}`
                    : 'Select wire for current'}
              </button>
              {hasCurrentWire && onClearCurrentWire && (
                <button
                  type="button"
                  aria-label="Clear selected ammeter wire"
                  onClick={onClearCurrentWire}
                  className="w-5 h-5 rounded hover:bg-slate-600/40 text-slate-400 hover:text-white flex items-center justify-center border-none cursor-pointer shrink-0"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          {/* Attached Probe Pins Compact Readout */}
          <div className="grid grid-cols-2 gap-1 mt-1.5 pt-1.5 border-t border-white/5">
            <div className="relative rounded bg-[#0c1015] border border-slate-700/80 px-1.5 py-0.5 min-w-0 flex items-center justify-between gap-1">
              <button
                type="button"
                onClick={() => onPickTargetChange(pickTarget === 'black' ? null : 'black')}
                className="flex-1 text-left bg-transparent border-none p-0 cursor-pointer min-w-0"
              >
                <span className="block text-[7px] font-bold uppercase text-slate-400 leading-none">BLK · COM</span>
                <span className="block text-[9px] font-mono text-slate-200 truncate">{blackLabel}</span>
              </button>
              {hasBlackNode && onClearBlack && (
                <button
                  type="button"
                  aria-label="Clear Black probe"
                  onClick={onClearBlack}
                  className="w-3.5 h-3.5 rounded hover:bg-slate-600/40 text-slate-400 hover:text-white flex items-center justify-center border-none cursor-pointer shrink-0"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              )}
            </div>

            <div className="relative rounded bg-[#0c1015] border border-rose-500/40 px-1.5 py-0.5 min-w-0 flex items-center justify-between gap-1">
              <button
                type="button"
                onClick={() => onPickTargetChange(pickTarget === 'red' ? null : 'red')}
                className="flex-1 text-left bg-transparent border-none p-0 cursor-pointer min-w-0"
              >
                <span className="block text-[7px] font-bold uppercase text-rose-400 leading-none">
                  RED · {redIn10A ? '10A' : 'VΩmA'}
                </span>
                <span className="block text-[9px] font-mono text-rose-100 truncate">{redLabel}</span>
              </button>
              {hasRedNode && onClearRed && (
                <button
                  type="button"
                  aria-label="Clear Red probe"
                  onClick={onClearRed}
                  className="w-3.5 h-3.5 rounded hover:bg-rose-500/30 text-slate-400 hover:text-rose-100 flex items-center justify-center border-none cursor-pointer shrink-0"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between px-1 mt-1.5 pt-1 border-t border-white/5 leading-none">
            <span className="text-[9.5px] font-black tracking-[0.06em] text-[#e0522c]">
              MASTECH<sup className="text-[5.5px]">®</sup>
            </span>
            <span className="text-[9.5px] font-extrabold tracking-[0.08em] text-slate-100">
              MAS830L
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
