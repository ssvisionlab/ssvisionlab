import React, { useMemo, useRef, useState } from 'react';
import { Flame, RotateCcw, Scissors, Sliders, Sun, Zap } from 'lucide-react';
import { solveRealWorldCircuit } from '../../electronics/simulation/RealWorldCircuitSolver';
import { buildComponentLabelMap } from '../../editor/workspace/schematicAnnotations';
import { SCHEMATIC_THEME } from '../../editor/workspace/schematicTheme';
import type { SolveCircuitResponse } from '../../core/kernel/EngineeringAPI';
import {
  buildExplainSummary,
  buildLiveCircuitSnapshot,
  buildSliderReaction,
  buildVisualStepCards,
  formatOhms,
  formatVolts,
  isResistorComponent,
  isSourceComponent,
  parseOhmsValue,
  parseVoltsValue,
  type ExplainLevel,
} from './circuitExplainEngine';

interface InteractiveCircuitLabProps {
  readonly workspace: any;
  readonly explainLevel: ExplainLevel;
  readonly backendResult?: SolveCircuitResponse | null;
  readonly onCircuitMutated?: () => void;
}

interface OriginalSnapshot {
  compProps: Map<string, { voltage?: any; resistance?: any; value?: any }>;
  wireBroken: Map<string, boolean>;
}

const SLIDER_RESISTOR_MAX = 10000;

export const InteractiveCircuitLab: React.FC<InteractiveCircuitLabProps> = ({
  workspace,
  explainLevel,
  backendResult,
  onCircuitMutated,
}) => {
  const [tick, setTick] = useState(0);
  const [reaction, setReaction] = useState<string | null>(null);
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const originalRef = useRef<OriginalSnapshot | null>(null);

  const captureOriginalIfNeeded = () => {
    if (originalRef.current || !workspace?.componentManager) return;
    const compProps = new Map<string, { voltage?: any; resistance?: any; value?: any }>();
    for (const c of workspace.componentManager.getAllComponents()) {
      compProps.set(c.id, {
        voltage: c.properties?.voltage,
        resistance: c.properties?.resistance,
        value: c.properties?.value,
      });
    }
    const wireBroken = new Map<string, boolean>();
    for (const w of workspace.wireManager?.getWires?.() || []) {
      wireBroken.set(w.id, Boolean(w.broken));
    }
    originalRef.current = { compProps, wireBroken };
  };

  const applyAndSolve = () => {
    if (!workspace?.componentManager) return null;
    const comps = workspace.componentManager.getAllComponents();
    const wires = workspace.wireManager?.getWires?.() || [];
    const summary = solveRealWorldCircuit(comps, wires, {
      mutateComponents: true,
      isRunning: true,
    });
    workspace.simulationSummary = summary;
    workspace.showRealWorldOverlay = true;
    workspace.emit('stateChange' as any, { reason: 'interactive-lab' });
    setTick((t) => t + 1);
    onCircuitMutated?.();
    return summary;
  };

  const setCanvasHighlights = (ids: string[]) => {
    if (!workspace) return;
    workspace.highlightedComponentIds = ids;
    workspace.emit('stateChange' as any, { reason: 'highlight' });
  };

  const snapshot = useMemo(
    () => buildLiveCircuitSnapshot(workspace, tick > 0 ? null : backendResult),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workspace, backendResult, tick]
  );

  const tunableControls = useMemo(() => {
    if (!workspace?.componentManager) return [];
    const comps: any[] = workspace.componentManager.getAllComponents();
    const labelMap = buildComponentLabelMap(comps);
    const items: Array<{
      comp: any;
      ref: string;
      kind: 'source' | 'resistor';
      value: number;
    }> = [];
    for (const c of comps) {
      const defId = String(c.definitionId || '').toLowerCase();
      const ref = labelMap.get(c.id)?.reference || c.name || c.id;
      if (isSourceComponent(defId)) {
        items.push({
          comp: c,
          ref,
          kind: 'source',
          value: parseVoltsValue(c.properties?.voltage ?? c.properties?.value, 5),
        });
      } else if (isResistorComponent(defId)) {
        items.push({
          comp: c,
          ref,
          kind: 'resistor',
          value: parseOhmsValue(c.properties?.resistance ?? c.properties?.value, 1000),
        });
      }
    }
    return items.slice(0, 4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace, tick]);

  if (!snapshot) {
    return null;
  }

  const summaryItems = buildExplainSummary(snapshot, explainLevel);
  const stepCards = buildVisualStepCards(snapshot, explainLevel);
  const hasLedComponent = workspace.componentManager
    .getAllComponents()
    .some((component: any) => String(component.definitionId || '').toLowerCase().includes('led'));

  const handleSliderChange = (
    comp: any,
    ref: string,
    kind: 'source' | 'resistor',
    oldVal: number,
    newVal: number
  ) => {
    captureOriginalIfNeeded();
    const prevMa = snapshot.totalCurrentMa;
    if (!comp.properties) comp.properties = {};
    if (kind === 'source') {
      comp.properties.voltage = `${newVal}V`;
      comp.properties.value = `${newVal}V`;
    } else {
      comp.properties.resistance = `${newVal}Ω`;
      comp.properties.value = formatOhms(newVal);
    }
    const after = applyAndSolve();
    const nextMa = Math.abs(after?.totalCurrentMa ?? 0);
    setReaction(
      buildSliderReaction(
        prevMa,
        nextMa,
        ref,
        kind === 'source' ? formatVolts(oldVal) : formatOhms(oldVal),
        kind === 'source' ? formatVolts(newVal) : formatOhms(newVal),
        kind,
        explainLevel
      )
    );
  };

  const handleWhatIf = (action: 'brighter' | 'open' | 'short' | 'reset') => {
    if (!workspace?.componentManager) return;
    captureOriginalIfNeeded();
    const prevMa = snapshot.totalCurrentMa;
    const comps: any[] = workspace.componentManager.getAllComponents();
    const wires: any[] = workspace.wireManager?.getWires?.() || [];

    if (action === 'reset') {
      if (originalRef.current) {
        for (const c of comps) {
          const orig = originalRef.current.compProps.get(c.id);
          if (orig && c.properties) {
            if (orig.voltage !== undefined) c.properties.voltage = orig.voltage;
            if (orig.resistance !== undefined) c.properties.resistance = orig.resistance;
            if (orig.value !== undefined) c.properties.value = orig.value;
          }
        }
        for (const w of wires) {
          const wasBroken = originalRef.current.wireBroken.get(w.id);
          if (wasBroken !== undefined) w.broken = wasBroken;
        }
      }
      applyAndSolve();
      setReaction(buildSliderReaction(prevMa, prevMa, '', '', '', 'reset', explainLevel));
      return;
    }

    if (action === 'brighter') {
      // Unbreak wires first, then raise primary source voltage to 12V (or +3V) and ease resistance
      for (const w of wires) w.broken = false;
      const src = tunableControls.find((t) => t.kind === 'source');
      const res = tunableControls.find((t) => t.kind === 'resistor');
      let ref = 'V1';
      let oldLabel = '';
      let newLabel = '';
      if (src) {
        ref = src.ref;
        oldLabel = formatVolts(src.value);
        const nextV = Math.min(24, Math.max(9, Math.round(src.value + 4)));
        src.comp.properties.voltage = `${nextV}V`;
        src.comp.properties.value = `${nextV}V`;
        newLabel = formatVolts(nextV);
      } else if (res) {
        ref = res.ref;
        oldLabel = formatOhms(res.value);
        const nextR = Math.max(100, Math.round(res.value * 0.4));
        res.comp.properties.resistance = `${nextR}Ω`;
        res.comp.properties.value = formatOhms(nextR);
        newLabel = formatOhms(nextR);
      }
      const after = applyAndSolve();
      setReaction(
        buildSliderReaction(prevMa, Math.abs(after?.totalCurrentMa ?? 0), ref, oldLabel, newLabel, 'source', explainLevel)
      );
      return;
    }

    if (action === 'open') {
      if (wires.length > 0) {
        wires[0].broken = true;
      }
      const after = applyAndSolve();
      setReaction(
        buildSliderReaction(prevMa, Math.abs(after?.totalCurrentMa ?? 0), 'wire', 'closed', 'open', 'open', explainLevel)
      );
      return;
    }

    if (action === 'short') {
      for (const w of wires) w.broken = false;
      const res = tunableControls.find((t) => t.kind === 'resistor');
      if (res) {
        const oldLabel = formatOhms(res.value);
        res.comp.properties.resistance = '10Ω';
        res.comp.properties.value = '10Ω';
        const after = applyAndSolve();
        setReaction(
          buildSliderReaction(prevMa, Math.abs(after?.totalCurrentMa ?? 0), res.ref, oldLabel, '10Ω', 'short', explainLevel)
        );
      }
    }
  };

  return (
    <div className="space-y-2.5" data-testid="interactive-circuit-lab">
      {/* 1. Zero-AI Progressive Explanation Card */}
      <div className="rounded-lg border border-[#1e293b] bg-[#0b101b] p-2.5 space-y-2">
        {summaryItems.map((item) => (
          <div key={item.label} className="flex items-start gap-2.5 text-[12px] leading-snug">
            <span className="text-base leading-none shrink-0 mt-0.5">{item.emoji}</span>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: item.color }}>
                {item.label}
              </div>
              <div className="text-slate-200 font-sans mt-0.5">{item.text}</div>
            </div>
          </div>
        ))}

        {snapshot.hasHotPart && (
          <div
            className="flex items-start gap-2 rounded-md border border-orange-500/45 bg-orange-500/10 px-2.5 py-1.5 text-[11px] text-orange-200"
            title={SCHEMATIC_THEME.thermal.tooltipText}
          >
            <Flame className="w-3.5 h-3.5 shrink-0 mt-0.5 text-orange-400" />
            <span>{SCHEMATIC_THEME.thermal.tooltipText}</span>
          </div>
        )}
      </div>

      {/* 2. "Play & Break It" Interactive Sliders & What-If Bar */}
      {tunableControls.length > 0 && (
        <div className="rounded-lg border border-[#1e293b] bg-[#0b101b] p-2.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-cyan-300">
              <Sliders className="w-3.5 h-3.5" />
              Play &amp; Break It
            </span>
            <button
              type="button"
              onClick={() => handleWhatIf('reset')}
              className="flex items-center gap-1 px-2 py-0.5 rounded border border-[#26344d] bg-[#111a2b] hover:bg-[#19263e] text-[10px] font-medium text-slate-300 cursor-pointer"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              Reset
            </button>
          </div>

          <div className="space-y-2">
            {tunableControls.map((ctrl) => (
              <label key={ctrl.comp.id} className="block space-y-1">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="text-[#38BDF8] font-bold">
                    {ctrl.ref}{' '}
                    <span className="font-sans font-normal text-slate-400">
                      {ctrl.kind === 'source'
                        ? explainLevel === 'kids'
                          ? '(Pump Push)'
                          : '(Voltage)'
                        : explainLevel === 'kids'
                          ? '(Speed Bump)'
                          : '(Resistance)'}
                    </span>
                  </span>
                  <span className="text-slate-100 tabular-nums">
                    {ctrl.kind === 'source' ? formatVolts(ctrl.value) : formatOhms(ctrl.value)}
                  </span>
                </div>
                <input
                  type="range"
                  min={ctrl.kind === 'source' ? 0 : 10}
                  max={ctrl.kind === 'source' ? 24 : SLIDER_RESISTOR_MAX}
                  step={ctrl.kind === 'source' ? 0.5 : 10}
                  value={Math.min(
                    ctrl.kind === 'source' ? 24 : SLIDER_RESISTOR_MAX,
                    Math.max(ctrl.kind === 'source' ? 0 : 10, ctrl.value)
                  )}
                  onChange={(e) =>
                    handleSliderChange(ctrl.comp, ctrl.ref, ctrl.kind, ctrl.value, Number(e.target.value))
                  }
                  className="w-full accent-cyan-400 cursor-pointer h-1.5"
                />
              </label>
            ))}
          </div>

          {/* 1-Line Live Reaction */}
          {reaction && (
            <div className="rounded-md bg-[#0f1623] border border-cyan-500/30 px-2.5 py-1.5 text-[11.5px] text-cyan-100 font-sans">
              {reaction}
            </div>
          )}

          {/* "What If?" Challenge Bar */}
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {hasLedComponent && (
              <button
                type="button"
                onClick={() => handleWhatIf('brighter')}
                className="flex items-center gap-1 px-2 py-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-200 text-[10.5px] font-semibold cursor-pointer"
              >
                <Sun className="w-3 h-3" />
                Make it brighter
              </button>
            )}
            <button
              type="button"
              onClick={() => handleWhatIf('open')}
              className="flex items-center gap-1 px-2 py-1 rounded-md border border-slate-600/60 bg-slate-800/70 hover:bg-slate-700/70 text-slate-200 text-[10.5px] font-semibold cursor-pointer"
            >
              <Scissors className="w-3 h-3" />
              Cut the wire
            </button>
            <button
              type="button"
              onClick={() => handleWhatIf('short')}
              className="flex items-center gap-1 px-2 py-1 rounded-md border border-orange-500/45 bg-orange-500/10 hover:bg-orange-500/20 text-orange-200 text-[10.5px] font-semibold cursor-pointer"
            >
              <Zap className="w-3 h-3" />
              Shortcut the battery
            </button>
          </div>
        </div>
      )}

      {/* 3. Visual Step-by-Step Cards (hover/click highlights exact parts on the live canvas) */}
      <div className="space-y-1.5">
        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-0.5">
          Step-by-Step Visual Walkthrough
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {stepCards.map((card) => {
            const isActive = activeCardId === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onMouseEnter={() => {
                  setActiveCardId(card.id);
                  setCanvasHighlights(card.highlightIds);
                }}
                onMouseLeave={() => {
                  setActiveCardId(null);
                  setCanvasHighlights([]);
                }}
                onClick={() => {
                  const next = isActive ? null : card.id;
                  setActiveCardId(next);
                  setCanvasHighlights(next ? card.highlightIds : []);
                }}
                className={`text-left rounded-lg border p-2.5 transition-colors cursor-pointer space-y-1 ${
                  isActive
                    ? 'border-cyan-400/70 bg-cyan-500/10'
                    : 'border-[#1e293b] bg-[#0b101b] hover:border-cyan-500/40'
                }`}
              >
                <div className="flex items-center gap-1.5 text-[10.5px] font-bold text-cyan-300">
                  <span>{card.emoji}</span>
                  <span>
                    {card.stepNumber}. {card.title}
                  </span>
                </div>
                <div className="font-mono text-[11.5px] font-semibold text-white truncate">
                  {card.headline}
                </div>
                {typeof card.flowRatio === 'number' && (
                  <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden my-1">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.round(card.flowRatio * 100)}%`,
                        background:
                          card.flowRatio === 0
                            ? '#475569'
                            : 'linear-gradient(90deg, #38BDF8 0%, #10B981 55%, #FACC15 100%)',
                      }}
                    />
                  </div>
                )}
                <div className="text-[10.5px] text-slate-400 leading-snug">{card.detail}</div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
