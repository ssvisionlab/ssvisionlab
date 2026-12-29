import React, { useEffect, useState } from 'react';
import { X, ToggleLeft, ToggleRight, Wrench, Zap, Activity, Flame } from 'lucide-react';
import { Workspace } from './Workspace';
import { Component } from '../../electronics/component/Component';
import { RightSidebar } from '../../ui/panels/RightSidebar';
import {
  clearComponentSimulationState,
  clearWireSimulationState,
  formatCurrent,
  isSwitchClosed,
  isSwitchDefinitionId,
  toggleSwitchComponent,
} from '../../electronics/electrical/realWorldSpecs';

export interface QuickSpecModalProps {
  readonly workspace: Workspace;
  readonly targetType: 'component' | 'wire';
  readonly targetId: string;
  readonly isSimulationWorkspace: boolean;
  readonly onClose: () => void;
  readonly onUpdate: () => void;
  readonly onDeleteComponent: (id: string) => void;
}

/**
 * Responsive quick-edit specs & live voltage/telemetry modal triggered by double-tap / double-click
 * or long-press on any wire or component. Includes a click-through guard so fast double-taps
 * never accidentally trigger actions inside the newly opened modal.
 */
export const QuickSpecModal: React.FC<QuickSpecModalProps> = ({
  workspace,
  targetType,
  targetId,
  isSimulationWorkspace,
  onClose,
  onUpdate,
  onDeleteComponent,
}) => {
  // Brief guard so the tail end of a double-tap cannot hit any button inside the modal
  const [interactive, setInteractive] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setInteractive(true), 220);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const targetComp: Component | undefined =
    targetType === 'component' ? workspace.componentManager.getComponent(targetId) : undefined;
  const targetWire =
    targetType === 'wire' ? workspace.wireManager.getWire(targetId) : undefined;

  if (targetType === 'component' && !targetComp) return null;
  if (targetType === 'wire' && !targetWire) return null;

  const isSwitch = !!(targetComp && isSwitchDefinitionId(targetComp.definitionId));
  const isSwitchOn = isSwitch && targetComp ? isSwitchClosed(targetComp) : false;
  const isFaulted =
    targetType === 'component'
      ? !!(targetComp?.properties?.broken || targetComp?.properties?.blown || targetComp?.properties?.spark)
      : !!(targetWire?.broken || targetWire?.spark);

  const simMetrics =
    targetType === 'component' && targetComp
      ? targetComp.properties?._sim || (workspace as any).simulationSummary?.componentMetrics?.[targetComp.id]
      : null;

  const wireMetrics =
    targetType === 'wire' && targetWire
      ? (workspace as any).simulationSummary?.wireFlows?.[targetWire.id]
      : null;

  const isOnState = isSwitch
    ? isSwitchOn
    : !!(targetComp?.properties?.on || simMetrics?.on || simMetrics?.conducting);

  const handleToggleSwitch = () => {
    if (!targetComp) return;
    toggleSwitchComponent(targetComp);
    workspace.emit('stateRestore', { reason: 'simulation' });
    onUpdate();
  };

  const handleRepair = () => {
    if (targetType === 'component' && targetComp) {
      clearComponentSimulationState(targetComp);
    } else if (targetType === 'wire' && targetWire) {
      clearWireSimulationState(targetWire);
    }
    workspace.emit('stateRestore', { reason: 'simulation' });
    onUpdate();
  };

  return (
    <div
      data-testid="quick-spec-modal"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={() => { if (interactive) onClose(); }}
    >
      <div
        className={`w-full sm:w-[372px] max-h-[84vh] bg-[#0f172a] border border-[#24324c] rounded-t-2xl sm:rounded-2xl shadow-[0_20px_60px_rgba(0,0,0,0.75)] flex flex-col overflow-hidden ${
          interactive ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-3.5 py-2.5 bg-[#090f1b] border-b border-[#1e293b] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/35 text-cyan-300 shrink-0">
              {targetType === 'wire' ? 'Wire' : 'Part'}
            </span>
            <span className="text-xs font-semibold text-slate-100 truncate">
              {targetType === 'wire'
                ? targetWire?.id
                : targetComp?.definition?.displayName || targetComp?.name}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {isSwitch && (
              <button
                type="button"
                onClick={handleToggleSwitch}
                className={`px-2 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                  isSwitchOn
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                    : 'bg-slate-800 border-slate-700 text-slate-300'
                }`}
                title="Toggle ON/OFF"
              >
                {isSwitchOn ? <ToggleRight className="w-3.5 h-3.5" /> : <ToggleLeft className="w-3.5 h-3.5" />}
                {isSwitchOn ? 'ON' : 'OFF'}
              </button>
            )}
            {isFaulted && (
              <button
                type="button"
                onClick={handleRepair}
                className="px-2 py-1 rounded-lg bg-emerald-600/25 hover:bg-emerald-500/35 border border-emerald-400/50 text-emerald-100 text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                title="Repair"
              >
                <Wrench className="w-3 h-3" /> Fix
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Spec Editor"
              className="w-8 h-8 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer border-none bg-transparent"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Live Voltage, Current & Power Readout (always prominent when inspecting in simulation) */}
        {(isSimulationWorkspace || simMetrics || wireMetrics) && (
          <div className="px-3.5 py-2.5 bg-[#0b111e] border-b border-[#1e293b] grid grid-cols-3 gap-2 shrink-0">
            <div className="rounded-lg bg-[#0f172a] border border-slate-800 px-2.5 py-1.5">
              <div className="flex items-center gap-1 text-[9px] uppercase tracking-wider text-slate-400">
                <Zap className="w-3 h-3 text-amber-400" /> V
              </div>
              <div className="text-sm font-mono font-bold text-amber-300 tabular-nums">
                {targetType === 'wire'
                  ? `${((wireMetrics?.voltageV ?? 0)).toFixed(2)}V`
                  : `${((simMetrics?.voltageAcrossV ?? 0)).toFixed(2)}V`}
              </div>
            </div>
            <div className="rounded-lg bg-[#0f172a] border border-slate-800 px-2.5 py-1.5">
              <div className="flex items-center gap-1 text-[9px] uppercase tracking-wider text-slate-400">
                <Activity className="w-3 h-3 text-cyan-400" /> I
              </div>
              <div className="text-sm font-mono font-bold text-cyan-300 tabular-nums">
                {targetType === 'wire'
                  ? formatCurrent((wireMetrics?.currentMa ?? 0) / 1000)
                  : formatCurrent((simMetrics?.currentMa ?? 0) / 1000)}
              </div>
            </div>
            <div className="rounded-lg bg-[#0f172a] border border-slate-800 px-2.5 py-1.5">
              <div className="flex items-center gap-1 text-[9px] uppercase tracking-wider text-slate-400">
                <Flame className="w-3 h-3 text-emerald-400" /> State
              </div>
              <div
                className={`text-xs font-mono font-bold tabular-nums mt-0.5 ${
                  isFaulted
                    ? 'text-rose-400'
                    : isOnState || (wireMetrics?.currentMa ?? 0) >= 0.05
                      ? 'text-emerald-400'
                      : 'text-slate-400'
                }`}
              >
                {isFaulted
                  ? (targetComp?.properties?.faultCode || targetWire?.faultCode || 'FAULT')
                  : targetType === 'wire'
                    ? ((wireMetrics?.currentMa ?? 0) >= 0.05 ? 'LIVE' : 'OPEN')
                    : isOnState
                      ? 'ON'
                      : 'OFF'}
              </div>
            </div>
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto">
          <RightSidebar
            workspace={workspace}
            selectedComponent={targetComp || null}
            onDeleteComponent={(id) => {
              if (isSimulationWorkspace) return;
              onDeleteComponent(id);
              onClose();
            }}
            onUpdate={onUpdate}
            width={372}
            hideDelete={isSimulationWorkspace}
          />
        </div>
      </div>
    </div>
  );
};
