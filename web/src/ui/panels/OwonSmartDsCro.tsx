import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CRO_PRETRIGGER_FRACTION,
  CRO_VISIBLE_DIVISIONS,
  type CroChannelId,
  type CroChannelTrace,
  type CroCoupling,
  type CroRunMode,
  type TriggerEdge,
  applyChannelCoupling,
  computeWaveformMetrics,
  findCroTriggerStartIndex,
  formatEngineeringValue,
} from '../../core/api/simulateClient';

export const OWON_TIME_DIV_STEPS: ReadonlyArray<{ label: string; value: number }> = [
  { label: '50us', value: 5e-5 },
  { label: '100us', value: 1e-4 },
  { label: '250us', value: 2.5e-4 },
  { label: '500us', value: 5e-4 },
  { label: '1.0ms', value: 1e-3 },
  { label: '2.0ms', value: 2e-3 },
  { label: '5.0ms', value: 5e-3 },
  { label: '10ms', value: 1e-2 },
  { label: '20ms', value: 2e-2 },
  { label: '50ms', value: 5e-2 },
];

export const OWON_VOLTS_DIV_STEPS: ReadonlyArray<number> = [0.1, 0.2, 0.5, 1, 2, 5, 10];

// Classic OWON SmartDS trace colors matching the hardware template (CH1 coral-red, CH2 yellow)
export const OWON_TRACE_COLORS: Record<CroChannelId, string> = {
  CH1: '#ff4d40',
  CH2: '#ffd43b',
  CH3: '#34d399',
  CH4: '#f472b6',
};

export type OwonMenuKind =
  | 'trigger'
  | 'ch1'
  | 'ch2'
  | 'horiz'
  | 'measure'
  | 'cursor'
  | 'acquire'
  | 'display'
  | 'utility'
  | 'none';

export type OwonTrigMode = 'Edge' | 'Video' | 'Slope' | 'Pulse';

export interface OwonChannelConfig {
  enabled: boolean;
  voltsPerDiv: number;
  coupling: CroCoupling;
  offsetDiv: number;
  probeAttenuation?: '1x' | '10x';
}

export interface OwonSmartDsCroProps {
  traces: readonly CroChannelTrace[];
  dtSec: number;
  sampleCount: number;
  timePerDivSec: number;
  onChangeTimePerDivSec: (sec: number) => void;
  channels: Record<CroChannelId, OwonChannelConfig>;
  onChangeChannel: (ch: CroChannelId, patch: Partial<OwonChannelConfig>) => void;
  triggerSource: CroChannelId;
  onChangeTriggerSource: (ch: CroChannelId) => void;
  triggerLevelV: number;
  onChangeTriggerLevelV: (v: number) => void;
  triggerEdge: TriggerEdge;
  onChangeTriggerEdge: (edge: TriggerEdge) => void;
  averageCount?: 1 | 4 | 16;
  onChangeAverageCount?: (count: 1 | 4 | 16) => void;
  runMode: CroRunMode;
  onRun: () => void;
  onSingle: () => void;
  onStop: () => void;
  onForceTrigger?: () => void;
  xyMode: boolean;
  onToggleXyMode: () => void;
  sourceTag: 'KERNEL' | 'LOCAL' | 'CAL 1kHz' | 'IDLE';
  isBusy?: boolean;
  probeCompEnabled?: boolean;
  onToggleProbeComp?: () => void;
  onClickBnc?: (channel: 'CH1' | 'CH2' | 'EXT') => void;
  activePickBnc?: 'CH1' | 'CH2' | null;
  ch1Label?: string;
  ch2Label?: string;
  compact?: boolean;
  className?: string;
}

function formatVoltsDivShort(v: number): string {
  if (v < 1) return `${Math.round(v * 1000)}mV`;
  return `${Number.isInteger(v) ? v : v.toFixed(1)}V`;
}

function formatSampleRate(dtSec: number): string {
  if (!Number.isFinite(dtSec) || dtSec <= 0) return '---';
  const hz = 1 / dtSec;
  if (hz >= 1e6) return `${(hz / 1e6).toFixed(1)}MS/s`;
  if (hz >= 1e3) return `${(hz / 1e3).toFixed(0)}kS/s`;
  return `${hz.toFixed(0)}S/s`;
}

function nextStep<T extends number>(arr: readonly T[], current: T, dir: 1 | -1): T {
  let closestIdx = 0;
  let bestDiff = Infinity;
  arr.forEach((v, idx) => {
    const diff = Math.abs(v - current);
    if (diff < bestDiff) {
      bestDiff = diff;
      closestIdx = idx;
    }
  });
  const target = Math.max(0, Math.min(arr.length - 1, closestIdx + dir));
  return arr[target];
}

interface RotaryKnobProps {
  label?: string;
  size: 'sm' | 'lg';
  angleDeg: number;
  title: string;
  onStep: (dir: 1 | -1) => void;
  accent?: 'neutral' | 'ch1' | 'ch2' | 'horiz' | 'trig';
}

function RotaryKnob({ label, size, angleDeg, title, onStep, accent = 'neutral' }: RotaryKnobProps) {
  const dim = size === 'lg' ? 'w-[42px] h-[42px]' : 'w-[28px] h-[28px]';
  const ringBg =
    accent === 'ch1'
      ? 'border-rose-400/70'
      : accent === 'ch2'
        ? 'border-amber-300/80'
        : accent === 'horiz'
          ? 'border-sky-300/80'
          : accent === 'trig'
            ? 'border-blue-200/80'
            : 'border-slate-400/70';

  return (
    <div className="flex flex-col items-center gap-0.5 select-none">
      {label && (
        <span className="text-[6.5px] font-bold uppercase tracking-[0.06em] text-slate-700 leading-none whitespace-nowrap">
          {label}
        </span>
      )}
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          onClick={() => onStep(-1)}
          aria-label={`Decrease ${title}`}
          className="w-3 h-4 rounded-sm border-none bg-transparent text-[9px] font-bold text-slate-600 hover:text-blue-700 hover:bg-blue-200/60 cursor-pointer flex items-center justify-center p-0"
        >
          −
        </button>
        <button
          type="button"
          title={`${title} (scroll or click +/-)`}
          aria-label={title}
          onClick={(e) => onStep(e.shiftKey ? -1 : 1)}
          onWheel={(e) => {
            e.preventDefault();
            onStep(e.deltaY < 0 ? 1 : -1);
          }}
          className={`${dim} relative rounded-full border-2 ${ringBg} cursor-pointer p-0 transition-transform duration-150`}
          style={{
            background:
              'radial-gradient(circle at 35% 30%, #ffffff 0%, #dbe4ef 45%, #8a9bb3 86%, #4a5a70 100%)',
            boxShadow:
              'inset 0 1px 2px rgba(255,255,255,0.9), 0 2px 4px rgba(15,23,42,0.45)',
            transform: `rotate(${angleDeg}deg)`,
          }}
        >
          <span
            className="absolute left-1/2 top-[3px] -translate-x-1/2 w-[3px] rounded-full bg-slate-800"
            style={{ height: size === 'lg' ? 11 : 7 }}
          />
        </button>
        <button
          type="button"
          onClick={() => onStep(1)}
          aria-label={`Increase ${title}`}
          className="w-3 h-4 rounded-sm border-none bg-transparent text-[9px] font-bold text-slate-600 hover:text-blue-700 hover:bg-blue-200/60 cursor-pointer flex items-center justify-center p-0"
        >
          +
        </button>
      </div>
    </div>
  );
}

function BncJack({
  label,
  ringColor,
  active,
  subtitle,
  onClick,
}: {
  label: string;
  ringColor: string;
  active?: boolean;
  subtitle?: string;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      title={subtitle ? `${label}: ${subtitle}` : label}
      className={`flex flex-col items-center gap-0.5 bg-transparent border-none p-0 ${
        onClick ? 'cursor-pointer group' : 'cursor-default'
      }`}
    >
      <span className="text-[7px] font-black tracking-[0.06em] text-slate-800 leading-none">
        {label}
      </span>
      <span
        className={`w-[30px] h-[30px] rounded-full flex items-center justify-center transition-transform ${
          active ? 'scale-105' : 'group-hover:scale-105'
        }`}
        style={{
          background:
            'radial-gradient(circle at 32% 30%, #f1f5f9 0%, #b8c4d4 45%, #5b697d 85%, #2b3544 100%)',
          boxShadow: active
            ? `0 0 0 2.5px ${ringColor}, 0 2px 5px rgba(0,0,0,0.5)`
            : 'inset 0 1px 1px rgba(255,255,255,0.8), 0 2px 4px rgba(15,23,42,0.5)',
        }}
      >
        <span className="w-[18px] h-[18px] rounded-full bg-[#111827] border border-slate-500/80 flex items-center justify-center">
          <span
            className="w-[7px] h-[7px] rounded-full border border-amber-200/80"
            style={{ background: '#e2e8f0' }}
          />
        </span>
      </span>
      {subtitle && (
        <span
          className="text-[6.5px] font-mono font-bold leading-none max-w-[54px] truncate"
          style={{ color: active ? ringColor : '#334155' }}
        >
          {subtitle}
        </span>
      )}
    </button>
  );
}

/**
 * Reusable OWON SmartDS benchtop Digital Storage Oscilloscope faceplate.
 * Drives all controls, trigger alignment, coupling, cursors, autoset, CSV export,
 * and PNG screen capture directly from the supplied real waveform trace arrays.
 */
export function OwonSmartDsCro({
  traces,
  dtSec,
  sampleCount,
  timePerDivSec,
  onChangeTimePerDivSec,
  channels,
  onChangeChannel,
  triggerSource,
  onChangeTriggerSource,
  triggerLevelV,
  onChangeTriggerLevelV,
  triggerEdge,
  onChangeTriggerEdge,
  averageCount = 1,
  onChangeAverageCount,
  runMode,
  onRun,
  onSingle,
  onStop,
  onForceTrigger,
  xyMode,
  onToggleXyMode,
  sourceTag,
  isBusy = false,
  probeCompEnabled = false,
  onToggleProbeComp,
  onClickBnc,
  activePickBnc = null,
  ch1Label,
  ch2Label,
  compact = false,
  className = '',
}: OwonSmartDsCroProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const [activeMenu, setActiveMenu] = useState<OwonMenuKind>('trigger');
  const [showTrigPopup, setShowTrigPopup] = useState(false);
  const [trigMode, setTrigMode] = useState<OwonTrigMode>('Edge');
  const [horizOffsetDiv, setHorizOffsetDiv] = useState(0);
  const [cursorsOn, setCursorsOn] = useState(false);
  const [cursorA, setCursorA] = useState(0.25); // 0..1 fraction across screen
  const [cursorB, setCursorB] = useState(0.75);
  const [activeCursor, setActiveCursor] = useState<'A' | 'B' | 'TRIG'>('TRIG');
  const [displayGrid, setDisplayGrid] = useState(true);
  const [displayDots, setDisplayDots] = useState(false);
  const [displayPersist, setDisplayPersist] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [measureOpen, setMeasureOpen] = useState(true);
  const persistBufferRef = useRef<Array<{ ch: CroChannelId; samples: number[] }>>([]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? '' : cur));
    }, 1800);
  };

  // Track canvas dimensions reliably inside docked containers
  useEffect(() => {
    const host = canvasRef.current?.parentElement;
    if (!host) return;
    const update = () => {
      const rect = host.getBoundingClientRect();
      setCanvasSize((prev) =>
        prev.width === rect.width && prev.height === rect.height
          ? prev
          : { width: rect.width, height: rect.height },
      );
    };
    const obs = new ResizeObserver(update);
    obs.observe(host);
    update();
    return () => obs.disconnect();
  }, []);

  const effectiveDtSec = dtSec > 0 ? dtSec : (timePerDivSec * CRO_VISIBLE_DIVISIONS) / 239;
  const visibleSampleCount = Math.max(
    2,
    Math.min(
      sampleCount || traces[0]?.samples.length || 240,
      Math.round((timePerDivSec * CRO_VISIBLE_DIVISIONS) / effectiveDtSec) + 1,
    ),
  );

  // Trigger alignment index on the real trigger source waveform
  const triggerStartIndex = useMemo(() => {
    const srcTrace = traces.find((t) => t.channel === triggerSource) || traces[0];
    if (!srcTrace || srcTrace.samples.length < 4) return 0;
    const coupled = applyChannelCoupling(
      srcTrace.samples,
      channels[srcTrace.channel].coupling,
      effectiveDtSec,
    );
    const base = findCroTriggerStartIndex(
      coupled,
      triggerLevelV,
      triggerEdge,
      visibleSampleCount,
    );
    const shiftSamples = Math.round((horizOffsetDiv / CRO_VISIBLE_DIVISIONS) * visibleSampleCount);
    return Math.max(0, Math.min(Math.max(0, srcTrace.samples.length - visibleSampleCount), base - shiftSamples));
  }, [traces, triggerSource, channels, effectiveDtSec, triggerLevelV, triggerEdge, visibleSampleCount, horizOffsetDiv]);

  // Genuine measurements computed directly from the displayed channel samples
  const chMetrics = useMemo(() => {
    const out: Partial<Record<CroChannelId, ReturnType<typeof computeWaveformMetrics>>> = {};
    for (const tr of traces) {
      if (!channels[tr.channel]?.enabled || tr.samples.length === 0) continue;
      const coupled = applyChannelCoupling(
        tr.samples,
        channels[tr.channel].coupling,
        effectiveDtSec,
      ).slice(triggerStartIndex, triggerStartIndex + visibleSampleCount);
      out[tr.channel] = computeWaveformMetrics(coupled, effectiveDtSec);
    }
    return out;
  }, [traces, channels, effectiveDtSec, triggerStartIndex, visibleSampleCount]);

  const primaryMetrics = chMetrics[triggerSource] || chMetrics.CH1 || chMetrics.CH2 || null;

  // Store short persistence history when enabled
  useEffect(() => {
    if (!displayPersist) {
      persistBufferRef.current = [];
      return;
    }
    const next = traces
      .filter((t) => channels[t.channel]?.enabled && t.samples.length > 0)
      .map((t) => ({
        ch: t.channel,
        samples: applyChannelCoupling(t.samples, channels[t.channel].coupling, effectiveDtSec).slice(
          triggerStartIndex,
          triggerStartIndex + visibleSampleCount,
        ),
      }));
    persistBufferRef.current = [...persistBufferRef.current.slice(-6), ...next];
  }, [traces, channels, effectiveDtSec, triggerStartIndex, visibleSampleCount, displayPersist]);

  // Draw authentic OWON SmartDS LCD screen canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const w = Math.floor(rect.width);
    const h = Math.floor(rect.height);
    if (w <= 0 || h <= 0) return;
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Pure deep CRT/LCD black
    ctx.fillStyle = '#04070b';
    ctx.fillRect(0, 0, w, h);

    const cols = 10;
    const rows = 8;
    const pxPerDivX = w / cols;
    const pxPerDivY = h / rows;
    const midX = Math.round(w / 2) + 0.5;
    const midY = Math.round(h / 2) + 0.5;

    // 10×8 Graticule with crisp dotted inner lines & solid border
    if (displayGrid) {
      ctx.save();
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.24)';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      for (let c = 1; c < cols; c += 1) {
        if (c === cols / 2) continue;
        const x = Math.round(c * pxPerDivX) + 0.5;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let r = 1; r < rows; r += 1) {
        if (r === rows / 2) continue;
        const y = Math.round(r * pxPerDivY) + 0.5;
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();

      // Solid center axes with minor sub-division ticks
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.42)';
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(w, midY);
      ctx.moveTo(midX, 0);
      ctx.lineTo(midX, h);
      for (let i = 0; i <= cols * 5; i += 1) {
        const tx = Math.round((i / (cols * 5)) * w) + 0.5;
        ctx.moveTo(tx, midY - 3);
        ctx.lineTo(tx, midY + 3);
      }
      for (let i = 0; i <= rows * 5; i += 1) {
        const ty = Math.round((i / (rows * 5)) * h) + 0.5;
        ctx.moveTo(midX - 3, ty);
        ctx.lineTo(midX + 3, ty);
      }
      ctx.stroke();
      ctx.restore();
    }

    // X-Y Lissajous mode
    if (xyMode) {
      const ch1 = traces.find((t) => t.channel === 'CH1');
      const ch2 = traces.find((t) => t.channel === 'CH2');
      if (ch1 && ch2 && ch1.samples.length > 1 && ch2.samples.length > 1) {
        const s1 = applyChannelCoupling(ch1.samples, channels.CH1.coupling, effectiveDtSec).slice(
          triggerStartIndex,
          triggerStartIndex + visibleSampleCount,
        );
        const s2 = applyChannelCoupling(ch2.samples, channels.CH2.coupling, effectiveDtSec).slice(
          triggerStartIndex,
          triggerStartIndex + visibleSampleCount,
        );
        const n = Math.min(s1.length, s2.length);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < n; i += 1) {
          const x = midX + (s1[i] / channels.CH1.voltsPerDiv) * pxPerDivX;
          const y = midY - (s2[i] / channels.CH2.voltsPerDiv) * pxPerDivY;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      } else {
        ctx.fillStyle = '#94a3b8';
        ctx.font = '11px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('X-Y mode requires CH1 & CH2 traces', midX, midY);
      }
      return;
    }

    // Persistence ghost traces
    if (displayPersist) {
      persistBufferRef.current.forEach((snap) => {
        const cfg = channels[snap.ch];
        if (!cfg?.enabled || snap.samples.length < 2) return;
        ctx.strokeStyle = `${OWON_TRACE_COLORS[snap.ch]}28`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let i = 0; i < snap.samples.length; i += 1) {
          const x = (i / (snap.samples.length - 1)) * w;
          const y = midY - (snap.samples[i] / cfg.voltsPerDiv + cfg.offsetDiv) * pxPerDivY;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      });
    }

    // Trigger level indicator line + side marker
    const trigCfg = channels[triggerSource];
    const trigY = midY - (triggerLevelV / trigCfg.voltsPerDiv + trigCfg.offsetDiv) * pxPerDivY;
    if (trigY >= 0 && trigY <= h) {
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = `${OWON_TRACE_COLORS[triggerSource]}77`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, trigY);
      ctx.lineTo(w, trigY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = OWON_TRACE_COLORS[triggerSource];
      ctx.beginPath();
      ctx.moveTo(w - 1, trigY);
      ctx.lineTo(w - 9, trigY - 5);
      ctx.lineTo(w - 9, trigY + 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Horizontal trigger position marker at top edge
    const trigMarkerX = Math.max(8, Math.min(w - 8, w * CRO_PRETRIGGER_FRACTION + horizOffsetDiv * pxPerDivX));
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(trigMarkerX, 1);
    ctx.lineTo(trigMarkerX - 4, 8);
    ctx.lineTo(trigMarkerX + 4, 8);
    ctx.closePath();
    ctx.fill();

    // Render active channel ground markers & traces
    for (const tr of traces) {
      const cfg = channels[tr.channel];
      if (!cfg?.enabled || tr.samples.length === 0) continue;

      // Ground marker badge on left edge
      const gndY = Math.max(9, Math.min(h - 9, midY - cfg.offsetDiv * pxPerDivY));
      ctx.fillStyle = OWON_TRACE_COLORS[tr.channel];
      ctx.beginPath();
      ctx.moveTo(1, gndY - 6);
      ctx.lineTo(12, gndY - 6);
      ctx.lineTo(16, gndY);
      ctx.lineTo(12, gndY + 6);
      ctx.lineTo(1, gndY + 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#05080d';
      ctx.font = 'bold 8px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tr.channel.slice(2), 7, gndY + 0.5);

      const coupled = applyChannelCoupling(tr.samples, cfg.coupling, effectiveDtSec).slice(
        triggerStartIndex,
        triggerStartIndex + visibleSampleCount,
      );
      if (coupled.length < 2) continue;

      ctx.strokeStyle = OWON_TRACE_COLORS[tr.channel];
      ctx.fillStyle = OWON_TRACE_COLORS[tr.channel];
      ctx.lineWidth = tr.channel === 'CH1' ? 2.1 : 1.85;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      if (displayDots) {
        for (let i = 0; i < coupled.length; i += 1) {
          const x = (i / (coupled.length - 1)) * w;
          const y = midY - (coupled[i] / cfg.voltsPerDiv + cfg.offsetDiv) * pxPerDivY;
          ctx.fillRect(x - 1, y - 1, 2, 2);
        }
      } else {
        ctx.save();
        ctx.shadowColor = OWON_TRACE_COLORS[tr.channel];
        ctx.shadowBlur = 4;
        ctx.beginPath();
        for (let i = 0; i < coupled.length; i += 1) {
          const x = (i / (coupled.length - 1)) * w;
          const y = midY - (coupled[i] / cfg.voltsPerDiv + cfg.offsetDiv) * pxPerDivY;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    // Real interactive timing cursors (Δt, 1/Δt)
    if (cursorsOn) {
      const xa = Math.round(cursorA * w) + 0.5;
      const xb = Math.round(cursorB * w) + 0.5;
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = activeCursor === 'A' ? '#38bdf8' : 'rgba(56,189,248,0.65)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(xa, 0);
      ctx.lineTo(xa, h);
      ctx.stroke();
      ctx.strokeStyle = activeCursor === 'B' ? '#facc15' : 'rgba(250,204,21,0.65)';
      ctx.beginPath();
      ctx.moveTo(xb, 0);
      ctx.lineTo(xb, h);
      ctx.stroke();
      ctx.restore();
    }

    if (traces.length === 0) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '11px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('No probe trace — attach CH1/CH2 or click PROBE COMP', midX, midY);
    }
  }, [
    traces,
    channels,
    effectiveDtSec,
    triggerSource,
    triggerLevelV,
    triggerStartIndex,
    visibleSampleCount,
    horizOffsetDiv,
    displayGrid,
    displayDots,
    displayPersist,
    xyMode,
    cursorsOn,
    cursorA,
    cursorB,
    activeCursor,
    canvasSize,
  ]);

  // Real Autoset from measured waveform peak-to-peak & period
  const handleAutoset = () => {
    const tr = traces.find((t) => t.channel === triggerSource && t.samples.length > 4) || traces[0];
    if (!tr) {
      showToast('No trace to autoset');
      return;
    }
    const metrics = computeWaveformMetrics(tr.samples, effectiveDtSec);
    const desiredVdiv = Math.max(0.1, metrics.vpp / 5);
    const bestVdiv =
      OWON_VOLTS_DIV_STEPS.find((v) => v >= desiredVdiv) ||
      OWON_VOLTS_DIV_STEPS[OWON_VOLTS_DIV_STEPS.length - 1];
    onChangeChannel(tr.channel, { enabled: true, voltsPerDiv: bestVdiv, offsetDiv: 0 });
    onChangeTriggerLevelV(Number(((metrics.vMax + metrics.vMin) / 2).toFixed(2)));
    if (metrics.periodSec && metrics.periodSec > 0) {
      const targetTdiv = (metrics.periodSec * 2.5) / CRO_VISIBLE_DIVISIONS;
      const bestTdiv =
        OWON_TIME_DIV_STEPS.find((o) => o.value >= targetTdiv)?.value ||
        OWON_TIME_DIV_STEPS[OWON_TIME_DIV_STEPS.length - 1].value;
      onChangeTimePerDivSec(bestTdiv);
    }
    setHorizOffsetDiv(0);
    showToast(`Autoset ${tr.channel}: ${formatVoltsDivShort(bestVdiv)}/div`);
  };

  // Real 50% Trigger center
  const handleTrig50 = () => {
    if (!primaryMetrics) {
      onChangeTriggerLevelV(0);
      return;
    }
    const mid = (primaryMetrics.vMax + primaryMetrics.vMin) / 2;
    onChangeTriggerLevelV(Number(mid.toFixed(2)));
    showToast(`Trig 50%: ${mid.toFixed(2)} V`);
  };

  // Real CSV waveform export
  const handleSaveCsv = () => {
    if (traces.length === 0) {
      showToast('No waveform to export');
      return;
    }
    const maxLen = Math.max(...traces.map((t) => t.samples.length));
    const header = ['time_s', ...traces.map((t) => `${t.channel}_V`)].join(',');
    const lines = [header];
    for (let i = 0; i < maxLen; i += 1) {
      const row = [(i * effectiveDtSec).toExponential(5), ...traces.map((t) => (t.samples[i] ?? 0).toFixed(5))];
      lines.push(row.join(','));
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `owon_smartds_${sourceTag.toLowerCase().replace(/\s+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported CSV');
  };

  // Real PNG capture of the oscilloscope canvas
  const handleCopyPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `owon_smartds_screen.png`;
    a.click();
    showToast('Saved screen PNG');
  };

  // Multipurpose rotary knob controls active cursor or trigger level
  const handleMultipurposeStep = (dir: 1 | -1) => {
    if (cursorsOn && activeCursor === 'A') {
      setCursorA((v) => Math.max(0.02, Math.min(0.98, v + dir * 0.025)));
    } else if (cursorsOn && activeCursor === 'B') {
      setCursorB((v) => Math.max(0.02, Math.min(0.98, v + dir * 0.025)));
    } else {
      onChangeTriggerLevelV(Number((triggerLevelV + dir * 0.25).toFixed(2)));
    }
  };

  // Dynamic F1–F5 right-side menu entries synced to physical F1–F5 bezel buttons
  const fMenuItems: Array<{ label: string; value: string; onClick: () => void; active?: boolean }> =
    activeMenu === 'ch1'
      ? [
          { label: 'Display', value: channels.CH1.enabled ? 'ON' : 'OFF', active: channels.CH1.enabled, onClick: () => onChangeChannel('CH1', { enabled: !channels.CH1.enabled }) },
          { label: 'Couple', value: channels.CH1.coupling, onClick: () => onChangeChannel('CH1', { coupling: channels.CH1.coupling === 'DC' ? 'AC' : channels.CH1.coupling === 'AC' ? 'GND' : 'DC' }) },
          { label: 'Scale', value: formatVoltsDivShort(channels.CH1.voltsPerDiv), onClick: () => onChangeChannel('CH1', { voltsPerDiv: nextStep(OWON_VOLTS_DIV_STEPS, channels.CH1.voltsPerDiv, 1) }) },
        { label: 'Probe', value: channels.CH1.probeAttenuation || '10x', onClick: () => onChangeChannel('CH1', { probeAttenuation: channels.CH1.probeAttenuation === '1x' ? '10x' : '1x' }) },
          { label: 'Close', value: 'Exit', onClick: () => setActiveMenu('none') },
        ]
      : activeMenu === 'ch2'
        ? [
            { label: 'Display', value: channels.CH2.enabled ? 'ON' : 'OFF', active: channels.CH2.enabled, onClick: () => onChangeChannel('CH2', { enabled: !channels.CH2.enabled }) },
            { label: 'Couple', value: channels.CH2.coupling, onClick: () => onChangeChannel('CH2', { coupling: channels.CH2.coupling === 'DC' ? 'AC' : channels.CH2.coupling === 'AC' ? 'GND' : 'DC' }) },
            { label: 'Scale', value: formatVoltsDivShort(channels.CH2.voltsPerDiv), onClick: () => onChangeChannel('CH2', { voltsPerDiv: nextStep(OWON_VOLTS_DIV_STEPS, channels.CH2.voltsPerDiv, 1) }) },
            { label: 'Probe', value: channels.CH2.probeAttenuation || '10x', onClick: () => onChangeChannel('CH2', { probeAttenuation: channels.CH2.probeAttenuation === '1x' ? '10x' : '1x' }) },
            { label: 'Close', value: 'Exit', onClick: () => setActiveMenu('none') },
          ]
        : activeMenu === 'cursor'
          ? [
              { label: 'Cursors', value: cursorsOn ? 'ON' : 'OFF', active: cursorsOn, onClick: () => setCursorsOn((v) => !v) },
              { label: 'Sel A', value: `${(cursorA * 100).toFixed(0)}%`, active: activeCursor === 'A', onClick: () => { setCursorsOn(true); setActiveCursor('A'); } },
              { label: 'Sel B', value: `${(cursorB * 100).toFixed(0)}%`, active: activeCursor === 'B', onClick: () => { setCursorsOn(true); setActiveCursor('B'); } },
              { label: 'Reset', value: '25/75', onClick: () => { setCursorA(0.25); setCursorB(0.75); } },
              { label: 'Close', value: 'Exit', onClick: () => setActiveMenu('none') },
            ]
          : activeMenu === 'display'
            ? [
                { label: 'Type', value: displayDots ? 'Dots' : 'Vect', onClick: () => setDisplayDots((v) => !v) },
                { label: 'Grid', value: displayGrid ? 'ON' : 'OFF', active: displayGrid, onClick: () => setDisplayGrid((v) => !v) },
                { label: 'Persist', value: displayPersist ? 'ON' : 'OFF', active: displayPersist, onClick: () => setDisplayPersist((v) => !v) },
                { label: 'Format', value: xyMode ? 'X-Y' : 'Y-T', active: xyMode, onClick: onToggleXyMode },
                { label: 'Close', value: 'Exit', onClick: () => setActiveMenu('none') },
              ]
            : activeMenu === 'horiz'
              ? [
                  { label: 'Format', value: xyMode ? 'X-Y' : 'Y-T', active: xyMode, onClick: onToggleXyMode },
                  {
                    label: 'Average',
                    value: averageCount === 1 ? 'OFF' : `${averageCount}x`,
                    active: averageCount > 1,
                    onClick: () => onChangeAverageCount?.(averageCount === 1 ? 4 : averageCount === 4 ? 16 : 1),
                  },
                  { label: 'Zoom−', value: 'Slower', onClick: () => onChangeTimePerDivSec(nextStep(OWON_TIME_DIV_STEPS.map((o) => o.value), timePerDivSec, 1)) },
                  { label: 'Zoom+', value: 'Faster', onClick: () => onChangeTimePerDivSec(nextStep(OWON_TIME_DIV_STEPS.map((o) => o.value), timePerDivSec, -1)) },
                  { label: 'Center', value: '0.0 div', onClick: () => setHorizOffsetDiv(0) },
                  { label: 'Close', value: 'Exit', onClick: () => setActiveMenu('none') },
                ]
              : [
                  { label: 'Type', value: trigMode, active: showTrigPopup, onClick: () => setShowTrigPopup((v) => !v) },
                  { label: 'Source', value: triggerSource, onClick: () => onChangeTriggerSource(triggerSource === 'CH1' ? 'CH2' : 'CH1') },
                  { label: 'Slope', value: triggerEdge === 'rising' ? 'Rising' : 'Falling', onClick: () => onChangeTriggerEdge(triggerEdge === 'rising' ? 'falling' : 'rising') },
                  { label: 'Mode', value: runMode === 'single' ? 'Single' : 'Auto', onClick: () => (runMode === 'single' ? onRun() : onSingle()) },
                  { label: '50%', value: `${triggerLevelV.toFixed(1)}V`, onClick: handleTrig50 },
                ];

  // Bottom H1–H5 soft-key bar synced to physical H1–H5 bezel buttons
  const hMenuItems: Array<{ label: string; value: string; onClick: () => void }> = [
    { label: 'Mode', value: trigMode, onClick: () => { setActiveMenu('trigger'); setShowTrigPopup((v) => !v); } },
    { label: 'Source', value: triggerSource, onClick: () => onChangeTriggerSource(triggerSource === 'CH1' ? 'CH2' : 'CH1') },
    { label: 'Couple', value: channels[triggerSource].coupling, onClick: () => onChangeChannel(triggerSource, { coupling: channels[triggerSource].coupling === 'DC' ? 'AC' : channels[triggerSource].coupling === 'AC' ? 'GND' : 'DC' }) },
    { label: 'Slope', value: triggerEdge === 'rising' ? '↑ Rise' : '↓ Fall', onClick: () => onChangeTriggerEdge(triggerEdge === 'rising' ? 'falling' : 'rising') },
    { label: 'Meas', value: measureOpen ? 'ON' : 'OFF', onClick: () => setMeasureOpen((v) => !v) },
  ];

  const deltaTimeSec = Math.abs(cursorB - cursorA) * visibleSampleCount * effectiveDtSec;
  const activeTimeDivLabel =
    OWON_TIME_DIV_STEPS.reduce((best, item) =>
      Math.abs(item.value - timePerDivSec) < Math.abs(best.value - timePerDivSec) ? item : best,
    ).label;

  const statusColor =
    runMode === 'stop'
      ? '#f87171'
      : runMode === 'single'
        ? '#38bdf8'
        : isBusy
          ? '#fbbf24'
          : '#4ade80';
  const statusText =
    runMode === 'stop' ? 'Stop' : runMode === 'single' ? 'Ready' : isBusy ? 'Acq…' : "Trig'd";

  return (
    <div
      className={`relative w-full min-h-0 flex flex-col select-none ${className}`}
      aria-label="OWON SmartDS Digital Storage Oscilloscope"
    >
      {/* Main Molded Chassis (Light silver-grey with OWON blue outer bezel trim) */}
      <div
        className={`flex-1 min-h-0 rounded-[14px] border-[3px] border-[#1c84d6] p-2 sm:p-2.5 flex flex-col xl:flex-row gap-2 shadow-[0_10px_28px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.95)] overflow-hidden ${
          compact ? 'min-h-[280px]' : 'min-h-[300px]'
        }`}
        style={{
          background: 'linear-gradient(180deg, #f3f6fa 0%, #e4eaf2 60%, #d4dde8 100%)',
        }}
      >
        {/* LEFT SECTION (~64%): Always-Visible LCD Screen + F1–F5 + H1–H5 + owon SmartDS badge */}
        <div className="flex-1 min-w-0 min-h-[220px] flex flex-col gap-1.5">
          {/* Screen + F1–F5 Side Row */}
          <div className="flex-1 min-h-0 flex gap-1.5">
            {/* Recessed Dark LCD Frame */}
            <div className="flex-1 min-w-0 min-h-[168px] rounded-[8px] border-[3px] border-[#6b8cb8] bg-[#04070b] shadow-[inset_0_2px_10px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden relative">
              {/* Top LCD Status Bar */}
              <div className="shrink-0 h-[18px] bg-[#0b2a4a] border-b border-[#1f6fb8]/60 px-2 flex items-center justify-between gap-2 text-[8.5px] font-mono">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-black text-[#f5b400] tracking-tight">owon</span>
                  <span
                    className="px-1 rounded-[2px] font-bold"
                    style={{ background: `${statusColor}22`, color: statusColor, border: `1px solid ${statusColor}66` }}
                  >
                    {statusText}
                  </span>
                  <span
                    className={`px-1 rounded-[2px] font-bold border ${
                      sourceTag === 'KERNEL'
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                        : sourceTag === 'CAL 1kHz'
                          ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                          : 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                    }`}
                  >
                    {sourceTag}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-sky-100 tabular-nums shrink-0">
                  {cursorsOn && (
                    <span className="text-yellow-300 font-bold">
                      Δt:{formatEngineeringValue(deltaTimeSec, 's')} ({deltaTimeSec > 0 ? formatEngineeringValue(1 / deltaTimeSec, 'Hz') : '---'})
                    </span>
                  )}
                  <span className="text-cyan-200">
                    T:{(horizOffsetDiv * timePerDivSec * 1000).toFixed(2)}ms
                  </span>
                </div>
              </div>

              {/* Center Plot Area + Optional TrigMode Overlay + Optional Right F-Menu */}
              <div className="flex-1 min-h-0 flex relative overflow-hidden">
                <div className="flex-1 min-w-0 h-full relative">
                  <canvas
                    ref={canvasRef}
                    data-testid="virtual-cro-canvas"
                    className="w-full h-full block"
                  />

                  {/* Optional Left TrigMode Floating Popup (from OWON template) */}
                  {showTrigPopup && (
                    <div className="absolute left-1.5 top-2 z-20 w-[76px] rounded-[4px] border border-sky-300/80 bg-[#0d4d82]/95 shadow-lg overflow-hidden">
                      <div className="bg-[#1b7fd4] px-1.5 py-0.5 text-[7.5px] font-mono font-bold text-white border-b border-sky-300/50">
                        TrigMode
                      </div>
                      {(['Edge', 'Video', 'Slope', 'Pulse'] as const).map((tm) => (
                        <button
                          key={tm}
                          type="button"
                          onClick={() => {
                            setTrigMode(tm);
                            setShowTrigPopup(false);
                          }}
                          className={`w-full px-1.5 py-1 text-left text-[8px] font-mono font-bold border-none cursor-pointer ${
                            trigMode === tm
                              ? 'bg-[#38bdf8] text-[#04111d]'
                              : 'bg-transparent text-sky-100 hover:bg-sky-600/40'
                          }`}
                        >
                          {tm}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Quick Help Overlay */}
                  {showHelp && (
                    <div className="absolute inset-x-3 top-2 z-20 rounded border border-sky-400/70 bg-[#081b2e]/95 px-2.5 py-1.5 text-[8.5px] font-mono text-sky-100 shadow-lg">
                      <div className="font-bold text-sky-300 mb-0.5">OWON SmartDS Quick Guide</div>
                      <div>Scroll or +/− on knobs to scale V/div, Sec/div &amp; trigger. Click BNC jacks to route probes. Click PROBE COMP for a real 1 kHz 5 Vpp square calibration signal.</div>
                    </div>
                  )}

                  {/* Transient Toast */}
                  {toastMsg && (
                    <div className="absolute top-2 right-2 z-20 rounded bg-sky-500/90 px-2 py-0.5 text-[8.5px] font-mono font-bold text-white shadow">
                      {toastMsg}
                    </div>
                  )}
                </div>

                {/* Inside-Screen Right Soft-Key Menu (F1–F5) */}
                {activeMenu !== 'none' && (
                  <div className="w-[64px] shrink-0 bg-[#0c4a7c]/95 border-l border-sky-300/60 flex flex-col divide-y divide-sky-300/35">
                    {fMenuItems.map((item, i) => (
                      <button
                        key={`fmenu-${i}`}
                        type="button"
                        onClick={item.onClick}
                        className={`flex-1 px-1 py-0.5 flex flex-col items-center justify-center border-none cursor-pointer transition-colors ${
                          item.active
                            ? 'bg-[#38bdf8]/90 text-[#05121d]'
                            : 'bg-transparent text-white hover:bg-sky-500/40'
                        }`}
                      >
                        <span className="text-[6.5px] font-mono opacity-85 leading-none">{item.label}</span>
                        <span className="text-[8px] font-mono font-bold leading-tight mt-0.5 truncate max-w-full">
                          {item.value}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Bottom Inside-Screen Readout Bar (CH1/CH2 scales, M, Sample Rate, Live Measurements) */}
              <div className="shrink-0 bg-[#06182c] border-t border-[#1e60a3]/70 px-1.5 py-0.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[7.5px] font-mono tabular-nums">
                <div className="flex items-center gap-2">
                  <span style={{ color: channels.CH1.enabled ? OWON_TRACE_COLORS.CH1 : '#475569' }} className="font-bold">
                    1:{formatVoltsDivShort(channels.CH1.voltsPerDiv)} {channels.CH1.coupling}
                  </span>
                  <span style={{ color: channels.CH2.enabled ? OWON_TRACE_COLORS.CH2 : '#475569' }} className="font-bold">
                    2:{formatVoltsDivShort(channels.CH2.voltsPerDiv)} {channels.CH2.coupling}
                  </span>
                  <span className="text-sky-200 font-bold">M:{activeTimeDivLabel}</span>
                  <span className="text-slate-300 hidden sm:inline">
                    ({formatSampleRate(effectiveDtSec)}) Depth:{sampleCount || traces[0]?.samples.length || 0}
                  </span>
                </div>
                {measureOpen && primaryMetrics && (
                  <div className="flex items-center gap-2 text-emerald-300 font-bold">
                    <span>
                      F:{primaryMetrics.freqHz !== null ? formatEngineeringValue(primaryMetrics.freqHz, 'Hz') : 'DC'}
                    </span>
                    {primaryMetrics.freqHz !== null && primaryMetrics.freqHz > 0 && (
                      <span className="text-yellow-300">
                        Δt:{formatEngineeringValue(1 / primaryMetrics.freqHz, 's')}
                      </span>
                    )}
                    <span className="text-yellow-300">
                      Vpp:{formatEngineeringValue(primaryMetrics.vpp, 'V')}
                    </span>
                    <span className="text-cyan-300">
                      Vrms:{formatEngineeringValue(primaryMetrics.vrms, 'V')}
                    </span>
                  </div>
                )}
              </div>

              {/* Bottom Inside-Screen H1–H5 Soft-Key Row */}
              <div className="shrink-0 grid grid-cols-5 divide-x divide-sky-300/45 bg-[#0e568f] border-t border-sky-300/60">
                {hMenuItems.map((item, idx) => (
                  <button
                    key={`hmenu-${idx}`}
                    type="button"
                    onClick={item.onClick}
                    className="py-0.5 px-1 flex items-center justify-center gap-1 border-none bg-transparent hover:bg-sky-400/35 text-white cursor-pointer truncate"
                  >
                    <span className="text-[6.5px] font-mono text-sky-200 hidden sm:inline">{item.label}:</span>
                    <span className="text-[7.5px] font-mono font-bold truncate">{item.value}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Physical F1–F5 Tactile Buttons beside screen */}
            <div className="w-[26px] shrink-0 flex flex-col justify-around py-4 gap-1">
              {fMenuItems.map((item, idx) => (
                <button
                  key={`fbtn-${idx}`}
                  type="button"
                  title={item.label}
                  onClick={item.onClick}
                  className="h-[19px] rounded-full border border-slate-500/80 bg-gradient-to-b from-slate-100 to-slate-300 hover:from-sky-100 hover:to-sky-300 shadow-[0_1px_2px_rgba(15,23,42,0.4)] text-[7.5px] font-black text-slate-800 cursor-pointer p-0"
                >
                  F{idx + 1}
                </button>
              ))}
              <button
                type="button"
                title="Hide/Show menu"
                onClick={() => setActiveMenu((m) => (m === 'none' ? 'trigger' : 'none'))}
                className="w-[20px] h-[20px] mx-auto rounded-full border border-slate-500/80 bg-gradient-to-b from-slate-100 to-slate-300 shadow text-[6.5px] font-bold text-slate-700 cursor-pointer p-0"
              >
                Off
              </button>
            </div>
          </div>

          {/* Bottom Bezel Row: owon SmartDS Nameplate + H1–H5 Physical Buttons */}
          <div className="shrink-0 flex items-center justify-between gap-2 px-1">
            <div className="px-2 py-0.5 rounded-[4px] bg-gradient-to-r from-[#566475] to-[#7c8da1] border border-slate-500/70 shadow-inner flex items-baseline gap-1 shrink-0">
              <span className="text-[11px] font-black tracking-tight text-[#ffb703] leading-none">owon</span>
              <span className="text-[7px] font-bold text-white/95 leading-none">SmartDS</span>
            </div>
            <div className="flex-1 flex items-center justify-center gap-2 max-w-[360px]">
              {hMenuItems.map((item, idx) => (
                <button
                  key={`hbtn-${idx}`}
                  type="button"
                  title={item.label}
                  onClick={item.onClick}
                  className="flex-1 max-w-[44px] h-[18px] rounded-[4px] border border-slate-500/80 bg-gradient-to-b from-slate-100 to-slate-300 hover:from-sky-100 hover:to-sky-300 shadow-[0_1px_2px_rgba(15,23,42,0.4)] text-[7.5px] font-black text-slate-800 cursor-pointer p-0"
                >
                  H{idx + 1}
                </button>
              ))}
            </div>
            <div className="w-[10px] h-[10px] rounded-full bg-slate-800/80 border border-slate-500 shrink-0" title="Remote IR sensor" />
          </div>
        </div>

        {/* RIGHT SECTION (~34%): OWON Blue Control Panel + Knobs + Metal BNC Jacks */}
        <div className="w-full xl:w-[244px] 2xl:w-[274px] shrink-0 flex flex-col justify-between gap-1.5 min-h-[252px] overflow-visible pb-2">
          {/* Top Utility Grid + Multipurpose Knob + Run/Stop & Single */}
          <div className="flex items-start justify-between gap-1.5 px-1">
            <div className="flex flex-col items-center gap-1 pt-0.5">
              <RotaryKnob
                label="Multipurpose"
                size="sm"
                angleDeg={cursorsOn ? (activeCursor === 'A' ? cursorA * 240 - 120 : cursorB * 240 - 120) : triggerLevelV * 20}
                title="Multipurpose knob (Cursor / Trigger Level)"
                onStep={handleMultipurposeStep}
              />
              <button
                type="button"
                onClick={handleCopyPng}
                className="h-[15px] px-2 rounded-full border border-slate-500/70 bg-gradient-to-b from-slate-100 to-slate-300 hover:from-sky-100 hover:to-sky-200 text-[6.5px] font-bold text-slate-800 cursor-pointer"
              >
                Copy
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1 flex-1">
              {[
                { label: 'Measure', onClick: () => { setMeasureOpen((v) => !v); setActiveMenu('none'); }, active: measureOpen },
                { label: 'Acquire', onClick: () => setActiveMenu('horiz'), active: activeMenu === 'horiz' },
                { label: 'Autoset', onClick: handleAutoset, active: false },
                { label: 'Utility', onClick: () => setActiveMenu('utility'), active: activeMenu === 'utility' },
                { label: 'Cursor', onClick: () => { setCursorsOn((v) => !v); setActiveMenu('cursor'); }, active: cursorsOn },
                { label: 'Autoscale', onClick: handleAutoset, active: false },
                { label: 'Save', onClick: handleSaveCsv, active: false },
                { label: 'Display', onClick: () => setActiveMenu('display'), active: activeMenu === 'display' },
                { label: 'Help', onClick: () => setShowHelp((v) => !v), active: showHelp },
              ].map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  onClick={btn.onClick}
                  className={`h-[17px] rounded-full border text-[6.5px] font-bold tracking-tight cursor-pointer px-0.5 truncate shadow-[0_1px_1px_rgba(15,23,42,0.3)] ${
                    btn.active
                      ? 'border-sky-600 bg-sky-200 text-sky-950'
                      : 'border-slate-400/90 bg-gradient-to-b from-white to-slate-200 text-slate-800 hover:from-sky-50 hover:to-sky-200'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-1.5 shrink-0 bg-gradient-to-b from-[#3f8ed6] to-[#2870b8] rounded-md p-1 border border-blue-800/40">
              <button
                type="button"
                aria-pressed={runMode === 'run'}
                onClick={() => (runMode === 'stop' ? onRun() : onStop())}
                className={`h-[24px] px-1.5 rounded-full border-2 text-[6.5px] font-black cursor-pointer shadow ${
                  runMode === 'stop'
                    ? 'border-rose-300 bg-rose-500 text-white'
                    : 'border-emerald-200 bg-emerald-500 text-white'
                }`}
              >
                Run/Stop
              </button>
              <button
                type="button"
                aria-pressed={runMode === 'single'}
                onClick={onSingle}
                className={`h-[22px] px-1.5 rounded-full border text-[6.5px] font-black cursor-pointer shadow ${
                  runMode === 'single'
                    ? 'border-amber-300 bg-amber-400 text-slate-900'
                    : 'border-sky-200 bg-gradient-to-b from-sky-100 to-sky-300 text-slate-900'
                }`}
              >
                Single
              </button>
            </div>
          </div>

          {/* Middle 4-Column Vertical / Horizontal / Trigger Zone */}
          <div className="flex-1 min-h-0 rounded-md border border-[#4f92d2] overflow-hidden grid grid-cols-4 bg-white/60">
            {/* CH1 Column */}
            <div className="flex flex-col items-center justify-between py-1 px-0.5 border-r border-sky-300/70 bg-gradient-to-b from-[#eef3f9] to-[#dbe5f0]">
              <RotaryKnob
                label="Pos"
                size="sm"
                angleDeg={channels.CH1.offsetDiv * 35}
                title="CH1 Vertical Position"
                accent="ch1"
                onStep={(dir) => onChangeChannel('CH1', { offsetDiv: Number((channels.CH1.offsetDiv + dir * 0.5).toFixed(1)) })}
              />
              <button
                type="button"
                onClick={() => {
                  onChangeChannel('CH1', { enabled: !channels.CH1.enabled });
                  setActiveMenu('ch1');
                }}
                className={`w-[38px] h-[16px] rounded-[3px] border text-[7.5px] font-black cursor-pointer shadow-sm ${
                  channels.CH1.enabled
                    ? 'border-rose-700 bg-gradient-to-b from-rose-500 to-rose-700 text-white'
                    : 'border-slate-400 bg-slate-200 text-slate-500'
                }`}
              >
                CH1
              </button>
              <RotaryKnob
                label={formatVoltsDivShort(channels.CH1.voltsPerDiv)}
                size="lg"
                angleDeg={OWON_VOLTS_DIV_STEPS.indexOf(channels.CH1.voltsPerDiv) * 32 - 90}
                title="CH1 VOLTS/DIV"
                accent="ch1"
                onStep={(dir) =>
                  onChangeChannel('CH1', {
                    voltsPerDiv: nextStep(OWON_VOLTS_DIV_STEPS, channels.CH1.voltsPerDiv, dir),
                  })
                }
              />
            </div>

            {/* CH2 Column */}
            <div className="flex flex-col items-center justify-between py-1 px-0.5 border-r border-sky-300/70 bg-gradient-to-b from-[#eef3f9] to-[#dbe5f0]">
              <RotaryKnob
                label="Pos"
                size="sm"
                angleDeg={channels.CH2.offsetDiv * 35}
                title="CH2 Vertical Position"
                accent="ch2"
                onStep={(dir) => onChangeChannel('CH2', { offsetDiv: Number((channels.CH2.offsetDiv + dir * 0.5).toFixed(1)) })}
              />
              <button
                type="button"
                onClick={() => {
                  onChangeChannel('CH2', { enabled: !channels.CH2.enabled });
                  setActiveMenu('ch2');
                }}
                className={`w-[38px] h-[16px] rounded-[3px] border text-[7.5px] font-black cursor-pointer shadow-sm ${
                  channels.CH2.enabled
                    ? 'border-amber-600 bg-gradient-to-b from-amber-300 to-yellow-500 text-slate-900'
                    : 'border-slate-400 bg-slate-200 text-slate-500'
                }`}
              >
                CH2
              </button>
              <RotaryKnob
                label={formatVoltsDivShort(channels.CH2.voltsPerDiv)}
                size="lg"
                angleDeg={OWON_VOLTS_DIV_STEPS.indexOf(channels.CH2.voltsPerDiv) * 32 - 90}
                title="CH2 VOLTS/DIV"
                accent="ch2"
                onStep={(dir) =>
                  onChangeChannel('CH2', {
                    voltsPerDiv: nextStep(OWON_VOLTS_DIV_STEPS, channels.CH2.voltsPerDiv, dir),
                  })
                }
              />
            </div>

            {/* Horizontal Column */}
            <div className="flex flex-col items-center justify-between py-1 px-0.5 border-r border-blue-500/40 bg-gradient-to-b from-[#7cb2e4] to-[#4f92d2]">
              <RotaryKnob
                label="H Pos"
                size="sm"
                angleDeg={horizOffsetDiv * 28}
                title="Horizontal Position"
                accent="horiz"
                onStep={(dir) => setHorizOffsetDiv((v) => Math.max(-4, Math.min(4, Number((v + dir * 0.5).toFixed(1)))))}
              />
              <button
                type="button"
                onClick={() => setActiveMenu('horiz')}
                className="w-[40px] h-[16px] rounded-[3px] border border-blue-900/60 bg-gradient-to-b from-blue-600 to-blue-800 text-white text-[7px] font-black cursor-pointer shadow-sm"
              >
                HORIZ
              </button>
              <RotaryKnob
                label={activeTimeDivLabel}
                size="lg"
                angleDeg={OWON_TIME_DIV_STEPS.findIndex((o) => o.value >= timePerDivSec) * 26 - 110}
                title="Horizontal SEC/DIV"
                accent="horiz"
                onStep={(dir) =>
                  onChangeTimePerDivSec(
                    nextStep(
                      OWON_TIME_DIV_STEPS.map((o) => o.value),
                      timePerDivSec,
                      dir,
                    ),
                  )
                }
              />
            </div>

            {/* Trigger Column */}
            <div className="flex flex-col items-center justify-between py-1 px-0.5 bg-gradient-to-b from-[#5c9ede] to-[#3178bf]">
              <button
                type="button"
                onClick={() => {
                  setActiveMenu('trigger');
                  setShowTrigPopup((v) => !v);
                }}
                className="w-[42px] h-[16px] rounded-full border border-blue-900/50 bg-gradient-to-b from-slate-100 to-slate-300 text-[6.5px] font-black text-slate-900 cursor-pointer shadow-sm"
              >
                Trig
              </button>
              <RotaryKnob
                label={`${triggerLevelV.toFixed(1)}V`}
                size="sm"
                angleDeg={triggerLevelV * 24}
                title="Trigger Level"
                accent="trig"
                onStep={(dir) => onChangeTriggerLevelV(Number((triggerLevelV + dir * 0.25).toFixed(2)))}
              />
              <div className="flex flex-col gap-1 w-full px-1">
                <button
                  type="button"
                  onClick={handleTrig50}
                  className="h-[15px] rounded-full border border-blue-900/40 bg-gradient-to-b from-white to-slate-200 text-[6.5px] font-black text-slate-900 cursor-pointer"
                >
                  50%
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (onForceTrigger) onForceTrigger();
                    else onRun();
                    showToast('Forced trigger');
                  }}
                  className="h-[15px] rounded-full border border-blue-900/40 bg-gradient-to-b from-white to-slate-200 text-[6.5px] font-black text-slate-900 cursor-pointer"
                >
                  Force
                </button>
              </div>
            </div>
          </div>

          {/* Bottom Metal BNC Jacks & PROBE COMP Calibration Lug */}
          <div className="shrink-0 flex items-end justify-between px-1.5 pt-0.5">
            <BncJack
              label="CH1"
              ringColor={OWON_TRACE_COLORS.CH1}
              active={activePickBnc === 'CH1'}
              subtitle={ch1Label}
              onClick={onClickBnc ? () => onClickBnc('CH1') : undefined}
            />
            <BncJack
              label="CH2"
              ringColor={OWON_TRACE_COLORS.CH2}
              active={activePickBnc === 'CH2'}
              subtitle={ch2Label}
              onClick={onClickBnc ? () => onClickBnc('CH2') : undefined}
            />
            <BncJack
              label="EXT TRIG"
              ringColor="#38bdf8"
              subtitle="400V"
              onClick={onClickBnc ? () => onClickBnc('EXT') : undefined}
            />
            <button
              type="button"
              onClick={onToggleProbeComp}
              disabled={!onToggleProbeComp}
              aria-pressed={probeCompEnabled}
              title="Toggle genuine 1 kHz 5 Vpp square-wave probe compensation signal"
              className={`flex flex-col items-center gap-0.5 px-1.5 py-0.5 rounded border transition-colors ${
                probeCompEnabled
                  ? 'border-sky-600 bg-sky-200/80 text-sky-950'
                  : 'border-slate-400/70 bg-white/70 text-slate-700 hover:bg-sky-50'
              } ${onToggleProbeComp ? 'cursor-pointer' : 'cursor-default'}`}
            >
              <span className="text-[6px] font-black uppercase tracking-tight leading-none">
                Probe Comp
              </span>
              <span className="w-[10px] h-[12px] rounded-sm border border-slate-500 bg-slate-800 flex items-center justify-center">
                <span className={`w-[2px] h-[7px] ${probeCompEnabled ? 'bg-amber-300' : 'bg-slate-400'}`} />
              </span>
              <span className="text-[6px] font-mono font-bold leading-none">5V 1kHz</span>
            </button>
          </div>
        </div>
      </div>

      {/* Benchtop Rubber Feet */}
      <div className="shrink-0 flex justify-between px-8 h-[4px] pointer-events-none">
        <div className="w-8 h-full rounded-b-sm bg-slate-900/90" />
        <div className="w-8 h-full rounded-b-sm bg-slate-900/90" />
      </div>
    </div>
  );
}
