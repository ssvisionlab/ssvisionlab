import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Film,
  ArrowRight,
  Crosshair,
  HelpCircle,
  Download,
  Flame,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import type {
  SolveCircuitResponse,
  SolveValue,
  StoryboardScene,
} from '../../core/kernel/EngineeringAPI';
import {
  SCHEMATIC_LABEL_HALO_STYLE,
  SCHEMATIC_THEME,
} from '../../editor/workspace/schematicTheme';

export interface StoryboardPlayerProps {
  readonly scenes: readonly StoryboardScene[];
  readonly solverResult?: SolveCircuitResponse | null;
  readonly steps?: readonly string[];
  readonly externalLevel?: CaptionLevel;
  readonly onLevelChange?: (level: CaptionLevel) => void;
}

type CaptionLevel = 'kids' | 'student' | 'pro';
type PlaybackSpeed = 0.5 | 1 | 2;
type PredictionChoice = 'up' | 'down' | 'same';

const SPEEDS: readonly PlaybackSpeed[] = [0.5, 1, 2];

function valToNum(v: SolveValue | undefined): number | null {
  if (v === undefined || v === null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  return Number.isFinite(v.mag) ? v.mag : null;
}

function fmtShort(v: SolveValue | undefined, unit: string): string {
  if (v === undefined || v === null) return '—';
  const formatScaled = (num: number): string => {
    const ax = Math.abs(num);
    if (unit === 'A') {
      if (ax >= 1) return `${num.toFixed(3)} A`;
      if (ax >= 1e-3) return `${(num * 1e3).toFixed(2)} mA`;
      return `${(num * 1e6).toFixed(1)} µA`;
    }
    if (unit === 'W') {
      if (ax >= 1) return `${num.toFixed(3)} W`;
      if (ax >= 1e-3) return `${(num * 1e3).toFixed(2)} mW`;
      return `${(num * 1e6).toFixed(1)} µW`;
    }
    return `${num.toFixed(3)} ${unit}`;
  };
  if (typeof v !== 'number') {
    return `${formatScaled(v.mag)} ∠${v.deg.toFixed(1)}°`;
  }
  return formatScaled(v);
}

export const StoryboardPlayer: React.FC<StoryboardPlayerProps> = ({
  scenes,
  solverResult,
  steps = [],
  externalLevel,
  onLevelChange,
}) => {
  const [sceneIndex, setSceneIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<PlaybackSpeed>(1);
  const [internalLevel, setInternalLevel] = useState<CaptionLevel>(externalLevel ?? 'student');
  const level = externalLevel ?? internalLevel;
  const setLevel = (next: CaptionLevel) => {
    setInternalLevel(next);
    onLevelChange?.(next);
  };
  const [isMuted, setIsMuted] = useState(true);
  const [hoveredTargetId, setHoveredTargetId] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [revealStage, setRevealStage] = useState<0 | 1 | 2>(2);

  // Feature 1: Virtual Multimeter Probe Mode
  const [probeMode, setProbeMode] = useState(false);
  const [redProbe, setRedProbe] = useState<string | null>(null);
  const [blackProbe, setBlackProbe] = useState<string | null>('0');
  const [probedComponent, setProbedComponent] = useState<string | null>(null);

  // Feature 2: "Predict First" Quiz Me Micro-Checkpoints
  const [quizEnabled, setQuizEnabled] = useState(false);
  const [quizAnswered, setQuizAnswered] = useState<PredictionChoice | null>(null);
  const [quizPromptOpen, setQuizPromptOpen] = useState(false);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const safeIndex = Math.min(sceneIndex, Math.max(0, scenes.length - 1));
  const activeScene = scenes[safeIndex];

  const activeMna = useMemo(() => {
    if (!solverResult) return null;
    if (solverResult.realWorld?.valid) return solverResult.realWorld;
    if (solverResult.ideal?.valid) return solverResult.ideal;
    if (solverResult.total?.valid) return solverResult.total;
    if (solverResult.nodeVoltages || solverResult.branches) return solverResult;
    return null;
  }, [solverResult]);

  const nodeVoltages = activeMna?.nodeVoltages || {};
  const branches = activeMna?.branches || {};

  // Compute deterministic answer for "Predict First" quiz:
  // "If load resistance increases, what happens to branch current?"
  const correctQuizChoice: PredictionChoice = 'down';

  const diagramItems = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const sc of scenes) {
      for (const id of sc.highlight_ids || []) {
        if (!id || seen.has(id)) continue;
        seen.add(id);
        list.push(id);
      }
    }
    return list;
  }, [scenes]);

  const activeCaption = useMemo(() => {
    if (!activeScene) return '';
    if (level === 'kids') return activeScene.kids_caption;
    if (level === 'pro') return activeScene.pro_caption;
    return activeScene.student_caption;
  }, [activeScene, level]);

  useEffect(() => {
    setElapsedMs(0);
    setRevealStage(0);
    const t1 = setTimeout(() => setRevealStage(1), Math.round(450 / speed));
    const t2 = setTimeout(() => setRevealStage(2), Math.round(1050 / speed));
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [safeIndex, speed]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    if (!isMuted && isPlaying && activeCaption) {
      const utter = new SpeechSynthesisUtterance(activeCaption);
      utter.rate = speed === 2 ? 1.3 : speed === 0.5 ? 0.85 : 1.0;
      window.speechSynthesis.speak(utter);
    }
    return () => {
      window.speechSynthesis.cancel();
    };
  }, [isMuted, isPlaying, activeCaption, speed]);

  useEffect(() => {
    if (!isPlaying || !activeScene || quizPromptOpen) {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }
    const tickMs = 50;
    const duration = Math.max(800, activeScene.duration_ms || 2800);
    timerRef.current = setInterval(() => {
      setElapsedMs((prev) => {
        const next = prev + tickMs * speed;
        if (next >= duration) {
          if (safeIndex < scenes.length - 1) {
            const nextIdx = safeIndex + 1;
            if (quizEnabled && nextIdx === scenes.length - 1 && !quizAnswered) {
              setQuizPromptOpen(true);
              setIsPlaying(false);
              return duration;
            }
            setSceneIndex(nextIdx);
          } else {
            setIsPlaying(false);
          }
          return 0;
        }
        return next;
      });
    }, tickMs);
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isPlaying, activeScene, speed, safeIndex, scenes.length, quizEnabled, quizAnswered, quizPromptOpen]);

  if (!scenes.length || !activeScene) return null;

  const duration = Math.max(800, activeScene.duration_ms || 2800);
  const overallProgress = ((safeIndex + Math.min(1, elapsedMs / duration)) / scenes.length) * 100;
  const activeHighlights = new Set(activeScene.highlight_ids || []);

  const isNodeId = (id: string) => id === '0' || /^N\d+$/i.test(id) || id in nodeVoltages;

  const handleElementClick = (id: string) => {
    if (probeMode) {
      if (isNodeId(id)) {
        setProbedComponent(null);
        if (!redProbe || (redProbe && blackProbe && redProbe !== id)) {
          setBlackProbe(redProbe || '0');
          setRedProbe(id);
        } else {
          setRedProbe(id);
        }
      } else {
        setProbedComponent(id);
      }
      return;
    }
    const idx = scenes.findIndex((sc) => (sc.highlight_ids || []).includes(id));
    if (idx !== -1) {
      setSceneIndex(idx);
      setElapsedMs(0);
    }
  };

  // Feature 5: 1-Click Standalone Vector .svg Study Sheet Export
  const handleExportSvg = () => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const inner = svgEl.innerHTML;
    const stepLines = (steps.length > 0 ? steps : [activeCaption]).slice(0, 10);
    const width = 820;
    const diagramH = 220;
    const stepsH = 56 + stepLines.length * 22;
    const totalH = diagramH + stepsH + 24;

    const escapeXml = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    const textRows = stepLines
      .map(
        (line, i) =>
          `<text x="28" y="${diagramH + 54 + i * 22}" fill="#e2e8f0" font-size="12" font-family="monospace">${escapeXml(line.slice(0, 105))}</text>`
      )
      .join('\n');

    const sheet = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${totalH}" viewBox="0 0 ${width} ${totalH}">
  <rect width="${width}" height="${totalH}" rx="12" fill="${SCHEMATIC_THEME.colors.canvasBg}"/>
  <text x="28" y="30" fill="${SCHEMATIC_THEME.colors.activeHighlight}" font-size="14" font-family="sans-serif" font-weight="700">SSVISIONLAB Study Sheet — ${escapeXml(activeScene.title || 'Solved Circuit')}</text>
  <g transform="translate(20, 44)">${inner}</g>
  <line x1="24" y1="${diagramH + 14}" x2="${width - 24}" y2="${diagramH + 14}" stroke="#1e293b" stroke-width="1"/>
  <text x="28" y="${diagramH + 34}" fill="#818cf8" font-size="11" font-family="sans-serif" font-weight="700">STEP-BY-STEP DERIVATION</text>
  ${textRows}
</svg>`;

    const blob = new Blob([sheet], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ssvisionlab-study-sheet.svg';
    a.click();
    URL.revokeObjectURL(url);
  };

  // Probe readings
  const vRed = redProbe ? valToNum(nodeVoltages[redProbe]) : null;
  const vBlack = blackProbe ? valToNum(nodeVoltages[blackProbe]) : null;
  const vDiff = vRed !== null && vBlack !== null ? vRed - vBlack : null;
  const probedBranch = probedComponent ? branches[probedComponent] : null;

  // Layout SVG nodes cleanly
  const cols = Math.min(6, Math.max(3, diagramItems.length));
  const nodeW = 98;
  const nodeH = 48;
  const gapX = 26;
  const gapY = 26;
  const padX = 20;
  const padY = 20;
  const rows = Math.max(1, Math.ceil(diagramItems.length / cols));
  const svgW = padX * 2 + cols * nodeW + (cols - 1) * gapX;
  const svgH = padY * 2 + rows * nodeH + (rows - 1) * gapY;

  return (
    <div
      className="rounded-lg border border-cyan-500/35 bg-[#090f1d] p-3 space-y-3"
      data-testid="storyboard-player"
    >
      {/* Header + Mode Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Film className="w-4 h-4 text-cyan-400 shrink-0" />
          <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300 truncate">
            Equation Storyboard
          </span>
          <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-[10px] text-slate-300 tabular-nums">
            {safeIndex + 1} / {scenes.length}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Probe Mode toggle */}
          <button
            type="button"
            onClick={() => setProbeMode((p) => !p)}
            data-testid="probe-mode-btn"
            className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
              probeMode
                ? 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                : 'bg-[#111827] border-[#1e293b] text-slate-400 hover:text-white'
            }`}
            title="Click nodes for Red/Black voltage probes or components for I/V/P"
          >
            <Crosshair className="w-3 h-3" />
            <span>Probe</span>
          </button>

          {/* Quiz Me toggle */}
          <button
            type="button"
            onClick={() => {
              setQuizEnabled((q) => !q);
              setQuizAnswered(null);
              setQuizPromptOpen(false);
            }}
            data-testid="quiz-me-btn"
            className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
              quizEnabled
                ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                : 'bg-[#111827] border-[#1e293b] text-slate-400 hover:text-white'
            }`}
            title="Enable Predict-First intuition checkpoints"
          >
            <HelpCircle className="w-3 h-3" />
            <span>Quiz Me</span>
          </button>

          {/* Export SVG button */}
          <button
            type="button"
            onClick={handleExportSvg}
            data-testid="export-svg-btn"
            className="flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border bg-[#111827] border-[#1e293b] text-cyan-300 hover:border-cyan-400/60 cursor-pointer"
            title="Download standalone annotated .svg study sheet"
          >
            <Download className="w-3 h-3" />
            <span>Export SVG</span>
          </button>

          {/* Audience level toggle */}
          <div className="flex items-center rounded-md bg-[#111827] border border-[#1e293b] p-0.5">
            {(['kids', 'student', 'pro'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setLevel(lvl)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold capitalize transition-colors cursor-pointer ${
                  level === lvl
                    ? 'bg-cyan-500/25 text-cyan-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Ideal vs Real-World compact 2-column badge (when diff data exists) */}
      {solverResult?.ideal?.valid && solverResult?.realWorld?.valid && (
        <div className="grid grid-cols-2 gap-2 text-[10.5px] font-mono">
          <div className="rounded bg-[#0f1623] border border-[#1e293b] px-2.5 py-1.5 flex items-center justify-between">
            <span className="text-slate-400">Ideal Textbook</span>
            <span className="text-cyan-300">KCL {(solverResult.ideal.kcl_max_residual_a ?? 0).toExponential(1)} A</span>
          </div>
          <div className="rounded bg-[#0f1623] border border-amber-500/30 px-2.5 py-1.5 flex items-center justify-between">
            <span className="text-amber-200">Real Breadboard</span>
            <span className="text-amber-300">KCL {(solverResult.realWorld.kcl_max_residual_a ?? 0).toExponential(1)} A</span>
          </div>
        </div>
      )}

      {/* Synchronized Interactive SVG Circuit Map */}
      <div className="rounded-md border border-[#1e293b] bg-[#060a14] p-2 overflow-x-auto">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="w-full h-auto max-h-44 select-none"
          role="img"
          aria-label="Synchronized circuit storyboard map"
        >
          <defs>
            <filter id="sb-focus-blur" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="4" />
            </filter>
          </defs>

          {diagramItems.map((id, idx) => {
            if (idx === 0) return null;
            const prevCol = (idx - 1) % cols;
            const prevRow = Math.floor((idx - 1) / cols);
            const col = idx % cols;
            const row = Math.floor(idx / cols);
            if (row !== prevRow) return null;
            const x1 = padX + prevCol * (nodeW + gapX) + nodeW;
            const y1 = padY + prevRow * (nodeH + gapY) + nodeH / 2;
            const x2 = padX + col * (nodeW + gapX);
            const isActiveLink =
              activeHighlights.has(id) || activeHighlights.has(diagramItems[idx - 1]);
            return (
              <line
                key={`lnk_${id}`}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y1}
                stroke={isActiveLink ? SCHEMATIC_THEME.colors.accent : SCHEMATIC_THEME.colors.idleWire}
                strokeWidth={SCHEMATIC_THEME.stroke.wireWidthPx}
                strokeOpacity={isActiveLink ? 0.9 : SCHEMATIC_THEME.colors.dimmedOpacity}
                strokeDasharray={isActiveLink ? '4 2' : undefined}
              />
            );
          })}

          {diagramItems.map((id, idx) => {
            const col = idx % cols;
            const row = Math.floor(idx / cols);
            const x = padX + col * (nodeW + gapX);
            const y = padY + row * (nodeH + gapY);
            const isHovered = hoveredTargetId === id;
            const isActive = probeMode || isHovered || activeHighlights.has(id);
            const isNode = isNodeId(id);
            const br = branches[id];
            const isHot = br && Math.abs(br.power_w) > 0.25 && br.type === 'R';
            const isRed = redProbe === id;
            const isBlack = blackProbe === id && probeMode;

            const subLabel = isNode
              ? nodeVoltages[id] !== undefined
                ? fmtShort(nodeVoltages[id], 'V')
                : 'NODE'
              : br
                ? fmtShort(br.current_n1_to_n2, 'A')
                : 'PART';

            return (
              <g
                key={id}
                onClick={() => handleElementClick(id)}
                className="cursor-pointer transition-opacity duration-150"
                style={{ opacity: isActive ? 1 : SCHEMATIC_THEME.colors.dimmedOpacity }}
              >
                {(isActive || isHot) && (
                  <rect
                    x={x}
                    y={y}
                    width={nodeW}
                    height={nodeH}
                    rx={isNode ? 22 : SCHEMATIC_THEME.box.selectedRadiusPx}
                    fill="none"
                    stroke={isHot ? SCHEMATIC_THEME.colors.thermalHot : isRed ? SCHEMATIC_THEME.colors.faultRed : SCHEMATIC_THEME.colors.accent}
                    strokeWidth={3}
                    strokeOpacity={0.25}
                    filter="url(#sb-focus-blur)"
                  />
                )}
                <rect
                  x={x}
                  y={y}
                  width={nodeW}
                  height={nodeH}
                  rx={isNode ? 22 : SCHEMATIC_THEME.box.selectedRadiusPx}
                  fill={isHot ? 'rgba(251, 191, 36, 0.08)' : isActive ? (isNode ? SCHEMATIC_THEME.colors.nodeFill : SCHEMATIC_THEME.colors.componentActiveFill) : SCHEMATIC_THEME.colors.componentFill}
                  stroke={isHot ? SCHEMATIC_THEME.colors.thermalHot : isRed ? SCHEMATIC_THEME.colors.faultRed : isBlack ? '#94a3b8' : isActive ? SCHEMATIC_THEME.colors.accent : '#334155'}
                  strokeWidth={isActive ? SCHEMATIC_THEME.box.selectedStrokeWidthPx : SCHEMATIC_THEME.box.hoverStrokeWidthPx}
                />
                <text
                  x={x + nodeW / 2}
                  y={y + nodeH / 2 - 5}
                  textAnchor="middle"
                  fill={isHot ? '#fed7aa' : isActive ? SCHEMATIC_THEME.labels.designatorColor : '#94a3b8'}
                  fontSize={SCHEMATIC_THEME.labels.designatorFontSizePx - 1}
                  fontFamily="monospace"
                  fontWeight={SCHEMATIC_THEME.labels.designatorFontWeight}
                  style={SCHEMATIC_LABEL_HALO_STYLE}
                >
                  {id === '0' ? '0 (GND)' : id.slice(0, 12)}
                </text>
                <text
                  x={x + nodeW / 2}
                  y={y + nodeH / 2 + 11}
                  textAnchor="middle"
                  fill={isHot ? '#fdba74' : isActive ? SCHEMATIC_THEME.labels.valueColor : '#64748b'}
                  fontSize={SCHEMATIC_THEME.labels.valueFontSizePx - 2}
                  fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
                  style={SCHEMATIC_LABEL_HALO_STYLE}
                >
                  {isHot ? 'HOT >0.25W' : subLabel}
                </text>
                {isHot && <title>{SCHEMATIC_THEME.thermal.tooltipText}</title>}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Virtual Multimeter Probe Readout */}
      {probeMode && (
        <div
          className="rounded-md border border-rose-500/35 bg-[#0b101b] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono"
          data-testid="virtual-multimeter"
        >
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-rose-300">● Red: {redProbe || 'click node'}</span>
            <span className="text-slate-300">● Black: {blackProbe || '0'}</span>
            {vDiff !== null && (
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-bold">
                V_diff = {vDiff.toFixed(4)} V
              </span>
            )}
          </div>
          {probedBranch && probedComponent && (
            <span className="text-cyan-200 flex items-center gap-1.5">
              {Math.abs(probedBranch.power_w) > 0.25 && <Flame className="w-3.5 h-3.5 text-orange-400" />}
              {probedComponent}: {fmtShort(probedBranch.v_drop, 'V')} · {fmtShort(probedBranch.current_n1_to_n2, 'A')} · {fmtShort(probedBranch.power_w, 'W')}
            </span>
          )}
        </div>
      )}

      {/* "Predict First" Quiz Checkpoint */}
      {quizPromptOpen && (
        <div className="rounded-md border border-amber-500/45 bg-amber-500/10 p-3 space-y-2 font-sans">
          <div className="text-[11.5px] font-semibold text-amber-200">
            Predict First: If you increase resistance R in this loop, what happens to the branch current I?
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {([
              ['up', 'Goes Up'],
              ['down', 'Goes Down'],
              ['same', 'Stays Same'],
            ] as const).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => {
                  setQuizAnswered(val);
                  setQuizPromptOpen(false);
                  setSceneIndex(Math.min(scenes.length - 1, safeIndex + 1));
                }}
                className="px-3 py-1 rounded bg-[#111827] hover:bg-amber-500/20 border border-amber-400/50 text-amber-100 text-[11px] font-semibold cursor-pointer"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {quizAnswered && (
        <div className={`rounded-md border px-3 py-2 text-[11.5px] flex items-center gap-2 font-sans ${
          quizAnswered === correctQuizChoice
            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
            : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
        }`}>
          {quizAnswered === correctQuizChoice ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <XCircle className="w-4 h-4 shrink-0" />
          )}
          <span>
            {quizAnswered === correctQuizChoice
              ? 'Correct! By Ohm’s Law (I = V / R), a bigger resistance squeezes the flow so current goes down.'
              : 'Not quite — by Ohm’s Law (I = V / R), a bigger resistance makes the pipe narrower, so current goes down.'}
          </span>
        </div>
      )}

      {/* Sequential Animated Equation Tokens */}
      {activeScene.equation_tokens && activeScene.equation_tokens.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {activeScene.equation_tokens.map((tok, i) => (
            <div
              key={`${activeScene.id}_${i}`}
              onMouseEnter={() => tok.target_id && setHoveredTargetId(tok.target_id)}
              onMouseLeave={() => setHoveredTargetId(null)}
              onClick={() => tok.target_id && handleElementClick(tok.target_id)}
              className="flex flex-wrap items-center gap-1.5 rounded-md border border-[#1e293b] bg-[#0f1623] px-2.5 py-1.5 font-mono text-[11px] hover:border-indigo-400/60 transition-all duration-300 cursor-pointer"
            >
              <span className="text-[9px] font-sans font-bold uppercase tracking-wider text-slate-500">
                {tok.label}
              </span>
              <span className="text-cyan-300 font-semibold">{tok.symbol}</span>
              <ArrowRight className="w-3 h-3 text-slate-500" />
              <span
                className={`text-amber-300 font-semibold transition-all duration-300 ${
                  revealStage >= 1 ? 'opacity-100 translate-y-0' : 'opacity-20 translate-y-1'
                }`}
              >
                {tok.value}
              </span>
              {tok.result && tok.result !== tok.value && (
                <>
                  <span className="text-slate-500">=</span>
                  <span
                    className={`text-emerald-300 font-bold transition-all duration-300 ${
                      revealStage >= 2 ? 'opacity-100 translate-y-0' : 'opacity-20 translate-y-1'
                    }`}
                  >
                    {tok.result}
                  </span>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Active Caption */}
      <div className="rounded-md bg-[#0f1623] border border-[#1e293b] px-3 py-2 text-[12.5px] leading-relaxed text-slate-200 font-sans">
        {activeCaption}
      </div>

      {/* Timeline Scrubber + Playback Controls */}
      <div className="space-y-2">
        <input
          type="range"
          min={0}
          max={100}
          step={0.5}
          value={overallProgress}
          onChange={(e) => {
            const pct = Number(e.target.value) / 100;
            const target = Math.min(scenes.length - 1, Math.floor(pct * scenes.length));
            setSceneIndex(target);
            setElapsedMs(0);
          }}
          aria-label="Storyboard timeline scrubber"
          className="w-full accent-cyan-400 cursor-pointer"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSceneIndex((idx) => Math.max(0, idx - 1));
                setElapsedMs(0);
              }}
              disabled={safeIndex === 0}
              aria-label="Previous scene"
              className="p-1.5 rounded bg-[#121a2a] hover:bg-[#1c2840] disabled:opacity-40 border border-[#1e293b] text-slate-200 cursor-pointer"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (!isPlaying && safeIndex === scenes.length - 1) {
                  setSceneIndex(0);
                  setElapsedMs(0);
                }
                setIsPlaying((p) => !p);
              }}
              aria-label={isPlaying ? 'Pause storyboard' : 'Play storyboard'}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-semibold cursor-pointer"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (quizEnabled && safeIndex === scenes.length - 2 && !quizAnswered) {
                  setQuizPromptOpen(true);
                  setIsPlaying(false);
                  return;
                }
                setSceneIndex((idx) => Math.min(scenes.length - 1, idx + 1));
                setElapsedMs(0);
              }}
              disabled={safeIndex >= scenes.length - 1}
              aria-label="Next scene"
              className="p-1.5 rounded bg-[#121a2a] hover:bg-[#1c2840] disabled:opacity-40 border border-[#1e293b] text-slate-200 cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSpeed(s)}
                className={`px-2 py-1 rounded text-[10px] font-mono font-bold border cursor-pointer ${
                  speed === s
                    ? 'bg-indigo-500/25 border-indigo-400/60 text-indigo-200'
                    : 'bg-[#121a2a] border-[#1e293b] text-slate-400 hover:text-white'
                }`}
              >
                {s}x
              </button>
            ))}
            <button
              type="button"
              onClick={() => setIsMuted((m) => !m)}
              aria-label={isMuted ? 'Unmute narration' : 'Mute narration'}
              title={isMuted ? 'Read caption aloud' : 'Mute narration'}
              className={`p-1.5 rounded border cursor-pointer ${
                isMuted
                  ? 'bg-[#121a2a] border-[#1e293b] text-slate-400 hover:text-white'
                  : 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
              }`}
            >
              {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
