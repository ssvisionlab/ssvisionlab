import { useMemo, useState } from 'react';
import {
  Activity,
  Download,
  Filter,
  Maximize2,
  Play,
  RefreshCw,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  formatEngineeringValue,
  formatLogicChannelLabel,
  type LogicTrackSeries,
} from '../../core/api/simulateClient';

/**
 * Channel color palette matching the user's PGY-LA-EMBD Timing PlotView reference image.
 */
export const KINGST_CHANNEL_COLORS: readonly string[] = [
  '#145a00', // CH0 - deep green
  '#8b2fc9', // CH1 - purple
  '#a67c00', // CH2 - ochre brown
  '#1e88e5', // CH3 - bright blue
  '#008080', // CH4 - teal
  '#4a7fd4', // CH5 - cornflower blue
  '#ec407a', // CH6 - magenta pink
  '#4840b8', // CH7 - indigo
  '#6b7b2f', // CH8 - olive
  '#e040c8', // CH9 - orchid pink
  '#d84315', // CH10 - burnt orange
  '#00838f', // CH11 - cyan dark
  '#2e7d32', // CH12 - forest green
  '#c62828', // CH13 - crimson
  '#5e35b1', // CH14 - deep violet
  '#37474f', // CH15 - blue grey
];

/** Preserved alias so existing importers stay compatible. */
export const SALEAE_CHANNEL_COLORS: readonly string[] = KINGST_CHANNEL_COLORS;

const THRESHOLD_PRESETS = ['1.2V CMOS', '1.8V CMOS', '3.3V CMOS', '5.0V TTL'] as const;

export interface LogicAnalyzerFaceplateProps {
  tracks: readonly LogicTrackSeries[];
  dtSec?: number;
  timePerDivSec?: number;
  onChangeTimePerDivSec?: (sec: number) => void;
  timeDivOptions?: ReadonlyArray<{ label: string; value: number }>;
  onCapture?: () => void;
  sourceTag?: 'KERNEL' | 'LOCAL' | 'IDLE';
  compact?: boolean;
  className?: string;
  activePickChannel?: number | null;
  onPickChannel?: (channelIndex: number) => void;
}

interface TrackStats {
  edges: number;
  highPct: number | null;
  freqHz: number | null;
  latest: '0' | '1' | 'Z';
}

function computeTrackStats(states: readonly ('0' | '1' | 'Z')[], dtSec: number): TrackStats {
  if (states.length === 0) {
    return { edges: 0, highPct: null, freqHz: null, latest: 'Z' };
  }
  let edges = 0;
  let rising = 0;
  let highCount = 0;
  let firstRise = -1;
  let lastRise = -1;
  for (let i = 0; i < states.length; i++) {
    if (states[i] === '1') highCount++;
    if (i > 0 && states[i] !== states[i - 1]) {
      edges++;
      if (states[i] === '1' && states[i - 1] === '0') {
        rising++;
        if (firstRise < 0) firstRise = i;
        lastRise = i;
      }
    }
  }
  let freqHz: number | null = null;
  if (rising >= 2 && lastRise > firstRise && dtSec > 0) {
    const periodSamples = (lastRise - firstRise) / (rising - 1);
    const periodSec = periodSamples * dtSec;
    if (periodSec > 0) freqHz = 1 / periodSec;
  }
  return {
    edges,
    highPct: Math.round((highCount / states.length) * 100),
    freqHz,
    latest: states[states.length - 1],
  };
}

function buildTrackSvgPath(
  states: readonly ('0' | '1' | 'Z')[],
  width: number,
  height: number,
): string {
  if (states.length === 0) return '';
  const yHigh = 3;
  const yLow = height - 3;
  const yMid = height / 2;
  const segW = width / Math.max(1, states.length);
  const parts: string[] = [];
  for (let i = 0; i < states.length; i++) {
    const x0 = i * segW;
    const x1 = (i + 1) * segW;
    const y = states[i] === '1' ? yHigh : states[i] === '0' ? yLow : yMid;
    if (i === 0) {
      parts.push(`M ${x0.toFixed(1)} ${y.toFixed(1)} L ${x1.toFixed(1)} ${y.toFixed(1)}`);
    } else {
      const prev = states[i - 1];
      const prevY = prev === '1' ? yHigh : prev === '0' ? yLow : yMid;
      parts.push(
        `${prevY !== y ? `L ${x0.toFixed(1)} ${y.toFixed(1)} ` : ''}L ${x1.toFixed(1)} ${y.toFixed(1)}`,
      );
    }
  }
  return parts.join(' ');
}

function exportTracksCsv(tracks: readonly LogicTrackSeries[], dtSec: number) {
  if (tracks.length === 0) return;
  const maxLen = Math.max(...tracks.map((t) => t.states.length));
  const header = ['Time(s)', ...tracks.map((t, i) => `CH${i}_${t.label.replace(/[,\s]+/g, '_')}`)];
  const rows: string[] = [header.join(',')];
  for (let i = 0; i < maxLen; i++) {
    const t = (i * dtSec).toExponential(4);
    rows.push([t, ...tracks.map((tr) => tr.states[i] ?? '')].join(','));
  }
  const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'kingst_la1010_capture.csv';
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Compact hardware pod matching the user's attached **Kingst LA1010** photo
 * (brushed aluminum body, dark charcoal endcaps, red/black D-logo banner,
 * Status LED, sample-rate spec legend, and live 2×10 CH0–CH15/GND/PWM header).
 */
function KingstLa1010Pod({
  activeCount,
  activeChannelIndices,
  selectedIndex,
  activePickChannel = null,
  onSelectChannel,
  compact = false,
}: {
  activeCount: number;
  activeChannelIndices: Set<number>;
  selectedIndex: number | null;
  activePickChannel?: number | null;
  onSelectChannel: (idx: number) => void;
  compact?: boolean;
}) {
  const rows = [0, 1, 2, 3, 4, 5, 6, 7];

  return (
    <div
      data-testid="kingst-la1010-pod"
      className={`shrink-0 flex flex-col justify-between rounded-[10px] border-t-[4px] border-b-[4px] border-[#26292e] bg-gradient-to-b from-[#d8dadf] via-[#c7cace] to-[#b5b8bd] shadow-[inset_0_1px_0_rgba(255,255,255,0.7),0_3px_10px_rgba(0,0,0,0.35)] overflow-hidden select-none ${
        compact ? 'w-[178px] p-1.5' : 'w-[218px] p-2'
      }`}
    >
      {/* Top Curved Dark Charcoal Kingst LA1010 Banner */}
      <div className="rounded-[5px] bg-[#2a2d32] px-2 py-1.5 text-white border border-[#1a1d21] shadow-inner">
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="inline-flex items-center justify-center w-5 h-4 rounded-[4px] bg-[#c83226] text-[9px] font-black text-white shadow-sm shrink-0">
              D
            </span>
            <span className="text-[12px] font-extrabold tracking-wide leading-none">
              LA1010
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <span
              className={`w-2 h-2 rounded-full border border-black/50 ${
                activeCount > 0
                  ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]'
                  : 'bg-[#6b7280]'
              }`}
            />
            <span className="text-[7px] font-bold text-[#ef4444]">Status</span>
          </div>
        </div>
        <div className="text-[7.5px] italic text-slate-200 mt-0.5 leading-none">
          Kingst Logic Analyzer
        </div>
      </div>

      {/* Main Silver Label Face: Waveform Specs (Left) + 2×10 Pin Header (Right) */}
      <div className="mt-1.5 flex-1 min-h-0 grid grid-cols-[minmax(0,1fr)_auto] gap-1.5 items-stretch">
        {/* Left: Decorative stacked waveforms + specs */}
        <div className="flex flex-col justify-between min-w-0 overflow-hidden py-0.5">
          <svg viewBox="0 0 80 34" className="w-full h-8 shrink-0" aria-hidden="true">
            <path d="M0 7 H6 V2 H12 V7 H18 V2 H24 V7 H30 V2 H36 V7 H42 V2 H48 V7 H54 V2 H60 V7 H66 V2 H72 V7 H80" fill="none" stroke="#c83226" strokeWidth="1.2" />
            <path d="M0 15 H12 V10 H24 V15 H36 V10 H48 V15 H60 V10 H72 V15 H80" fill="none" stroke="#1f2937" strokeWidth="1.2" />
            <path d="M0 23 H20 V18 H40 V23 H60 V18 H80" fill="none" stroke="#1f2937" strokeWidth="1.2" />
            <path d="M0 31 H28 V26 H56 V31 H80" fill="none" stroke="#c83226" strokeWidth="1.2" />
          </svg>
          <div className="min-w-0 overflow-hidden font-mono text-[5.5px] leading-[1.6] whitespace-nowrap text-[#1f2937] font-semibold">
            <div>100M@3CH / 50M@6CH</div>
            <div>32M@9CH / 16M@16CH</div>
            <div className="text-[#4b5563] mt-0.5">Range: -50~+50V</div>
          </div>
        </div>

        {/* Right: Interactive 2×10 Pin Header (CH0-CH7 | CH8-CH15 | GND | PWM) */}
        <div className="rounded-[3px] border border-[#374151] bg-[#d1d5db] px-1 py-0.5 font-mono text-[6.5px] font-bold text-[#111827] leading-none flex flex-col justify-center gap-[2px]">
          {rows.map((r) => {
            const leftIdx = r;
            const rightIdx = r + 8;
            const leftOn = activeChannelIndices.has(leftIdx);
            const rightOn = activeChannelIndices.has(rightIdx);
            const leftColor = KINGST_CHANNEL_COLORS[leftIdx];
            const rightColor = KINGST_CHANNEL_COLORS[rightIdx];
            return (
              <div key={r} className="grid grid-cols-[20px_7px_7px_22px] items-center gap-[2px]">
                <span className="text-right truncate">{`CH${leftIdx}`}</span>
                <button
                  type="button"
                  title={activePickChannel === leftIdx ? `Cancel CH${leftIdx} assignment` : `Assign or highlight CH${leftIdx}`}
                  onClick={() => onSelectChannel(leftIdx)}
                  style={{
                    backgroundColor: leftOn ? leftColor : '#b91c1c',
                    opacity: leftOn || activePickChannel === leftIdx ? 1 : 0.45,
                  }}
                  className={`w-[6.5px] h-[6.5px] rounded-[1px] border cursor-pointer p-0 ${
                    activePickChannel === leftIdx
                      ? 'border-white ring-2 ring-amber-400 animate-pulse'
                      : selectedIndex === leftIdx
                        ? 'border-white ring-1 ring-sky-400'
                        : 'border-black/40'
                  }`}
                />
                <button
                  type="button"
                  title={activePickChannel === rightIdx ? `Cancel CH${rightIdx} assignment` : `Assign or highlight CH${rightIdx}`}
                  onClick={() => onSelectChannel(rightIdx)}
                  style={{
                    backgroundColor: rightOn ? rightColor : '#b91c1c',
                    opacity: rightOn || activePickChannel === rightIdx ? 1 : 0.45,
                  }}
                  className={`w-[6.5px] h-[6.5px] rounded-[1px] border cursor-pointer p-0 ${
                    activePickChannel === rightIdx
                      ? 'border-white ring-2 ring-amber-400 animate-pulse'
                      : selectedIndex === rightIdx
                        ? 'border-white ring-1 ring-sky-400'
                        : 'border-black/40'
                  }`}
                />
                <span className="text-left truncate">{`CH${rightIdx}`}</span>
              </div>
            );
          })}
          {/* GND row */}
          <div className="grid grid-cols-[20px_7px_7px_22px] items-center gap-[2px] pt-[1px] border-t border-black/20">
            <span className="text-right text-[5.8px]">GND</span>
            <span className="w-[6.5px] h-[6.5px] rounded-[1px] bg-[#111827] border border-black/50" />
            <span className="w-[6.5px] h-[6.5px] rounded-[1px] bg-[#111827] border border-black/50" />
            <span className="text-left text-[5.8px]">GND</span>
          </div>
          {/* PWM1 / PWM2 row */}
          <div className="grid grid-cols-[20px_7px_7px_22px] items-center gap-[2px]">
            <span className="text-right text-[5.5px]">PWM1</span>
            <span className="w-[6.5px] h-[6.5px] rounded-[1px] bg-[#b91c1c]/80 border border-black/40" />
            <span className="w-[6.5px] h-[6.5px] rounded-[1px] bg-[#b91c1c]/80 border border-black/40" />
            <span className="text-left text-[5.5px]">PWM2</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Reusable **Kingst LA1010** Logic Analyzer faceplate paired with the
 * **PGY-LA-EMBD Timing PlotView** display matching both user-supplied reference photos:
 * - Sky-blue toolbar & bottom status bar
 * - Orange-framed `Timing PlotView` with mint-green `Full wfm` overview minimap
 * - White timing grid with dashed vertical lines & exact colored CH0–CH15 pill badges
 * - Live Kingst LA1010 hardware pod with Status LED and 2×10 pin header matrix
 * - Real zoom, pan, threshold selector, edge/duty/freq stats, and CSV export
 */
export function LogicAnalyzerFaceplate({
  tracks,
  dtSec = 0.0001,
  timePerDivSec,
  onChangeTimePerDivSec,
  timeDivOptions,
  onCapture,
  sourceTag = 'IDLE',
  compact = false,
  className = '',
  activePickChannel = null,
  onPickChannel,
}: LogicAnalyzerFaceplateProps) {
  const [threshold, setThreshold] = useState<(typeof THRESHOLD_PRESETS)[number]>('5.0V TTL');
  const [zoom, setZoom] = useState<number>(1);
  const [panFrac, setPanFrac] = useState<number>(0); // 0..1 start offset inside full capture
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showPod, setShowPod] = useState<boolean>(true);
  const [showOnlyActive, setShowOnlyActive] = useState<boolean>(false);

  const visibleTracks = useMemo(() => {
    if (!showOnlyActive) return tracks;
    return tracks.filter((t) => {
      for (let i = 1; i < t.states.length; i++) {
        if (t.states[i] !== t.states[i - 1]) return true;
      }
      return false;
    });
  }, [tracks, showOnlyActive]);

  const maxSamples = useMemo(
    () => Math.max(0, ...tracks.map((t) => t.states.length)),
    [tracks],
  );
  const windowFraction = 1 / Math.max(1, zoom);
  const clampedStartFrac = Math.min(Math.max(0, panFrac), Math.max(0, 1 - windowFraction));

  const slicedTracks = useMemo(
    () =>
      visibleTracks.map((tr) => {
        const len = tr.states.length;
        const winCount = len > 0 ? Math.max(2, Math.round(len / zoom)) : 0;
        const startIdx = len > 0 ? Math.min(Math.max(0, Math.round(clampedStartFrac * len)), Math.max(0, len - winCount)) : 0;
        const sliced = winCount > 0 ? tr.states.slice(startIdx, startIdx + winCount) : [];
        const fullIdx = tracks.findIndex((x) => x.id === tr.id);
        const color = KINGST_CHANNEL_COLORS[(fullIdx >= 0 ? fullIdx : 0) % KINGST_CHANNEL_COLORS.length];
        return {
          ...tr,
          color,
          chIndex: fullIdx >= 0 ? fullIdx : 0,
          visibleStates: sliced,
          stats: computeTrackStats(sliced, dtSec),
        };
      }),
    [visibleTracks, tracks, zoom, clampedStartFrac, dtSec],
  );

  const activeChannelIndices = useMemo(() => {
    const s = new Set<number>();
    tracks.forEach((_, idx) => s.add(idx));
    return s;
  }, [tracks]);

  const selectedTrack =
    slicedTracks.find((t) => t.id === selectedId) || slicedTracks[0] || null;

  const totalCaptureSec =
    maxSamples > 0 && dtSec > 0 ? maxSamples * dtSec : (timePerDivSec ?? 0.001) * 10;
  const viewStartSec = totalCaptureSec * clampedStartFrac;
  const viewDurationSec = totalCaptureSec * windowFraction;
  const rowH = compact ? 22 : 26;

  const handleMinimapScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickFrac = (e.clientX - rect.left) / Math.max(1, rect.width);
    const centered = clickFrac - windowFraction / 2;
    setPanFrac(Math.min(Math.max(0, centered), Math.max(0, 1 - windowFraction)));
  };

  return (
    <div
      data-testid="kingst-la1010-analyzer"
      className={`min-h-0 min-w-0 flex flex-col rounded-[6px] border border-[#0284c7] bg-[#f8fafc] overflow-hidden shadow-md ${className}`}
    >
      {/* PGY-LA-EMBD Sky-Blue Top Toolbar */}
      <div className="shrink-0 h-8 px-2 bg-[#169be6] border-b border-[#0284c7] flex items-center justify-between gap-2 text-white overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 font-sans text-[11px] font-bold tracking-tight">
            <Activity size={13} className="text-white" />
            <span>Kingst LA1010</span>
            <span className="hidden sm:inline font-normal text-sky-100 text-[10px]">
              | Timing PlotView
            </span>
          </div>
          <div className="hidden md:flex items-center gap-2 text-[9.5px] text-sky-50 pl-2 border-l border-white/25 font-sans">
            <button
              type="button"
              onClick={() => setShowPod((v) => !v)}
              className="px-1.5 py-0.5 rounded bg-white/15 hover:bg-white/25 text-white border-none text-[9px] font-semibold cursor-pointer"
            >
              {showPod ? 'Hide Pod' : 'Show Pod'}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <select
            aria-label="Logic threshold voltage"
            value={threshold}
            onChange={(e) => setThreshold(e.target.value as (typeof THRESHOLD_PRESETS)[number])}
            className="h-5 px-1 rounded-[3px] bg-white/95 text-[#0f172a] border border-sky-700/40 text-[9px] font-mono font-semibold outline-none cursor-pointer"
          >
            {THRESHOLD_PRESETS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          {timeDivOptions && onChangeTimePerDivSec && (
            <select
              aria-label="Logic analyzer timebase"
              value={timePerDivSec}
              onChange={(e) => onChangeTimePerDivSec(Number(e.target.value))}
              className="h-5 px-1 rounded-[3px] bg-white/95 text-[#0f172a] border border-sky-700/40 text-[9px] font-mono font-semibold outline-none cursor-pointer"
            >
              {timeDivOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}/div
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            title="Filter channels with edges only"
            aria-pressed={showOnlyActive}
            onClick={() => setShowOnlyActive((v) => !v)}
            className={`h-5 w-5 rounded-[3px] border flex items-center justify-center cursor-pointer ${
              showOnlyActive
                ? 'bg-amber-300 border-amber-500 text-slate-900'
                : 'bg-white/15 hover:bg-white/25 border-white/25 text-white'
            }`}
          >
            <Filter size={10} />
          </button>

          <button
            type="button"
            aria-label="Zoom out timeline"
            onClick={() => setZoom((z) => Math.max(1, Number((z / 2).toFixed(2))))}
            className="h-5 w-5 rounded-[3px] bg-white/15 hover:bg-white/25 border border-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            <ZoomOut size={10} />
          </button>
          <button
            type="button"
            aria-label="Zoom in timeline"
            onClick={() => setZoom((z) => Math.min(16, z * 2))}
            className="h-5 w-5 rounded-[3px] bg-white/15 hover:bg-white/25 border border-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            <ZoomIn size={10} />
          </button>
          <button
            type="button"
            aria-label="Fit full waveform"
            title="Fit full waveform"
            onClick={() => {
              setZoom(1);
              setPanFrac(0);
            }}
            className="h-5 w-5 rounded-[3px] bg-white/15 hover:bg-white/25 border border-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            <Maximize2 size={10} />
          </button>

          <button
            type="button"
            disabled={tracks.length === 0}
            onClick={() => exportTracksCsv(tracks, dtSec)}
            title="Export captured digital channels as CSV"
            className="h-5 px-1.5 rounded-[3px] bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[9px] font-mono font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
          >
            <Download size={9} />
            CSV
          </button>

          {onCapture && (
            <button
              type="button"
              onClick={onCapture}
              className="h-5 px-2 rounded-[3px] bg-[#16a34a] hover:bg-[#15803d] border border-white/40 text-white text-[9px] font-mono font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Play size={9} />
              Capture
            </button>
          )}
        </div>
      </div>

      {/* Main Content Area: Optional Kingst LA1010 Hardware Pod + Orange-Framed Timing PlotView */}
      <div className="flex-1 min-h-0 p-1.5 flex gap-2 bg-[#f1f5f9] overflow-hidden">
        {showPod && (
          <KingstLa1010Pod
            compact={compact}
            activeCount={tracks.length}
            activeChannelIndices={activeChannelIndices}
            selectedIndex={selectedTrack?.chIndex ?? null}
            activePickChannel={activePickChannel}
            onSelectChannel={(idx) => {
              const target = tracks[idx];
              if (target) setSelectedId(target.id);
              onPickChannel?.(idx);
            }}
          />
        )}

        {/* Orange-framed PGY-LA-EMBD Timing PlotView Display */}
        <div className="relative flex-1 min-w-0 min-h-0 rounded-[4px] border border-[#f59e0b] bg-white p-1.5 flex flex-col gap-1 overflow-hidden">
          <div className="shrink-0 flex items-center justify-between gap-2 px-0.5">
            <span className="text-[9.5px] font-bold text-[#d97706] tracking-tight flex items-center gap-1">
              <span>Timing PlotView</span>
              {selectedTrack && (
                <span className="ml-1 font-mono font-semibold text-slate-600">
                  · {formatLogicChannelLabel(`CH${selectedTrack.chIndex + 1}`, selectedTrack.label)}:{' '}
                  {selectedTrack.stats.edges} edges
                  {selectedTrack.stats.highPct !== null ? ` · ${selectedTrack.stats.highPct}% duty` : ''}
                  {selectedTrack.stats.freqHz !== null
                    ? ` · ${formatEngineeringValue(selectedTrack.stats.freqHz, 'Hz')}`
                    : ''}
                </span>
              )}
            </span>
            <span className="text-[8.5px] font-mono text-slate-500 flex items-center gap-1 shrink-0">
              <SlidersHorizontal size={9} />
              {zoom}×
            </span>
          </div>

          {/* Mint-Green Full wfm Minimap Strip with Draggable/Clickable Blue Viewport Window */}
          <div className="shrink-0 flex items-center gap-1.5">
            <span className="w-[46px] shrink-0 h-4 rounded-[2px] bg-[#15803d] text-white text-[8px] font-bold flex items-center justify-center">
              Full wfm
            </span>
            <div className="flex-1 min-w-0 flex flex-col gap-[1px]">
              <div className="flex justify-between text-[7.5px] font-mono text-slate-500 tabular-nums leading-none">
                {[0, 0.25, 0.5, 0.75, 1].map((f) => (
                  <span key={f}>{formatEngineeringValue(totalCaptureSec * f, 's')}</span>
                ))}
              </div>
              <div
                onClick={handleMinimapScrub}
                title="Click to jump viewport window inside full capture"
                className="relative h-3.5 rounded-[2px] border border-[#15803d]/60 bg-[#9cf79c] overflow-hidden cursor-pointer"
              >
                {/* Minimap vertical tick divisions */}
                <div className="absolute inset-0 grid grid-cols-8 pointer-events-none">
                  {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                    <div key={i} className="border-r border-[#15803d]/30 last:border-r-0" />
                  ))}
                </div>
                {/* Bright blue active viewport marker */}
                <div
                  style={{
                    left: `${clampedStartFrac * 100}%`,
                    width: `${Math.max(2, windowFraction * 100)}%`,
                  }}
                  className="absolute top-0 bottom-0 bg-[#1d8cf8]/80 border border-[#0f4c81] rounded-[1px]"
                />
              </div>
            </div>
          </div>

          {/* White Timing Waveform Grid */}
          <div className="flex-1 min-h-0 flex flex-col border border-[#1e293b] rounded-[3px] bg-white overflow-hidden">
            <div className="flex-1 min-h-0 overflow-y-auto">
              {slicedTracks.length === 0 ? (
                <div className="h-full min-h-[76px] flex flex-col items-center justify-center px-4 text-center font-mono text-[10px] text-slate-500 gap-1">
                  <span>Kingst LA1010 armed · {threshold} threshold · -50~+50V tolerant.</span>
                  <span className="text-[9px] text-slate-400">
                    Toggle DUT digital inputs or click Capture to plot timing waveforms.
                  </span>
                </div>
              ) : (
                slicedTracks.map((track) => {
                  const isSelected = selectedTrack?.id === track.id;
                  return (
                    <div
                      key={track.id}
                      onClick={() => setSelectedId(track.id)}
                      style={{ height: `${rowH}px` }}
                      className={`flex items-center cursor-pointer transition-colors border-b border-slate-100 last:border-b-0 ${
                        isSelected ? 'bg-sky-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      {/* Solid Colored Channel Pill Badge (matching PGY-LA-EMBD CH1..CH10) */}
                      <div className="w-[52px] shrink-0 px-1 flex items-center justify-center">
                        <span
                          style={{ backgroundColor: track.color }}
                          className="w-full h-[15px] rounded-[2px] text-white text-[8px] font-bold font-mono flex items-center justify-center truncate px-1 shadow-xs"
                          title={`CH${track.chIndex + 1} · ${track.label}`}
                        >
                          {track.label.length <= 5 ? track.label : `CH${track.chIndex + 1}`}
                        </span>
                      </div>

                      {/* White Digital Waveform Plot with Dashed Vertical Gridlines */}
                      <div className="flex-1 min-w-0 h-full relative bg-white flex items-center">
                        <div className="pointer-events-none absolute inset-0 grid grid-cols-8">
                          {[0, 1, 2, 3, 4, 5, 6, 7].map((c) => (
                            <div
                              key={c}
                              className="border-r border-dashed border-slate-300/80 last:border-r-0"
                            />
                          ))}
                        </div>
                        {track.visibleStates.length > 0 && (
                          <svg
                            viewBox={`0 0 420 ${rowH}`}
                            preserveAspectRatio="none"
                            className="relative z-10 w-full h-full"
                          >
                            <path
                              d={buildTrackSvgPath(track.visibleStates, 420, rowH)}
                              fill="none"
                              stroke={track.color}
                              strokeWidth="1.45"
                            />
                          </svg>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Bottom Timestamp Axis */}
          <div className="shrink-0 pl-[52px] pr-1 flex justify-between text-[7.5px] font-mono text-slate-600 tabular-nums leading-none">
            {[0, 0.25, 0.5, 0.75, 1].map((f) => (
              <span key={f}>{formatEngineeringValue(viewStartSec + viewDurationSec * f, 's')}</span>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Sky-Blue Status Bar (matching PGY-LA-EMBD footer) */}
      <div className="shrink-0 h-5 px-2 bg-[#169be6] text-white font-mono text-[8.5px] flex items-center justify-between gap-2">
        <span className="truncate">
          LA1010 · {tracks.length}/16 CH · {threshold} · {sourceTag}
        </span>
        <span className="inline-flex items-center gap-1 text-[#fde047] font-bold shrink-0">
          {tracks.length > 0 ? (
            <>
              <RefreshCw size={8} className="hidden" />
              <span>Analysis completed..</span>
            </>
          ) : (
            <span className="text-sky-100">Ready</span>
          )}
        </span>
      </div>
    </div>
  );
}
