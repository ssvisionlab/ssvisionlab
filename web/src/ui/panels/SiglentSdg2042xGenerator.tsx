import { useMemo, useState } from 'react';
import type { SignalGenSettings, SignalWaveform } from '../../lab/labWorkbenchModel';

export interface SiglentSdg2042xGeneratorProps {
  sigGen: SignalGenSettings;
  onChangeSigGen: (next: SignalGenSettings) => void;
  /** Optional label showing what node CH1 output feeds into. */
  targetLabel?: string;
  /** Optional real patch-wire handler fired when clicking the CH1/CH2 metal BNC jack. */
  onClickOutputBnc?: (ch: 'CH1' | 'CH2') => void;
  /** Which BNC jack is currently armed or targeted for patching. */
  activePickOutput?: 'CH1' | 'CH2' | null;
  /** Optional target pin/instrument label displayed beneath CH1/CH2 BNC jack. */
  ch1TargetLabel?: string;
  ch2TargetLabel?: string;
  /** Optional compact density flag for split bench docks. */
  compact?: boolean;
  className?: string;
}

type EditableParam = 'frequencyHz' | 'amplitudeVpp' | 'offsetV' | 'dutyCyclePct' | 'phaseDeg';
type ActiveChannel = 'CH1' | 'CH2';
type LoadMode = 'HiZ' | '50Ω';
type SoftKeyMode = 'waveforms' | 'mod';

const WAVEFORM_KEYS: ReadonlyArray<{ id: SignalWaveform; label: string }> = [
  { id: 'sine', label: 'Sine' },
  { id: 'square', label: 'Square' },
  { id: 'triangle', label: 'Ramp' },
  { id: 'pulse', label: 'Pulse' },
];

function formatFreqDisplay(hz: number): string {
  if (hz >= 1_000_000) return `${(hz / 1_000_000).toFixed(6)}MHz`;
  if (hz >= 1000) return `${(hz / 1000).toFixed(6)}kHz`;
  return `${hz.toFixed(3)}Hz`;
}

function buildPreviewPath(
  waveform: SignalWaveform,
  dutyPct: number,
  ampVpp: number,
  offsetV: number,
  phaseDeg: number,
  width: number,
  height: number,
  enabled: boolean,
  amModActive: boolean,
): string {
  const samples = 112;
  const padX = 4;
  const midY = height / 2;
  const usableW = width - padX * 2;
  const maxScaleV = Math.max(2.5, Math.abs(offsetV) + ampVpp / 2 + 0.5);
  const scaleY = (height * 0.41) / maxScaleV;
  const duty = Math.min(95, Math.max(5, dutyPct)) / 100;
  const phaseShift = phaseDeg / 360;
  const cycles = amModActive ? 8 : 2.5;

  const pts: string[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const x = padX + t * usableW;
    if (!enabled) {
      pts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${midY.toFixed(1)}`);
      continue;
    }
    const p = (((t * cycles + phaseShift) % 1) + 1) % 1;
    let unit = 0;
    if (waveform === 'square') {
      unit = p < 0.5 ? 1 : -1;
    } else if (waveform === 'pulse') {
      unit = p < duty ? 1 : -1;
    } else if (waveform === 'triangle') {
      unit = p < 0.5 ? -1 + 4 * p : 3 - 4 * p;
    } else {
      unit = Math.sin(p * Math.PI * 2);
    }
    const env = amModActive ? 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * Math.PI * 2)) : 1;
    const v = offsetV + (ampVpp / 2) * unit * env;
    const y = Math.max(3, Math.min(height - 3, midY - v * scaleY));
    pts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return pts.join(' ');
}

function buildEnvelopePath(width: number, height: number): string {
  const samples = 64;
  const padX = 4;
  const midY = height / 2;
  const usableW = width - padX * 2;
  const pts: string[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const x = padX + t * usableW;
    const y = midY - Math.sin(t * Math.PI * 2) * (height * 0.36);
    pts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return pts.join(' ');
}

function clampParam(param: EditableParam, raw: number): number {
  if (!Number.isFinite(raw)) return 0;
  switch (param) {
    case 'frequencyHz':
      return Math.min(40_000_000, Math.max(1, Math.round(raw * 100) / 100));
    case 'amplitudeVpp':
      return Math.min(20, Math.max(0.05, Math.round(raw * 1000) / 1000));
    case 'offsetV':
      return Math.min(10, Math.max(-10, Math.round(raw * 1000) / 1000));
    case 'dutyCyclePct':
      return Math.min(95, Math.max(5, Math.round(raw * 10) / 10));
    case 'phaseDeg':
      return ((Math.round(raw * 10) / 10) % 360 + 360) % 360;
  }
}

function stepSizeFor(param: EditableParam, value: number): number {
  switch (param) {
    case 'frequencyHz':
      if (value >= 100_000) return 10_000;
      if (value >= 10_000) return 1000;
      if (value >= 1000) return 100;
      if (value >= 100) return 10;
      return 1;
    case 'amplitudeVpp':
      return 0.5;
    case 'offsetV':
      return 0.5;
    case 'dutyCyclePct':
      return 5;
    case 'phaseDeg':
      return 15;
  }
}

export function SiglentSdg2042xGenerator({
  sigGen,
  onChangeSigGen,
  targetLabel,
  onClickOutputBnc,
  activePickOutput = null,
  ch1TargetLabel,
  ch2TargetLabel,
  compact = false,
  className = '',
}: SiglentSdg2042xGeneratorProps) {
  const [activeChannel, setActiveChannel] = useState<ActiveChannel>('CH1');
  const [selectedParam, setSelectedParam] = useState<EditableParam>('frequencyHz');
  const [entryBuffer, setEntryBuffer] = useState<string>('');
  const [loadCh1, setLoadCh1] = useState<LoadMode>('HiZ');
  const [loadCh2, setLoadCh2] = useState<LoadMode>('50Ω');
  const [ch1PhaseDeg, setCh1PhaseDeg] = useState<number>(0);
  const [ch2State, setCh2State] = useState<{
    enabled: boolean;
    waveform: SignalWaveform;
    frequencyHz: number;
    amplitudeVpp: number;
    offsetV: number;
    dutyCyclePct: number;
    phaseDeg: number;
  }>({
    enabled: false,
    waveform: 'sine',
    frequencyHz: 1000,
    amplitudeVpp: 4,
    offsetV: 0,
    dutyCyclePct: 50,
    phaseDeg: 90,
  });
  const [softKeyMode, setSoftKeyMode] = useState<SoftKeyMode>('waveforms');
  const [modType, setModType] = useState<'AM' | 'FM' | 'PM' | 'FSK' | 'ASK' | 'DSB'>('AM');
  const [knobAngle, setKnobAngle] = useState<number>(0);
  const [powerOn, setPowerOn] = useState<boolean>(true);
  const [notice, setNotice] = useState<string | null>(null);

  const isCh1 = activeChannel === 'CH1';
  const curWaveform = isCh1 ? sigGen.waveform : ch2State.waveform;
  const curFreq = isCh1 ? sigGen.frequencyHz : ch2State.frequencyHz;
  const curAmp = isCh1 ? sigGen.amplitudeVpp : ch2State.amplitudeVpp;
  const curOffset = isCh1 ? sigGen.offsetV : ch2State.offsetV;
  const curDuty = isCh1 ? sigGen.dutyCyclePct : ch2State.dutyCyclePct;
  const curPhase = isCh1 ? ch1PhaseDeg : ch2State.phaseDeg;
  const curEnabled = isCh1 ? sigGen.enabled : ch2State.enabled;
  const curLoad = isCh1 ? loadCh1 : loadCh2;

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((prev) => (prev === msg ? null : prev)), 1400);
  };

  const applyParamValue = (param: EditableParam, rawVal: number) => {
    const val = clampParam(param, rawVal);
    if (isCh1) {
      if (param === 'phaseDeg') setCh1PhaseDeg(val);
      else onChangeSigGen({ ...sigGen, [param]: val });
    } else {
      setCh2State((prev) => ({ ...prev, [param]: val }));
    }
  };

  const getParamValue = (param: EditableParam): number => {
    switch (param) {
      case 'frequencyHz': return curFreq;
      case 'amplitudeVpp': return curAmp;
      case 'offsetV': return curOffset;
      case 'dutyCyclePct': return curDuty;
      case 'phaseDeg': return curPhase;
    }
  };

  const handleTurnDial = (dir: 1 | -1) => {
    if (!powerOn) return;
    setKnobAngle((a) => a + dir * 24);
    const cur = getParamValue(selectedParam);
    const step = stepSizeFor(selectedParam, cur);
    setEntryBuffer('');
    applyParamValue(selectedParam, cur + dir * step);
  };

  const handleKeypadPress = (key: string) => {
    if (!powerOn) return;
    if (key === '+/-') {
      if (entryBuffer) {
        setEntryBuffer((b) => (b.startsWith('-') ? b.slice(1) : `-${b}`));
      } else {
        applyParamValue(selectedParam, -getParamValue(selectedParam));
      }
      return;
    }
    if (key === '.') {
      if (!entryBuffer.includes('.')) {
        setEntryBuffer((b) => (b ? `${b}.` : '0.'));
      }
      return;
    }
    setEntryBuffer((b) => (b.length >= 10 ? b : `${b}${key}`));
  };

  const handleBackspace = () => {
    if (!powerOn) return;
    setEntryBuffer((b) => b.slice(0, -1));
  };

  const handleCommitEntry = () => {
    if (!powerOn || !entryBuffer) return;
    const parsed = Number(entryBuffer);
    if (Number.isFinite(parsed)) {
      applyParamValue(selectedParam, parsed);
      flashNotice(`SET ${parsed}`);
    }
    setEntryBuffer('');
  };

  const handleSelectWaveform = (wf: SignalWaveform) => {
    if (!powerOn) return;
    if (isCh1) onChangeSigGen({ ...sigGen, waveform: wf });
    else setCh2State((prev) => ({ ...prev, waveform: wf }));
  };

  const handleToggleOutput = (ch: ActiveChannel) => {
    if (!powerOn) return;
    if (ch === 'CH1') {
      onChangeSigGen({ ...sigGen, enabled: !sigGen.enabled });
    } else {
      setCh2State((prev) => ({ ...prev, enabled: !prev.enabled }));
      flashNotice('CH2 AUX');
    }
  };

  const handleToggleLoad = () => {
    if (isCh1) setLoadCh1((l) => (l === 'HiZ' ? '50Ω' : 'HiZ'));
    else setLoadCh2((l) => (l === 'HiZ' ? '50Ω' : 'HiZ'));
  };

  const amPreview = softKeyMode === 'mod';
  const wavePath = useMemo(
    () =>
      buildPreviewPath(
        curWaveform,
        curDuty,
        curAmp,
        curOffset,
        curPhase,
        136,
        70,
        powerOn && curEnabled,
        amPreview,
      ),
    [curWaveform, curDuty, curAmp, curOffset, curPhase, powerOn, curEnabled, amPreview],
  );
  const envPath = useMemo(() => buildEnvelopePath(136, 70), []);

  const accentHex = isCh1 ? '#4ade80' : '#facc15';
  const paramMeta: ReadonlyArray<{ id: EditableParam; label: string; valueText: string }> = [
    { id: 'frequencyHz', label: 'Frequency', valueText: formatFreqDisplay(curFreq) },
    { id: 'amplitudeVpp', label: 'Amplitude', valueText: `${curAmp.toFixed(3)} Vpp` },
    { id: 'offsetV', label: 'Offset', valueText: `${curOffset.toFixed(3)} Vdc` },
    { id: 'phaseDeg', label: 'Phase', valueText: `${curPhase.toFixed(1)} °` },
  ];

  const activeFieldLabel =
    selectedParam === 'frequencyHz'
      ? 'Freq'
      : selectedParam === 'amplitudeVpp'
        ? 'Ampl'
        : selectedParam === 'offsetV'
          ? 'Offset'
          : selectedParam === 'dutyCyclePct'
            ? 'Duty'
            : 'Phase';
  const activeFieldValue = entryBuffer
    ? `${entryBuffer}_`
    : selectedParam === 'frequencyHz'
      ? `${curFreq} Hz`
      : selectedParam === 'amplitudeVpp'
        ? `${curAmp.toFixed(2)} Vpp`
        : selectedParam === 'offsetV'
          ? `${curOffset.toFixed(2)} Vdc`
          : selectedParam === 'dutyCyclePct'
            ? `${curDuty.toFixed(1)} %`
            : `${curPhase.toFixed(1)} °`;

  const softKeys: ReadonlyArray<{
    label: string;
    active: boolean;
    onClick: () => void;
  }> =
    softKeyMode === 'mod'
      ? (['AM', 'FM', 'PM', 'FSK', 'ASK', 'DSB'] as const).map((m) => ({
          label: m,
          active: modType === m,
          onClick: () => setModType(m),
        }))
      : [
          ...WAVEFORM_KEYS.map((wf) => ({
            label: wf.label,
            active: curWaveform === wf.id,
            onClick: () => handleSelectWaveform(wf.id),
          })),
          {
            label: curLoad,
            active: curLoad === '50Ω',
            onClick: handleToggleLoad,
          },
          {
            label: 'Duty%',
            active: selectedParam === 'dutyCyclePct',
            onClick: () => {
              setSelectedParam('dutyCyclePct');
              setEntryBuffer('');
            },
          },
        ];

  return (
    <div
      data-testid="siglent-sdg2042x"
      className={`relative select-none rounded-[12px] bg-gradient-to-b from-[#d8dce0] via-[#cccfd4] to-[#b9bec5] border-2 border-[#4d525a] shadow-[0_6px_18px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.65)] ${
        compact ? 'p-1.5' : 'p-2.5'
      } flex flex-col gap-1.5 min-w-0 overflow-hidden ${className}`}
    >
      {/* Sculpted dark-grey rubber corner bumpers */}
      <div className="pointer-events-none absolute top-0 left-0 w-7 h-2.5 rounded-br-md bg-[#484c53] border-b border-r border-[#33363b]" />
      <div className="pointer-events-none absolute top-0 right-0 w-7 h-2.5 rounded-bl-md bg-[#484c53] border-b border-l border-[#33363b]" />
      <div className="pointer-events-none absolute bottom-0 left-0 w-7 h-2.5 rounded-tr-md bg-[#484c53] border-t border-r border-[#33363b]" />
      <div className="pointer-events-none absolute bottom-0 right-0 w-7 h-2.5 rounded-tl-md bg-[#484c53] border-t border-l border-[#33363b]" />

      {/* Top SIGLENT Header Badge */}
      <div className="relative z-10 flex items-center justify-between gap-2 px-1.5 pt-0.5 leading-none">
        <div className="flex items-center gap-2 min-w-0">
          {/* Spiral + SIGLENT wordmark */}
          <div className="flex items-center gap-1 shrink-0">
            <span className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-gradient-to-br from-[#ea580c] via-[#94a3b8] to-[#1e3a8a] text-[7px] font-black text-white shadow-inner">
              S
            </span>
            <span className="text-[11px] font-black tracking-[0.06em] text-[#1e3a8a]">
              SIGLENT
            </span>
          </div>
          <div className="flex flex-col min-w-0">
            <span className="text-[9px] font-bold text-[#1f2937] tracking-tight truncate">
              SDG 2042X
            </span>
            <span className="text-[6.5px] font-medium text-[#475569] truncate">
              Function/Arbitrary Waveform Generator
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {notice ? (
            <span className="px-1.5 py-0.5 rounded bg-[#0f172a] text-[8px] font-mono font-bold text-emerald-300">
              {notice}
            </span>
          ) : targetLabel ? (
            <span className="hidden 2xl:inline-block px-1.5 py-0.5 rounded bg-[#1e293b]/15 text-[7.5px] font-mono font-semibold text-[#334155]">
              OUT1 → {targetLabel}
            </span>
          ) : null}
          <span className="text-[9.5px] font-black italic text-[#111827] tracking-tight">
            True Arb
          </span>
          <div className="flex flex-col items-end text-[6.5px] font-bold text-[#334155] leading-tight">
            <span>40 MHz</span>
            <span>1.2GSa/s</span>
          </div>
        </div>
      </div>

      {/* Main Front Panel Deck */}
      <div className="relative z-10 flex-1 min-h-0 grid grid-cols-[20px_minmax(0,1.25fr)_minmax(186px,0.95fr)] gap-1.5 items-stretch">
        {/* Left vertical USB port + Power Button */}
        <div className="flex flex-col items-center justify-between py-2 rounded-[5px] bg-[#c1c6cd] border border-[#9ba2ac] shadow-inner">
          <div className="flex flex-col items-center gap-0.5">
            <div
              title="USB Host Port"
              className="w-2.5 h-7 rounded-[2px] bg-[#14171c] border border-[#475569] flex items-center justify-center"
            >
              <div className="w-[3px] h-5 bg-[#94a3b8]/70 rounded-[1px]" />
            </div>
            <span className="text-[6px] font-mono font-bold text-[#475569]">USB</span>
          </div>
          <button
            type="button"
            aria-label="Toggle SDG 2042X power"
            aria-pressed={powerOn}
            onClick={() => {
              const nextPowerOn = !powerOn;
              setPowerOn(nextPowerOn);
              if (!nextPowerOn && sigGen.enabled) {
                onChangeSigGen({ ...sigGen, enabled: false });
              }
            }}
            className={`w-4 h-7 rounded-[4px] border text-[8px] font-bold flex flex-col items-center justify-center gap-0.5 cursor-pointer shadow-sm ${
              powerOn
                ? 'bg-[#e5e7eb] border-[#64748b] text-emerald-600'
                : 'bg-[#9ca3af] border-[#4b5563] text-slate-700'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                powerOn ? 'bg-emerald-500 shadow-[0_0_4px_#10b981]' : 'bg-slate-600'
              }`}
            />
            <span className="text-[7px] leading-none">⏻</span>
          </button>
        </div>

        {/* Center Recessed TFT LCD Screen + 6 Physical Soft-Key Buttons */}
        <div className="min-w-0 min-h-0 flex flex-col gap-1">
          <div className="flex-1 min-h-0 rounded-[5px] bg-[#080a0e] p-[3px] border-2 border-[#363b42] shadow-[inset_0_2px_6px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden">
            {!powerOn ? (
              <div className="flex-1 flex items-center justify-center text-[10px] font-mono text-slate-600">
                STANDBY
              </div>
            ) : (
              <>
                {/* Split Green CH1 / Yellow CH2 Header Tabs */}
                <div className="shrink-0 grid grid-cols-2 text-[8px] font-mono font-black leading-none border-b border-[#1f2937]">
                  <button
                    type="button"
                    onClick={() => setActiveChannel('CH1')}
                    className={`px-1.5 py-[3px] flex items-center justify-between cursor-pointer border-none ${
                      isCh1
                        ? 'bg-[#34c759] text-[#052e16]'
                        : 'bg-[#1a3f24] text-[#86efac] opacity-80 hover:opacity-100'
                    }`}
                  >
                    <span className="truncate">
                      CH1:{WAVEFORM_KEYS.find((w) => w.id === sigGen.waveform)?.label || 'Sine'}.{sigGen.enabled ? 'ON' : 'OFF'}.{loadCh1}
                    </span>
                    {softKeyMode === 'mod' && isCh1 && <span className="ml-1 text-[7px]">Mod</span>}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveChannel('CH2')}
                    className={`px-1.5 py-[3px] flex items-center justify-between cursor-pointer border-none ${
                      !isCh1
                        ? 'bg-[#facc15] text-[#422006]'
                        : 'bg-[#ca8a04] text-[#1f2937] opacity-85 hover:opacity-100'
                    }`}
                  >
                    <span className="truncate">
                      CH2:{WAVEFORM_KEYS.find((w) => w.id === ch2State.waveform)?.label || 'Sine'}.{ch2State.enabled ? 'ON' : 'OFF'}.{loadCh2}
                    </span>
                  </button>
                </div>

                {/* Inner LCD Workspace */}
                <div
                  className="flex-1 min-h-0 p-1 grid grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] gap-1.5 overflow-hidden"
                  style={{ border: `1px solid ${isCh1 ? '#22c55e88' : '#facc1588'}` }}
                >
                  {/* Left: Waveform Plot + Active Parameter Blue Highlight Bar */}
                  <div className="min-w-0 min-h-0 flex flex-col justify-between gap-1">
                    <div className="flex-1 min-h-0 rounded-[2px] border border-[#475569] bg-[#04070a] relative overflow-hidden">
                      <svg viewBox="0 0 136 70" preserveAspectRatio="none" className="w-full h-full">
                        <line x1="0" y1="35" x2="136" y2="35" stroke="#1e293b" strokeWidth="0.7" />
                        <line x1="68" y1="0" x2="68" y2="70" stroke="#1e293b" strokeWidth="0.7" />
                        {amPreview && curEnabled && (
                          <path d={envPath} fill="none" stroke="#e2e8f0" strokeWidth="1" opacity="0.85" />
                        )}
                        <path
                          d={wavePath}
                          fill="none"
                          stroke={accentHex}
                          strokeWidth="1.6"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </div>
                    <div className="shrink-0 flex items-center gap-1 font-mono text-[8px]">
                      <span className="text-slate-300 font-bold w-8 truncate">{activeFieldLabel}</span>
                      <button
                        type="button"
                        onClick={handleCommitEntry}
                        className="flex-1 min-w-0 px-1 py-[1px] rounded-[2px] bg-[#0ea5e9] text-white font-bold text-left tabular-nums truncate cursor-pointer border-none"
                        title="Type digits on keypad then click here or press knob to apply"
                      >
                        {activeFieldValue}
                      </button>
                    </div>
                  </div>

                  {/* Right: Crisp Parameter Table */}
                  <div className="min-w-0 flex flex-col justify-between font-mono text-[8.5px] leading-tight overflow-hidden">
                    <div className="space-y-[2px]">
                      {paramMeta.map((p) => {
                        const isSel = selectedParam === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setSelectedParam(p.id);
                              setEntryBuffer('');
                            }}
                            className={`w-full px-1 py-[1px] rounded-[2px] flex items-center justify-between gap-1 text-left cursor-pointer border-none ${
                              isSel ? 'bg-[#0284c7]/45 text-white' : 'bg-transparent text-slate-200 hover:bg-white/10'
                            }`}
                          >
                            <span className="text-[7.5px] text-slate-300 truncate">{p.label}</span>
                            <span className="tabular-nums font-bold text-white shrink-0">{p.valueText}</span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="pt-[2px] border-t border-slate-800 space-y-[1px]">
                      <button
                        type="button"
                        onClick={handleToggleLoad}
                        className="w-full px-1 flex items-center justify-between text-[7.5px] text-slate-300 hover:bg-white/10 cursor-pointer border-none bg-transparent"
                      >
                        <span>Load</span>
                        <span className="font-bold text-white">{curLoad}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleOutput(activeChannel)}
                        className="w-full px-1 flex items-center justify-between text-[7.5px] text-slate-300 hover:bg-white/10 cursor-pointer border-none bg-transparent"
                      >
                        <span>Output</span>
                        <span
                          className={`font-black ${
                            curEnabled ? (isCh1 ? 'text-[#4ade80]' : 'text-[#facc15]') : 'text-slate-400'
                          }`}
                        >
                          {curEnabled ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* 6 On-screen Soft-key Tabs */}
                <div className="shrink-0 grid grid-cols-6 gap-[2px] bg-[#1e242c] p-[2px]">
                  {softKeys.map((sk) => (
                    <button
                      key={sk.label}
                      type="button"
                      onClick={sk.onClick}
                      className={`h-[14px] rounded-[2px] text-[7px] font-bold truncate cursor-pointer border ${
                        sk.active
                          ? 'bg-[#0284c7] border-[#38bdf8] text-white'
                          : 'bg-[#6b7280] border-[#4b5563] text-[#f8fafc] hover:bg-[#9ca3af]'
                      }`}
                    >
                      {sk.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* 6 Physical Grey Soft-Key Buttons beneath LCD */}
          <div className="shrink-0 grid grid-cols-6 gap-1.5 px-1">
            {softKeys.map((sk) => (
              <button
                key={`phys-${sk.label}`}
                type="button"
                aria-label={sk.label}
                onClick={sk.onClick}
                className={`h-[10px] rounded-[4px] border cursor-pointer transition-transform active:translate-y-[1px] ${
                  sk.active
                    ? 'bg-gradient-to-b from-[#60a5fa] to-[#3b82f6] border-[#1d4ed8] shadow-inner'
                    : 'bg-gradient-to-b from-[#8c929c] to-[#686e77] border-[#454950] shadow-[0_1px_0_rgba(255,255,255,0.4)]'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Right Hardware Control Deck: Keypad + Rotary Dial + Dual Metal BNC Jacks */}
        <div className="min-w-0 min-h-0 flex flex-col justify-between gap-1 pl-0.5">
          {/* Top Half: Numeric Keypad | Rotary Encoder Dial */}
          <div className="grid grid-cols-[minmax(0,1fr)_74px] gap-1.5 items-start">
            {/* Numeric Keypad */}
            <div className="grid grid-cols-3 gap-[3px]">
              {['7', '8', '9', '4', '5', '6', '1', '2', '3', '.', '0', '+/-'].map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleKeypadPress(key)}
                  className="h-[17px] rounded-[6px] bg-gradient-to-b from-[#f3f4f6] to-[#d1d5db] border border-[#6b7280] text-[8.5px] font-bold text-[#111827] shadow-[0_1px_0_rgba(0,0,0,0.22)] hover:brightness-105 active:translate-y-[0.5px] cursor-pointer leading-none"
                >
                  {key}
                </button>
              ))}
            </div>

            {/* White Rotary Encoder Knob + Backspace Arrows */}
            <div className="flex flex-col items-center gap-1">
              <div className="relative flex items-center justify-center w-[50px] h-[50px]">
                {/* Radial dot ring */}
                <div className="pointer-events-none absolute inset-0 rounded-full border border-dashed border-[#6b7280]/70" />
                <button
                  type="button"
                  aria-label="Turn encoder knob to step parameter"
                  onClick={() => (entryBuffer ? handleCommitEntry() : handleTurnDial(1))}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    handleTurnDial(-1);
                  }}
                  onWheel={(e) => {
                    e.preventDefault();
                    handleTurnDial(e.deltaY < 0 ? 1 : -1);
                  }}
                  title="Click or scroll up to increment · Right-click or scroll down to decrement · Click when typing to Enter"
                  className="relative w-10 h-10 rounded-full bg-gradient-to-br from-[#f8fafc] via-[#e2e8f0] to-[#b6bec9] border-2 border-[#94a3b8] shadow-[0_3px_6px_rgba(0,0,0,0.35),inset_0_1px_2px_rgba(255,255,255,0.9)] cursor-pointer flex items-center justify-center"
                >
                  <div
                    className="w-6 h-6 rounded-full border border-[#cbd5e1] relative transition-transform"
                    style={{ transform: `rotate(${knobAngle}deg)` }}
                  >
                    <span className="absolute top-0.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-[#64748b]" />
                  </div>
                </button>
              </div>
              <div className="w-full flex flex-col items-center gap-[1px]">
                <span className="text-[6px] font-bold text-[#374151] leading-none">Backspace</span>
                <div className="grid grid-cols-2 gap-1 w-full px-1">
                  <button
                    type="button"
                    aria-label="Decrement or backspace"
                    onClick={() => (entryBuffer ? handleBackspace() : handleTurnDial(-1))}
                    className="h-[15px] rounded-[4px] bg-gradient-to-b from-[#9ca3af] to-[#6b7280] border border-[#374151] text-[8px] font-black text-[#111827] flex items-center justify-center cursor-pointer"
                  >
                    ◄
                  </button>
                  <button
                    type="button"
                    aria-label="Increment parameter"
                    onClick={() => (entryBuffer ? handleCommitEntry() : handleTurnDial(1))}
                    className="h-[15px] rounded-[4px] bg-gradient-to-b from-[#9ca3af] to-[#6b7280] border border-[#374151] text-[8px] font-black text-[#111827] flex items-center justify-center cursor-pointer"
                  >
                    ►
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Half: Function Buttons | Dual Metal BNC Output Jacks (Green CH1, Yellow CH2) */}
          <div className="grid grid-cols-[minmax(0,1fr)_86px] gap-1.5 items-end">
            {/* Function Key Cluster */}
            <div className="flex flex-col gap-[3px]">
              <div className="grid grid-cols-3 gap-[3px]">
                <button
                  type="button"
                  onClick={() => setSoftKeyMode((m) => (m === 'mod' ? 'waveforms' : 'mod'))}
                  className={`h-[16px] rounded-[5px] border text-[6.5px] font-bold cursor-pointer ${
                    softKeyMode === 'mod'
                      ? 'bg-[#a3e635] border-[#4d7c0f] text-[#1a2e05] shadow-[0_0_5px_#a3e63580]'
                      : 'bg-[#d9f99d] border-[#65a30d] text-[#1a2e05]'
                  }`}
                >
                  Mod
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedParam('frequencyHz');
                    flashNotice('SWEEP');
                  }}
                  className="h-[16px] rounded-[5px] bg-[#cbd5e1] border border-[#64748b] text-[6.5px] font-bold text-[#1e293b] cursor-pointer"
                >
                  Sweep
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleSelectWaveform('pulse');
                    flashNotice('BURST');
                  }}
                  className="h-[16px] rounded-[5px] bg-[#cbd5e1] border border-[#64748b] text-[6.5px] font-bold text-[#1e293b] cursor-pointer"
                >
                  Burst
                </button>
              </div>
              <div className="grid grid-cols-3 gap-[3px]">
                <button
                  type="button"
                  onClick={() => {
                    const order: EditableParam[] = ['frequencyHz', 'amplitudeVpp', 'offsetV', 'dutyCyclePct', 'phaseDeg'];
                    setSelectedParam(order[(order.indexOf(selectedParam) + 1) % order.length]);
                  }}
                  className="h-[16px] rounded-[5px] bg-[#e2e8f0] border border-[#64748b] text-[6px] font-bold text-[#1e293b] cursor-pointer leading-none"
                >
                  Param
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleToggleLoad();
                    flashNotice(`LOAD ${curLoad === 'HiZ' ? '50Ω' : 'HiZ'}`);
                  }}
                  className="h-[16px] rounded-[5px] bg-[#cbd5e1] border border-[#64748b] text-[6px] font-bold text-[#1e293b] cursor-pointer leading-none"
                >
                  Utility
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangeSigGen({
                      enabled: true,
                      waveform: 'sine',
                      frequencyHz: 1000,
                      amplitudeVpp: 5,
                      offsetV: 0,
                      dutyCyclePct: 50,
                    });
                    flashNotice('RESET 1k');
                  }}
                  className="h-[16px] rounded-[5px] bg-[#cbd5e1] border border-[#64748b] text-[6px] font-bold text-[#1e293b] cursor-pointer leading-none"
                >
                  Default
                </button>
              </div>
              <div className="grid grid-cols-2 gap-[3px]">
                <button
                  type="button"
                  onClick={() => setSoftKeyMode('waveforms')}
                  className={`h-[18px] rounded-[5px] border text-[6.5px] font-extrabold cursor-pointer ${
                    softKeyMode === 'waveforms'
                      ? 'bg-[#bbf7d0] border-[#16a34a] text-[#052e16]'
                      : 'bg-[#dcfce7] border-[#4ade80] text-[#14532d]'
                  }`}
                >
                  Waveforms
                </button>
                <button
                  type="button"
                  onClick={() => setActiveChannel((c) => (c === 'CH1' ? 'CH2' : 'CH1'))}
                  className="h-[18px] rounded-[5px] bg-gradient-to-b from-[#60a5fa] to-[#3b82f6] border border-[#1d4ed8] text-[7px] font-extrabold text-white cursor-pointer"
                >
                  Ch1/Ch2
                </button>
              </div>
            </div>

            {/* Dual Metal BNC Output Connectors */}
            <div className="grid grid-cols-2 gap-1 items-end pb-0.5">
              {/* CH1 Green Ring Output */}
              <div className="flex flex-col items-center gap-0.5">
                <button
                  type="button"
                  aria-pressed={sigGen.enabled}
                  aria-label="Toggle Channel 1 Output"
                  onClick={() => handleToggleOutput('CH1')}
                  className={`px-1.5 h-[14px] rounded-[3px] border text-[6.5px] font-extrabold cursor-pointer transition-all ${
                    sigGen.enabled
                      ? 'bg-[#4ade80] border-[#15803d] text-[#052e16] shadow-[0_0_8px_#4ade80]'
                      : 'bg-[#a3b1a8] border-[#4b5563] text-[#1f2937]'
                  }`}
                >
                  Output
                </button>
                <div className="relative flex items-center justify-center">
                  <span className="absolute -left-2 top-0 text-[8px] font-black text-[#1f2937]">1</span>
                  <button
                    type="button"
                    aria-label={onClickOutputBnc ? 'Patch Channel 1 BNC Output wire' : 'Channel 1 BNC Output'}
                    aria-pressed={activePickOutput === 'CH1'}
                    title={
                      onClickOutputBnc
                        ? activePickOutput === 'CH1'
                          ? 'Click any component pin or CRO/LA jack to connect SIG CH1 (click again to cancel)'
                          : 'Click to pick up SIG CH1 output wire and connect to a pin or oscilloscope BNC'
                        : 'Toggle Channel 1 Output'
                    }
                    onClick={() => {
                      setActiveChannel('CH1');
                      if (onClickOutputBnc) onClickOutputBnc('CH1');
                      else handleToggleOutput('CH1');
                    }}
                    className={`w-[34px] h-[34px] rounded-full border-[3px] flex items-center justify-center cursor-pointer bg-gradient-to-br from-[#e2e8f0] via-[#94a3b8] to-[#334155] shadow-md transition-transform ${
                      activePickOutput === 'CH1'
                        ? 'border-cyan-300 ring-2 ring-cyan-400 scale-105 animate-pulse shadow-[0_0_10px_#22d3ee]'
                        : sigGen.enabled
                          ? 'border-[#22c55e] shadow-[0_0_6px_#22c55e80]'
                          : 'border-[#15803d]/80'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-[#111827] border-2 border-[#cbd5e1] flex items-center justify-center">
                      <span className="w-2 h-2 rounded-full bg-[#f8fafc]" />
                    </span>
                  </button>
                </div>
                {ch1TargetLabel && (
                  <span
                    className={`text-[6.5px] font-mono font-bold leading-none max-w-[44px] truncate ${
                      activePickOutput === 'CH1'
                        ? 'text-cyan-900'
                        : ch1TargetLabel === 'OPEN'
                          ? 'text-slate-500'
                          : 'text-[#14532d]'
                    }`}
                  >
                    {ch1TargetLabel}
                  </span>
                )}
              </div>

              {/* CH2 Yellow Ring Output */}
              <div className="flex flex-col items-center gap-0.5">
                <button
                  type="button"
                  aria-pressed={ch2State.enabled}
                  aria-label="Toggle Channel 2 Output"
                  onClick={() => handleToggleOutput('CH2')}
                  className={`px-1.5 h-[14px] rounded-[3px] border text-[6.5px] font-extrabold cursor-pointer transition-all ${
                    ch2State.enabled
                      ? 'bg-[#facc15] border-[#a16207] text-[#422006] shadow-[0_0_8px_#facc15]'
                      : 'bg-[#d9d2a8] border-[#6b7280] text-[#1f2937]'
                  }`}
                >
                  Output
                </button>
                <div className="relative flex items-center justify-center">
                  <button
                    type="button"
                    aria-label={onClickOutputBnc ? 'Patch Channel 2 BNC Output wire' : 'Channel 2 BNC Output'}
                    aria-pressed={activePickOutput === 'CH2'}
                    title={
                      onClickOutputBnc
                        ? 'Select CH2 output BNC'
                        : 'Toggle Channel 2 Output'
                    }
                    onClick={() => {
                      setActiveChannel('CH2');
                      if (onClickOutputBnc) onClickOutputBnc('CH2');
                      else handleToggleOutput('CH2');
                    }}
                    className={`w-[34px] h-[34px] rounded-full border-[3px] flex items-center justify-center cursor-pointer bg-gradient-to-br from-[#e2e8f0] via-[#94a3b8] to-[#334155] shadow-md transition-transform ${
                      activePickOutput === 'CH2'
                        ? 'border-amber-300 ring-2 ring-amber-400 scale-105 animate-pulse'
                        : ch2State.enabled
                          ? 'border-[#facc15] shadow-[0_0_6px_#facc1580]'
                          : 'border-[#ca8a04]/80'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-[#111827] border-2 border-[#cbd5e1] flex items-center justify-center">
                      <span className="w-2 h-2 rounded-full bg-[#f8fafc]" />
                    </span>
                  </button>
                  <span className="absolute -right-2 top-0 text-[8px] font-black text-[#1f2937]">2</span>
                </div>
                {ch2TargetLabel && (
                  <span className="text-[6.5px] font-mono font-bold leading-none max-w-[44px] truncate text-[#422006]">
                    {ch2TargetLabel}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
