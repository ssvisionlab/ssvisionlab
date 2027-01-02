import React, { useMemo, useState } from 'react';
import {
  Trash2,
  Settings2,
  AlignLeft,
  AlignRight,
  AlignCenter,
  AlignHorizontalSpaceAround,
  AlignVerticalSpaceAround,
  FolderPlus,
  Copy,
  Plus,
  ChevronDown,
  RotateCw,
  X,
  CircleDot,
  Wand2,
  Merge,
  AlertTriangle,
  Zap,
  Wrench,
  Layers,
  Lock,
} from 'lucide-react';
import { Component } from '../../electronics/component/Component';
import { Workspace } from '../../editor/workspace/Workspace';
import { resolvePinWorldPosition } from '../../electronics/component/ComponentTransform';
import { StandardsManager } from '../../core/standards/StandardsManager';
import {
  getComponentPropertySchemas,
  filterVisibleInspectorSchemas,
  isHiddenInspectorParamKey,
  ComponentPropertySchema,
} from '../../core/properties/ComponentPropertyMetadata';
import { Wire, WireMaterial } from '../../types';
import {
  WIRE_AWG_TABLE,
  WIRE_MATERIALS,
  clearComponentSimulationState,
  clearWireSimulationState,
  formatCurrent,
  formatResistance,
  getAwgEntry,
  getWireRealWorldSpec,
  normalizeDutyCyclePercent,
  isSwitchDefinitionId,
} from '../../electronics/electrical/realWorldSpecs';
import { parseResistanceOhms, resolveIcPartSpec } from '../../electronics/electrical/realWorldModel';
import { useRealWorldPhysicsSettings } from '../../core/api/realWorldPhysicsSettings';
import {
  DeleteWireCommand,
  PlaceComponentCommand,
  UpdateComponentPropertiesCommand,
  UpdateWireCommand,
  InsertJunctionOnWireCommand,
  MergeJunctionCommand,
  PropertyDelta,
} from '../../editor/commands/Command';
import {
  buildComponentLabelMap,
  getRoutedWirePoints,
  splitWireBendPointsAtPoint,
} from '../../editor/workspace/schematicAnnotations';
import { NetManager } from '../../electronics/electrical/NetManager';
import {
  classifyNetWireRole,
  getWireRoleColor,
  getWireRoleLabel,
} from '../../editor/workspace/schematicTheme';
import { PhysicalTwinCard } from './PhysicalTwinCard';
import { FunctionGeneratorCard } from './FunctionGeneratorCard';
import { refreshLabSimulationLocal } from './labInstrumentsStore';
import {
  canPeekCustomIc,
  isCustomIcComponent,
  normalizeCustomIcVisibility,
} from '../../electronics/customIc/customIcSchema';
import {
  getCurrentAuthorId,
  getCurrentAuthorName,
} from '../../electronics/customIc/customIcService';
import {
  evaluateCatalogLimitsDiagnostic,
  getComponentCatalogMeta,
} from '../../electronics/catalog/catalogMetadata';
import { getCatalogIcExtras } from '../../storage/catalogClient';

const getPinWorldPosition = (workspace: Workspace, componentId: string, pinName: string) => {
  const component = workspace.componentManager.getComponent(componentId);
  if (!component) return { x: 0, y: 0 };
  return resolvePinWorldPosition(component, { name: pinName }, workspace.viewMode || 'schematic');
};

const getWireLength = (workspace: Workspace, wire: Wire): number => {
  const start = getPinWorldPosition(workspace, wire.startComponentId || wire.from, wire.startPin || wire.fromPin);
  const end = getPinWorldPosition(workspace, wire.endComponentId || wire.to, wire.endPin || wire.toPin);
  return Math.hypot(end.x - start.x, end.y - start.y);
};

const getUnitForKey = (key: string): string | null => {
  const k = key.toLowerCase();
  if (k.includes('resistance') || k.includes('resistor') || k === 'ohm' || k === 'r' || k === 'esr' || k === 'rdson') return 'Ω';
  if (k.includes('voltage') || k.includes('volt') || k === 'v' || k === 'vcc' || k === 'vdd' || k === 'v_max' || k.includes('vcemax') || k.includes('vdsmax') || k.includes('vgsmax')) return 'V';
  if (k.includes('current') || k === 'icmax' || k === 'idmax') return 'A';
  if (k.includes('capacitance')) return 'F';
  if (k.includes('inductance')) return 'H';
  if (k.includes('power')) return 'W';
  if (k.includes('frequency') || k.includes('freq') || k === 'hz' || k === 'clock') return 'Hz';
  if (k.includes('opacity') || k.includes('duty') || k.includes('percent')) return '%';
  if (k.includes('angle') || k.includes('rotation') || k === 'deg') return '°';
  return null;
};

interface RightSidebarProps {
  readonly workspace: Workspace;
  readonly selectedComponent: Component | null;
  readonly onDeleteComponent: (id: string) => void;
  readonly onUpdate: () => void;
  readonly onClose?: () => void;
  readonly width: number;
  readonly hideDelete?: boolean;
  readonly readOnlySim?: boolean;
}

export const RightSidebar: React.FC<RightSidebarProps> = ({
  workspace,
  selectedComponent: _selectedComponent,
  onDeleteComponent,
  onUpdate,
  onClose,
  width,
  hideDelete = false,
  readOnlySim = false,
}) => {
  const realWorldSettings = useRealWorldPhysicsSettings();
  const selectedComponents = workspace.selection.selectedComponents;
  const [newParamKey, setNewParamKey] = useState('');
  const [newParamVal, setNewParamVal] = useState('');
  const [showAddParam, setShowAddParam] = useState(false);

  const labelMap = useMemo(
    () => buildComponentLabelMap(workspace.componentManager.getAllComponents()),
    [workspace.componentManager, selectedComponents.length]
  );

  const selectedWire = workspace.selectedWireId ? workspace.wireManager.getWire(workspace.selectedWireId) : null;
  const selectedWireLength = selectedWire ? getWireLength(workspace, selectedWire) : 0;

  if (selectedWire) {
    const startId = selectedWire.startComponentId || selectedWire.from;
    const endId = selectedWire.endComponentId || selectedWire.to;
    const startRef = labelMap.get(startId)?.reference || startId;
    const endRef = labelMap.get(endId)?.reference || endId;
    const startPinStr = `${startRef}.${selectedWire.startPin || selectedWire.fromPin}`;
    const endPinStr = `${endRef}.${selectedWire.endPin || selectedWire.toPin}`;
    const netManager = NetManager.getInstance();
    const wireNet = netManager.getWireNet(selectedWire.id);
    const allComps = workspace.componentManager.getAllComponents();
    const compMap = new Map(allComps.map((c) => [c.id, c]));
    const netEndpoints: Array<{ definitionId: string; categoryId?: string; pinName: string }> = [];
    if (wireNet && wireNet.connectedPins.size > 0) {
      for (const pinKey of wireNet.connectedPins) {
        const node = netManager.getNode(pinKey);
        if (!node) continue;
        const c = compMap.get(node.componentId);
        if (!c) continue;
        netEndpoints.push({
          definitionId: c.definitionId,
          categoryId: String((c.definition as any)?.categoryId || ''),
          pinName: node.pinName,
        });
      }
    } else {
      const cA = compMap.get(startId);
      const cB = compMap.get(endId);
      if (cA) {
        netEndpoints.push({
          definitionId: cA.definitionId,
          categoryId: String((cA.definition as any)?.categoryId || ''),
          pinName: selectedWire.startPin || selectedWire.fromPin,
        });
      }
      if (cB) {
        netEndpoints.push({
          definitionId: cB.definitionId,
          categoryId: String((cB.definition as any)?.categoryId || ''),
          pinName: selectedWire.endPin || selectedWire.toPin,
        });
      }
    }
    const wireRole = classifyNetWireRole(netEndpoints);
    const autoRoleColor = getWireRoleColor(wireRole);
    const isManualColor = selectedWire.colorMode === 'manual';
    const wireColor = isManualColor ? (selectedWire.color || autoRoleColor) : autoRoleColor;
    const wireThickness = selectedWire.thickness || 2;

    const wireSpec = getWireRealWorldSpec(selectedWire, selectedWireLength);
    const liveWireFlow = (workspace as any).simulationSummary?.wireFlows?.[selectedWire.id];

    const commitWireSnapshot = (patch: Partial<{
      color: string;
      colorMode: 'auto' | 'manual' | undefined;
      thickness: number;
      awg: number;
      material: WireMaterial;
      lengthMeters: number | undefined;
      insulationV: number;
      maxTempC: number;
    }>) => {
      const bends = (selectedWire.bendPoints || []).map((p) => ({ ...p }));
      const prevSnap = {
        bendPoints: bends,
        color: selectedWire.color,
        colorMode: selectedWire.colorMode,
        thickness: wireThickness,
        awg: selectedWire.awg,
        material: selectedWire.material,
        lengthMeters: selectedWire.lengthMeters,
        insulationV: selectedWire.insulationV,
        maxTempC: selectedWire.maxTempC,
      };
      const nextSnap = {
        ...prevSnap,
        ...patch,
      };
      const cmd = new UpdateWireCommand(workspace, selectedWire.id, prevSnap, nextSnap, onUpdate);
      void workspace.commandManager.execute(cmd);
    };

    const handleColorChange = (nextColor: string) => {
      if (nextColor === wireColor && isManualColor) return;
      commitWireSnapshot({ color: nextColor, colorMode: 'manual' });
    };

    const handleResetColorToAuto = () => {
      commitWireSnapshot({ color: autoRoleColor, colorMode: 'auto' });
    };

    const handleThicknessChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const val = parseInt(e.target.value, 10);
      if (!isNaN(val) && val >= 1 && val <= 10 && val !== wireThickness) {
        commitWireSnapshot({ thickness: val });
      }
    };

    const handleAwgChange = (nextAwg: number) => {
      const entry = getAwgEntry(nextAwg);
      commitWireSnapshot({
        awg: entry.awg,
        thickness: Math.max(1, Math.min(6, Math.round(entry.defaultThicknessPx))),
      });
    };

    const handleMaterialChange = (nextMat: WireMaterial) => {
      commitWireSnapshot({ material: nextMat, maxTempC: WIRE_MATERIALS[nextMat]?.maxTempC });
    };

    const handleLengthOverrideChange = (raw: string) => {
      const trimmed = raw.trim();
      if (!trimmed) {
        commitWireSnapshot({ lengthMeters: undefined });
        return;
      }
      const parsed = parseFloat(trimmed);
      if (Number.isFinite(parsed) && parsed > 0) {
        commitWireSnapshot({ lengthMeters: parsed });
      }
    };

    const handleInsulationChange = (raw: string) => {
      const parsed = parseFloat(raw);
      if (Number.isFinite(parsed) && parsed > 0) {
        commitWireSnapshot({ insulationV: parsed });
      }
    };

    const handleRepairWire = () => {
      clearWireSimulationState(selectedWire);
      workspace.emit('stateRestore', { reason: 'simulation' });
      onUpdate();
    };

    const handleSplitWireWithJunction = () => {
      const start = getPinWorldPosition(workspace, startId, selectedWire.startPin || selectedWire.fromPin);
      const end = getPinWorldPosition(workspace, endId, selectedWire.endPin || selectedWire.toPin);
      const poly = getRoutedWirePoints(start, end, selectedWire.bendPoints || [], [], 14);
      if (poly.length < 2) return;
      const midSeg = Math.floor((poly.length - 1) / 2);
      const a = poly[midSeg];
      const b = poly[midSeg + 1];
      const rawSnapped = workspace.grid.snapPosition((a.x + b.x) / 2, (a.y + b.y) / 2);
      const junctionPos = { x: rawSnapped.x, y: rawSnapped.y };
      if (Math.abs(a.y - b.y) < 0.5) junctionPos.y = a.y;
      else if (Math.abs(a.x - b.x) < 0.5) junctionPos.x = a.x;
      const splitBends = splitWireBendPointsAtPoint(poly, junctionPos, midSeg);
      const junctionId = `wire_junction_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      const cmd = new InsertJunctionOnWireCommand(
        workspace,
        junctionId,
        junctionPos,
        selectedWire,
        splitBends.before,
        splitBends.after,
        undefined,
        undefined,
        onUpdate
      );
      void workspace.commandManager.execute(cmd);
    };

    const handleAutoRouteWire = () => {
      const bends = (selectedWire.bendPoints || []).map((p) => ({ ...p }));
      const cmd = new UpdateWireCommand(
        workspace,
        selectedWire.id,
        { bendPoints: bends, color: wireColor, thickness: wireThickness },
        { bendPoints: [], color: wireColor, thickness: wireThickness },
        onUpdate
      );
      void workspace.commandManager.execute(cmd);
    };

    const handleDeleteWire = () => {
      const cmd = new DeleteWireCommand(workspace, selectedWire, () => {
        workspace.emit('stateRestore', { reason: 'simulation' });
      });
      workspace.commandManager.execute(cmd);
      workspace.selectedWireId = null;
      onUpdate();
    };

    return (
      <div
        id="wire-inspector"
        className={
          readOnlySim
            ? 'bg-[#0f172a] flex flex-col max-h-full min-h-0 text-slate-200 overflow-hidden select-none'
            : 'bg-[#0f172a] border-l border-[#1e293b] flex flex-col h-full text-slate-200 overflow-y-auto select-none'
        }
        style={{ width }}
      >
        <div className="px-3.5 py-2.5 border-b border-[#1e293b] flex items-center justify-between bg-[#0b0f19] shrink-0">
          <div className="flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-cyan-400" />
            <span className="font-bold text-slate-100 uppercase tracking-wider font-mono text-[11px]">
              Wire
            </span>
          </div>
          <div className="flex items-center gap-1">
            {!hideDelete && !readOnlySim && (
              <button
                id="delete-wire-btn"
                onClick={handleDeleteWire}
                className="p-1.5 rounded hover:bg-rose-950/60 text-rose-400 transition-colors cursor-pointer bg-transparent border-none"
                title="Delete Wire"
                aria-label="Delete Wire"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer bg-transparent border-none"
                title="Close Inspector"
                aria-label="Close Inspector"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="p-3.5 space-y-3 overflow-y-auto flex-1 min-h-0">
          {!readOnlySim && (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={handleSplitWireWithJunction}
                className="h-9 rounded-lg bg-amber-950/50 hover:bg-amber-900/60 border border-amber-500/40 text-amber-200 flex items-center justify-center transition-colors cursor-pointer"
                title="Add Junction"
                aria-label="Add Junction"
              >
                <CircleDot className="w-4 h-4 shrink-0" />
              </button>
              <button
                type="button"
                disabled={(selectedWire.bendPoints?.length || 0) === 0}
                onClick={handleAutoRouteWire}
                className="h-9 rounded-lg bg-[#111b2f] hover:bg-cyan-950/60 disabled:opacity-40 border border-[#1e293b] hover:border-cyan-500/40 text-cyan-200 flex items-center justify-center transition-colors cursor-pointer disabled:cursor-not-allowed"
                title="Auto Route"
                aria-label="Auto Route"
              >
                <Wand2 className="w-4 h-4 shrink-0" />
              </button>
            </div>
          )}

          <div className="rounded-lg border border-[#1e293b] bg-[#0b0f19]/60 px-3 py-2.5 flex items-center justify-between">
            <span className="text-[10px] uppercase tracking-wider text-slate-400">Len</span>
            <span className="text-xs font-semibold text-slate-100 font-mono tabular-nums">
              {selectedWireLength.toFixed(0)} px
            </span>
          </div>

          <div className="rounded-lg border border-[#1e293b] bg-[#0b0f19]/60 p-3 space-y-1.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Pins</div>
            <div className="text-xs font-mono text-cyan-300 truncate" title={`${startPinStr} → ${endPinStr}`}>
              {startPinStr} <span className="text-slate-500">→</span> {endPinStr}
            </div>
          </div>

          {/* Live Fault / Telemetry Banner */}
          {(selectedWire.broken || liveWireFlow) && (
            <div
              className={`rounded-lg border p-2.5 space-y-1.5 ${
                selectedWire.broken || liveWireFlow?.faultCode === 'OV' || liveWireFlow?.faultCode === 'OC'
                  ? 'bg-red-950/30 border-red-500/40 text-red-200'
                  : liveWireFlow?.overheated || liveWireFlow?.faultCode === 'UV'
                    ? 'bg-amber-950/25 border-amber-500/40 text-amber-200'
                    : 'bg-emerald-950/20 border-emerald-500/30 text-emerald-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                  {selectedWire.broken || liveWireFlow?.overheated ? (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  ) : (
                    <Zap className="w-3.5 h-3.5" />
                  )}
                  {liveWireFlow?.faultCode || (liveWireFlow?.currentMa >= 0.05 ? 'LIVE FLOW' : 'OPEN')}
                </span>
                {selectedWire.broken && (
                  <button
                    type="button"
                    onClick={handleRepairWire}
                    className="px-2 py-0.5 rounded bg-emerald-600/30 hover:bg-emerald-500/40 border border-emerald-400/50 text-emerald-100 text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Wrench className="w-3 h-3" /> Repair
                  </button>
                )}
              </div>
              {liveWireFlow && (
                <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] font-mono tabular-nums">
                  <div className="text-slate-400">I: <span className="text-slate-100">{formatCurrent(liveWireFlow.currentMa / 1000)}</span></div>
                  <div className="text-slate-400">ΔV: <span className="text-amber-200">{(liveWireFlow.voltageDropV ?? 0).toFixed(3)} V</span></div>
                  <div className="text-slate-400">P: <span className="text-slate-100">{((liveWireFlow.powerLossW ?? 0) * 1000).toFixed(1)} mW</span></div>
                  <div className="text-slate-400">T: <span className={liveWireFlow.overheated ? 'text-orange-300 font-bold' : 'text-slate-100'}>{(liveWireFlow.temperatureC ?? 25).toFixed(0)}°C</span></div>
                </div>
              )}
              {(selectedWire.faultMessage || liveWireFlow?.faultMessage) && (
                <div className="text-[10px] leading-snug font-sans opacity-90">
                  {selectedWire.faultMessage || liveWireFlow?.faultMessage}
                </div>
              )}
            </div>
          )}

          {/* Real-World Conductor Physical Specs */}
          <div className="rounded-lg border border-[#1e293b] bg-[#0b0f19]/60 p-3 space-y-2.5">
            <div className="text-[10px] uppercase tracking-wider font-bold text-cyan-300">
              Conductor Specs
            </div>

            {readOnlySim ? (
              <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono tabular-nums">
                <div className="text-slate-400">Gauge: <span className="text-slate-100">{wireSpec.awg} AWG</span></div>
                <div className="text-slate-400">Role: <span className="text-slate-100">{getWireRoleLabel(wireRole)}</span></div>
                <div className="text-slate-400">Mat: <span className="text-slate-100">{WIRE_MATERIALS[wireSpec.material]?.label || wireSpec.material}</span></div>
                <div className="text-slate-400">Len: <span className="text-slate-100">{(selectedWire.lengthMeters ?? wireSpec.lengthMeters).toFixed(2)} m</span></div>
                <div className="text-slate-400">Ins: <span className="text-slate-100">{selectedWire.insulationV ?? wireSpec.insulationV} V</span></div>
                <div className="text-slate-400">R: <span className="text-cyan-300 font-semibold">{formatResistance(wireSpec.resistanceOhm)}</span></div>
                <div className="text-slate-400">Ø: <span className="text-slate-200">{wireSpec.diameterMm} mm</span></div>
                <div className="text-slate-400">Max: <span className="text-emerald-300">{formatCurrent(wireSpec.ampacityA)}</span></div>
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  <label className="text-[10px] uppercase tracking-wider text-slate-400 block">
                    Gauge (AWG)
                  </label>
                  <select
                    aria-label="Wire Gauge AWG"
                    value={wireSpec.awg}
                    onChange={(e) => handleAwgChange(Number(e.target.value))}
                    className="w-full bg-slate-900 text-slate-100 border border-slate-700 rounded px-2 py-1.5 text-xs font-mono outline-none focus:border-cyan-500 cursor-pointer"
                  >
                    {WIRE_AWG_TABLE.map((entry) => (
                      <option key={entry.awg} value={entry.awg} className="bg-[#0f172a]">
                        {entry.label} · {entry.diameterMm}mm
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] uppercase tracking-wider text-slate-400 block">
                    Material
                  </label>
                  <select
                    aria-label="Wire Material"
                    value={wireSpec.material}
                    onChange={(e) => handleMaterialChange(e.target.value as WireMaterial)}
                    className="w-full bg-slate-900 text-slate-100 border border-slate-700 rounded px-2 py-1.5 text-xs font-mono outline-none focus:border-cyan-500 cursor-pointer"
                  >
                    {Object.values(WIRE_MATERIALS).map((mat) => (
                      <option key={mat.id} value={mat.id} className="bg-[#0f172a]">
                        {mat.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase tracking-wider text-slate-400 block">
                      Length (m)
                    </label>
                    <input
                      type="number"
                      min="0.01"
                      step="0.1"
                      placeholder={wireSpec.lengthMeters.toFixed(2)}
                      value={selectedWire.lengthMeters ?? ''}
                      onChange={(e) => handleLengthOverrideChange(e.target.value)}
                      className="w-full bg-slate-900 text-slate-100 border border-slate-700 rounded px-2 py-1 text-xs font-mono tabular-nums outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase tracking-wider text-slate-400 block">
                      Insulation (V)
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="10"
                      value={selectedWire.insulationV ?? wireSpec.insulationV}
                      onChange={(e) => handleInsulationChange(e.target.value)}
                      className="w-full bg-slate-900 text-slate-100 border border-slate-700 rounded px-2 py-1 text-xs font-mono tabular-nums outline-none focus:border-cyan-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-800 text-[10px] font-mono tabular-nums">
                  <div className="text-slate-400">R: <span className="text-cyan-300 font-semibold">{formatResistance(wireSpec.resistanceOhm)}</span></div>
                  <div className="text-slate-400">Ø: <span className="text-slate-200">{wireSpec.diameterMm} mm</span></div>
                  <div className="text-slate-400">Max: <span className="text-emerald-300">{formatCurrent(wireSpec.ampacityA)}</span></div>
                  <div className="text-slate-400">Melt: <span className="text-rose-300">{formatCurrent(wireSpec.meltCurrentA)}</span></div>
                </div>
              </>
            )}
          </div>

          {!readOnlySim && (
            <div className="rounded-lg border border-[#1e293b] bg-[#0b0f19]/60 p-3 space-y-3">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-slate-400">
                    <span>Color</span>
                    <span
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 normal-case tracking-normal text-[9px] font-mono border border-slate-700/80 bg-slate-900/80 text-slate-300"
                      title={isManualColor ? 'Manual color override active' : 'Auto-assigned from connected net role'}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: autoRoleColor }}
                      />
                      {getWireRoleLabel(wireRole)}
                    </span>
                  </div>
                  {isManualColor && (
                    <button
                      type="button"
                      onClick={handleResetColorToAuto}
                      className="text-[10px] text-sky-400 hover:text-sky-300 cursor-pointer transition-colors"
                      title="Reset wire color to automatic role color"
                    >
                      Auto
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="wire-color-picker"
                    type="color"
                    value={wireColor}
                    onChange={(e) => handleColorChange(e.target.value)}
                    className="w-7 h-7 rounded border border-slate-700 bg-transparent cursor-pointer"
                  />
                  <input
                    id="wire-color-text"
                    type="text"
                    value={wireColor}
                    onChange={(e) => handleColorChange(e.target.value)}
                    className="flex-1 min-w-0 bg-slate-900 border border-slate-800 rounded px-2.5 py-1 text-xs font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400 mb-1.5">
                  <span>Width</span>
                  <span className="font-mono tabular-nums text-slate-200">{wireThickness}px</span>
                </div>
                <input
                  id="wire-thickness-slider"
                  type="range"
                  min="1"
                  max="10"
                  value={wireThickness}
                  onChange={handleThicknessChange}
                  className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Empty state (only reached when panel rendered explicitly without selection)
  if (selectedComponents.length === 0) {
    return (
      <div
        className="bg-[#0f172a] border-l border-[#1e293b] flex flex-col h-full text-slate-200 select-none"
        style={{ width }}
      >
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
          <div className="p-3.5 rounded-full bg-slate-800/40 border border-slate-700/30 mb-3">
            <Settings2 className="w-6 h-6 text-slate-500" />
          </div>
          <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
            No Selection
          </span>
          <p className="mt-1.5 text-[11px] text-slate-500 leading-relaxed max-w-[200px]">
            Tap or double-tap any part or wire to view live voltage and properties.
          </p>
        </div>
      </div>
    );
  }

  // Single Component Selection
  if (selectedComponents.length === 1) {
    const activeComp = selectedComponents[0];
    if (activeComp.definitionId === 'wire_junction') {
      const connectedWires = workspace.wireManager
        .getWires()
        .filter((w) => w.from === activeComp.id || w.to === activeComp.id);
      const canMerge = connectedWires.length === 2;

      const handleMergeJunction = () => {
        if (!canMerge) return;
        const cmd = new MergeJunctionCommand(
          workspace,
          activeComp,
          connectedWires[0],
          connectedWires[1],
          undefined,
          onUpdate
        );
        void workspace.commandManager.execute(cmd);
      };

      return (
        <div
          id="junction-inspector"
          className="bg-[#0f172a] border-l border-[#1e293b] flex flex-col h-full text-slate-200 overflow-y-auto select-none font-sans"
          style={{ width }}
        >
          <div className="px-3.5 py-2.5 border-b border-[#1e293b] flex items-center justify-between bg-[#0b0f19] shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <CircleDot className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="font-bold text-slate-100 uppercase tracking-wider font-mono text-[11px] truncate">
                Node
              </span>
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer bg-transparent border-none shrink-0"
                title="Close"
                aria-label="Close"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="p-3.5 space-y-3">
            <div className="rounded-lg border border-[#1e293b] bg-[#0b0f19]/60 px-3 py-2.5 space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Wires</span>
                <span className="font-mono font-bold text-emerald-400 tabular-nums">
                  {connectedWires.length}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Pos</span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {Math.round(activeComp.transform.position.x)}, {Math.round(activeComp.transform.position.y)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!canMerge}
                onClick={handleMergeJunction}
                className="h-9 rounded-lg bg-[#111b2f] hover:bg-cyan-950/60 disabled:opacity-40 border border-[#1e293b] hover:border-cyan-500/40 text-cyan-200 flex items-center justify-center transition-colors cursor-pointer disabled:cursor-not-allowed"
                title={canMerge ? 'Merge Wires' : 'Requires 2 Wires'}
                aria-label="Merge Wires"
              >
                <Merge className="w-4 h-4 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteComponent(activeComp.id)}
                className="h-9 rounded-lg bg-[#1a1017] hover:bg-rose-950/70 border border-rose-500/25 hover:border-rose-400/50 text-rose-300 flex items-center justify-center transition-colors cursor-pointer"
                title="Delete Node"
                aria-label="Delete Node"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
              </button>
            </div>
          </div>
        </div>
      );
    }

    const labelInfo = labelMap.get(activeComp.id);
    const reference = labelInfo?.reference || activeComp.definition.displayName;
    const metadata = activeComp.metadata || {};
    const properties = activeComp.properties || {};

    const handleRotationChange = (val: number) => {
      const prevTransform = JSON.parse(JSON.stringify(activeComp.transform));
      const newTransform = {
        ...prevTransform,
        rotation: val,
      };
      const delta: PropertyDelta = {
        componentId: activeComp.id,
        previousTransform: prevTransform,
        newTransform,
      };
      workspace.commandManager.execute(new UpdateComponentPropertiesCommand(workspace, [delta], onUpdate));
    };

    const handleNameChange = (val: string) => {
      const delta: PropertyDelta = {
        componentId: activeComp.id,
        previousName: activeComp.name,
        newName: val,
      };
      workspace.commandManager.execute(new UpdateComponentPropertiesCommand(workspace, [delta], onUpdate));
    };

    const schemas = getComponentPropertySchemas(activeComp.definitionId, activeComp.definition);
    const schemaKeys = new Set(schemas.map((s) => s.key));
    const parameterSchemas = filterVisibleInspectorSchemas(schemas, workspace.viewMode);

    const renderSchemaPropertyField = (schema: ComponentPropertySchema) => {
      const { key, type, unit, options, minimum, maximum, target } = schema;

      let rawVal: any;
      if (target === 'METADATA') {
        rawVal = activeComp.metadata[key];
      } else {
        rawVal = activeComp.properties[key];
        if (rawVal === undefined && activeComp.metadata[key] !== undefined) {
          rawVal = activeComp.metadata[key];
        }
      }

      let currentValue: any = rawVal !== undefined ? rawVal : schema.defaultValue;
      let isObjectStructure = false;

      if (rawVal && typeof rawVal === 'object' && 'value' in rawVal) {
        currentValue = rawVal.value !== undefined ? rawVal.value : '';
        isObjectStructure = true;
      }
      if (/^duty[_-]?cycle(?:pct)?$/i.test(key) && currentValue !== '') {
        currentValue = normalizeDutyCyclePercent(currentValue);
      }

      const handleChange = (val: any) => {
        let finalVal = val;
        if (isObjectStructure) {
          finalVal = { ...(rawVal as object), value: val };
        }

        if (target === 'METADATA') {
          const prevMetadata = JSON.parse(JSON.stringify(activeComp.metadata || {}));
          const newMetadata = { ...prevMetadata, [key]: finalVal };
          workspace.commandManager.execute(
            new UpdateComponentPropertiesCommand(
              workspace,
              [{ componentId: activeComp.id, previousMetadata: prevMetadata, newMetadata }],
              onUpdate
            )
          );
          return;
        }

        const prevProperties = JSON.parse(JSON.stringify(activeComp.properties || {}));
        const prevMetadata = JSON.parse(JSON.stringify(activeComp.metadata || {}));
        const nextProperties: Record<string, any> = { ...prevProperties };
        const nextMetadata: Record<string, any> = { ...prevMetadata };

        if (key === 'state' && isSwitchDefinitionId(activeComp.definitionId)) {
          const isClosed = val === 'closed' || val === 'on' || val === true;
          nextProperties.state = isClosed ? 'closed' : 'open';
          nextProperties.closed = isClosed;
        } else {
          nextProperties[key] = finalVal;
        }

        if (nextMetadata[key] !== undefined) {
          delete nextMetadata[key];
        }

        workspace.commandManager.execute(
          new UpdateComponentPropertiesCommand(
            workspace,
            [
              {
                componentId: activeComp.id,
                previousProperties: prevProperties,
                newProperties: nextProperties,
                previousMetadata: prevMetadata,
                newMetadata: nextMetadata,
              },
            ],
            () => {
              workspace.emit('stateRestore', { reason: 'simulation' });
              onUpdate();
            }
          )
        );
      };

      if (type === 'boolean') {
        return (
          <input
            type="checkbox"
            id={`prop-${key}`}
            checked={!!currentValue}
            onChange={(e) => handleChange(e.target.checked)}
            className="w-4 h-4 text-cyan-500 accent-cyan-500 rounded bg-[#0f1319] border-[#1e293b] cursor-pointer"
          />
        );
      }

      if (type === 'enum' && options) {
        return (
          <div className="relative flex-1 flex items-center">
            <select
              id={`prop-${key}`}
              value={currentValue}
              onChange={(e) => handleChange(e.target.value)}
              className="w-full bg-[#0f1319] text-slate-200 border border-[#1e293b] rounded pl-2.5 pr-7 py-1.5 text-xs outline-none focus:border-cyan-500/50 font-mono cursor-pointer appearance-none"
            >
              {options.map((opt) => {
                const label = typeof opt === 'string' ? opt : opt.label;
                const val = typeof opt === 'string' ? opt : opt.value;
                return (
                  <option key={val} value={val} className="bg-[#0f1319]">
                    {label}
                  </option>
                );
              })}
            </select>
            <ChevronDown className="w-3 h-3 text-slate-500 absolute right-2 pointer-events-none" />
          </div>
        );
      }

      if (type === 'color') {
        return (
          <div className="flex gap-2 flex-1">
            <input
              type="color"
              id={`prop-${key}-picker`}
              value={currentValue || '#ef4444'}
              onChange={(e) => handleChange(e.target.value)}
              className="w-7 h-7 bg-[#0f1319] border border-[#1e293b] rounded cursor-pointer p-0"
            />
            <input
              type="text"
              id={`prop-${key}`}
              value={currentValue || ''}
              onChange={(e) => handleChange(e.target.value)}
              className="flex-1 bg-[#0f1319] text-slate-200 border border-[#1e293b] rounded px-2.5 py-1 text-xs outline-none focus:border-cyan-500/50 font-mono"
            />
          </div>
        );
      }

      if (type === 'number' && minimum !== undefined && maximum !== undefined) {
        return (
          <div className="flex items-center gap-2.5 flex-1">
            <input
              type="range"
              id={`prop-${key}`}
              min={minimum}
              max={maximum}
              step="any"
              value={currentValue !== undefined ? currentValue : minimum}
              onChange={(e) => handleChange(Number(e.target.value))}
              className="flex-1 h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
            />
            <span className="text-[11px] font-mono tabular-nums text-slate-300 min-w-[38px] text-right">
              {currentValue}
              {unit || ''}
            </span>
          </div>
        );
      }

      let seriesOptions: { label: string; value: any }[] | null = null;
      if (['resistance', 'capacitance', 'voltage', 'current', 'frequency'].includes(type)) {
        let sourceName: string | null = null;
        if (key === 'resistance') {
          sourceName = 'E12';
        } else if (key === 'capacitance') {
          sourceName = activeComp.definitionId === 'polarized-capacitor' ? 'electrolytic' : 'ceramic';
        } else if (key === 'inductance') {
          sourceName = 'standardInductors';
        } else if (key === 'frequency') {
          sourceName = 'crystalFrequencies';
        } else if (key === 'voltage' && activeComp.definitionId === 'battery') {
          sourceName = 'batteryVoltages';
        }

        if (sourceName) {
          const standards = StandardsManager.getInstance();
          const series = standards.getSeries(sourceName);
          if (series) {
            seriesOptions = standards.getExpandedDecadicValues(series.id);
          }
        }
      }

      if (seriesOptions) {
        const normalizedCurr = String(currentValue ?? '').trim().replace(/\s*[vVΩ]$/, '');
        const currentOhms =
          key === 'resistance' && currentValue !== undefined && currentValue !== ''
            ? parseResistanceOhms(currentValue)
            : NaN;
        const matchedOpt = seriesOptions.find(
          (opt) =>
            String(opt.value) === String(currentValue) ||
            String(opt.value) === normalizedCurr ||
            (key === 'resistance' &&
              Number.isFinite(currentOhms) &&
              Math.abs(parseResistanceOhms(opt.value) - currentOhms) < Math.max(1e-9, currentOhms * 1e-9))
        );
        const selectValue = matchedOpt ? String(matchedOpt.value) : String(currentValue ?? '');
        const hasMatch = Boolean(matchedOpt);
        return (
          <div className="relative flex-1 flex items-center">
            <select
              id={`prop-${key}`}
              value={selectValue}
              onChange={(e) => handleChange(e.target.value)}
              className="w-full bg-[#0f1319] text-slate-200 border border-[#1e293b] rounded pl-2.5 pr-7 py-1.5 text-xs outline-none focus:border-cyan-500/50 font-mono tabular-nums cursor-pointer appearance-none"
            >
              {!hasMatch && currentValue !== undefined && currentValue !== '' && (
                <option value={String(currentValue)} className="bg-[#0f1319]">
                  {String(currentValue)}
                </option>
              )}
              {seriesOptions.map((opt) => (
                <option key={opt.value} value={opt.value} className="bg-[#0f1319]">
                  {key === 'resistance'
                    ? formatResistance(parseResistanceOhms(opt.value))
                    : opt.label}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3 h-3 text-slate-500 absolute right-2 pointer-events-none" />
          </div>
        );
      }

      const displayUnit = unit || getUnitForKey(key);
      const effectiveValue =
        key === 'icPartNumber' && (!currentValue || String(currentValue).trim() === '')
          ? (resolveIcPartSpec(activeComp.definitionId, properties)?.partNumber ?? '')
          : currentValue;
      return (
        <div className="relative flex-1 flex items-center">
          <input
            type={type === 'number' ? 'number' : 'text'}
            id={`prop-${key}`}
            value={effectiveValue !== undefined ? effectiveValue : ''}
            onChange={(e) => handleChange(type === 'number' ? Number(e.target.value) : e.target.value)}
            className={`w-full bg-[#0f1319] text-slate-200 border border-[#1e293b] rounded pl-2.5 ${
              displayUnit ? 'pr-7' : 'pr-2.5'
            } py-1.5 text-xs outline-none focus:border-cyan-500/50 font-mono tabular-nums`}
          />
          {displayUnit && (
            <span className="absolute right-2 text-[10px] font-mono text-slate-500 pointer-events-none font-bold">
              {displayUnit}
            </span>
          )}
        </div>
      );
    };

    const handleAddParam = () => {
      const k = newParamKey.trim();
      if (!k) return;
      const prevProperties = JSON.parse(JSON.stringify(activeComp.properties || {}));
      const newProperties = { ...prevProperties, [k]: newParamVal };
      setNewParamKey('');
      setNewParamVal('');
      setShowAddParam(false);
      workspace.commandManager.execute(
        new UpdateComponentPropertiesCommand(
          workspace,
          [{ componentId: activeComp.id, previousProperties: prevProperties, newProperties }],
          onUpdate
        )
      );
    };

    const handleDeleteParam = (key: string, isMeta: boolean) => {
      if (isMeta) {
        const prevMetadata = JSON.parse(JSON.stringify(activeComp.metadata || {}));
        const newMetadata = { ...prevMetadata };
        delete newMetadata[key];
        workspace.commandManager.execute(
          new UpdateComponentPropertiesCommand(
            workspace,
            [{ componentId: activeComp.id, previousMetadata: prevMetadata, newMetadata }],
            onUpdate
          )
        );
      } else {
        const prevProperties = JSON.parse(JSON.stringify(activeComp.properties || {}));
        const newProperties = { ...prevProperties };
        delete newProperties[key];
        workspace.commandManager.execute(
          new UpdateComponentPropertiesCommand(
            workspace,
            [{ componentId: activeComp.id, previousProperties: prevProperties, newProperties }],
            onUpdate
          )
        );
      }
    };

    const isStandardKey = (k: string) =>
      [
        'id',
        'name',
        'x',
        'y',
        'rotation',
        'scale',
        'width',
        'height',
        'schematicWireframe',
        'electrical',
        'physical',
        'label',
        'reference',
        'designator',
        // Internal/runtime simulation flags — never show as raw editable params
        '_sim',
        'on',
        'brightness',
        'broken',
        'blown',
        'overheated',
        'shortCircuit',
        'spark',
        'faultCode',
        'faultMessage',
        'closed',
        'opacity',
        'color',
        'cathodeHighlight',
        'orientation',
        'voltage_value',
        'v_forward',
        'power_rating',
        'max_current',
        'current_rating',
        'internal_resistance',
        'voltage_rating',
        'wiper_position',
        'total_resistance',
        'forward_voltage',
        'reverse_voltage',
        'vr_max',
        'v_zener',
        'power_dissipation',
        'rds_on',
        'hfe',
        'vth',
        '_gpioMode',
        'coreType',
        'turns',
        'coilLengthMm',
        'coilRadiusMm',
        'capType',
        'maxVoltage',
        'ledColor',
        'icPartNumber',
        'icGateUnit',
        'catalogIc',
        'icId',
        'icVersion',
        'dbId',
        'inspectable',
        'verified',
        'visibility',
        'displayName',
        'renderType',
        'ports',
        'defaultParams',
        'paramSchema',
        'schematic',
        'limits',
        'catalogSource',
        'catalogCategory',
        'sortOrder',
        'partNumber',
        'isCustomIc',
        'isOfficial',
        'customIcId',
        'customIcVersion',
        'customIcAuthor',
        'customIcAuthorId',
        'customIcVisibility',
        'customIcVerified',
        'customIcStarsCount',
        'customIcIsStarred',
        'customIcRef',
        'customIcSnapshot',
      ].includes(k);

    const fallbackKeys = Array.from(new Set([...Object.keys(properties), ...Object.keys(metadata)])).filter((k) => {
      if (
        k.startsWith('_') ||
        schemaKeys.has(k) ||
        isStandardKey(k) ||
        isHiddenInspectorParamKey(k, workspace.viewMode)
      ) {
        return false;
      }
      const v = properties[k] !== undefined ? properties[k] : metadata[k];
      if (v && typeof v === 'object' && !('value' in v)) return false;
      return true;
    });

    const showProgrammablePinOptions =
      activeComp.definition.categoryId === 'mcu' ||
      activeComp.definition.categoryId === 'fpga' ||
      activeComp.pins.some((p) => p.electricalType === 'fpgaBank' || p.electricalType === 'bidirectional');

    const icPartSpec = resolveIcPartSpec(activeComp.definitionId, properties);

    const defMeta = (activeComp.definition as any)?.metadata || {};
    const isCustomIc = isCustomIcComponent(activeComp);
    const customIcMeta = isCustomIc
      ? {
          visibility: normalizeCustomIcVisibility(
            metadata.customIcRef?.visibility ??
              metadata.customIcSnapshot?.visibility ??
              metadata.customIcVisibility ??
              'private'
          ),
          author:
            metadata.customIcRef?.author ??
            metadata.customIcSnapshot?.author ??
            metadata.customIcAuthor ??
            '',
          authorId:
            metadata.customIcRef?.authorId ??
            metadata.customIcSnapshot?.authorId ??
            metadata.customIcAuthorId,
        }
      : null;
    const catalogVisibility = normalizeCustomIcVisibility(
      metadata.customIcVisibility ?? metadata.visibility ?? defMeta.customIcVisibility ?? defMeta.visibility ?? 'public_open'
    );
    const catalogInspectable = metadata.inspectable ?? defMeta.inspectable;
    const isLockedCatalogIc =
      Boolean(metadata.catalogIc || defMeta.catalogIc) &&
      (catalogInspectable === false || catalogVisibility === 'public_locked');
    const isLockedBlackBox =
      isLockedCatalogIc ||
      (isCustomIc &&
        !canPeekCustomIc(customIcMeta, getCurrentAuthorId(), getCurrentAuthorName()));

    return (
      <div
        className={
          readOnlySim
            ? 'bg-[#0f172a] flex flex-col max-h-full min-h-0 select-none text-xs text-slate-300 overflow-hidden font-sans'
            : 'bg-[#0f172a] border-l border-[#1e293b] flex flex-col h-full select-none text-xs text-slate-300 overflow-hidden font-sans'
        }
        style={{ width }}
      >
        {/* Clean Single Header */}
        <div className="px-3.5 py-2.5 border-b border-[#1e293b] flex items-center justify-between shrink-0 bg-[#0b0f19]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono font-bold text-cyan-300 text-xs shrink-0">{reference}</span>
            {icPartSpec && (
              <span className="font-mono font-semibold text-[10px] px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/35 text-sky-300 shrink-0">
                {icPartSpec.partNumber}
              </span>
            )}
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="font-semibold text-slate-200 truncate text-xs">
              {activeComp.definition.displayName}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {readOnlySim && (
              <button
                type="button"
                disabled={isLockedBlackBox}
                onClick={() => workspace.emit('openInternalStructure' as any, { componentId: activeComp.id, dock: 'right' })}
                className="p-1.5 rounded hover:bg-sky-950/60 disabled:opacity-40 disabled:cursor-not-allowed text-slate-300 hover:text-sky-300 transition-colors cursor-pointer bg-transparent border-none shrink-0"
                title={isLockedBlackBox ? 'Protected Black-Box IC' : 'Inspect internal structure'}
                aria-label={isLockedBlackBox ? 'Protected Black-Box IC' : 'Inspect internal structure'}
              >
                <Layers className="w-3.5 h-3.5" />
              </button>
            )}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer bg-transparent border-none shrink-0"
                title="Close Inspector (Esc)"
                aria-label="Close Inspector"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {isLockedBlackBox && (
          <div className="px-3.5 py-1.5 bg-amber-500/10 border-b border-amber-500/30 text-amber-200 text-[10.5px] font-medium flex items-center gap-1.5 shrink-0">
            <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>Protected Black-Box IC</span>
          </div>
        )}

        {/* Canonical Component Quick Actions (hidden in read-only Simulation mode) */}
        {!readOnlySim && (
          <div className={`px-3 py-2 border-b border-[#1e293b]/70 bg-[#0b1220] grid ${hideDelete ? 'grid-cols-3' : 'grid-cols-4'} gap-1.5 shrink-0`}>
            <button
              type="button"
              disabled={isLockedBlackBox}
              onClick={() => workspace.emit('openInternalStructure' as any, { componentId: activeComp.id, dock: 'right' })}
              className="h-9 rounded-lg bg-[#111b2f] hover:bg-sky-950/60 disabled:opacity-40 disabled:cursor-not-allowed border border-[#1e293b] hover:border-sky-400/45 text-slate-200 hover:text-sky-300 flex items-center justify-center transition-colors cursor-pointer"
              title={isLockedBlackBox ? 'Protected Black-Box IC' : 'Inspect internal structure'}
              aria-label={isLockedBlackBox ? 'Protected Black-Box IC' : 'Inspect internal structure'}
            >
              <Layers className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleRotationChange(((activeComp.transform.rotation || 0) + 90) % 360)}
              className="h-9 rounded-lg bg-[#111b2f] hover:bg-cyan-950/60 border border-[#1e293b] hover:border-cyan-500/40 text-slate-200 hover:text-cyan-300 flex items-center justify-center transition-colors cursor-pointer"
              title="Rotate 90° (R)"
              aria-label="Rotate"
            >
              <RotateCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                const dupId = `${activeComp.definitionId}_${Date.now()}`;
                const dupPos = workspace.grid.snapPosition(
                  activeComp.transform.position.x + 60,
                  activeComp.transform.position.y + 40
                );
                const cmd = new PlaceComponentCommand(
                  workspace,
                  dupId,
                  activeComp.definitionId,
                  {
                    position: dupPos,
                    rotation: activeComp.transform.rotation || 0,
                    scale: { ...(activeComp.transform.scale || { x: 1, y: 1 }) },
                  },
                  { ...activeComp.properties },
                  { ...activeComp.metadata },
                  () => {},
                  onUpdate
                );
                void workspace.commandManager.execute(cmd);
              }}
              className="h-9 rounded-lg bg-[#111b2f] hover:bg-indigo-950/60 border border-[#1e293b] hover:border-indigo-400/40 text-slate-200 hover:text-indigo-200 flex items-center justify-center transition-colors cursor-pointer"
              title="Copy"
              aria-label="Copy"
            >
              <Copy className="w-4 h-4" />
            </button>
            {!hideDelete && (
              <button
                type="button"
                onClick={() => onDeleteComponent(activeComp.id)}
                className="h-9 rounded-lg bg-[#1a1017] hover:bg-rose-950/70 border border-rose-500/25 hover:border-rose-400/50 text-rose-300 hover:text-rose-200 flex items-center justify-center transition-colors cursor-pointer"
                title="Delete (Del)"
                aria-label="Delete"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {/* Focused Scrollable Body (Direct parameters — no multi-accordion clutter) */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-4 scrollbar-thin scrollbar-thumb-slate-800">
          {/* Live Telemetry & Fault Repair Banner */}
          {(() => {
            const simulationSummary = (workspace as any).simulationSummary;
            const sim = activeComp.properties?._sim || simulationSummary?.componentMetrics?.[activeComp.id];
            const actualValues =
              simulationSummary?.actualValues?.[activeComp.id] ||
              simulationSummary?.actualValues?.[activeComp.name];
            const thermalTempC =
              simulationSummary?.noiseMetrics?.thermalTempC?.[activeComp.id] ??
              simulationSummary?.noiseMetrics?.thermalTempC?.[activeComp.name];
            const hasRealWorldTelemetry =
              realWorldSettings.includeRealWorld &&
              (actualValues || Number.isFinite(Number(thermalTempC)));
            const isBroken = !!activeComp.properties?.broken || !!activeComp.properties?.blown;
            const faultCode = activeComp.properties?.faultCode || sim?.faultCode;
            const faultMsg = activeComp.properties?.faultMessage || sim?.faultMessage;
            if (!sim && !isBroken && !faultCode && !hasRealWorldTelemetry) return null;
            return (
              <div
                className={`rounded-lg border p-2.5 space-y-1.5 ${
                  isBroken || faultCode === 'SHORT' || faultCode === 'OV' || faultCode === 'OC' || faultCode === 'OP' || faultCode === 'REV' || faultCode === 'BLOWN'
                    ? 'bg-red-950/30 border-red-500/40 text-red-200'
                    : faultCode === 'HEAT' || faultCode === 'UV'
                      ? 'bg-amber-950/25 border-amber-500/40 text-amber-200'
                      : 'bg-emerald-950/20 border-emerald-500/30 text-emerald-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                    {isBroken || faultCode ? <AlertTriangle className="w-3.5 h-3.5" /> : <Zap className="w-3.5 h-3.5" />}
                    {faultCode || (sim?.conducting ? 'CONDUCTING' : 'OPEN')}
                  </span>
                  {isBroken && (
                    <button
                      type="button"
                      onClick={() => {
                        clearComponentSimulationState(activeComp);
                        workspace.emit('stateRestore', { reason: 'simulation' });
                        onUpdate();
                      }}
                      className="px-2 py-0.5 rounded bg-emerald-600/30 hover:bg-emerald-500/40 border border-emerald-400/50 text-emerald-100 text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Wrench className="w-3 h-3" /> Repair
                    </button>
                  )}
                </div>
                {sim && (
                  <div className="grid grid-cols-3 gap-1 text-[10px] font-mono tabular-nums">
                    <span className="text-slate-400">V: <span className="text-slate-100">{sim.voltageAcrossV.toFixed(2)}</span></span>
                    <span className="text-slate-400">I: <span className="text-slate-100">{formatCurrent(sim.currentMa / 1000)}</span></span>
                    <span className="text-slate-400">P: <span className="text-slate-100">{sim.powerMw.toFixed(0)}mW</span></span>
                  </div>
                )}
                {hasRealWorldTelemetry && (
                  <div className="space-y-1 border-t border-white/10 pt-1.5 text-[9px] font-mono">
                    {Number.isFinite(Number(thermalTempC)) && (
                      <div className="text-amber-200">
                        Temp: {Number(thermalTempC).toFixed(1)} °C
                      </div>
                    )}
                    {actualValues && Object.entries(actualValues).map(([key, value]) => {
                      if (
                        key === 'tolerance' ||
                        key === 'thermalDrift' ||
                        (key === 'actual' && typeof actualValues.nominal === 'number') ||
                        (key === 'nominal' && typeof actualValues.actual === 'number')
                      ) return null;
                      if (typeof value !== 'number' || !Number.isFinite(value)) return null;
                      const nominal = activeComp.properties?.[key];
                      return (
                        <div key={key} className="text-slate-300">
                          {key}: {value.toPrecision(5)}
                          {typeof nominal === 'number' ? ` (nominal ${nominal.toPrecision(5)})` : ''}
                        </div>
                      );
                    })}
                    {typeof actualValues?.actual === 'number' &&
                      typeof actualValues?.nominal === 'number' && (
                        <div className="text-slate-300">
                          Value: {actualValues.actual.toPrecision(5)} (nominal {actualValues.nominal.toPrecision(5)})
                        </div>
                      )}
                  </div>
                )}
                {faultMsg && <div className="text-[10px] leading-snug font-sans opacity-90">{faultMsg}</div>}
              </div>
            );
          })()}

          {/* Benchtop Function Generator Control Card */}
          {activeComp.definitionId.toLowerCase() === 'function_generator' && (
            <FunctionGeneratorCard
              properties={properties}
              onChangeProp={(key, value) => {
                const prevProperties = JSON.parse(JSON.stringify(activeComp.properties || {}));
                const nextProperties = { ...prevProperties, [key]: value };
                workspace.commandManager.execute(
                  new UpdateComponentPropertiesCommand(
                    workspace,
                    [{ componentId: activeComp.id, previousProperties: prevProperties, newProperties: nextProperties }],
                    () => {
                      workspace.emit('stateRestore', { reason: 'simulation' });
                      refreshLabSimulationLocal(workspace);
                      onUpdate();
                    }
                  )
                );
              }}
            />
          )}

          {/* Interactive Logic Toggle (0/1) Quick Control */}
          {activeComp.definitionId.toLowerCase() === 'logic_toggle' && (
            <div className="rounded-lg border border-[#22304a] bg-[#0B1120] p-2.5 flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-300">
                Logic Output
              </span>
              <button
                type="button"
                onClick={() => {
                  const next = Number(properties.logicState ?? 0) === 1 ? 0 : 1;
                  const prevProperties = JSON.parse(JSON.stringify(activeComp.properties || {}));
                  const nextProperties = { ...prevProperties, logicState: next };
                  workspace.commandManager.execute(
                    new UpdateComponentPropertiesCommand(
                      workspace,
                      [{ componentId: activeComp.id, previousProperties: prevProperties, newProperties: nextProperties }],
                      () => {
                        workspace.emit('stateRestore', { reason: 'simulation' });
                        refreshLabSimulationLocal(workspace);
                        onUpdate();
                      }
                    )
                  );
                }}
                className={`h-7 px-3 rounded border font-mono text-[11px] font-bold cursor-pointer transition-colors ${
                  Number(properties.logicState ?? 0) === 1
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                    : 'bg-[#060a13] border-[#334155] text-slate-300 hover:border-[#38BDF8]'
                }`}
              >
                {Number(properties.logicState ?? 0) === 1 ? '1 · HIGH' : '0 · LOW'}
              </button>
            </div>
          )}

          {/* Interactive SPDT Throw Quick Control */}
          {activeComp.definitionId.toLowerCase() === 'spdt_switch' && (
            <div className="rounded-lg border border-[#22304a] bg-[#0B1120] p-2.5 flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-300">
                Switch Throw
              </span>
              <div className="grid grid-cols-2 gap-1">
                {(['A', 'B'] as const).map((thr) => {
                  const active = String(properties.activeThrow || 'A').toUpperCase() === thr;
                  return (
                    <button
                      key={thr}
                      type="button"
                      onClick={() => {
                        const prevProperties = JSON.parse(JSON.stringify(activeComp.properties || {}));
                        const nextProperties = { ...prevProperties, activeThrow: thr };
                        workspace.commandManager.execute(
                          new UpdateComponentPropertiesCommand(
                            workspace,
                            [{ componentId: activeComp.id, previousProperties: prevProperties, newProperties: nextProperties }],
                            () => {
                              workspace.emit('stateRestore', { reason: 'simulation' });
                              refreshLabSimulationLocal(workspace);
                              onUpdate();
                            }
                          )
                        );
                      }}
                      className={`h-7 px-2.5 rounded border font-mono text-[10.5px] font-bold cursor-pointer ${
                        active
                          ? 'bg-[#162640] border-[#38BDF8] text-[#38BDF8]'
                          : 'bg-[#060a13] border-[#1d2840] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {thr}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Live Potentiometer Wiper Slider */}
          {activeComp.definitionId.toLowerCase().includes('potentiometer') && (() => {
            const wiper = Math.min(1, Math.max(0, Number(properties.wiperPosition ?? 0.5)));
            const pct = Math.round(wiper * 100);
            return (
              <div className="rounded-lg border border-[#22304a] bg-[#0B1120] p-2.5 flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-bold uppercase tracking-[0.08em] text-amber-300">
                    Potentiometer Wiper
                  </span>
                  <span className="font-mono text-slate-200 tabular-nums">{pct}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={wiper}
                  onChange={(e) => {
                    const next = parseFloat(e.target.value);
                    const prevProperties = JSON.parse(JSON.stringify(activeComp.properties || {}));
                    const nextProperties = { ...prevProperties, wiperPosition: next };
                    workspace.commandManager.execute(
                      new UpdateComponentPropertiesCommand(
                        workspace,
                        [{ componentId: activeComp.id, previousProperties: prevProperties, newProperties: nextProperties }],
                        () => {
                          workspace.emit('stateRestore', { reason: 'simulation' });
                          refreshLabSimulationLocal(workspace);
                          onUpdate();
                        }
                      )
                    );
                  }}
                  className="w-full h-1.5 bg-[#1a243b] rounded appearance-none cursor-pointer accent-[#FBBF24]"
                />
              </div>
            );
          })()}

          {/* Physical Twin Preview Card (strictly in Physical View Mode) */}
          {workspace.viewMode === 'physical' && (
            <PhysicalTwinCard
              workspace={workspace}
              component={activeComp}
              onUpdate={onUpdate}
            />
          )}

          {/* Specs & Live Limit Diagnostics Card (data-driven from catalog limits) */}
          {(() => {
            const limits =
              getComponentCatalogMeta(activeComp).limits ??
              getCatalogIcExtras(activeComp.definitionId)?.limits;
            const simMetrics =
              properties._sim ||
              (workspace as any).simulationSummary?.componentMetrics?.[activeComp.id];
            const diag = evaluateCatalogLimitsDiagnostic(limits, simMetrics, activeComp);
            if (!diag) return null;
            const badgeStyle =
              diag.status === 'fault'
                ? 'bg-rose-500/15 border-rose-500/45 text-rose-300'
                : diag.status === 'warn'
                  ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                  : diag.status === 'ok'
                    ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300'
                    : 'bg-slate-800/70 border-slate-600/40 text-slate-300';
            return (
              <div
                className="rounded-xl border border-slate-700/60 bg-[#090e1a] p-3 space-y-2"
                data-testid="inspector-specs-card"
              >
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-semibold uppercase tracking-wider text-slate-300">Specs</span>
                  <span
                    className={`px-1.5 py-0.5 rounded border font-mono text-[9.5px] font-bold tracking-wide ${badgeStyle}`}
                    data-testid="inspector-limits-badge"
                  >
                    {diag.badgeLabel}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  {diag.vccRangeText && (
                    <div className="rounded-lg bg-[#050811] border border-[#1e293b]/80 px-2 py-1.5">
                      <div className="text-[9.5px] text-slate-500 uppercase tracking-wide">VCC Range</div>
                      <div className="font-mono font-semibold text-slate-200 tabular-nums mt-0.5">
                        {diag.vccRangeText}
                      </div>
                    </div>
                  )}
                  {diag.maxPinCurrentText && (
                    <div className="rounded-lg bg-[#050811] border border-[#1e293b]/80 px-2 py-1.5">
                      <div className="text-[9.5px] text-slate-500 uppercase tracking-wide">Max Pin I</div>
                      <div className="font-mono font-semibold text-slate-200 tabular-nums mt-0.5">
                        {diag.maxPinCurrentText}
                      </div>
                    </div>
                  )}
                  {diag.maxPowerText && (
                    <div className="rounded-lg bg-[#050811] border border-[#1e293b]/80 px-2 py-1.5">
                      <div className="text-[9.5px] text-slate-500 uppercase tracking-wide">Max Power</div>
                      <div className="font-mono font-semibold text-slate-200 tabular-nums mt-0.5">
                        {diag.maxPowerText}
                      </div>
                    </div>
                  )}
                </div>
                <div
                  className={`text-[10px] font-mono ${
                    diag.status === 'fault'
                      ? 'text-rose-300'
                      : diag.status === 'warn'
                        ? 'text-amber-300'
                        : diag.status === 'ok'
                          ? 'text-emerald-300/90'
                          : 'text-slate-400'
                  }`}
                >
                  {diag.detail}
                </div>
              </div>
            );
          })()}

          {!readOnlySim && (
            <>
              {/* Display Label & Orientation */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="comp-display-label" className="text-[11px] text-slate-400 w-20 shrink-0">
                    Label
                  </label>
                  <input
                    id="comp-display-label"
                    type="text"
                    value={activeComp.name}
                    onChange={(e) => handleNameChange(e.target.value)}
                    className="flex-1 min-w-0 bg-[#0f1319] text-slate-100 border border-[#1e293b] rounded px-2.5 py-1.5 text-xs outline-none focus:border-cyan-500/50"
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400 w-20 shrink-0">Angle</span>
                  <div className="flex-1 grid grid-cols-4 gap-1">
                    {[0, 90, 180, 270].map((deg) => (
                      <button
                        key={deg}
                        type="button"
                        onClick={() => handleRotationChange(deg)}
                        className={`h-7 rounded text-[11px] font-mono border transition-colors cursor-pointer tabular-nums ${
                          activeComp.transform.rotation === deg
                            ? 'bg-cyan-500/15 border-cyan-500/45 text-cyan-300 font-semibold'
                            : 'bg-[#0b0f19] border-[#1e293b] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {deg}°
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="h-px bg-[#1e293b]/70" />

              {/* Electrical & Device Values */}
              <div className="space-y-2.5">
                <div className="text-[11px] font-semibold text-slate-300">Params</div>

                {parameterSchemas.map((schema) => (
                  <div key={schema.key} className="grid grid-cols-3 gap-2 items-center">
                    <span className="text-[11px] text-slate-400 col-span-1 truncate" title={schema.description}>
                      {schema.displayName}
                    </span>
                    <div className="col-span-2 flex items-center">{renderSchemaPropertyField(schema)}</div>
                  </div>
                ))}

                {fallbackKeys.map((key) => {
                  const val = properties[key] !== undefined ? properties[key] : metadata[key];
                  const adhocSchema: ComponentPropertySchema = {
                    key,
                    displayName: key,
                    type: typeof val === 'number' ? 'number' : typeof val === 'boolean' ? 'boolean' : 'text',
                    defaultValue: val,
                    category: 'Electrical',
                    editable: true,
                    target: properties[key] !== undefined ? 'PROPERTY' : 'METADATA',
                  };
                  return (
                    <div key={key} className="grid grid-cols-3 gap-2 items-center">
                      <span className="text-[11px] text-slate-400 col-span-1 truncate" title={key}>
                        {key}
                      </span>
                      <div className="col-span-2 flex items-center gap-1">
                        {renderSchemaPropertyField(adhocSchema)}
                        <button
                          type="button"
                          onClick={() => handleDeleteParam(key, metadata[key] !== undefined)}
                          className="text-rose-400 hover:text-rose-300 px-1 text-xs font-bold cursor-pointer bg-transparent border-none"
                          title="Delete Parameter"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  );
                })}

                {showAddParam ? (
                  <div className="p-2 border border-[#1e293b] rounded-lg space-y-2 bg-[#0b0f19]/60">
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        placeholder="Name"
                        value={newParamKey}
                        onChange={(e) => setNewParamKey(e.target.value)}
                        className="w-full bg-[#0f1319] text-slate-200 border border-[#1e293b] rounded px-2 py-1 text-[11px] outline-none font-mono"
                      />
                      <input
                        type="text"
                        placeholder="Value"
                        value={newParamVal}
                        onChange={(e) => setNewParamVal(e.target.value)}
                        className="w-full bg-[#0f1319] text-slate-200 border border-[#1e293b] rounded px-2 py-1 text-[11px] outline-none font-mono"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowAddParam(false)}
                        className="text-[11px] px-2 py-1 text-slate-400 hover:text-slate-200 bg-transparent border-none cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleAddParam}
                        className="text-[11px] px-2.5 py-1 bg-cyan-600 hover:bg-cyan-500 text-white rounded border-none cursor-pointer font-semibold"
                      >
                        Add
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowAddParam(true)}
                    title="Add Param"
                    aria-label="Add Param"
                    className="w-full h-8 border border-dashed border-[#1e293b] hover:border-cyan-500/40 rounded text-slate-400 hover:text-cyan-300 flex items-center justify-center transition-colors bg-transparent cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="h-px bg-[#1e293b]/70" />
            </>
          )}

          {/* Clean Pins Status */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-300">Pins</span>
              <span className="font-mono tabular-nums text-slate-500">{activeComp.pins.length}</span>
            </div>

            <div className="space-y-1.5">
              {activeComp.pins.map((pin) => (
                <div
                  key={pin.id}
                  className="px-2.5 py-2 bg-[#0b0f19]/70 border border-[#1e293b]/70 rounded-lg space-y-1.5"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-mono font-semibold text-slate-200">{pin.name}</span>
                    <span
                      className={`font-mono text-[10px] ${
                        pin.isConnected ? 'text-emerald-400' : 'text-slate-500'
                      }`}
                    >
                      {pin.isConnected ? 'Connected' : 'Floating'}
                    </span>
                  </div>

                  {!readOnlySim && showProgrammablePinOptions && (
                    <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#1e293b]/50 text-[10px]">
                      <div className="relative flex items-center">
                        <input
                          type="number"
                          step="0.1"
                          value={pin.currentVoltage}
                          onChange={(e) => {
                            pin.setVoltage(Number(e.target.value));
                            onUpdate();
                          }}
                          className="w-full bg-[#0f1319] text-slate-200 border border-[#1e293b] rounded pl-1.5 pr-4 py-0.5 text-[10px] font-mono outline-none"
                        />
                        <span className="absolute right-1 text-[9px] font-mono text-slate-500 pointer-events-none">
                          V
                        </span>
                      </div>
                      <select
                        value={(pin as any)._gpioMode || 'digital'}
                        onChange={(e) => {
                          (pin as any)._gpioMode = e.target.value;
                          onUpdate();
                        }}
                        className="w-full bg-[#0f1319] text-slate-200 border border-[#1e293b] rounded px-1.5 py-0.5 text-[10px] font-mono outline-none cursor-pointer"
                      >
                        <option value="digital">Digital IO</option>
                        <option value="analog">Analog IN</option>
                        <option value="pwm">PWM Out</option>
                        <option value="i2c">I2C</option>
                        <option value="spi">SPI</option>
                      </select>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Multi Component Selection
  const typeCounts = selectedComponents.reduce((acc, comp) => {
    const name = comp.definition.displayName;
    acc[name] = (acc[name] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  return (
    <div
      className="bg-[#0f172a] border-l border-[#1e293b] flex flex-col h-full select-none text-xs text-slate-300 overflow-hidden font-sans"
      style={{ width }}
    >
      <div className="px-3.5 py-2.5 border-b border-[#1e293b] flex items-center justify-between shrink-0 bg-[#0b0f19]">
        <span className="font-bold text-slate-200 font-mono text-xs tabular-nums">
          {selectedComponents.length} Selected
        </span>
        <div className="flex items-center gap-1">
          {!readOnlySim && !hideDelete && (
            <button
              type="button"
              onClick={() => onDeleteComponent(selectedComponents[0].id)}
              className="p-1.5 rounded hover:bg-rose-950/60 text-rose-400 transition-colors cursor-pointer bg-transparent border-none"
              title="Delete Selected Components"
              aria-label="Delete Selected Components"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer bg-transparent border-none"
              title="Close Inspector"
              aria-label="Close Inspector"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {!readOnlySim && (
          <>
            <div className="space-y-2">
              <span className="text-[11px] font-semibold text-slate-300 block">Align</span>
              <div className="grid grid-cols-6 gap-1">
                <button
                  type="button"
                  onClick={() => workspace.selection.alignSelected('left')}
                  className="flex items-center justify-center p-1.5 bg-[#0b0f19] hover:bg-slate-800 border border-[#1e293b] rounded text-slate-300 cursor-pointer"
                  title="Align Left"
                >
                  <AlignLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => workspace.selection.alignSelected('center-h')}
                  className="flex items-center justify-center p-1.5 bg-[#0b0f19] hover:bg-slate-800 border border-[#1e293b] rounded text-slate-300 cursor-pointer"
                  title="Align Center Horizontally"
                >
                  <AlignCenter className="w-3.5 h-3.5 rotate-90" />
                </button>
                <button
                  type="button"
                  onClick={() => workspace.selection.alignSelected('right')}
                  className="flex items-center justify-center p-1.5 bg-[#0b0f19] hover:bg-slate-800 border border-[#1e293b] rounded text-slate-300 cursor-pointer"
                  title="Align Right"
                >
                  <AlignRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => workspace.selection.alignSelected('top')}
                  className="flex items-center justify-center p-1.5 bg-[#0b0f19] hover:bg-slate-800 border border-[#1e293b] rounded text-slate-300 cursor-pointer"
                  title="Align Top"
                >
                  <AlignLeft className="w-3.5 h-3.5 rotate-90" />
                </button>
                <button
                  type="button"
                  onClick={() => workspace.selection.alignSelected('center-v')}
                  className="flex items-center justify-center p-1.5 bg-[#0b0f19] hover:bg-slate-800 border border-[#1e293b] rounded text-slate-300 cursor-pointer"
                  title="Align Center Vertically"
                >
                  <AlignCenter className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => workspace.selection.alignSelected('bottom')}
                  className="flex items-center justify-center p-1.5 bg-[#0b0f19] hover:bg-slate-800 border border-[#1e293b] rounded text-slate-300 cursor-pointer"
                  title="Align Bottom"
                >
                  <AlignRight className="w-3.5 h-3.5 rotate-90" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => workspace.selection.distributeSelected('horizontal')}
                  title="Distribute H"
                  aria-label="Distribute H"
                  className="h-8 flex items-center justify-center bg-[#0b0f19] hover:bg-slate-800 border border-[#1e293b] text-slate-300 rounded cursor-pointer"
                >
                  <AlignHorizontalSpaceAround className="w-3.5 h-3.5 text-cyan-400" />
                </button>
                <button
                  type="button"
                  onClick={() => workspace.selection.distributeSelected('vertical')}
                  title="Distribute V"
                  aria-label="Distribute V"
                  className="h-8 flex items-center justify-center bg-[#0b0f19] hover:bg-slate-800 border border-[#1e293b] text-slate-300 rounded cursor-pointer"
                >
                  <AlignVerticalSpaceAround className="w-3.5 h-3.5 text-cyan-400" />
                </button>
                <button
                  type="button"
                  onClick={() => workspace.selection.groupSelected()}
                  title="Group"
                  aria-label="Group"
                  className="h-8 flex items-center justify-center bg-[#0b0f19] hover:bg-slate-800 border border-[#1e293b] text-slate-300 rounded cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5 text-amber-400" />
                </button>
              </div>
            </div>

            <div className="h-px bg-[#1e293b]/70" />
          </>
        )}

        <div className="space-y-1.5">
          <span className="text-[11px] font-semibold text-slate-300 block">Parts</span>
          {Object.entries(typeCounts).map(([name, count]) => (
            <div
              key={name}
              className="flex items-center justify-between px-2.5 py-1.5 bg-[#0b0f19]/60 border border-[#1e293b]/70 rounded text-[11px]"
            >
              <span className="text-slate-300">{name}</span>
              <span className="font-mono tabular-nums text-cyan-300 font-semibold">{count}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
