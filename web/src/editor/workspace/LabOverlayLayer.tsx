import React from 'react';
import {
  assignDmmProbeWire,
  assignDmmProbeNode,
  getLabInstrumentsState,
  openLabDock,
  refreshLabSimulationLocal,
  useLabInstruments,
} from '../../ui/panels/labInstrumentsStore';
import { formatEngineeringValue } from '../../core/api/simulateClient';

interface LabSvgOverlaysProps {
  workspace: any;
  getPinPos: (compId: string, pinName: string) => { x: number; y: number };
  onSelectComponent?: (comp: any) => void;
  onUpdate: () => void;
}

/**
 * Renders subtle amber/red canvas diagnostic badges and pinned DMM Red/Black probe markers
 * cleanly on the schematic SVG overlay layer.
 */
export const LabSvgOverlays: React.FC<LabSvgOverlaysProps> = ({
  workspace,
  getPinPos,
  onSelectComponent,
  onUpdate,
}) => {
  const lab = useLabInstruments(workspace);
  const diagnostics = lab.lastResponse?.diagnostics || [];

  // Group diagnostics per component so badges never stack on top of each other
  const diagByComp = new Map<string, { severity: 'warning' | 'error'; count: number; message: string }>();
  for (const d of diagnostics) {
    if (!d.componentId) continue;
    const prev = diagByComp.get(d.componentId);
    if (!prev) {
      diagByComp.set(d.componentId, { severity: d.severity, count: 1, message: d.message });
    } else {
      prev.count += 1;
      if (d.severity === 'error') prev.severity = 'error';
    }
  }

  const renderProbePin = (nodeKey: string | null, color: string, label: string) => {
    if (!nodeKey) return null;
    const dotIdx = nodeKey.indexOf('.');
    if (dotIdx <= 0) return null;
    const compId = nodeKey.slice(0, dotIdx);
    const pinName = nodeKey.slice(dotIdx + 1);
    const comp = workspace.componentManager?.getComponent?.(compId);
    if (!comp) return null;
    const pos = getPinPos(compId, pinName);
    return (
      <g key={label} transform={`translate(${pos.x}, ${pos.y})`} pointerEvents="none">
        <circle r={8} fill={color} fillOpacity={0.2} stroke={color} strokeWidth={1.6} />
        <rect x={-11} y={-22} width={22} height={12} rx={3} fill="#0B1120" stroke={color} strokeWidth={1.1} />
        <text
          x={0}
          y={-15.5}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="7.5"
          fontFamily="ui-monospace, monospace"
          fontWeight="700"
          fill={color}
        >
          {label}
        </text>
      </g>
    );
  };

  return (
    <g id="lab-diagnostics-and-probes-layer">
      {/* Subtle Diagnostic Badges */}
      {Array.from(diagByComp.entries()).map(([compId, info]) => {
        const comp = workspace.componentManager?.getComponent?.(compId);
        if (!comp) return null;
        const pos = comp.transform?.position || { x: 0, y: 0 };
        const isErr = info.severity === 'error';
        const stroke = isErr ? '#F87171' : '#FBBF24';
        const bg = isErr ? '#450A0A' : '#451A03';
        return (
          <g
            key={`diag-${compId}`}
            transform={`translate(${pos.x + 28}, ${pos.y - 26})`}
            style={{ cursor: 'pointer' }}
            onClick={(e) => {
              e.stopPropagation();
              onSelectComponent?.(comp);
              openLabDock('diagnostics');
              onUpdate();
            }}
          >
            <title>{info.message}</title>
            <circle r={8.5} fill={bg} stroke={stroke} strokeWidth={1.4} />
            <text
              x={0}
              y={0.5}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="9"
              fontFamily="ui-monospace, monospace"
              fontWeight="700"
              fill={stroke}
            >
              {info.count > 1 ? info.count : '!'}
            </text>
          </g>
        );
      })}

      {/* DMM Probe Markers */}
      {renderProbePin(lab.dmm.redNode, '#F87171', 'RED')}
      {renderProbePin(lab.dmm.blackNode, '#94A3B8', 'COM')}
    </g>
  );
};

interface LabProbeHudProps {
  workspace: any;
  hoveredPinKey: string | null;
}

export const LabProbeHud: React.FC<LabProbeHudProps> = ({ workspace, hoveredPinKey }) => {
  const lab = useLabInstruments(workspace);
  const telemetry = hoveredPinKey ? lab.lastResponse?.nodeTelemetry?.[hoveredPinKey] : null;

  if (lab.dmm.pickTarget) {
    const targetLabel =
      lab.dmm.pickTarget === 'current'
        ? 'series ammeter'
        : lab.dmm.pickTarget === 'red'
          ? 'Red (+)'
          : 'Black (COM)';
    return (
      <div
        data-testid="dmm-pick-banner"
        className="pointer-events-none fixed top-14 left-1/2 -translate-x-1/2 z-40 px-3 py-1 rounded-md border border-amber-400/50 bg-[#0B1120]/95 text-amber-200 text-[11px] font-mono"
      >
        {lab.dmm.pickTarget === 'current'
          ? 'Click a wire to insert the DMM in series'
          : `Click any pin or wire to attach DMM ${targetLabel} probe`} · Esc to cancel
      </div>
    );
  }

  if (!lab.probeMode || !hoveredPinKey) return null;

  const state = telemetry?.digitalState || 'HIGH-Z';
  const stateColor =
    state === 'HIGH'
      ? 'text-emerald-300 border-emerald-400/40 bg-emerald-500/15'
      : state === 'LOW'
      ? 'text-slate-300 border-slate-500/40 bg-slate-500/15'
      : state === 'PULSE'
      ? 'text-amber-300 border-amber-400/40 bg-amber-500/15'
      : 'text-sky-300 border-sky-400/40 bg-sky-500/15';

  return (
    <div
      data-testid="logic-probe-hud"
      className="pointer-events-none fixed top-14 left-1/2 -translate-x-1/2 z-40 px-3 py-1.5 rounded-lg border border-[#334155] bg-[#0B1120]/95 text-slate-100 flex items-center gap-3 font-mono text-[11px] tabular-nums shadow-xl"
    >
      <span className="text-sky-300 font-semibold">{hoveredPinKey}</span>
      <span className="text-slate-400">
        V <span className="text-slate-100">{formatEngineeringValue(telemetry?.voltageV ?? 0, 'V')}</span>
      </span>
      <span className="text-slate-400">
        I <span className="text-slate-100">{formatEngineeringValue(telemetry?.currentA ?? 0, 'A')}</span>
      </span>
      <span className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold ${stateColor}`}>
        {state}
      </span>
    </div>
  );
};

export function tryCaptureDmmProbeClick(workspace: any, compId: string, pinName: string): boolean {
  const live = getLabInstrumentsState();
  if (!live.dmm.pickTarget) return false;
  assignDmmProbeNode(`${compId}.${pinName}`);
  refreshLabSimulationLocal(workspace);
  return true;
}

export function tryCaptureDmmWireClick(workspace: any, wireId: string): boolean {
  const live = getLabInstrumentsState();
  if (live.dmm.pickTarget !== 'current') return false;
  assignDmmProbeWire(wireId);
  refreshLabSimulationLocal(workspace);
  return true;
}
