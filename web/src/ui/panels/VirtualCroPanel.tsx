import React, { useEffect, useMemo, useRef } from 'react';
import {
  Play,
  Square,
  Crosshair,
  RefreshCw,
  AlertTriangle,
  OctagonAlert,
} from 'lucide-react';
import {
  CRO_CHANNEL_COLORS,
  type CroChannelId,
  type CroCoupling,
  type SimulationDiagnostic,
  applyChannelCoupling,
  computeWaveformMetrics,
  findCroTriggerStartIndex,
  formatEngineeringValue,
} from '../../core/api/simulateClient';
import {
  clearDmmReading,
  runLabSimulationRequest,
  updateCroChannel,
  updateCroSettings,
  useLabInstruments,
} from './labInstrumentsStore';

const TIME_DIV_OPTIONS: ReadonlyArray<{ label: string; value: number }> = [
  { label: '50 µs', value: 5e-5 },
  { label: '100 µs', value: 1e-4 },
  { label: '250 µs', value: 2.5e-4 },
  { label: '500 µs', value: 5e-4 },
  { label: '1 ms', value: 1e-3 },
  { label: '2.5 ms', value: 2.5e-3 },
  { label: '5 ms', value: 5e-3 },
  { label: '10 ms', value: 1e-2 },
  { label: '50 ms', value: 5e-2 },
];

const VOLTS_DIV_OPTIONS: ReadonlyArray<number> = [0.2, 0.5, 1, 2, 5, 10];
const CHANNELS: readonly CroChannelId[] = ['CH1', 'CH2', 'CH3', 'CH4'];
const COUPLINGS: readonly CroCoupling[] = ['DC', 'AC', 'GND'];

interface VirtualCroPanelProps {
  workspace: any;
  mode: 'cro' | 'logic';
}

export const VirtualCroPanel: React.FC<VirtualCroPanelProps> = ({ workspace, mode }) => {
  const lab = useLabInstruments(workspace);
  const croCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const logicCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [croCanvasSize, setCroCanvasSize] = React.useState({ width: 0, height: 0 });

  const response = lab.lastResponse;
  const traces = response?.croTraces || [];
  const logicTracks = response?.logicTracks || [];
  const dtSec = response?.dtSec || (lab.cro.timePerDivSec * 10) / 239;
  const visibleSampleCount = Math.max(
    2,
    Math.min(
      response?.sampleCount || 240,
      Math.round((lab.cro.timePerDivSec * 10) / dtSec) + 1
    )
  );

  // Trigger initial capture or refresh when timebase changes while running
  useEffect(() => {
    if (!workspace) return;
    if (!lab.lastResponse || lab.cro.runMode === 'run' || lab.cro.singleArmed) {
      void runLabSimulationRequest(workspace);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace, lab.cro.timePerDivSec, lab.cro.singleArmed]);

  // Trigger alignment index on selected trigger source
  const triggerStartIndex = useMemo(() => {
    const srcTrace = traces.find((t) => t.channel === lab.cro.triggerSource) || traces[0];
    if (!srcTrace || srcTrace.samples.length < 4) return 0;
    const coupled = applyChannelCoupling(
      srcTrace.samples,
      lab.cro.channels[srcTrace.channel].coupling,
      dtSec
    );
    return findCroTriggerStartIndex(
      coupled,
      lab.cro.triggerLevelV,
      lab.cro.triggerEdge,
      visibleSampleCount
    );
  }, [traces, lab.cro.triggerSource, lab.cro.triggerLevelV, lab.cro.triggerEdge, lab.cro.channels, dtSec, visibleSampleCount]);

  const activeMetrics = useMemo(() => {
    const tr = traces.find((t) => t.channel === lab.cro.triggerSource && lab.cro.channels[t.channel].enabled)
      || traces.find((t) => lab.cro.channels[t.channel].enabled);
    if (!tr) return null;
    const coupled = applyChannelCoupling(tr.samples, lab.cro.channels[tr.channel].coupling, dtSec)
      .slice(triggerStartIndex, triggerStartIndex + visibleSampleCount);
    return {
      channel: tr.channel,
      color: tr.color,
      metrics: computeWaveformMetrics(coupled, dtSec),
    };
  }, [traces, lab.cro.triggerSource, lab.cro.channels, dtSec, triggerStartIndex, visibleSampleCount]);

  useEffect(() => {
    if (mode !== 'cro') return;
    const canvasHost = croCanvasRef.current?.parentElement;
    if (!canvasHost) return;
    const updateSize = () => {
      const { width, height } = canvasHost.getBoundingClientRect();
      setCroCanvasSize((current) =>
        current.width === width && current.height === height ? current : { width, height }
      );
    };
    const observer = new ResizeObserver(updateSize);
    observer.observe(canvasHost);
    updateSize();
    return () => observer.disconnect();
  }, [mode]);

  // Draw High-DPI Virtual CRO CRT/DSO Canvas
  useEffect(() => {
    if (mode !== 'cro') return;
    const canvas = croCanvasRef.current;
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

    // Dark CRT/DSO Background
    ctx.fillStyle = '#0B1120';
    ctx.fillRect(0, 0, w, h);

    // 10 x 8 Graticule
    const cols = 10;
    const rows = 8;
    ctx.strokeStyle = '#172338';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 1; c < cols; c++) {
      const x = Math.round((w * c) / cols) + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let r = 1; r < rows; r++) {
      const y = Math.round((h * r) / rows) + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();

    // Center Crosshair Axes + minor ticks
    const midX = Math.round(w / 2) + 0.5;
    const midY = Math.round(h / 2) + 0.5;
    ctx.strokeStyle = '#253552';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.moveTo(midX, 0);
    ctx.lineTo(midX, h);
    ctx.stroke();

    const pxPerDivX = w / cols;
    const pxPerDivY = h / rows;

    if (lab.cro.xyMode) {
      // X-Y Lissajous mode (CH1 = X, CH2 = Y)
      const ch1 = traces.find((t) => t.channel === 'CH1');
      const ch2 = traces.find((t) => t.channel === 'CH2');
      if (ch1 && ch2) {
        const s1 = applyChannelCoupling(ch1.samples, lab.cro.channels.CH1.coupling, dtSec)
          .slice(triggerStartIndex, triggerStartIndex + visibleSampleCount);
        const s2 = applyChannelCoupling(ch2.samples, lab.cro.channels.CH2.coupling, dtSec)
          .slice(triggerStartIndex, triggerStartIndex + visibleSampleCount);
        const vDivX = lab.cro.channels.CH1.voltsPerDiv;
        const vDivY = lab.cro.channels.CH2.voltsPerDiv;
        const n = Math.min(s1.length, s2.length);
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const x = midX + (s1[i] / vDivX) * pxPerDivX;
          const y = midY - (s2[i] / vDivY) * pxPerDivY;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      } else {
        ctx.fillStyle = '#64748B';
        ctx.font = '11px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('X-Y mode requires CH1 & CH2 traces', midX, midY - 6);
      }
      return;
    }

    // Trigger level indicator line
    const trigCfg = lab.cro.channels[lab.cro.triggerSource];
    const trigY = midY - (lab.cro.triggerLevelV / trigCfg.voltsPerDiv + trigCfg.offsetDiv) * pxPerDivY;
    if (trigY >= 0 && trigY <= h) {
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = `${CRO_CHANNEL_COLORS[lab.cro.triggerSource]}66`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, trigY);
      ctx.lineTo(w, trigY);
      ctx.stroke();
      ctx.restore();
    }

    // Render CH1..CH4 traces
    for (const tr of traces) {
      const chCfg = lab.cro.channels[tr.channel];
      if (!chCfg.enabled || tr.samples.length === 0) continue;
      const coupled = applyChannelCoupling(tr.samples, chCfg.coupling, dtSec)
        .slice(triggerStartIndex, triggerStartIndex + visibleSampleCount);
      const count = coupled.length;
      if (count < 2) continue;

      ctx.strokeStyle = tr.color;
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const sample = coupled[i];
        const x = (i / (count - 1)) * w;
        const y = midY - (sample / chCfg.voltsPerDiv + chCfg.offsetDiv) * pxPerDivY;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }, [mode, traces, lab.cro, triggerStartIndex, visibleSampleCount, dtSec, lab.dockHeightPx, croCanvasSize]);

  // Draw High-DPI Logic Analyzer Canvas
  useEffect(() => {
    if (mode !== 'logic') return;
    const canvas = logicCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(200, Math.floor(rect.width));
    const h = Math.max(120, Math.floor(rect.height));
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#0B1120';
    ctx.fillRect(0, 0, w, h);

    const labelColW = 104;
    const plotW = Math.max(80, w - labelColW);

    // Timebase vertical grid lines
    const cols = 10;
    ctx.strokeStyle = '#172338';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 0; c <= cols; c++) {
      const x = Math.round(labelColW + (plotW * c) / cols) + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    ctx.stroke();

    const rows = Math.max(1, logicTracks.length);
    const rowH = h / rows;

    logicTracks.forEach((track, idx) => {
      const yTop = idx * rowH;
      const yHigh = yTop + Math.max(8, rowH * 0.24);
      const yLow = yTop + rowH - Math.max(8, rowH * 0.22);
      const yMid = (yHigh + yLow) / 2;

      // Track divider
      ctx.strokeStyle = '#18243a';
      ctx.beginPath();
      ctx.moveTo(0, Math.round(yTop + rowH) + 0.5);
      ctx.lineTo(w, Math.round(yTop + rowH) + 0.5);
      ctx.stroke();

      // Label
      ctx.fillStyle = track.color;
      ctx.font = '600 10.5px ui-monospace, monospace';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(track.label.slice(0, 13), 8, yMid);

      const start = traces.length > 0
        ? triggerStartIndex
        : Math.max(0, track.states.length - visibleSampleCount);
      const states = track.states.slice(start, start + visibleSampleCount);
      if (states.length === 0) return;

      ctx.strokeStyle = track.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < states.length; i++) {
        const x = labelColW + (i / Math.max(1, states.length - 1)) * plotW;
        const st = states[i];
        const y = st === '1' ? yHigh : st === '0' ? yLow : yMid;
        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          const prev = states[i - 1];
          const prevY = prev === '1' ? yHigh : prev === '0' ? yLow : yMid;
          if (prevY !== y) {
            ctx.lineTo(x, prevY);
          }
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    });

    if (logicTracks.length === 0) {
      ctx.fillStyle = '#64748B';
      ctx.font = '11px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('Place Logic Analyzer Probes or Digital Sources to capture timing tracks', labelColW + plotW / 2, h / 2);
    }
  }, [mode, logicTracks, traces.length, triggerStartIndex, visibleSampleCount, lab.dockHeightPx, lab.cro.timePerDivSec]);

  if (mode === 'logic') {
    return (
      <div ref={containerRef} className="@container flex-1 min-h-0 min-w-0 flex flex-col bg-[#080d18]">
        <div className="px-2.5 py-1.5 border-b border-[#1d2840] flex items-center justify-between gap-2 shrink-0 text-[10px]">
          <div className="flex items-center gap-2">
            <span className="font-bold uppercase tracking-wider text-emerald-300">Logic Analyzer</span>
            <span className="text-slate-400 font-mono tabular-nums">
              {logicTracks.length} {logicTracks.length === 1 ? 'track' : 'tracks'} ·{' '}
              {TIME_DIV_OPTIONS.find((o) => o.value === lab.cro.timePerDivSec)?.label || formatEngineeringValue(lab.cro.timePerDivSec, 's')}/div
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <select
              aria-label="Logic analyzer timebase"
              value={lab.cro.timePerDivSec}
              onChange={(e) => updateCroSettings({ timePerDivSec: Number(e.target.value) })}
              className="h-6 px-1.5 rounded bg-[#060a13] border border-[#1d2840] text-slate-200 font-mono text-[10px] outline-none"
            >
              {TIME_DIV_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}/div
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void runLabSimulationRequest(workspace)}
              className="h-6 px-2 rounded bg-[#162640] hover:bg-[#1d3356] border border-[#38BDF8]/40 text-[#38BDF8] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              Capture
            </button>
          </div>
        </div>
        <div className="flex-1 min-h-0 p-1.5">
          <canvas
            ref={logicCanvasRef}
            data-testid="logic-analyzer-canvas"
            className="w-full h-full block rounded border border-[#1d2840]"
          />
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="@container flex-1 min-h-0 min-w-0 flex flex-col bg-[#080d18]">
      {/* Live Readout Strip */}
      <div className="px-2.5 py-1 border-b border-[#1d2840] bg-[#060a13] flex flex-wrap items-center justify-between gap-2 shrink-0 text-[10px] font-mono tabular-nums">
        <div className="flex items-center gap-3">
          {activeMetrics ? (
            <>
              <span style={{ color: activeMetrics.color }} className="font-bold">
                {activeMetrics.channel}
              </span>
              <span className="text-slate-400">
                Vpp <span className="text-slate-100">{formatEngineeringValue(activeMetrics.metrics.vpp, 'V')}</span>
              </span>
              <span className="text-slate-400">
                Vrms <span className="text-slate-100">{formatEngineeringValue(activeMetrics.metrics.vrms, 'V')}</span>
              </span>
              <span className="text-slate-400">
                Freq{' '}
                <span className="text-slate-100">
                  {activeMetrics.metrics.freqHz !== null
                    ? formatEngineeringValue(activeMetrics.metrics.freqHz, 'Hz')
                    : 'DC / ---'}
                </span>
              </span>
              <span className="text-slate-400">
                Δt{' '}
                <span className="text-slate-100">
                  {activeMetrics.metrics.periodSec !== null
                    ? formatEngineeringValue(activeMetrics.metrics.periodSec, 's')
                    : '---'}
                </span>
              </span>
            </>
          ) : (
            <span className="text-slate-500">No active trace enabled</span>
          )}
        </div>

        {/* Run / Single / Stop + X-Y */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              updateCroSettings({ runMode: 'run', singleArmed: false });
              void runLabSimulationRequest(workspace);
            }}
            className={`h-5 px-2 rounded border text-[9.5px] font-sans font-semibold inline-flex items-center gap-1 cursor-pointer ${
              lab.cro.runMode === 'run'
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                : 'bg-[#0b1220] border-[#1d2840] text-slate-400 hover:text-white'
            }`}
          >
            <Play className="w-2.5 h-2.5" /> Run
          </button>
          <button
            type="button"
            onClick={() => {
              updateCroSettings({ runMode: 'single', singleArmed: true });
              void runLabSimulationRequest(workspace);
            }}
            className={`h-5 px-2 rounded border text-[9.5px] font-sans font-semibold inline-flex items-center gap-1 cursor-pointer ${
              lab.cro.runMode === 'single'
                ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                : 'bg-[#0b1220] border-[#1d2840] text-slate-400 hover:text-white'
            }`}
          >
            <Crosshair className="w-2.5 h-2.5" /> Single
          </button>
          <button
            type="button"
            onClick={() => {
              updateCroSettings({ runMode: 'stop', singleArmed: false });
              clearDmmReading();
            }}
            className={`h-5 px-2 rounded border text-[9.5px] font-sans font-semibold inline-flex items-center gap-1 cursor-pointer ${
              lab.cro.runMode === 'stop'
                ? 'bg-rose-500/20 border-rose-400/50 text-rose-300'
                : 'bg-[#0b1220] border-[#1d2840] text-slate-400 hover:text-white'
            }`}
          >
            <Square className="w-2.5 h-2.5" /> Stop
          </button>
          <button
            type="button"
            onClick={() => updateCroSettings({ xyMode: !lab.cro.xyMode })}
            className={`h-5 px-2 rounded border text-[9.5px] font-sans font-semibold cursor-pointer ${
              lab.cro.xyMode
                ? 'bg-sky-500/20 border-sky-400/50 text-sky-300'
                : 'bg-[#0b1220] border-[#1d2840] text-slate-400 hover:text-white'
            }`}
          >
            X-Y
          </button>
        </div>
      </div>

      {/* Main Split: Dark CRT Canvas + Compact Channel/Trigger Strip */}
      <div className="flex-1 min-h-0 min-w-0 flex flex-col overflow-auto @[760px]:flex-row @[760px]:overflow-hidden">
        <div className="min-h-[180px] min-w-[280px] w-full flex-1 p-1.5 @[760px]:min-w-0">
          <canvas
            ref={croCanvasRef}
            data-testid="virtual-cro-canvas"
            className="w-full h-full block rounded border border-[#1d2840]"
          />
        </div>

        {/* Right Compact Controls */}
        <div className="min-h-[180px] min-w-0 max-h-[220px] w-full shrink-0 border-t border-[#1d2840] bg-[#060a13] p-2 overflow-y-auto flex flex-col gap-2 text-[10px] @[760px]:min-h-0 @[760px]:max-h-none @[760px]:h-full @[760px]:w-[238px] @[760px]:border-l @[760px]:border-t-0">
          {/* Timebase & Trigger */}
          <div className="grid grid-cols-2 gap-1.5">
            <label className="flex flex-col gap-0.5">
              <span className="text-[9px] uppercase tracking-wider text-slate-500 font-semibold">Time/Div</span>
              <select
                aria-label="Time per division"
                value={lab.cro.timePerDivSec}
                onChange={(e) => updateCroSettings({ timePerDivSec: Number(e.target.value) })}
                className="h-6 px-1 rounded bg-[#0B1120] border border-[#1d2840] text-slate-200 font-mono text-[10px]"
              >
                {TIME_DIV_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[9px] uppercase tracking-wider text-slate-500 font-semibold">Trigger</span>
              <div className="flex gap-1">
                <select
                  aria-label="Trigger channel"
                  value={lab.cro.triggerSource}
                  onChange={(e) => updateCroSettings({ triggerSource: e.target.value as CroChannelId })}
                  className="flex-1 min-w-0 h-6 px-1 rounded bg-[#0B1120] border border-[#1d2840] text-slate-200 font-mono text-[10px]"
                >
                  {CHANNELS.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  title="Toggle rising/falling trigger edge"
                  onClick={() =>
                    updateCroSettings({
                      triggerEdge: lab.cro.triggerEdge === 'rising' ? 'falling' : 'rising',
                    })
                  }
                  className="w-6 h-6 rounded bg-[#0B1120] border border-[#1d2840] text-slate-200 font-mono text-[10px] cursor-pointer"
                >
                  {lab.cro.triggerEdge === 'rising' ? '↑' : '↓'}
                </button>
              </div>
            </label>
          </div>

          <div className="flex flex-col gap-0.5">
            <div className="flex items-center justify-between text-[9px] uppercase tracking-wider text-slate-500 font-semibold">
              <span>Trig Level</span>
              <span className="font-mono text-slate-200 tabular-nums">{lab.cro.triggerLevelV.toFixed(1)} V</span>
            </div>
            <input
              type="range"
              min={-10}
              max={10}
              step={0.1}
              value={lab.cro.triggerLevelV}
              onChange={(e) => updateCroSettings({ triggerLevelV: Number(e.target.value) })}
              className="w-full h-1 bg-[#1a243b] rounded appearance-none cursor-pointer accent-[#38BDF8]"
            />
          </div>

          {/* Per-Channel Controls */}
          <div className="flex flex-col gap-1">
            {CHANNELS.map((ch) => {
              const cfg = lab.cro.channels[ch];
              const color = CRO_CHANNEL_COLORS[ch];
              return (
                <div
                  key={ch}
                  className="flex items-center gap-1 rounded border border-[#182235] bg-[#0B1120] px-1.5 py-1"
                >
                  <button
                    type="button"
                    onClick={() => updateCroChannel(ch, { enabled: !cfg.enabled })}
                    style={{
                      borderColor: cfg.enabled ? color : '#334155',
                      color: cfg.enabled ? color : '#64748B',
                    }}
                    className="w-9 h-5 rounded border bg-transparent font-mono text-[9.5px] font-bold cursor-pointer shrink-0"
                  >
                    {ch}
                  </button>
                  <select
                    aria-label={`${ch} volts per division`}
                    value={cfg.voltsPerDiv}
                    onChange={(e) => updateCroChannel(ch, { voltsPerDiv: Number(e.target.value) })}
                    className="flex-1 min-w-0 h-5 px-0.5 rounded bg-[#060a13] border border-[#1d2840] text-slate-200 font-mono text-[9.5px]"
                  >
                    {VOLTS_DIV_OPTIONS.map((v) => (
                      <option key={v} value={v}>
                        {v}V/d
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={`${ch} coupling`}
                    value={cfg.coupling}
                    onChange={(e) => updateCroChannel(ch, { coupling: e.target.value as CroCoupling })}
                    className="w-11 h-5 px-0.5 rounded bg-[#060a13] border border-[#1d2840] text-slate-300 font-mono text-[9px]"
                  >
                    {COUPLINGS.map((cp) => (
                      <option key={cp} value={cp}>
                        {cp}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

interface DiagnosticsListPanelProps {
  workspace: any;
  diagnostics: SimulationDiagnostic[];
}

export const DiagnosticsListPanel: React.FC<DiagnosticsListPanelProps> = ({ workspace, diagnostics }) => {
  const focusDiagnostic = (d: SimulationDiagnostic) => {
    if (!workspace || !d.componentId) return;
    const comp = workspace.componentManager?.getComponent?.(d.componentId);
    if (!comp) return;
    if (typeof workspace.selectComponent === 'function') {
      workspace.selectComponent(comp.id);
    }
    workspace.selectedComponent = comp;
    workspace.emit?.('selectionChange', { component: comp });
    if (typeof workspace.centerOnPoint === 'function' && comp.transform?.position) {
      workspace.centerOnPoint(comp.transform.position.x, comp.transform.position.y);
    }
    workspace.updateRender?.();
  };

  if (diagnostics.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center text-[11px] font-mono text-slate-400 bg-[#080d18]">
        No circuit warnings or faults detected.
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto bg-[#080d18] p-2 flex flex-col gap-1.5">
      {diagnostics.map((d) => {
        const isErr = d.severity === 'error';
        return (
          <button
            key={d.id}
            type="button"
            onClick={() => focusDiagnostic(d)}
            className={`w-full text-left px-2.5 py-2 rounded-md border flex items-center gap-2 cursor-pointer transition-colors ${
              isErr
                ? 'bg-rose-500/10 border-rose-500/35 text-rose-200 hover:bg-rose-500/15'
                : 'bg-amber-500/10 border-amber-500/35 text-amber-200 hover:bg-amber-500/15'
            }`}
          >
            {isErr ? (
              <OctagonAlert className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-medium truncate">{d.message}</div>
              <div className="text-[9.5px] font-mono opacity-75 uppercase">{d.code.replace(/_/g, ' ')}</div>
            </div>
          </button>
        );
      })}
    </div>
  );
};
