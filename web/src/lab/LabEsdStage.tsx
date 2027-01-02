import { useMemo, useRef, useState } from 'react';
import { Flame, LocateFixed, Volume2, Zap } from 'lucide-react';
import { Component } from '../electronics/component/Component';
import type { ComponentDefinition } from '../electronics/component/ComponentDefinition';
import type { DynamicSchematicResult } from '../electronics/catalog/catalogMetadata';
import {
  buildDynamicSchematic,
  normalizeCatalogPhysicalMeta,
  normalizeCatalogSchematicMeta,
} from '../electronics/catalog/catalogMetadata';
import { normalizeSymbolSvgMarkup } from '../editor/workspace/schematicTheme';
import { buildPhysicalComponentSvg } from '../core/services/render/physicalComponentSvg';
import type { SimulateResponsePayload } from '../core/api/simulateClient';
import { OWON_TRACE_COLORS } from '../ui/panels/OwonSmartDsCro';
import { KINGST_CHANNEL_COLORS } from '../ui/panels/LogicAnalyzerFaceplate';
import { getLabDutGroup, type LabDut, type LabFault } from './labTestBenchBuilder';
import { buildLabWireAppearanceSvg, getLabVisualFamily, resolveLabLedState } from './labDutVisualModel';
import { formatPartNumberBadge } from './labWorkbenchModel';

export type ActiveProbeTarget =
  | 'red'
  | 'black'
  | 'psu_pos'
  | 'psu_gnd'
  | 'psu_neg'
  | 'ch1'
  | 'ch2'
  | 'sig'
  | `la:${number}`
  | null;

export interface ChannelBadge {
  target: Exclude<ActiveProbeTarget, null>;
  shortLabel: string;
  fullLabel: string;
  color: string;
  pin: string;
}

interface LabEsdStageProps {
  dut: LabDut;
  properties: Record<string, unknown>;
  fault: LabFault;
  result: SimulateResponsePayload | null;
  branchCurrentMa: number | null;
  outputEnabled?: boolean;
  showPsuLeads?: boolean;
  showDmmLeads: boolean;
  showCroLead: boolean;
  redPin: string;
  blackPin: string;
  psuPosPin?: string;
  psuNegPin?: string;
  psuGndPin?: string;
  ch1Pin: string;
  ch2Pin?: string;
  sigPin?: string;
  laPins?: Record<number, string>;
  activeProbe: ActiveProbeTarget;
  onPinClick: (pinName: string) => void;
  onClearActiveProbe: () => void;
  onArmProbe?: (target: ActiveProbeTarget) => void;
  onClearChannel?: (target: Exclude<ActiveProbeTarget, null>) => void;
  onUpdateProperties?: (patch: Record<string, unknown>) => void;
  continuityBeep: boolean;
  pinLogicStates?: Record<string, 0 | 1 | 'Z'>;
  onToggleDigitalInput?: (pinName: string) => void;
  digitalInputNames?: string[];
  busy: boolean;
  onArmCh1Probe?: () => void;
  onArmRedProbe?: () => void;
  onArmBlackProbe?: () => void;
}

interface LabRenderDefinition extends ComponentDefinition {
  componentSvg: string;
  iconSvg: string;
  pins: DynamicSchematicResult['pins'];
  visibleBounds: DynamicSchematicResult['visibleBounds'];
  normalizedBounds: DynamicSchematicResult['normalizedBounds'];
}

function buildRenderModel(
  dut: LabDut,
  properties: Record<string, unknown>,
  fault: LabFault,
  result: SimulateResponsePayload | null,
  branchCurrentMa: number | null,
): { schematicSvg: string; physicalSvg: string } {
  const family = getLabVisualFamily(dut);
  if (family === 'wire') {
    return {
      schematicSvg: buildLabWireAppearanceSvg(properties, fault, 'schematic'),
      physicalSvg: buildLabWireAppearanceSvg(properties, fault, 'physical'),
    };
  }
  const inferredRenderType = family === 'ic' ? 'ic_box' : dut.id;
  const schematic =
    normalizeCatalogSchematicMeta({
      id: dut.id,
      displayName: dut.displayName,
      renderType: dut.renderType || inferredRenderType,
      ports: dut.ports,
      schematic: dut.schematic || (dut.isCustom ? { shape: 'ic_box' } : undefined),
    }) ||
    normalizeCatalogSchematicMeta({
      id: dut.id,
      renderType: dut.renderType || inferredRenderType,
      ports: dut.ports,
    });
  if (!schematic) {
    throw new Error(`No schematic pin metadata for ${dut.displayName}.`);
  }

  const generated = buildDynamicSchematic(schematic, dut.displayName, dut.id);
  const physical = normalizeCatalogPhysicalMeta({ physical: dut.physical });
  const metric =
    result?.componentMetrics?.DUT && typeof result.componentMetrics.DUT === 'object'
      ? (result.componentMetrics.DUT as Record<string, unknown>)
      : {};
  const ledState = resolveLabLedState(result, fault, branchCurrentMa);
  const metricCurrentMa = Number(metric.currentMa ?? metric.current_ma);
  const currentMa = Number.isFinite(metricCurrentMa) ? Math.abs(metricCurrentMa) : ledState.currentMa;
  const simMetrics = {
    ...(currentMa !== null ? { currentMa } : {}),
    ...(typeof metric.brightness === 'number' ? { brightness: metric.brightness } : {}),
    on: ledState.on,
    broken: ledState.broken || Boolean(metric.broken || metric.blown),
    overheated: Boolean(metric.overheated),
  };
  const renderDefinition: LabRenderDefinition = {
    id: dut.id,
    displayName: dut.displayName,
    categoryId: dut.category,
    description: dut.description || '',
    svgPath: '',
    icon: 'Cpu',
    simulationClass: class {},
    tags: [],
    metadata: {
      renderType: dut.renderType || inferredRenderType || schematic.shape,
      schematic,
      physical,
      limits: dut.limits,
      ports: dut.ports,
    },
    componentSvg: generated.componentSvg,
    iconSvg: generated.iconSvg,
    pins: generated.pins,
    visibleBounds: generated.visibleBounds,
    normalizedBounds: generated.normalizedBounds,
  };
  const visualComponent = new Component(
    'DUT',
    renderDefinition,
    { position: { x: 0, y: 0 }, rotation: 0, scale: { x: 1, y: 1 } },
    { ...properties, fault, broken: simMetrics.broken, _sim: simMetrics },
  );
  const physicalSvg = buildPhysicalComponentSvg(visualComponent, {
    simMetrics,
    simSummary: { componentMetrics: { DUT: metric } },
  });

  return {
    schematicSvg: normalizeSymbolSvgMarkup(generated.componentSvg),
    physicalSvg: physicalSvg
      ? normalizeSymbolSvgMarkup(physicalSvg)
      : normalizeSymbolSvgMarkup(generated.componentSvg),
  };
}

interface PinAnchor {
  name: string;
  direction?: string;
  dx: number;
  dy: number;
  side: 'left' | 'right' | 'bottom';
}

function computeRelativePinAnchors(dut: LabDut, isMultiPin: boolean): PinAnchor[] {
  const ports = dut.ports;
  if (ports.length === 0) return [];

  if (!isMultiPin && ports.length === 2) {
    return [
      { name: ports[0].name, direction: ports[0].direction, dx: -158, dy: 0, side: 'left' },
      { name: ports[1].name, direction: ports[1].direction, dx: 158, dy: 0, side: 'right' },
    ];
  }

  if (!isMultiPin && ports.length === 3) {
    return [
      { name: ports[0].name, direction: ports[0].direction, dx: -148, dy: -22, side: 'left' },
      { name: ports[1].name, direction: ports[1].direction, dx: 0, dy: 96, side: 'bottom' },
      { name: ports[2].name, direction: ports[2].direction, dx: 148, dy: -22, side: 'right' },
    ];
  }

  // Free-floating dual-inline pin ring around large multi-pin IC/gate
  const leftCount = Math.ceil(ports.length / 2);
  const leftPins = ports.slice(0, leftCount);
  const rightPins = ports.slice(leftCount);
  const anchors: PinAnchor[] = [];
  const halfSpanY = Math.max(66, Math.min(104, (Math.max(leftCount, rightPins.length) - 1) * 14));
  const halfX = 148;

  leftPins.forEach((port, idx) => {
    const dy = leftPins.length === 1 ? 0 : -halfSpanY + (idx / (leftPins.length - 1)) * (halfSpanY * 2);
    anchors.push({ name: port.name, direction: port.direction, dx: -halfX, dy, side: 'left' });
  });
  rightPins.forEach((port, idx) => {
    const dy = rightPins.length === 1 ? 0 : -halfSpanY + (idx / (rightPins.length - 1)) * (halfSpanY * 2);
    anchors.push({ name: port.name, direction: port.direction, dx: halfX, dy, side: 'right' });
  });

  return anchors;
}

function getProbeTargetMeta(target: Exclude<ActiveProbeTarget, null>): { label: string; color: string } {
  if (target === 'red') return { label: 'DMM +', color: '#ef4444' };
  if (target === 'black') return { label: 'COM', color: '#94a3b8' };
  if (target === 'psu_pos') return { label: 'PSU +', color: '#ef4444' };
  if (target === 'psu_gnd') return { label: 'PSU ⏚', color: '#22c55e' };
  if (target === 'psu_neg') return { label: 'PSU −', color: '#64748b' };
  if (target === 'ch1') return { label: 'CH1', color: OWON_TRACE_COLORS.CH1 };
  if (target === 'ch2') return { label: 'CH2', color: OWON_TRACE_COLORS.CH2 };
  if (target === 'sig') return { label: 'SIG', color: '#22d3ee' };
  const idx = Number(target.slice(3)) || 0;
  return {
    label: `D${idx}`,
    color: KINGST_CHANNEL_COLORS[idx % KINGST_CHANNEL_COLORS.length],
  };
}

export function LabEsdStage({
  dut,
  properties,
  fault,
  result,
  branchCurrentMa,
  outputEnabled = true,
  redPin,
  blackPin,
  psuPosPin = '',
  psuNegPin = '',
  psuGndPin = '',
  ch1Pin,
  ch2Pin = '',
  sigPin = '',
  laPins = {},
  activeProbe,
  onPinClick,
  onClearActiveProbe,
  onUpdateProperties,
  continuityBeep,
  pinLogicStates,
  onToggleDigitalInput,
  digitalInputNames = [],
  busy,
}: LabEsdStageProps) {
  const [view, setView] = useState<'physical' | 'schematic'>('physical');
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const knobDragRef = useRef<{ startX: number; startY: number; origWiper: number } | null>(null);

  const visual = useMemo(() => {
    try {
      return { render: buildRenderModel(dut, properties, fault, result, branchCurrentMa), error: '' };
    } catch (error) {
      return { render: null, error: error instanceof Error ? error.message : String(error) };
    }
  }, [dut, properties, fault, result, branchCurrentMa]);

  const group = getLabDutGroup(dut);
  const family = getLabVisualFamily(dut);
  const isMultiPin =
    dut.ports.length >= 4 ||
    group === 'Standard ICs' ||
    group === 'Logic Gates' ||
    group === 'My / Custom ICs';
  const partBadge = formatPartNumberBadge(dut);
  const anchors = useMemo(() => computeRelativePinAnchors(dut, isMultiPin), [dut, isMultiPin]);

  const led = resolveLabLedState(result, fault, branchCurrentMa);
  const metric = (result?.componentMetrics?.DUT && typeof result.componentMetrics.DUT === 'object'
    ? result.componentMetrics.DUT
    : {}) as Record<string, unknown>;
  const currentMa = led.currentMa ?? (Number.isFinite(Number(metric.currentMa)) ? Math.abs(Number(metric.currentMa)) : null);
  const powerMw = Number(metric.powerMw ?? 0);
  const isOverheated = Boolean(metric.overheated) || powerMw > 250 || (currentMa !== null && currentMa > 250);
  const isEnergized = outputEnabled && ((currentMa !== null && currentMa >= 0.1) || led.on);

  const displayedSvg = view === 'schematic' ? visual.render?.schematicSvg : visual.render?.physicalSvg;

  // Provide a shared reference node when the DUT has no physical ground pin.
  const isLocalOrLogicIc = Boolean(
    dut.isCustom ||
    group === 'My / Custom ICs' ||
    group === 'Logic Gates' ||
    group === 'Standard ICs',
  );
  const vccPinRegex = /^(vcc|vdd|v\+|vs\+|vin)$/i;
  const gndPinRegex = /^(gnd|vss|0v|ground|v-)$/i;
  const hasExplicitVcc = dut.ports.some((p) => vccPinRegex.test(p.name));
  const hasExplicitGnd = dut.ports.some((p) => gndPinRegex.test(p.name));
  const needsSyntheticVcc = isLocalOrLogicIc && !hasExplicitVcc;
  const needsSyntheticGnd =
    !hasExplicitGnd &&
    (
      isLocalOrLogicIc ||
      activeProbe === 'red' ||
      activeProbe === 'black' ||
      activeProbe === 'psu_gnd' ||
      activeProbe === 'psu_neg' ||
      activeProbe === 'ch1' ||
      activeProbe === 'ch2' ||
      activeProbe?.startsWith('la:') ||
      blackPin === 'GND' ||
      redPin === 'GND' ||
      psuGndPin === 'GND' ||
      psuNegPin === 'GND' ||
      ch1Pin === 'GND' ||
      ch2Pin === 'GND'
    );

  // Build list of primary channel pills for quick click-to-assign (like Multimeter probe picking)
  const laIndices = useMemo(() => {
    const base = new Set<number>(Object.keys(laPins).map(Number));
    const maxDefault = isMultiPin ? Math.min(4, Math.max(2, dut.ports.length)) : 2;
    for (let i = 0; i < maxDefault; i += 1) base.add(i);
    if (activeProbe?.startsWith('la:')) {
      base.add(Number(activeProbe.slice(3)) || 0);
    }
    return Array.from(base).sort((a, b) => a - b);
  }, [laPins, isMultiPin, dut.ports.length, activeProbe]);

  const primaryChannels: ChannelBadge[] = useMemo(
    () => [
      { target: 'red', shortLabel: 'DMM +', fullLabel: 'Multimeter Red (+)', color: '#ef4444', pin: redPin },
      { target: 'black', shortLabel: 'COM', fullLabel: 'Multimeter Black (COM)', color: '#94a3b8', pin: blackPin },
      { target: 'psu_pos', shortLabel: 'PSU +', fullLabel: 'Wanptek PSU Positive (+)', color: '#ef4444', pin: psuPosPin },
      { target: 'psu_gnd', shortLabel: 'PSU ⏚', fullLabel: 'Wanptek PSU Earth Ground', color: '#22c55e', pin: psuGndPin },
      { target: 'psu_neg', shortLabel: 'PSU −', fullLabel: 'Wanptek PSU Negative (−)', color: '#64748b', pin: psuNegPin },
      { target: 'ch1', shortLabel: 'CH1', fullLabel: 'Oscilloscope CH1', color: OWON_TRACE_COLORS.CH1, pin: ch1Pin },
      { target: 'ch2', shortLabel: 'CH2', fullLabel: 'Oscilloscope CH2', color: OWON_TRACE_COLORS.CH2, pin: ch2Pin },
      { target: 'sig', shortLabel: 'SIG', fullLabel: 'Signal Generator OUT', color: '#22d3ee', pin: sigPin },
      ...laIndices.map((idx) => ({
        target: `la:${idx}` as const,
        shortLabel: `D${idx}`,
        fullLabel: `Logic Analyzer CH${idx}`,
        color: KINGST_CHANNEL_COLORS[idx % KINGST_CHANNEL_COLORS.length],
        pin: laPins[idx] || '',
      })),
    ],
    [redPin, blackPin, psuPosPin, psuGndPin, psuNegPin, ch1Pin, ch2Pin, sigPin, laIndices, laPins],
  );

  // Group attached probes per DUT pin so free-floating pin flags never collide
  const tagsByPin = useMemo(() => {
    const map = new Map<string, ChannelBadge[]>();
    for (const ch of primaryChannels) {
      if (!ch.pin) continue;
      const list = map.get(ch.pin) || [];
      list.push(ch);
      map.set(ch.pin, list);
    }
    return map;
  }, [primaryChannels]);

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    setOffset({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  };

  const handleDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const isVariableKnobDut = /potentiometer|trimpot|rheostat|variable.?resistor/.test(
    `${dut.id} ${dut.displayName}`.toLowerCase(),
  );
  const currentWiper = Math.min(
    1,
    Math.max(
      0,
      Number(
        properties.wiperPosition ??
          properties.position ??
          properties.wiper_position ??
          properties.wiper ??
          0.5,
      ),
    ),
  );
  const totalPotOhms = Math.max(1, Number(properties.resistance ?? dut.defaultParams.resistance ?? 10000));
  const wiperOhms = totalPotOhms * currentWiper;
  const formatOhmsCompact = (ohms: number) =>
    ohms >= 1e6
      ? `${(ohms / 1e6).toFixed(2)} MΩ`
      : ohms >= 1e3
        ? `${(ohms / 1e3).toFixed(ohms >= 1e4 ? 1 : 2)} kΩ`
        : `${Math.round(ohms)} Ω`;

  const applyWiper = (nextRaw: number) => {
    if (!onUpdateProperties) return;
    const clamped = Math.round(Math.min(1, Math.max(0, nextRaw)) * 100) / 100;
    onUpdateProperties({
      position: clamped,
      wiperPosition: clamped,
      wiper_position: clamped,
      wiper: clamped,
    });
  };

  const handleKnobPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!onUpdateProperties || activeProbe) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    knobDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origWiper: currentWiper,
    };
  };

  const handleKnobPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!knobDragRef.current) return;
    e.stopPropagation();
    const dy = knobDragRef.current.startY - e.clientY;
    const dx = e.clientX - knobDragRef.current.startX;
    const delta = (dy + dx * 0.65) / 140;
    applyWiper(knobDragRef.current.origWiper + delta);
  };

  const handleKnobPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!knobDragRef.current) return;
    e.stopPropagation();
    knobDragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const activeMeta = activeProbe ? getProbeTargetMeta(activeProbe) : null;
  const isOffset = Math.abs(offset.x) > 4 || Math.abs(offset.y) > 4;

  return (
    <section
      aria-label="Free component test canvas"
      className="relative flex-1 min-h-0 flex flex-col overflow-hidden bg-[#060a13]"
    >
      {/* Minimal Open Canvas Top Strip: DUT name + View toggle */}
      <div className="shrink-0 h-8 px-2.5 flex items-center justify-between gap-2 border-b border-[#182130]/70 bg-[#080d18]/90">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="inline-block w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: fault !== 'none' ? '#f43f5e' : '#10b981' }}
          />
          <span className="text-[11px] font-semibold text-slate-100 truncate">{dut.displayName}</span>
          {partBadge && (
            <span className="shrink-0 px-1.5 py-0.5 rounded-[3px] bg-sky-500/15 border border-sky-400/35 text-[9px] font-mono font-bold text-sky-300 tracking-wide">
              {partBadge}
            </span>
          )}
          {busy && <span className="text-[9.5px] font-mono text-cyan-300 shrink-0">SOLVING</span>}
          {result?.source === 'local_preview' && (
            <span className="px-1.5 py-0.5 rounded-[3px] bg-amber-500/15 border border-amber-500/40 text-[8.5px] font-mono font-semibold text-amber-300 shrink-0">
              LOCAL
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isOffset && (
            <button
              type="button"
              onClick={() => setOffset({ x: 0, y: 0 })}
              title="Re-center component on canvas"
              className="h-5 px-1.5 rounded border border-[#243044] bg-[#0a101d] text-[9px] font-mono text-slate-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <LocateFixed size={10} />
              <span>Center</span>
            </button>
          )}
          <div role="group" aria-label="DUT view mode" className="flex rounded-[4px] border border-[#243044] bg-[#070b12] p-0.5">
            {(['physical', 'schematic'] as const).map((nextView) => (
              <button
                key={nextView}
                type="button"
                aria-pressed={view === nextView}
                onClick={() => setView(nextView)}
                className={`px-2 py-0.5 rounded-[3px] text-[9.5px] font-mono uppercase tracking-wider cursor-pointer border-none transition-colors ${
                  view === nextView
                    ? 'bg-cyan-500/20 text-cyan-200'
                    : 'bg-transparent text-slate-500 hover:text-slate-200'
                }`}
              >
                {nextView === 'physical' ? 'Physical' : 'Schematic'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Free Open Workspace Canvas (no rigid socket box, no extra toolbar strip) */}
      <div
        className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden select-none"
        style={{
          backgroundColor: '#060a13',
          backgroundImage:
            'radial-gradient(circle, rgba(148,163,184,0.16) 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      >
        {/* Active Channel Arming Banner */}
        {activeMeta && (
          <div
            className="absolute top-2.5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-2.5 py-1 rounded-[4px] border bg-[#08101f]/95 text-[10.5px] font-mono text-slate-100 shadow-lg"
            style={{ borderColor: activeMeta.color }}
          >
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: activeMeta.color }} />
            <span>
              {activeProbe === 'sig' ? (
                <>Click any pin or <strong>CH1/CH2/D0</strong> jack to connect <strong>{activeMeta.label}</strong></>
              ) : activeProbe === 'ch1' || activeProbe === 'ch2' || activeProbe?.startsWith('la:') ? (
                <>Click any pin or <strong>SIG BNC</strong> to attach <strong>{activeMeta.label}</strong></>
              ) : (
                <>Click any pin to attach <strong>{activeMeta.label}</strong></>
              )}
            </span>
            <button
              type="button"
              onClick={onClearActiveProbe}
              className="bg-transparent border-none text-slate-400 hover:text-white cursor-pointer underline text-[9.5px]"
            >
              Cancel
            </button>
          </div>
        )}

        {/* Live Telemetry Badges */}
        <div className="pointer-events-none absolute bottom-2 right-2.5 z-20 flex flex-wrap items-center gap-1.5">
          {continuityBeep && (
            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] border border-emerald-400/50 bg-emerald-950/85 text-[9.5px] font-mono font-bold text-emerald-300 animate-pulse">
              <Volume2 size={11} />
              <span>CONT</span>
            </div>
          )}
          {isOverheated && (
            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] border border-rose-500/60 bg-rose-950/85 text-[9.5px] font-mono font-bold text-rose-300">
              <Flame size={11} />
              <span>OVERCURRENT</span>
            </div>
          )}
          {isEnergized && currentMa !== null && (
            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] border border-cyan-500/40 bg-[#08121f]/90 text-[9.5px] font-mono tabular-nums text-cyan-200">
              <Zap size={10} className="text-amber-300" />
              <span>{currentMa >= 1 ? `${currentMa.toFixed(2)} mA` : `${(currentMa * 1000).toFixed(1)} µA`}</span>
            </div>
          )}
        </div>

        {/* Free-Floating Draggable Component + Direct Clickable Pins + Probe Flags */}
        <div
          onPointerDown={handleDragStart}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragEnd}
          onPointerCancel={handleDragEnd}
          style={{
            transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
          }}
          className={`relative flex items-center justify-center touch-none ${
            activeProbe ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
          }`}
        >
          {/* LED Glow Halo */}
          {family === 'led' && led.on && (
            <div
              className="pointer-events-none absolute w-48 h-48 rounded-full animate-pulse"
              style={{
                background: `radial-gradient(circle, ${String(properties.color || '#34d399')}99 0%, ${String(properties.color || '#34d399')}22 50%, transparent 72%)`,
              }}
            />
          )}

          {/* Component Rendering — large, crisp, free on the open workspace grid */}
          <div className="relative flex items-center justify-center w-[280px] h-[190px] sm:w-[310px] sm:h-[210px]">
            {displayedSvg ? (
              <div
                role="img"
                aria-label={`${dut.displayName} ${view} rendering`}
                className="w-full h-full flex items-center justify-center [&>svg]:max-h-full [&>svg]:max-w-full [&>svg]:w-full [&>svg]:h-full drop-shadow-[0_10px_24px_rgba(0,0,0,0.55)]"
                dangerouslySetInnerHTML={{ __html: displayedSvg }}
              />
            ) : (
              <div className="text-[11px] font-mono text-rose-300 text-center px-2">
                {visual.error || 'Renderer unavailable'}
              </div>
            )}

            {/* Direct Interactive Potentiometer Knob Overlay (drag or scroll to dial wiper 0–100%) */}
            {isVariableKnobDut && onUpdateProperties && (
              <div
                role="slider"
                tabIndex={0}
                aria-label="Potentiometer wiper knob"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(currentWiper * 100)}
                title={`Drag or scroll to adjust wiper (${formatOhmsCompact(wiperOhms)} / ${formatOhmsCompact(totalPotOhms)})`}
                onPointerDown={handleKnobPointerDown}
                onPointerMove={handleKnobPointerMove}
                onPointerUp={handleKnobPointerUp}
                onPointerCancel={handleKnobPointerUp}
                onWheel={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  applyWiper(currentWiper + (e.deltaY < 0 ? 0.02 : -0.02));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
                    e.preventDefault();
                    applyWiper(currentWiper + 0.05);
                  } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
                    e.preventDefault();
                    applyWiper(currentWiper - 0.05);
                  }
                }}
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-24 h-24 rounded-full z-30 flex items-end justify-center cursor-ns-resize bg-transparent border-2 border-transparent hover:border-amber-400/55 focus:border-amber-400 focus:outline-none transition-colors"
              >
                <span className="translate-y-7 px-2 py-0.5 rounded-[4px] border border-amber-400/50 bg-[#0b1220]/95 text-[9.5px] font-mono font-bold text-amber-200 whitespace-nowrap shadow-md tabular-nums">
                  {formatOhmsCompact(wiperOhms)} · {Math.round(currentWiper * 100)}%
                </span>
              </div>
            )}

            {/* Dedicated VCC (+5V) Rail Node for local/custom/logic ICs without explicit VCC pin */}
            {needsSyntheticVcc && (() => {
              const attached = tagsByPin.get('VCC') || [];
              const primaryColor = attached[0]?.color || '#f97316';
              return (
                <div
                  style={{ left: '50%', top: '-26px', transform: 'translate(-50%, -50%)' }}
                  className="absolute z-20 flex flex-col items-center"
                >
                  <div className="pointer-events-none mb-0.5 flex items-center gap-1 whitespace-nowrap">
                    <span className="px-1.5 py-[1px] rounded-[3px] border border-orange-500/60 bg-orange-950/75 text-[8.5px] font-mono font-bold text-orange-200 leading-none">
                      VCC +5V
                    </span>
                    {attached.map((tag) => (
                      <span
                        key={tag.target}
                        style={{ borderColor: tag.color, backgroundColor: `${tag.color}24`, color: '#f8fafc' }}
                        className="px-1 py-[1px] rounded-[3px] border text-[8px] font-mono font-black leading-none"
                      >
                        {tag.shortLabel}
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    aria-label={activeMeta ? `Attach ${activeMeta.label} to VCC` : 'IC Power Rail VCC (+5V)'}
                    title={activeMeta ? `Click to attach ${activeMeta.label} to VCC (+5V)` : 'Local IC Power Rail: VCC (+5V)'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onPinClick('VCC');
                    }}
                    className="w-5 h-5 rounded-full bg-transparent border-none p-0 flex items-center justify-center cursor-pointer"
                  >
                    <span
                      className={`w-2.5 h-2.5 rounded-full border border-[#060a13] ${activeProbe ? 'ring-2 ring-orange-400 animate-pulse' : ''}`}
                      style={{ backgroundColor: primaryColor }}
                    />
                  </button>
                  <span className="pointer-events-none w-px h-5 bg-orange-500/50" />
                </div>
              );
            })()}

            {/* Dedicated GND (0V) Rail Node for local/custom/logic ICs without explicit GND pin */}
            {needsSyntheticGnd && (() => {
              const attached = tagsByPin.get('GND') || [];
              const primaryColor = attached[0]?.color || '#64748b';
              return (
                <div
                  style={{ left: '50%', bottom: '-26px', transform: 'translate(-50%, 50%)' }}
                  className="absolute z-20 flex flex-col items-center"
                >
                  <span className="pointer-events-none w-px h-5 bg-slate-500/60" />
                  <button
                    type="button"
                    aria-label={activeMeta ? `Attach ${activeMeta.label} to GND` : 'IC Ground Rail GND (0V)'}
                    title={activeMeta ? `Click to attach ${activeMeta.label} to GND (0V)` : 'Local IC Ground Rail: GND (0V)'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onPinClick('GND');
                    }}
                    className="w-5 h-5 rounded-full bg-transparent border-none p-0 flex items-center justify-center cursor-pointer"
                  >
                    <span
                      className={`w-2.5 h-2.5 rounded-full border border-[#060a13] ${activeProbe ? 'ring-2 ring-slate-300 animate-pulse' : ''}`}
                      style={{ backgroundColor: primaryColor }}
                    />
                  </button>
                  <div className="pointer-events-none mt-0.5 flex items-center gap-1 whitespace-nowrap">
                    <span className="px-1.5 py-[1px] rounded-[3px] border border-slate-500/60 bg-slate-900/90 text-[8.5px] font-mono font-bold text-slate-300 leading-none">
                      GND 0V
                    </span>
                    {attached.map((tag) => (
                      <span
                        key={tag.target}
                        style={{ borderColor: tag.color, backgroundColor: `${tag.color}24`, color: '#f8fafc' }}
                        className="px-1 py-[1px] rounded-[3px] border text-[8px] font-mono font-black leading-none"
                      >
                        {tag.shortLabel}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* Free-floating Clickable Pin Nodes & Attached Channel Probe Flags */}
            {anchors.map((a) => {
              const attached = tagsByPin.get(a.name) || [];
              const primaryColor = attached[0]?.color || null;
              const logicVal = pinLogicStates?.[a.name];
              const isInputPin = digitalInputNames.includes(a.name);
              const isPowerPin = isLocalOrLogicIc && vccPinRegex.test(a.name);
              const isGroundPin = isLocalOrLogicIc && gndPinRegex.test(a.name);
              const dotColor =
                primaryColor ||
                (isPowerPin ? '#f97316' : isGroundPin ? '#94a3b8' : logicVal === 1 ? '#10b981' : logicVal === 0 ? '#475569' : '#64748b');

              return (
                <div
                  key={a.name}
                  style={{
                    left: `calc(50% + ${a.dx}px)`,
                    top: `calc(50% + ${a.dy}px)`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className="absolute z-20 flex items-center"
                >
                  {/* Pin Hit Button */}
                  <button
                    type="button"
                    aria-label={
                      activeMeta
                        ? `Attach ${activeMeta.label} to pin ${a.name}`
                        : `Pin ${a.name}`
                    }
                    title={
                      activeMeta
                        ? `Click to attach ${activeMeta.label} to pin ${a.name}`
                        : isInputPin
                          ? `Pin ${a.name} (click to toggle logic input)`
                          : `Pin ${a.name} (click an instrument jack to probe)`
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      if (activeProbe) {
                        onPinClick(a.name);
                      } else if (isInputPin && onToggleDigitalInput) {
                        onToggleDigitalInput(a.name);
                      } else {
                        onPinClick(a.name);
                      }
                    }}
                    className={`group relative w-6 h-6 rounded-full bg-transparent border-none p-0 flex items-center justify-center cursor-pointer`}
                  >
                    <span
                      className={`absolute inset-0 rounded-full border transition-all ${
                        activeProbe
                          ? 'opacity-80 scale-110 animate-pulse'
                          : attached.length > 0 || isPowerPin || isGroundPin
                            ? 'opacity-70'
                            : 'opacity-35 group-hover:opacity-90 group-hover:scale-110'
                      }`}
                      style={{
                        borderColor: activeMeta ? activeMeta.color : dotColor,
                        backgroundColor: `${activeMeta ? activeMeta.color : dotColor}28`,
                      }}
                    />
                    <span
                      className={`relative w-2.5 h-2.5 rounded-full border border-[#060a13] ${
                        continuityBeep && attached.some((t) => t.target === 'red' || t.target === 'black')
                          ? 'ring-2 ring-emerald-400 animate-ping'
                          : ''
                      }`}
                      style={{ backgroundColor: dotColor }}
                    />
                  </button>

                  {/* Pin Name + Free-Floating Power & Channel Flags */}
                  <div
                    className={`pointer-events-none absolute flex items-center gap-1 whitespace-nowrap ${
                      a.side === 'left'
                        ? 'right-full mr-1 flex-row-reverse'
                        : a.side === 'right'
                          ? 'left-full ml-1 flex-row'
                          : 'top-full mt-0.5 left-1/2 -translate-x-1/2 flex-col'
                    }`}
                  >
                    <span className="text-[9.5px] font-mono font-bold text-slate-200 bg-[#060a13]/85 px-1 rounded">
                      {a.name}
                    </span>
                    {isPowerPin && (
                      <span className="px-1 py-[1px] rounded-[3px] border border-orange-500/60 bg-orange-950/75 text-[7.5px] font-mono font-black text-orange-200 leading-none">
                        +5V
                      </span>
                    )}
                    {isGroundPin && (
                      <span className="px-1 py-[1px] rounded-[3px] border border-slate-500/60 bg-slate-900/90 text-[7.5px] font-mono font-black text-slate-300 leading-none">
                        0V
                      </span>
                    )}
                    {attached.length > 0 && (
                      <div className="flex items-center gap-0.5">
                        {attached.map((tag) => (
                          <span
                            key={tag.target}
                            style={{
                              borderColor: tag.color,
                              backgroundColor: `${tag.color}24`,
                              color: '#f8fafc',
                            }}
                            className="px-1 py-[1px] rounded-[3px] border text-[8px] font-mono font-black leading-none shadow-sm"
                          >
                            {tag.shortLabel}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
