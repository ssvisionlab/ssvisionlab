import React, { useMemo, useState } from 'react';
import { Component } from '../../electronics/component/Component';
import { Workspace } from '../../editor/workspace/Workspace';
import { UpdateComponentPropertiesCommand } from '../../editor/commands/Command';
import {
  buildOscillatorXo4PhysicalPins,
  buildPhysicalDipLayout,
  classifyPhysicalKind,
  computeInductanceFromGeometry,
  computeTurnsFromInductance,
  decodeResistorBands,
  DIGIT_BAND_OPTIONS,
  encodeResistorBands,
  FIRST_DIGIT_BAND_OPTIONS,
  formatInductanceValue,
  formatOscillatorFrequencyLabel,
  getPhysicalPackageForComponent,
  IEC_RESISTOR_COLORS,
  INDUCTOR_CORES,
  LED_COLOR_SPECS,
  matchLedSpec,
  MULTIPLIER_BAND_OPTIONS,
  parseInductanceH,
  normalizeSingleLogicGateKey,
  resolveCapacitorPhysicalState,
  resolveIcPartSpec,
  resolveInductorPhysicalState,
  TOLERANCE_BAND_OPTIONS,
  usesPhysicalDipLayout,
  type CapacitorType,
  type InductorCoreType,
  type LedColorSpec,
  type ResistorBandColorName,
} from '../../electronics/electrical/realWorldModel';
import { getComponentCatalogMeta } from '../../electronics/catalog/catalogMetadata';

interface PhysicalTwinCardProps {
  readonly workspace: Workspace;
  readonly component: Component;
  readonly onUpdate: () => void;
}

const POWER_OPTIONS = ['0.125W', '0.25W', '0.5W', '1W', '2W'] as const;
const CAP_VOLTAGE_OPTIONS = ['10V', '16V', '25V', '50V', '100V'] as const;

export const PhysicalTwinCard: React.FC<PhysicalTwinCardProps> = ({
  workspace,
  component,
  onUpdate,
}) => {
  const [selectedBandIdx, setSelectedBandIdx] = useState<number | null>(null);
  const props = component.properties || {};
  const categoryId = String((component.definition as any)?.categoryId || '');
  const pinCount = component.pins?.length || 0;
  const { physical } = getComponentCatalogMeta(component);
  const kind = classifyPhysicalKind(component.definitionId, categoryId, pinCount, physical);

  const commitProps = (patch: Record<string, any>) => {
    const previousProperties = JSON.parse(JSON.stringify(component.properties || {}));
    const newProperties = { ...previousProperties, ...patch };
    const cmd = new UpdateComponentPropertiesCommand(
      workspace,
      [{ componentId: component.id, previousProperties, newProperties }],
      () => {
        workspace.emit('stateRestore', { reason: 'simulation' });
        onUpdate();
      }
    );
    void workspace.commandManager.execute(cmd);
  };

  const simMetrics =
    props._sim || (workspace as any).simulationSummary?.componentMetrics?.[component.id];

  // Hooks-safe derived package info
  const pkgInfo = useMemo(
    () => getPhysicalPackageForComponent(component.definitionId, categoryId, pinCount, physical),
    [component.definitionId, categoryId, pinCount, physical]
  );
  const isSevenSegmentPackage = String(physical?.package || '').toUpperCase() === 'DIP-10-7SEG';

  if (kind === 'other' || kind === 'ground') {
    return null;
  }

  if (kind === 'ic' && isSevenSegmentPackage) {
    const defaultPinLabels = ['e', 'd', 'COM', 'c', 'dp', 'b', 'a', 'COM', 'f', 'g'];
    const pinLabels = defaultPinLabels.map((fallback, idx) => {
      const pinNumber = idx + 1;
      return physical?.pinMap?.find((entry) => entry.pin === pinNumber)?.label || fallback;
    });
    const partNumber = String(props.icPartNumber || physical?.partNumber || 'DIP-10-7SEG');

    return (
      <div
        className="rounded-xl border border-slate-600/40 bg-[#090e1a] p-3 space-y-2"
        data-testid="physical-twin-card"
      >
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <span className="font-semibold uppercase tracking-wider text-slate-300">Physical Twin</span>
          <span className="font-mono text-sky-300 font-semibold truncate">{partNumber} · DIP-10</span>
        </div>
        <svg viewBox="0 0 240 152" className="w-full h-[152px] rounded-lg bg-[#050811] border border-[#1e293b]/80">
          {[0, 1, 2, 3, 4].map((row) => {
            const y = 30 + row * 23;
            const leftPin = row + 1;
            const rightPin = 10 - row;
            return (
              <g key={leftPin}>
                <line x1="52" y1={y} x2="78" y2={y} stroke="#CBD5E1" strokeWidth="2.4" />
                <text x="44" y={y} textAnchor="end" dominantBaseline="central" fontSize="7.5" fill="#94A3B8">{leftPin}</text>
                <text x="84" y={y} dominantBaseline="central" fontSize="7.5" fill={pinLabels[leftPin - 1] === 'COM' ? '#F87171' : '#CBD5E1'}>{pinLabels[leftPin - 1]}</text>
                <line x1="162" y1={y} x2="188" y2={y} stroke="#CBD5E1" strokeWidth="2.4" />
                <text x="196" y={y} dominantBaseline="central" fontSize="7.5" fill="#94A3B8">{rightPin}</text>
                <text x="156" y={y} textAnchor="end" dominantBaseline="central" fontSize="7.5" fill={pinLabels[rightPin - 1] === 'COM' ? '#F87171' : '#CBD5E1'}>{pinLabels[rightPin - 1]}</text>
              </g>
            );
          })}
          <rect x="78" y="18" width="84" height="126" rx="4" fill="#111827" stroke="#475569" strokeWidth="1.5" />
          <text x="120" y="39" textAnchor="middle" fontSize="8" fontWeight="700" fontFamily="ui-monospace, monospace" fill="#CBD5E1">{partNumber}</text>
          <g transform="translate(120 84)" fill="#F87171" opacity="0.72">
            <path d="M-15 -28 L13 -28 L9 -23 L-12 -23 Z" />
            <path d="M14 -25 L18 -21 L18 -3 L14 0 L11 -4 L11 -21 Z" />
            <path d="M14 4 L18 8 L18 25 L14 29 L11 25 L11 8 Z" />
            <path d="M-15 28 L13 28 L9 23 L-12 23 Z" />
            <path d="M-18 8 L-14 4 L-11 8 L-11 25 L-14 29 L-18 25 Z" />
            <path d="M-18 -21 L-14 -25 L-11 -21 L-11 -4 L-14 0 L-18 -3 Z" />
            <path d="M-15 0 L13 0 L9 5 L-12 5 Z" />
            <circle cx="23" cy="24" r="3" />
          </g>
        </svg>
        <div className="text-[10px] text-slate-400 font-mono">DIP-10 · common pins 3 and 8</div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // RESISTOR: axial color-code twin with interactive clickable bands
  // ---------------------------------------------------------------------------
  if (kind === 'resistor') {
    const enc = encodeResistorBands(
      props.resistance ?? '10k',
      props.tolerance ?? '5%',
      props.powerRating ?? '0.25W'
    );
    const bandPositions =
      enc.bandCount === 5 ? [0.16, 0.30, 0.44, 0.59, 0.80] : [0.18, 0.36, 0.54, 0.80];
    const bandW = enc.bandCount === 5 ? 9 : 11;
    const bx = 56;
    const bw = 128;
    const by = 22;
    const bh = 40;

    const getOptionsForBand = (idx: number): readonly ResistorBandColorName[] => {
      const multIdx = enc.bandCount === 5 ? 3 : 2;
      const tolIdx = enc.bandCount === 5 ? 4 : 3;
      if (idx === 0) return FIRST_DIGIT_BAND_OPTIONS;
      if (idx === multIdx) return MULTIPLIER_BAND_OPTIONS;
      if (idx === tolIdx) return TOLERANCE_BAND_OPTIONS;
      return DIGIT_BAND_OPTIONS;
    };

    const getBandRoleLabel = (idx: number): string => {
      const multIdx = enc.bandCount === 5 ? 3 : 2;
      const tolIdx = enc.bandCount === 5 ? 4 : 3;
      if (idx === multIdx) return 'Multiplier';
      if (idx === tolIdx) return 'Tolerance';
      return `Digit ${idx + 1}`;
    };

    const handleSelectBandColor = (idx: number, colorName: ResistorBandColorName) => {
      const nextBands = [...enc.bandNames];
      nextBands[idx] = colorName;
      const decoded = decodeResistorBands(nextBands);
      commitProps({
        resistance: decoded.formatted,
        tolerance: `${decoded.tolerancePct}%`,
      });
    };

    const handleSetBandMode = (targetBands: 4 | 5) => {
      const nextTol = targetBands === 5 ? '1%' : '5%';
      commitProps({ tolerance: nextTol });
      setSelectedBandIdx(null);
    };

    return (
      <div
        className="rounded-xl border border-amber-500/25 bg-[#090e1a] p-3 space-y-2.5"
        data-testid="physical-twin-card"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-300/90">
            Physical Twin
          </span>
          <div className="flex items-center gap-1">
            {([4, 5] as const).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => handleSetBandMode(n)}
                className={`px-1.5 py-0.5 rounded text-[9px] font-mono border cursor-pointer transition-colors ${
                  enc.bandCount === n
                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                    : 'bg-[#0f172a] border-[#1e293b] text-slate-400 hover:text-slate-200'
                }`}
              >
                {n}-band
              </button>
            ))}
          </div>
        </div>

        <svg viewBox="0 0 240 84" className="w-full h-[84px] rounded-lg bg-[#050811] border border-[#1e293b]/80">
          {/* Axial leads */}
          <line x1="12" y1="42" x2={bx} y2="42" stroke="#CBD5E1" strokeWidth="4" strokeLinecap="round" />
          <line x1={bx + bw} y1="42" x2="228" y2="42" stroke="#CBD5E1" strokeWidth="4" strokeLinecap="round" />
          {/* Body */}
          <rect x={bx} y={by} width={bw} height={bh} rx="12" fill={enc.bodyHex} stroke="#0F172A" strokeWidth="1.5" />
          <rect x={bx + 8} y={by + 4} width={bw - 16} height="8" rx="4" fill="#FFFFFF" opacity="0.2" />
          {/* Interactive color bands */}
          {enc.bands.map((band, idx) => {
            const fx = bx + bw * bandPositions[idx] - bandW / 2;
            const isSel = selectedBandIdx === idx;
            return (
              <g
                key={`${idx}-${band.name}`}
                onClick={() => setSelectedBandIdx(isSel ? null : idx)}
                style={{ cursor: 'pointer' }}
                data-testid={`resistor-band-${idx}`}
              >
                <rect
                  x={fx}
                  y={by + 1}
                  width={bandW}
                  height={bh - 2}
                  fill={band.hex}
                  stroke={isSel ? '#38BDF8' : 'rgba(15,23,42,0.5)'}
                  strokeWidth={isSel ? 2 : 0.75}
                />
                <text
                  x={fx + bandW / 2}
                  y={by + bh + 12}
                  textAnchor="middle"
                  fontSize="8"
                  fontFamily="ui-monospace, monospace"
                  fill={isSel ? '#38BDF8' : '#64748B'}
                >
                  {idx + 1}
                </text>
              </g>
            );
          })}
        </svg>

        <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
          <span className="text-slate-300 truncate" title={enc.legend}>
            {enc.legend}
          </span>
          <span className="text-amber-200/90 shrink-0 tabular-nums">
            {enc.powerSize.bodyLengthMm}×{enc.powerSize.bodyDiameterMm}mm
          </span>
        </div>

        {/* Clickable band color picker */}
        {selectedBandIdx !== null && selectedBandIdx < enc.bands.length && (
          <div className="rounded-lg border border-sky-500/35 bg-[#0c1425] p-2 space-y-1.5">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-sky-300 font-semibold">
                Band {selectedBandIdx + 1}: {getBandRoleLabel(selectedBandIdx)}
              </span>
              <button
                type="button"
                onClick={() => setSelectedBandIdx(null)}
                className="text-slate-500 hover:text-slate-200 text-[10px] cursor-pointer bg-transparent border-none"
              >
                Done
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {getOptionsForBand(selectedBandIdx).map((colorName) => {
                const spec = IEC_RESISTOR_COLORS[colorName];
                const active = enc.bandNames[selectedBandIdx] === colorName;
                return (
                  <button
                    key={colorName}
                    type="button"
                    onClick={() => handleSelectBandColor(selectedBandIdx, colorName)}
                    title={spec.label}
                    aria-label={`Set band ${selectedBandIdx + 1} to ${spec.label}`}
                    className={`w-5 h-5 rounded border cursor-pointer transition-transform ${
                      active ? 'ring-2 ring-sky-400 scale-110 border-white' : 'border-slate-600/80 hover:scale-105'
                    }`}
                    style={{ backgroundColor: spec.hex }}
                  />
                );
              })}
            </div>
          </div>
        )}

        {selectedBandIdx === null && (
          <div className="text-[10px] text-slate-500">Click any band above to edit resistance.</div>
        )}

        <div className="space-y-1 pt-1 border-t border-[#1e293b]/70">
          <div className="text-[10px] text-slate-400">Power Rating</div>
          <div className="grid grid-cols-5 gap-1">
            {POWER_OPTIONS.map((pw) => {
              const active = enc.powerSize.rating === pw;
              return (
                <button
                  key={pw}
                  type="button"
                  onClick={() => commitProps({ powerRating: pw })}
                  className={`py-1 rounded text-[9px] font-mono border cursor-pointer transition-colors ${
                    active
                      ? 'bg-amber-500/20 border-amber-400/50 text-amber-200 font-semibold'
                      : 'bg-[#0b0f19] border-[#1e293b] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {pw}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // INDUCTOR: wound copper coil + core type + bidirectional N <-> L
  // ---------------------------------------------------------------------------
  if (kind === 'inductor') {
    const state = resolveInductorPhysicalState(props);
    const coils = state.loopCount;
    const totalW = 136;
    const startX = 52;
    const stepX = totalW / coils;
    const cy = 48;
    const r = Math.min(20, stepX * 0.7);

    const handleGeometryUpdate = (
      nextPatch: Partial<{ coreType: InductorCoreType; turns: number; coilLengthMm: number; coilRadiusMm: number }>
    ) => {
      const nextCore = nextPatch.coreType ?? state.coreType;
      const nextTurns = Math.max(1, Math.round(nextPatch.turns ?? state.turns));
      const nextLen = Math.max(0.5, Number(nextPatch.coilLengthMm ?? state.coilLengthMm));
      const nextRad = Math.max(0.5, Number(nextPatch.coilRadiusMm ?? state.coilRadiusMm));
      const nextL = computeInductanceFromGeometry({
        coreType: nextCore,
        turns: nextTurns,
        coilLengthMm: nextLen,
        coilRadiusMm: nextRad,
      });
      commitProps({
        coreType: nextCore,
        turns: nextTurns,
        coilLengthMm: nextLen,
        coilRadiusMm: nextRad,
        inductance: formatInductanceValue(nextL),
      });
    };

    const handleEstimateTurnsFromL = () => {
      const L = parseInductanceH(props.inductance ?? state.inductanceH);
      const estimatedN = computeTurnsFromInductance({
        inductanceH: L,
        coreType: state.coreType,
        coilLengthMm: state.coilLengthMm,
        coilRadiusMm: state.coilRadiusMm,
      });
      commitProps({ turns: estimatedN });
    };

    return (
      <div
        className="rounded-xl border border-amber-500/25 bg-[#090e1a] p-3 space-y-2.5"
        data-testid="physical-twin-card"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-300/90">
            Physical Twin
          </span>
          <span className="text-[10px] font-mono text-amber-200 tabular-nums">
            {state.formattedL} · {state.turns}T
          </span>
        </div>

        <svg viewBox="0 0 240 84" className="w-full h-[84px] rounded-lg bg-[#050811] border border-[#1e293b]/80">
          <line x1="16" y1={cy} x2={startX} y2={cy} stroke="#CBD5E1" strokeWidth="3.5" strokeLinecap="round" />
          <line x1={startX + totalW} y1={cy} x2="224" y2={cy} stroke="#CBD5E1" strokeWidth="3.5" strokeLinecap="round" />
          {state.coreType === 'ferrite' && (
            <>
              <rect x={startX - 4} y={cy - 9} width={totalW + 8} height="18" rx="3" fill="#334155" stroke="#64748B" strokeWidth="1" />
              <line x1={startX - 2} y1={20} x2={startX + totalW + 2} y2={20} stroke="#94A3B8" strokeWidth="1.6" strokeDasharray="6 4" />
            </>
          )}
          {state.coreType === 'iron' && (
            <>
              <rect x={startX - 5} y={cy - 10} width={totalW + 10} height="20" rx="3" fill="#64748B" stroke="#CBD5E1" strokeWidth="1" />
              <line x1={startX - 2} y1={17} x2={startX + totalW + 2} y2={17} stroke="#CBD5E1" strokeWidth="1.5" />
              <line x1={startX - 2} y1={22} x2={startX + totalW + 2} y2={22} stroke="#CBD5E1" strokeWidth="1.5" />
            </>
          )}
          {Array.from({ length: coils }).map((_, i) => {
            const x0 = startX + i * stepX;
            const x1 = x0 + stepX;
            const d = `M ${x0.toFixed(1)} ${cy} C ${(x0 + stepX * 0.1).toFixed(1)} ${(cy - r * 1.65).toFixed(1)} ${(x1 - stepX * 0.1).toFixed(1)} ${(cy - r * 1.65).toFixed(1)} ${x1.toFixed(1)} ${cy}`;
            return (
              <g key={i}>
                <path d={d} fill="none" stroke="#B45309" strokeWidth="6" strokeLinecap="round" />
                <path d={d} fill="none" stroke="#F59E0B" strokeWidth="2.5" strokeLinecap="round" opacity="0.9" />
              </g>
            );
          })}
          <text x="120" y="75" textAnchor="middle" fontSize="9.5" fontFamily="ui-monospace, monospace" fill="#FDE68A">
            {`${state.core.label} (μr=${state.core.muR}) · N=${state.turns}`}
          </text>
        </svg>

        <div className="space-y-1">
          <div className="text-[10px] text-slate-400">Core Material</div>
          <div className="grid grid-cols-3 gap-1">
            {(['air', 'ferrite', 'iron'] as InductorCoreType[]).map((coreId) => {
              const core = INDUCTOR_CORES[coreId];
              const active = state.coreType === coreId;
              return (
                <button
                  key={coreId}
                  type="button"
                  onClick={() => handleGeometryUpdate({ coreType: coreId })}
                  className={`py-1 rounded text-[10px] border cursor-pointer transition-colors ${
                    active
                      ? 'bg-amber-500/20 border-amber-400/50 text-amber-200 font-semibold'
                      : 'bg-[#0b0f19] border-[#1e293b] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {core.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-slate-400">Turns (N)</span>
            <button
              type="button"
              onClick={handleEstimateTurnsFromL}
              className="text-[9px] text-sky-400 hover:text-sky-300 cursor-pointer bg-transparent border-none"
              title="Recompute N from current inductance L"
            >
              Sync from L
            </button>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={1}
              max={200}
              value={Math.min(200, state.turns)}
              onChange={(e) => handleGeometryUpdate({ turns: Number(e.target.value) })}
              className="flex-1 accent-amber-400 cursor-pointer"
            />
            <input
              type="number"
              min={1}
              max={5000}
              value={state.turns}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n) && n >= 1) handleGeometryUpdate({ turns: n });
              }}
              className="w-14 bg-[#0f1319] border border-[#1e293b] rounded px-1.5 py-0.5 text-[10px] font-mono text-slate-100 text-right tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[10px]">
          <label className="space-y-0.5">
            <span className="text-slate-400">Length (mm)</span>
            <input
              type="number"
              min={1}
              step={0.5}
              value={state.coilLengthMm}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v > 0) handleGeometryUpdate({ coilLengthMm: v });
              }}
              className="w-full bg-[#0f1319] border border-[#1e293b] rounded px-2 py-1 text-[10px] font-mono text-slate-100 tabular-nums"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-slate-400">Radius (mm)</span>
            <input
              type="number"
              min={0.5}
              step={0.5}
              value={state.coilRadiusMm}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v > 0) handleGeometryUpdate({ coilRadiusMm: v });
              }}
              className="w-full bg-[#0f1319] border border-[#1e293b] rounded px-2 py-1 text-[10px] font-mono text-slate-100 tabular-nums"
            />
          </label>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // CAPACITOR: ceramic disc (EIA code), film box, or electrolytic cylinder
  // ---------------------------------------------------------------------------
  if (kind === 'capacitor') {
    const state = resolveCapacitorPhysicalState(component.definitionId, props);
    return (
      <div
        className="rounded-xl border border-sky-500/25 bg-[#090e1a] p-3 space-y-2.5"
        data-testid="physical-twin-card"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-sky-300/90">
            Physical Twin
          </span>
          <span className="text-[10px] font-mono text-sky-200 tabular-nums">
            {state.capType === 'electrolytic' ? `${state.formattedC} · ${state.maxVoltageLabel}` : `EIA ${state.eiaCode}`}
          </span>
        </div>

        <svg viewBox="0 0 240 84" className="w-full h-[84px] rounded-lg bg-[#050811] border border-[#1e293b]/80">
          {state.capType === 'electrolytic' ? (
            <>
              <line x1="28" y1="42" x2="72" y2="42" stroke="#CBD5E1" strokeWidth="3.5" strokeLinecap="round" />
              <line x1="168" y1="42" x2="212" y2="42" stroke="#CBD5E1" strokeWidth="3.5" strokeLinecap="round" />
              <rect x="72" y="16" width="96" height="52" rx="7" fill="#1E3A5F" stroke="#60A5FA" strokeWidth="1.5" />
              <rect x="148" y="17" width="19" height="50" rx="4" fill="#CBD5E1" opacity="0.9" />
              <text x="157.5" y="47" textAnchor="middle" fontSize="16" fontWeight="700" fontFamily="ui-monospace, monospace" fill="#0F172A">
                −
              </text>
              <text x="58" y="34" textAnchor="middle" fontSize="13" fontWeight="700" fontFamily="ui-monospace, monospace" fill="#38BDF8">
                +
              </text>
              <text x="110" y="38" textAnchor="middle" fontSize="12" fontWeight="700" fontFamily="ui-monospace, monospace" fill="#E2E8F0">
                {state.formattedC}
              </text>
              <text x="110" y="54" textAnchor="middle" fontSize="10" fontFamily="ui-monospace, monospace" fill="#93C5FD">
                {state.maxVoltageLabel}
              </text>
            </>
          ) : state.capType === 'film' ? (
            <>
              <line x1="28" y1="42" x2="76" y2="42" stroke="#CBD5E1" strokeWidth="3.5" strokeLinecap="round" />
              <line x1="164" y1="42" x2="212" y2="42" stroke="#CBD5E1" strokeWidth="3.5" strokeLinecap="round" />
              <rect x="76" y="18" width="88" height="48" rx="4" fill="#2563EB" stroke="#93C5FD" strokeWidth="1.5" />
              <text x="120" y="42" textAnchor="middle" fontSize="18" fontWeight="700" fontFamily="ui-monospace, monospace" fill="#FFFFFF">
                {state.eiaCode}
              </text>
              <text x="120" y="57" textAnchor="middle" fontSize="9.5" fontFamily="ui-monospace, monospace" fill="#DBEAFE">
                {state.maxVoltageLabel}
              </text>
            </>
          ) : (
            <>
              <line x1="28" y1="42" x2="90" y2="42" stroke="#CBD5E1" strokeWidth="3.5" strokeLinecap="round" />
              <line x1="150" y1="42" x2="212" y2="42" stroke="#CBD5E1" strokeWidth="3.5" strokeLinecap="round" />
              <circle cx="120" cy="42" r="29" fill="#D97706" stroke="#78350F" strokeWidth="2" />
              <circle cx="111" cy="32" r="14" fill="#FDE68A" opacity="0.16" />
              <text x="120" y="47" textAnchor="middle" fontSize="16" fontWeight="700" fontFamily="ui-monospace, monospace" fill="#0F172A">
                {state.eiaCode}
              </text>
            </>
          )}
        </svg>

        <div className="space-y-1">
          <div className="text-[10px] text-slate-400">Dielectric / Package</div>
          <div className="grid grid-cols-3 gap-1">
            {(['ceramic', 'electrolytic', 'film'] as CapacitorType[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => commitProps({ capType: t })}
                className={`py-1 rounded text-[10px] capitalize border cursor-pointer transition-colors ${
                  state.capType === t
                    ? 'bg-sky-500/20 border-sky-400/50 text-sky-200 font-semibold'
                    : 'bg-[#0b0f19] border-[#1e293b] text-slate-400 hover:text-slate-200'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-[10px] text-slate-400">Max Voltage</div>
          <div className="grid grid-cols-5 gap-1">
            {CAP_VOLTAGE_OPTIONS.map((v) => {
              const active = state.maxVoltageLabel === v;
              return (
                <button
                  key={v}
                  type="button"
                  onClick={() => commitProps({ maxVoltage: v, voltageRating: v })}
                  className={`py-1 rounded text-[9px] font-mono border cursor-pointer transition-colors ${
                    active
                      ? 'bg-sky-500/20 border-sky-400/50 text-sky-200 font-semibold'
                      : 'bg-[#0b0f19] border-[#1e293b] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {v}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // LED: dome with flat cathode edge, longer anode leg, Vf-linked color presets
  // ---------------------------------------------------------------------------
  if (kind === 'led') {
    const spec = matchLedSpec(props.ledColor || props.color || 'Red');
    const currentMa = Math.abs(Number(simMetrics?.currentMa ?? 0));
    const maxMa =
      parseFloat(String(props.maxCurrent ?? spec.maxCurrentMa)) *
        (String(props.maxCurrent ?? '').toLowerCase().includes('a') &&
        !String(props.maxCurrent ?? '').toLowerCase().includes('ma')
          ? 1000
          : 1) || spec.maxCurrentMa;
    const isBroken = Boolean(props.broken || simMetrics?.broken);
    const isBurnout = !isBroken && currentMa > maxMa * 1.15;
    const glowRatio = isBroken ? 0 : Math.max(0, Math.min(1, currentMa / 20));

    const handleSelectLed = (next: LedColorSpec) => {
      commitProps({
        ledColor: next.name,
        color: next.hex,
        forwardVoltage: `${next.forwardVoltageV}V`,
        maxCurrent: `${next.maxCurrentMa}mA`,
      });
    };

    return (
      <div
        className="rounded-xl border border-slate-600/40 bg-[#090e1a] p-3 space-y-2.5"
        data-testid="physical-twin-card"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-300">
            Physical Twin
          </span>
          <span className="text-[10px] font-mono text-slate-300 tabular-nums">
            {spec.name} · Vf {spec.forwardVoltageV}V
            {spec.wavelengthNm ? ` · ${spec.wavelengthNm}nm` : ''}
          </span>
        </div>

        <svg viewBox="0 0 240 86" className="w-full h-[86px] rounded-lg bg-[#050811] border border-[#1e293b]/80">
          {glowRatio > 0.02 && (
            <circle
              cx="120"
              cy="43"
              r={26 + glowRatio * 14}
              fill={isBurnout ? '#EF4444' : spec.glowHex}
              opacity={0.14 + glowRatio * 0.3}
            />
          )}
          {/* Longer Anode leg (+) on left, shorter Cathode leg (-) on right */}
          <line x1="20" y1="43" x2="96" y2="43" stroke="#CBD5E1" strokeWidth="4" strokeLinecap="round" />
          <line x1="146" y1="43" x2="198" y2="43" stroke="#94A3B8" strokeWidth="3.2" strokeLinecap="round" />
          {/* Dome with flat cathode edge */}
          <path
            d="M 145 21 L 116 21 A 22 22 0 0 0 116 65 L 145 65 Z"
            fill={isBroken ? '#334155' : spec.hex}
            fillOpacity={isBroken ? 0.55 : 0.65 + glowRatio * 0.33}
            stroke={isBroken ? '#64748B' : spec.glowHex}
            strokeWidth="2"
          />
          <line x1="145" y1="18" x2="145" y2="68" stroke="#E2E8F0" strokeWidth="3" />
          <circle cx="110" cy="34" r="6" fill="#FFFFFF" opacity="0.28" />
          <text x="48" y="34" textAnchor="middle" fontSize="9.5" fontFamily="ui-monospace, monospace" fill="#38BDF8">
            + Anode (long)
          </text>
          <text x="184" y="34" textAnchor="middle" fontSize="9.5" fontFamily="ui-monospace, monospace" fill="#94A3B8">
            − Flat edge
          </text>
          {isBurnout && (
            <text x="120" y="15" textAnchor="middle" fontSize="10" fontWeight="700" fill="#EF4444">
              OVER-CURRENT ({currentMa.toFixed(0)}mA)
            </text>
          )}
        </svg>

        <div className="space-y-1">
          <div className="text-[10px] text-slate-400">LED Color Preset (sets Vf)</div>
          <div className="grid grid-cols-5 gap-1">
            {LED_COLOR_SPECS.map((opt) => {
              const active = opt.name === spec.name;
              return (
                <button
                  key={opt.name}
                  type="button"
                  onClick={() => handleSelectLed(opt)}
                  className={`py-1 rounded text-[9px] font-medium border flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                    active
                      ? 'bg-slate-700/60 border-sky-400/60 text-white'
                      : 'bg-[#0b0f19] border-[#1e293b] text-slate-400 hover:text-slate-200'
                  }`}
                  title={`${opt.name} (Vf ≈ ${opt.forwardVoltageV}V)`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0 border border-black/30"
                    style={{ backgroundColor: opt.hex }}
                  />
                  {opt.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // DIODE / ZENER
  // ---------------------------------------------------------------------------
  if (kind === 'diode') {
    const isZener = component.definitionId.toLowerCase().includes('zener');
    return (
      <div
        className="rounded-xl border border-slate-600/40 bg-[#090e1a] p-3 space-y-2"
        data-testid="physical-twin-card"
      >
        <div className="flex items-center justify-between text-[10px]">
          <span className="font-semibold uppercase tracking-wider text-slate-300">Physical Twin</span>
          <span className="font-mono text-slate-400">{isZener ? 'DO-35 Zener' : 'DO-41 Diode'}</span>
        </div>
        <svg viewBox="0 0 240 68" className="w-full h-[68px] rounded-lg bg-[#050811] border border-[#1e293b]/80">
          <line x1="20" y1="34" x2="68" y2="34" stroke="#CBD5E1" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="172" y1="34" x2="220" y2="34" stroke="#CBD5E1" strokeWidth="3.5" strokeLinecap="round" />
          <rect x="68" y="16" width="104" height="36" rx="7" fill={isZener ? '#B45309' : '#1E293B'} stroke="#64748B" strokeWidth="1.5" />
          <rect x="148" y="17" width="12" height="34" fill={isZener ? '#0F172A' : '#E2E8F0'} />
          <text x="44" y="25" textAnchor="middle" fontSize="9.5" fontFamily="ui-monospace, monospace" fill="#38BDF8">A (+)</text>
          <text x="196" y="25" textAnchor="middle" fontSize="9.5" fontFamily="ui-monospace, monospace" fill="#94A3B8">K (−)</text>
        </svg>
        <div className="text-[10px] text-slate-400">
          Cathode band marks the negative (−) end.
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // OSCILLATOR MODULE (XO-4 / SMD-4 metallic 4-pin can)
  // ---------------------------------------------------------------------------
  if (kind === 'oscillator') {
    const pins = buildOscillatorXo4PhysicalPins(physical);
    const freqLabel = formatOscillatorFrequencyLabel(props.frequency ?? props.value);
    const canPath = 'M 74 84 L 172 84 Q 178 84 178 78 L 178 24 Q 178 18 172 18 L 68 18 Q 62 18 62 24 L 62 72 Z';
    const lidPath = 'M 77 79 L 167 79 Q 172 79 172 74 L 172 28 Q 172 23 167 23 L 73 23 Q 68 23 68 28 L 68 70 Z';
    const pinSummary = pins.map((p) => `${p.pinNumber}:${p.signal}`).join(' · ');

    const previewCoords: Record<1 | 2 | 3 | 4, { x1: number; x2: number; y: number; padX: number; numX: number; numY: number; lblX: number; lblY: number; anchor: 'start' | 'end' }> = {
      1: { x1: 38, x2: 62, y: 70, padX: 58, numX: 31, numY: 70, lblX: 76, lblY: 69, anchor: 'start' },
      2: { x1: 178, x2: 202, y: 70, padX: 174, numX: 209, numY: 70, lblX: 168, lblY: 69, anchor: 'end' },
      3: { x1: 178, x2: 202, y: 32, padX: 174, numX: 209, numY: 32, lblX: 168, lblY: 33, anchor: 'end' },
      4: { x1: 38, x2: 62, y: 32, padX: 58, numX: 31, numY: 32, lblX: 72, lblY: 33, anchor: 'start' },
    };

    return (
      <div
        className="rounded-xl border border-slate-500/40 bg-[#090e1a] p-3 space-y-2"
        data-testid="physical-twin-card"
      >
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <span className="font-semibold uppercase tracking-wider text-slate-300">Physical Twin</span>
          <span className="font-mono text-sky-300 font-semibold truncate">
            {freqLabel ? `${freqLabel} · XO-4` : 'XO-4 · SMD-4'}
          </span>
        </div>

        <svg viewBox="0 0 240 102" className="w-full h-[102px] rounded-lg bg-[#050811] border border-[#1e293b]/80">
          {pins.map((pin) => {
            const c = previewCoords[pin.pinNumber];
            const isVcc = pin.role === 'power';
            const isGnd = pin.role === 'ground';
            const leadStroke = isVcc ? '#F87171' : isGnd ? '#94A3B8' : '#CBD5E1';
            const padFill = isVcc ? '#DC2626' : isGnd ? '#64748B' : '#CBD5E1';
            const numFill = isVcc ? '#F87171' : isGnd ? '#94A3B8' : '#CBD5E1';
            return (
              <g key={pin.pinNumber} data-xo4-pin={pin.pinNumber}>
                <line x1={c.x1} y1={c.y} x2={c.x2} y2={c.y} stroke={leadStroke} strokeWidth="2.6" strokeLinecap="round" />
                <rect x={c.padX} y={c.y - 6} width="8" height="12" rx="1.5" fill={padFill} stroke="#334155" strokeWidth="1" />
                <text
                  x={c.numX}
                  y={c.numY}
                  textAnchor={pin.side === 'left' ? 'end' : 'start'}
                  dominantBaseline="central"
                  fontSize="9"
                  fontWeight="700"
                  fontFamily="ui-monospace, monospace"
                  fill={numFill}
                >
                  {pin.pinNumber}
                </text>
              </g>
            );
          })}
          {/* Metallic XO-4 can outer bezel with chamfered Pin 1 bottom-left corner */}
          <path d={canPath} fill="#64748B" stroke="#CBD5E1" strokeWidth="1.6" strokeLinejoin="round" />
          {/* Raised brushed-steel lid */}
          <path d={lidPath} fill="#334155" stroke="#94A3B8" strokeWidth="1.1" />
          {/* Top metallic sheen */}
          <rect x="72" y="25" width="96" height="12" rx="2" fill="#94A3B8" opacity="0.16" />
          <line x1="72" y1="44" x2="168" y2="44" stroke="#CBD5E1" strokeWidth="0.6" opacity="0.18" />
          <line x1="72" y1="58" x2="168" y2="58" stroke="#CBD5E1" strokeWidth="0.6" opacity="0.12" />
          {/* Pin 1 chamfer bevel & indicator dot */}
          <line x1="63" y1="72" x2="74" y2="83" stroke="#F8FAFC" strokeWidth="1.5" opacity="0.85" />
          <circle cx="71" cy="73" r="2.5" fill="#F8FAFC" stroke="#0F172A" strokeWidth="0.8" data-pin1-dot="true" />
          {/* Re-draw corner labels cleanly over the lid */}
          {pins.map((pin) => {
            const c = previewCoords[pin.pinNumber];
            const isVcc = pin.role === 'power';
            const isGnd = pin.role === 'ground';
            const lblFill = isVcc ? '#FCA5A5' : isGnd ? '#CBD5E1' : pin.signal.toUpperCase() === 'OUT' ? '#7DD3FC' : '#F8FAFC';
            return (
              <text
                key={`lbl-${pin.pinNumber}`}
                x={pin.pinNumber === 1 ? 77 : c.lblX}
                y={c.lblY}
                textAnchor={c.anchor}
                dominantBaseline="central"
                fontSize="8.5"
                fontWeight="700"
                fontFamily="ui-monospace, monospace"
                fill={lblFill}
              >
                {pin.signal}
              </text>
            );
          })}
          <text
            x="120"
            y={freqLabel ? 47 : 51}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize="10"
            fontWeight="800"
            fontFamily="ui-monospace, monospace"
            fill="#E2E8F0"
            letterSpacing="0.5"
          >
            XO-4
          </text>
          {freqLabel && (
            <text
              x="120"
              y="59"
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="8"
              fontWeight="600"
              fontFamily="ui-monospace, monospace"
              fill="#CBD5E1"
            >
              {freqLabel}
            </text>
          )}
        </svg>

        <div className="text-[10px] text-slate-400 font-mono">
          Pin 1 chamfered corner: {pinSummary}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // TRANSISTOR (TO-92 / TO-220) & IC (Single Gate DIP-14 / Full Dual-Inline DIP)
  // ---------------------------------------------------------------------------
  if (kind === 'transistor_bjt' || kind === 'transistor_fet' || kind === 'ic') {
    const isFet = kind === 'transistor_fet';
    const isIc = kind === 'ic';
    const transistorIdentity = [
      component.definitionId,
      component.definition?.displayName,
      component.name,
      props.icPartNumber,
      props.partNumber,
      physical?.partNumber,
    ].filter(Boolean).join(' ').toLowerCase();
    const isTo220Regulator =
      /(?:lm)?(?:7805|7812|7809|317)\b/.test(transistorIdentity) ||
      (isFet && (pkgInfo?.pinOrder || []).some((p) => /gnd|adj/i.test(p)));
    const { schematic: cardSchematic } = getComponentCatalogMeta(component);
    const singleGateKey = isIc
      ? normalizeSingleLogicGateKey(component.definitionId) ||
        (String(cardSchematic?.shape || '').toLowerCase() === 'gate'
          ? (normalizeSingleLogicGateKey(String(cardSchematic?.gateType || '')) || 'and')
          : null)
      : null;
    const isSingleGate = Boolean(singleGateKey);
    const icSpec = isIc && !isSingleGate ? resolveIcPartSpec(component.definitionId, props) : null;
    const dipLayout = isIc && !isSingleGate && usesPhysicalDipLayout(component) ? buildPhysicalDipLayout(component) : null;
    const label = isSingleGate
      ? 'IEEE Gate'
      : dipLayout
        ? dipLayout.packageCode
        : icSpec?.packageLabel || pkgInfo?.label || (isFet ? 'TO-220' : isIc ? 'DIP-8' : 'TO-92');
    const pinOrder = isTo220Regulator
      ? ['IN', 'GND', 'OUT']
      : (pkgInfo?.pinOrder || (isFet ? ['G', 'D', 'S'] : ['E', 'B', 'C'])).map((p) =>
          /^gnd\/?adj|^adj\/?gnd/i.test(p.trim()) ? 'GND' : p
        );
    const gateChipMap: Record<string, { part: string; count: number; name: string }> = {
      and: { part: 'SN74HC08', count: 4, name: 'AND' },
      or: { part: 'SN74HC32', count: 4, name: 'OR' },
      nand: { part: 'SN74HC00', count: 4, name: 'NAND' },
      nor: { part: 'SN74HC02', count: 4, name: 'NOR' },
      xor: { part: 'SN74HC86', count: 4, name: 'XOR' },
      xnor: { part: 'CD4077', count: 4, name: 'XNOR' },
      not: { part: 'SN74HC04', count: 6, name: 'Inverter' },
      buffer: { part: '74HC125', count: 4, name: 'Buffer' },
      tri_state_buffer: { part: '74HC125', count: 4, name: 'Tri-State Buffer' },
    };
    const gateInfo = gateChipMap[singleGateKey || 'and'] || { part: 'SN74HC08', count: 4, name: 'AND' };
    const note = isSingleGate
      ? `Single ${gateInfo.name} gate — use ${gateInfo.part} (DIP-14, ${gateInfo.count}× ${gateInfo.name}) from ICs for a real physical package`
      : dipLayout
        ? dipLayout.slots
            .map((s) => `${s.pinNumber}:${s.signalLabel}`)
            .join(' · ')
        : icSpec?.summary || pkgInfo?.note || '';

    return (
      <div
        className="rounded-xl border border-slate-600/40 bg-[#090e1a] p-3 space-y-2"
        data-testid="physical-twin-card"
      >
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <span className="font-semibold uppercase tracking-wider text-slate-300">
            {isSingleGate ? 'Logic Symbol' : 'Physical Twin'}
          </span>
          <span className="font-mono text-sky-300 font-semibold truncate">
            {isSingleGate
              ? singleGateKey!.toUpperCase().replace(/_/g, ' ')
              : dipLayout
                ? (dipLayout.silkscreenCode !== dipLayout.packageCode
                    ? `${dipLayout.silkscreenCode} · ${dipLayout.packageCode}`
                    : dipLayout.packageCode)
                : icSpec
                  ? `${icSpec.partNumber} · ${label}`
                  : label}
          </span>
        </div>

        {isSingleGate ? (
          <div className="space-y-1.5">
            <svg viewBox="0 0 240 84" className="w-full h-[84px] rounded-lg bg-[#050811] border border-[#1e293b]/80">
              <g transform="translate(120, 42)" stroke="#CBD5E1" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              {singleGateKey === 'not' || singleGateKey === 'buffer' || singleGateKey === 'tri_state_buffer' ? (
                <>
                  <line x1="-54" y1="0" x2="-22" y2="0" />
                  <line x1={singleGateKey === 'not' ? '26' : '22'} y1="0" x2="54" y2="0" />
                  {singleGateKey === 'tri_state_buffer' && <line x1="0" y1="28" x2="0" y2="10" />}
                  <polygon points={singleGateKey === 'not' ? '-22,-18 16,0 -22,18' : '-22,-18 22,0 -22,18'} fill="#0F172A" />
                  {singleGateKey === 'not' && <circle cx="20.5" cy="0" r="4.2" fill="#0F172A" />}
                  <text x="-58" y="0" textAnchor="end" dominantBaseline="central" fontSize="9" fontFamily="ui-monospace, monospace" fill="#94A3B8" stroke="none">A</text>
                  <text x="58" y="0" textAnchor="start" dominantBaseline="central" fontSize="9" fontFamily="ui-monospace, monospace" fill="#38BDF8" stroke="none">Y</text>
                </>
              ) : (
                <>
                  <line x1="-54" y1="-11" x2={singleGateKey === 'xor' || singleGateKey === 'xnor' ? '-24' : '-18'} y2="-11" />
                  <line x1="-54" y1="11" x2={singleGateKey === 'xor' || singleGateKey === 'xnor' ? '-24' : '-18'} y2="11" />
                  <line x1={singleGateKey === 'nand' || singleGateKey === 'nor' || singleGateKey === 'xnor' ? '26' : '22'} y1="0" x2="54" y2="0" />
                  {(singleGateKey === 'and' || singleGateKey === 'nand') && (
                    <path
                      d={
                        singleGateKey === 'nand'
                          ? 'M -22 -18 L -2 -18 A 18 18 0 0 1 16 0 A 18 18 0 0 1 -2 18 L -22 18 Z'
                          : 'M -22 -18 L 4 -18 A 18 18 0 0 1 22 0 A 18 18 0 0 1 4 18 L -22 18 Z'
                      }
                      fill="#0F172A"
                    />
                  )}
                  {(singleGateKey === 'or' || singleGateKey === 'nor' || singleGateKey === 'xor' || singleGateKey === 'xnor') && (
                    <>
                      {(singleGateKey === 'xor' || singleGateKey === 'xnor') && (
                        <path d="M -28 -18 Q -18 0 -28 18" fill="none" />
                      )}
                      <path
                        d={
                          singleGateKey === 'nor' || singleGateKey === 'xnor'
                            ? 'M -20 -18 Q -10 0 -20 18 Q -2 18 16 0 Q -2 -18 -20 -18 Z'
                            : 'M -20 -18 Q -10 0 -20 18 Q 3 18 22 0 Q 3 -18 -20 -18 Z'
                        }
                        fill="#0F172A"
                      />
                    </>
                  )}
                  {(singleGateKey === 'nand' || singleGateKey === 'nor' || singleGateKey === 'xnor') && (
                    <circle cx="20.5" cy="0" r="4.2" fill="#0F172A" />
                  )}
                  <text x="-58" y="-11" textAnchor="end" dominantBaseline="central" fontSize="9" fontFamily="ui-monospace, monospace" fill="#94A3B8" stroke="none">A</text>
                  <text x="-58" y="11" textAnchor="end" dominantBaseline="central" fontSize="9" fontFamily="ui-monospace, monospace" fill="#94A3B8" stroke="none">B</text>
                  <text x="58" y="0" textAnchor="start" dominantBaseline="central" fontSize="9" fontFamily="ui-monospace, monospace" fill="#38BDF8" stroke="none">Y</text>
                </>
              )}
            </g>
          </svg>
          <div className="text-[10px] text-slate-400 leading-tight">
            {note}
          </div>
        </div>
      ) : dipLayout ? (() => {
          const perSide = dipLayout.dipPinCount / 2;
          const svgH = Math.max(96, perSide * 15 + 24);
          const bodyTop = 10;
          const bodyH = svgH - 20;
          const bodyW = 108;
          const bodyX = (240 - bodyW) / 2;
          const rowStep = bodyH / (perSide + 0.6);
          const firstRowY = bodyTop + rowStep * 0.8;

          return (
            <svg
              viewBox={`0 0 240 ${svgH}`}
              className="w-full rounded-lg bg-[#050811] border border-[#1e293b]/80"
              style={{ height: `${Math.min(180, svgH)}px` }}
            >
              {dipLayout.slots.map((slot) => {
                const isLeft = slot.side === 'left';
                const rowIdx = isLeft ? slot.pinNumber - 1 : dipLayout.dipPinCount - slot.pinNumber;
                const py = firstRowY + rowIdx * rowStep;
                const isNc = slot.role === 'nc' || slot.signalLabel === 'NC';
                const isVcc = slot.role === 'power';
                const isGnd = slot.role === 'ground';
                const legStroke = isVcc ? '#F87171' : isGnd ? '#94A3B8' : slot.interactive ? '#CBD5E1' : isNc ? '#334155' : '#64748B';
                const numFill = isVcc ? '#F87171' : isGnd ? '#94A3B8' : isNc ? '#475569' : '#94A3B8';
                const sigFill = isVcc ? '#F87171' : isGnd ? '#94A3B8' : isNc ? '#475569' : slot.interactive ? '#CBD5E1' : '#94A3B8';
                return (
                  <g key={slot.pinNumber}>
                    <line
                      x1={isLeft ? bodyX - 18 : bodyX + bodyW}
                      y1={py}
                      x2={isLeft ? bodyX : bodyX + bodyW + 18}
                      y2={py}
                      stroke={legStroke}
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                    <text
                      x={isLeft ? bodyX - 24 : bodyX + bodyW + 24}
                      y={py}
                      textAnchor={isLeft ? 'end' : 'start'}
                      dominantBaseline="central"
                      fontSize="8"
                      fontFamily="ui-monospace, monospace"
                      fill={numFill}
                    >
                      {slot.pinNumber}
                    </text>
                    <text
                      x={isLeft ? bodyX + 6 : bodyX + bodyW - 6}
                      y={py}
                      textAnchor={isLeft ? 'start' : 'end'}
                      dominantBaseline="central"
                      fontSize="8"
                      fontWeight="600"
                      fontFamily="ui-monospace, monospace"
                      fill={sigFill}
                    >
                      {slot.signalLabel}
                    </text>
                  </g>
                );
              })}
              <rect x={bodyX} y={bodyTop} width={bodyW} height={bodyH} rx="4" fill="#111827" stroke="#475569" strokeWidth="1.5" />
              <path
                d={`M ${120 - 8} ${bodyTop} A 8 8 0 0 0 ${120 + 8} ${bodyTop}`}
                fill="#050811"
                stroke="#475569"
                strokeWidth="1.2"
              />
              <circle cx={bodyX + 8} cy={bodyTop + 8} r="2.2" fill="#94A3B8" opacity="0.85" />
              <text
                x="120"
                y={svgH / 2}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize="9.5"
                fontWeight="700"
                fontFamily="ui-monospace, monospace"
                fill="#64748B"
              >
                {dipLayout.silkscreenCode}
              </text>
            </svg>
          );
        })() : (
          <svg viewBox="0 0 240 84" className="w-full h-[84px] rounded-lg bg-[#050811] border border-[#1e293b]/80">
            {isIc ? (
              <>
                <rect x="56" y="20" width="128" height="44" rx="4" fill="#111827" stroke="#475569" strokeWidth="1.5" />
                <text x="120" y="45" textAnchor="middle" fontSize="10" fontWeight="700" fontFamily="ui-monospace, monospace" fill="#94A3B8">
                  {label}
                </text>
              </>
            ) : isFet ? (
              <>
                <rect x="86" y="8" width="68" height="18" rx="2" fill="#94A3B8" stroke="#475569" strokeWidth="1.2" />
                <circle cx="120" cy="17" r="4.5" fill="#050811" />
                <rect x="86" y="24" width="68" height="34" rx="3" fill="#1E293B" stroke="#64748B" strokeWidth="1.5" />
                <text x="120" y="44" textAnchor="middle" fontSize="10" fontWeight="700" fontFamily="ui-monospace, monospace" fill="#CBD5E1">
                  TO-220
                </text>
                {(isTo220Regulator ? [92, 120, 148] : [98, 120, 142]).map((lx, i) => {
                  const lblX = isTo220Regulator ? [80, 120, 160][i] : lx;
                  return (
                    <g key={lx}>
                      <line x1={lx} y1="58" x2={lx} y2="71" stroke="#CBD5E1" strokeWidth="3.5" strokeLinecap="round" />
                      <text x={lblX} y="81" textAnchor="middle" fontSize={isTo220Regulator ? '7.5' : '8.5'} letterSpacing={isTo220Regulator ? '0.2' : undefined} fontFamily="ui-monospace, monospace" fill="#38BDF8">
                        {pinOrder[i] || i + 1}
                      </text>
                    </g>
                  );
                })}
              </>
            ) : (
              <>
                <path d="M 88 22 L 152 22 L 152 44 A 32 14 0 0 1 88 44 Z" fill="#1E293B" stroke="#64748B" strokeWidth="1.5" />
                <text x="120" y="40" textAnchor="middle" fontSize="10" fontWeight="700" fontFamily="ui-monospace, monospace" fill="#CBD5E1">
                  TO-92
                </text>
                {[100, 120, 140].map((lx, i) => (
                  <g key={lx}>
                    <line x1={lx} y1="56" x2={lx} y2="70" stroke="#CBD5E1" strokeWidth="3.2" strokeLinecap="round" />
                    <text x={lx} y="81" textAnchor="middle" fontSize="8.5" fontFamily="ui-monospace, monospace" fill="#38BDF8">
                      {pinOrder[i] || i + 1}
                    </text>
                  </g>
                ))}
              </>
            )}
          </svg>
        )}

        {icSpec && icSpec.variants.length > 0 && (
          <div className="space-y-1">
            <div className="text-[10px] text-slate-400">Standard IC Part Number</div>
            <div className="flex flex-wrap gap-1">
              {icSpec.variants.map((variant) => {
                const active = variant.partNumber.toLowerCase() === icSpec.partNumber.toLowerCase();
                return (
                  <button
                    key={variant.partNumber}
                    type="button"
                    onClick={() => commitProps({ icPartNumber: variant.partNumber })}
                    title={variant.summary}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold border cursor-pointer transition-colors ${
                      active
                        ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                        : 'bg-[#0b0f19] border-[#1e293b] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {variant.partNumber}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {note && <div className="text-[10px] text-slate-400 font-mono">{note}</div>}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // SOURCE (Battery / DC / AC)
  // ---------------------------------------------------------------------------
  return (
    <div
      className="rounded-xl border border-rose-500/25 bg-[#090e1a] p-3 space-y-2"
      data-testid="physical-twin-card"
    >
      <div className="flex items-center justify-between text-[10px]">
        <span className="font-semibold uppercase tracking-wider text-rose-300/90">Physical Twin</span>
        <span className="font-mono text-slate-300">{String(props.voltage ?? props.amplitude ?? '5V')}</span>
      </div>
      <svg viewBox="0 0 240 64" className="w-full h-[64px] rounded-lg bg-[#050811] border border-[#1e293b]/80">
        <line x1="20" y1="32" x2="66" y2="32" stroke="#F87171" strokeWidth="3.5" strokeLinecap="round" />
        <line x1="174" y1="32" x2="220" y2="32" stroke="#64748B" strokeWidth="3.5" strokeLinecap="round" />
        <rect x="66" y="14" width="10" height="36" rx="2" fill="#EF4444" />
        <rect x="74" y="12" width="100" height="40" rx="5" fill="#1E293B" stroke="#475569" strokeWidth="1.5" />
        <rect x="74" y="12" width="34" height="40" rx="4" fill="#991B1B" />
        <text x="91" y="37" textAnchor="middle" fontSize="14" fontWeight="700" fill="#FEE2E2">+</text>
        <text x="150" y="37" textAnchor="middle" fontSize="14" fontWeight="700" fill="#94A3B8">−</text>
      </svg>
    </div>
  );
};
