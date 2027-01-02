import React, { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  OctagonAlert,
} from 'lucide-react';
import {
  type SimulationDiagnostic,
} from '../../core/api/simulateClient';
import { computeCircuitSimulationSignature } from '../../electronics/electrical/circuitVerification';
import {
  clearDmmReading,
  armCroProbe,
  runLabSimulationRequest,
  updateCroChannel,
  updateCroSettings,
  useLabInstruments,
} from './labInstrumentsStore';
import { buildComponentLabelMap } from '../../editor/workspace/schematicAnnotations';
import { OwonSmartDsCro } from './OwonSmartDsCro';
import { LogicAnalyzerFaceplate } from './LogicAnalyzerFaceplate';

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

interface VirtualCroPanelProps {
  workspace: any;
  mode: 'cro' | 'logic';
}

export const VirtualCroPanel: React.FC<VirtualCroPanelProps> = ({ workspace, mode }) => {
  const lab = useLabInstruments(workspace);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const components = workspace?.componentManager?.getAllComponents?.() || [];
  const wires = workspace?.wireManager?.getWires?.() || [];
  const designSignature = computeCircuitSimulationSignature(components, wires);
  const response =
    lab.responseDesignSignature === designSignature ? lab.lastResponse : null;
  const traces = response?.croTraces || [];
  const logicTracks = response?.logicTracks || [];
  const dtSec = response?.dtSec || (lab.cro.timePerDivSec * 10) / 239;
  const componentLabels = buildComponentLabelMap(components);
  const croNodeOptions = components.flatMap((component: any) =>
    (component.pins || []).flatMap((pin: any) => {
      const pinName = String(pin.name || pin.id || '').trim();
      if (!pinName) return [];
      const reference = componentLabels.get(component.id)?.reference || component.name || component.id;
      return [{
        value: `${component.id}.${pinName}`,
        label: `${reference}.${pinName}`,
      }];
    })
  );

  // Trigger initial capture or refresh when timebase changes while running
  useEffect(() => {
    if (!workspace) return;
    if (!response || lab.cro.runMode === 'run' || lab.cro.singleArmed) {
      void runLabSimulationRequest(workspace);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace, designSignature, lab.cro.timePerDivSec, lab.cro.singleArmed]);

  const logicSourceTag: 'KERNEL' | 'LOCAL' | 'IDLE' =
    response?.source === 'backend'
      ? 'KERNEL'
      : response?.source === 'local_preview'
        ? 'LOCAL'
        : 'IDLE';

  if (mode === 'logic') {
    return (
      <div ref={containerRef} className="flex-1 min-h-0 min-w-0 flex flex-col bg-[#080d18] p-1.5 overflow-hidden">
        <LogicAnalyzerFaceplate
          tracks={logicTracks}
          dtSec={dtSec}
          timePerDivSec={lab.cro.timePerDivSec}
          onChangeTimePerDivSec={(sec) => updateCroSettings({ timePerDivSec: sec })}
          timeDivOptions={TIME_DIV_OPTIONS}
          onCapture={() => void runLabSimulationRequest(workspace)}
          sourceTag={logicSourceTag}
          className="flex-1 min-h-0"
        />
      </div>
    );
  }

  const sourceTag =
    response?.source === 'backend'
      ? 'KERNEL'
      : response?.source === 'local_preview'
        ? 'LOCAL'
        : 'IDLE';

  return (
    <div ref={containerRef} className="flex-1 min-h-0 min-w-0 flex flex-col bg-[#080d18] p-1.5 overflow-auto">
      <div className="flex items-center gap-2 px-1 pb-1 shrink-0">
        {(['CH1', 'CH2'] as const).map((channel) => (
          <label key={channel} className="flex min-w-0 items-center gap-1 text-[9px] font-semibold uppercase tracking-wide text-slate-400">
            {channel}
            <select
              aria-label={`${channel} source`}
              value={lab.cro.nodeAssignments[channel] || ''}
              onChange={(event) => {
                updateCroSettings({
                  nodeAssignments: {
                    ...lab.cro.nodeAssignments,
                    [channel]: event.target.value || undefined,
                  },
                });
                void runLabSimulationRequest(workspace);
              }}
              className="min-w-0 max-w-[180px] rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[10px] normal-case text-slate-200"
            >
              <option value="">Auto select</option>
              {croNodeOptions.map((option: { value: string; label: string }) => (
                <option key={`${channel}-${option.value}`} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <OwonSmartDsCro
        compact
        traces={traces}
        dtSec={dtSec}
        sampleCount={response?.sampleCount || traces[0]?.samples.length || 0}
        timePerDivSec={lab.cro.timePerDivSec}
        onChangeTimePerDivSec={(sec) => updateCroSettings({ timePerDivSec: sec })}
        channels={lab.cro.channels}
        onChangeChannel={(ch, patch) => updateCroChannel(ch, patch)}
        triggerSource={lab.cro.triggerSource}
        onChangeTriggerSource={(ch) => updateCroSettings({ triggerSource: ch })}
        triggerLevelV={lab.cro.triggerLevelV}
        onChangeTriggerLevelV={(v) => updateCroSettings({ triggerLevelV: v })}
        triggerEdge={lab.cro.triggerEdge}
        onChangeTriggerEdge={(edge) => updateCroSettings({ triggerEdge: edge })}
        averageCount={lab.cro.averageCount}
        onChangeAverageCount={(averageCount) => updateCroSettings({ averageCount })}
        runMode={lab.cro.runMode}
        onRun={() => {
          updateCroSettings({ runMode: 'run', singleArmed: false });
          void runLabSimulationRequest(workspace, undefined, { averageCount: lab.cro.averageCount });
        }}
        onSingle={() => {
          updateCroSettings({ runMode: 'single', singleArmed: true });
          void runLabSimulationRequest(workspace, undefined, { averageCount: lab.cro.averageCount });
        }}
        onStop={() => {
          updateCroSettings({ runMode: 'stop', singleArmed: false });
          clearDmmReading();
        }}
        onForceTrigger={() =>
          void runLabSimulationRequest(workspace, undefined, { averageCount: lab.cro.averageCount })
        }
        xyMode={lab.cro.xyMode}
        onToggleXyMode={() => updateCroSettings({ xyMode: !lab.cro.xyMode })}
        sourceTag={sourceTag}
        isBusy={lab.isSimulating}
        ch1Label={traces.find((t) => t.channel === 'CH1')?.label}
        ch2Label={traces.find((t) => t.channel === 'CH2')?.label}
        activePickBnc={lab.croPickTarget}
        onClickBnc={(channel) => {
          if (channel === 'CH1' || channel === 'CH2') armCroProbe(channel, workspace);
        }}
        className="flex-1 min-h-0"
      />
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
