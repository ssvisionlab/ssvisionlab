import React, { useEffect, useMemo, useState } from 'react';
import { ComponentRegistry } from '../../electronics/component/ComponentRegistry';
import { NetlistGraph } from '../../electronics/electrical/NetlistGraph';
import { Scheduler } from '../../core/services/Scheduler';
import { AssetLoader } from '../../core/services/AssetLoader';
import { PinManager } from '../../electronics/component/PinManager';
import { ComponentManager } from '../../electronics/component/ComponentManager';
import { ComponentRenderer } from '../../core/services/render/ComponentRenderer';
import { Workspace } from '../../editor/workspace/Workspace';
import { ProjectSerializer } from '../../editor/workspace/ProjectSerializer';
import { clearDmmReading, resetLabSimulation } from './labInstrumentsStore';
import { Component } from '../../electronics/component/Component';

// Shell UI Parts
import { StatusBar } from '../components/StatusBar';
import { SaveLoadDialog } from '../dialogs/SaveLoadDialog';
import { EmbeddedPlatformIDE } from './EmbeddedPlatform/EmbeddedPlatformIDE';

import { registerPortPrimitive } from '../../electronics/customIc/customIcSchema';
import { registerLogicIoPrimitives } from '../../electronics/primitives/labPrimitives';
import { preloadLocalCustomIcs } from '../../electronics/customIc/customIcService';
import { loadCatalogWithCache } from '../../storage/catalogClient';
import { saveProjectRecord } from '../../storage/localVault';
import { SimulationEngine } from '../../electronics/simulation/SimulationEngine';
import { SimulationKernel } from '../../electronics/simulation/SimulationKernel';
import { useWorkspaceManager } from '../../core/services/WorkspaceContext';
import { getWorkspaceFamily, resolveWorkspaceForProject } from '../../core/services/workspaceRouting';
import { useProjectStore } from '../../core/state/useProjectStore';
import { usePerspectiveStore } from '../../core/state/usePerspectiveStore';
import { createInitialEmbeddedProject } from '../workspaces/microcontroller/MicrocontrollerWorkspace';
import type { EmbeddedProject } from './EmbeddedPlatform/types';

// Import workspace registration system (Part 4)
import { FPGAWorkbench } from '../workspaces'; // Runs registration on module load and hosts all windows inside the unified FPGA workbench!
import { Info, AlertTriangle, CheckCircle, X } from 'lucide-react';
import {
  countPlacedCircuitParts,
  downloadProjectBlob,
  sanitizeProjectFilename,
  serializeWorkspaceLocalBundle,
} from '../../core/utils/projectFileTransfer';
import {
  IDLE_PROJECT_OPERATION,
  type ProjectOperationState,
} from '../components/OperationProgressBar';

interface SimulatorProps {
  onRequestExitToHub?: () => void;
  exitGuardRef?: React.MutableRefObject<((onApproved?: () => void) => void) | null>;
}

export const Simulator: React.FC<SimulatorProps> = ({ onRequestExitToHub, exitGuardRef }) => {
  // 1. Initialize core engines once (Part 7: Shared platform services are global)
  const { workspace, registry, assetLoader, netlist, scheduler } = useMemo(() => {
    const reg = new ComponentRegistry();
    const loader = new AssetLoader();
    const pin = new PinManager();
    const comp = new ComponentManager(reg, loader, pin);
    const render = new ComponentRenderer();
    const ws = new Workspace(comp, render);

    const nl = new NetlistGraph();
    const sched = new Scheduler(nl);

    // Register essential editor nodes and built-in digital I/O before catalog hydration.
    reg.registerCategory({ id: 'internal', displayName: 'Internal' });
    reg.registerCategory({ id: 'custom_ics', displayName: 'Custom ICs' });

    if (!reg.getComponent('wire_junction')) {
      reg.registerComponent({
        id: 'wire_junction',
        displayName: 'Junction',
        categoryId: 'internal',
        description: 'Solder-dot wire branch junction node',
        svgPath: '',
        icon: '',
        simulationClass: class {},
        tags: ['junction', 'node', 'tie', 'wire', 'split'],
        metadata: {},
        componentSvg: `<svg viewBox="-16 -16 32 32" width="32" height="32" xmlns="http://www.w3.org/2000/svg"><circle cx="0" cy="0" r="4.5" fill="#10b981" stroke="#064e3b" stroke-width="1.2"/></svg>`,
        pins: [{ id: '1', name: '1', position: { x: 0, y: 0 }, type: 'passive', electricalType: 'passive' }],
        normalizedBounds: { x: -16, y: -16, width: 32, height: 32 },
        visibleBounds: { x: -7, y: -7, width: 14, height: 14 },
      } as any);
    }

    registerLogicIoPrimitives(reg);
    registerPortPrimitive(reg);
    preloadLocalCustomIcs(reg);

    return {
      registry: reg,
      assetLoader: loader,
      pinManager: pin,
      componentManager: comp,
      componentRenderer: render,
      workspace: ws,
      netlist: nl,
      scheduler: sched
    };
  }, []);

  // App Shell / Project States (Part 1)
  const [updateTrigger, setUpdateTrigger] = useState(0);
  const triggerUpdate = React.useCallback(() => setUpdateTrigger(prev => prev + 1), []);

  // Hydrate entire component palette dynamically from GET /api/catalog (no static hardcoded fallback)
  useEffect(() => {
    let cancelled = false;
    loadCatalogWithCache(registry).finally(() => {
      if (!cancelled) {
        triggerUpdate();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [registry, triggerUpdate]);

  const { activeWorkspace, setWorkspace } = useWorkspaceManager();
  const activeProjectId = useProjectStore((state) => state.activeProjectId);

  // Sync active workspace strictly from the selected Home-page device / project ID
  useEffect(() => {
    const targetWorkspace = resolveWorkspaceForProject(activeProjectId);
    setWorkspace(targetWorkspace, workspace);
    if (targetWorkspace === 'fpga_development') {
      const perspectiveStore = usePerspectiveStore.getState();
      perspectiveStore.setActivePerspective('overview');
      perspectiveStore.setActiveCanvasView('overview');
    }
  }, [activeProjectId, setWorkspace, workspace]);

  // App Shell / Project States (Part 1)
  const [projectName, setProjectName] = useState('Untitled Project');
  const [saveLoadOpen, setSaveLoadOpen] = useState(false);
  const [saveLoadMode, setSaveLoadMode] = useState<'save' | 'load' | 'new' | 'delete' | 'share'>('save');
  const [saveLoadInitialTab, setSaveLoadInitialTab] = useState<'local' | 'drive' | 'share'>('drive');
  const [activeDriveFolderId, setActiveDriveFolderId] = useState<string | null>(null);
  const [loadedProjectTick, setLoadedProjectTick] = useState<number>(0);
  const [resetProjectTick, setResetProjectTick] = useState<number>(0);
  const [circuitOperationProgress, setCircuitOperationProgress] = useState<ProjectOperationState>(IDLE_PROJECT_OPERATION);
  const [embeddedProject, setEmbeddedProject] = useState<EmbeddedProject>(() =>
    createInitialEmbeddedProject('Untitled Project', activeProjectId)
  );

  useEffect(() => {
    if (resolveWorkspaceForProject(activeProjectId) === 'microcontroller') {
      setEmbeddedProject(createInitialEmbeddedProject(projectName, activeProjectId));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProjectId]);

  const computeCircuitSnapshot = React.useCallback((): string => {
    const comps = workspace.componentManager
      .getAllComponents()
      .map(
        (c) =>
          `${c.id}:${c.definitionId}:${Math.round(c.transform.position.x)},${Math.round(c.transform.position.y)}:${Math.round(c.transform.rotation ?? 0)}`
      )
      .sort()
      .join(';');
    const wires = (workspace.wireManager ? workspace.wireManager.getWires() : [])
      .map((w) => `${w.from}.${w.fromPin}->${w.to}.${w.toPin}`)
      .sort()
      .join(';');
    const dirtyFirmware = Object.values(embeddedProject.files || {})
      .filter((f) => f.isDirty)
      .map((f) => `${f.path}:${f.content.length}`)
      .sort()
      .join(';');
    return `${projectName}||${comps}||${wires}||${dirtyFirmware}`;
  }, [workspace, projectName, embeddedProject.files]);

  const [lastSavedCircuitSnapshot, setLastSavedCircuitSnapshot] = useState<string>(() =>
    `${projectName}||||||`
  );

  useEffect(() => {
    setLastSavedCircuitSnapshot(computeCircuitSnapshot());
    // Reset baseline when switching into a different starter project
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProjectId]);

  const currentCircuitSnapshot = computeCircuitSnapshot();
  const hasUnsavedCircuitChanges = currentCircuitSnapshot !== lastSavedCircuitSnapshot;

  // Cleanly stop simulation engine whenever the user leaves the workspace
  useEffect(() => {
    return () => {
      SimulationEngine.getInstance().stop();
      SimulationKernel.getInstance().stop();
    };
  }, []);

  const targetLabel = useMemo(() => {
    switch (activeProjectId) {
      case 'blinky_uno':
      case 'custom_uno':
        return 'Arduino Uno';
      case 'blinky_f103':
      case 'custom_stm32':
        return 'STM32 Blue Pill';
      case 'blinky_esp32':
      case 'custom_esp32':
        return 'ESP32 DevKit';
      case 'logic_sim_lab':
        return 'Logic Simulator';
      case 'basys3_fpga':
      case 'custom_basys3':
        return 'Basys 3 FPGA';
      default:
        return 'Blank Canvas';
    }
  }, [activeProjectId]);

  const [selectedComponent, setSelectedComponent] = useState<Component | null>(null);

  // Embedded project overlay state (Part 9 preservation)
  const [activeEmbeddedProject, setActiveEmbeddedProject] = useState<{
    componentId: string;
    definitionId: string;
    name: string;
  } | null>(null);

  // Simulation states
  const [isSimulating, setIsSimulatingState] = useState(false);
  const [simulationStatus, setSimulationStatus] = useState<
    'RUNNING' | 'PAUSED' | 'STEPPING' | 'RESETTING' | 'STOPPED'
  >('STOPPED');

  const setIsSimulating = React.useCallback((simulating: boolean) => {
    const simEngine = SimulationEngine.getInstance();
    if (simulating) {
      simEngine.run();
    } else {
      simEngine.stop();
    }
  }, []);

  // Toast notifications state
  const [toasts, setToasts] = useState<Array<{
    id: string;
    message: string;
    type: 'success' | 'warning' | 'info' | 'error';
  }>>([]);

  // Setup toast notification event listener and workspace helper methods
  useEffect(() => {
    if (!workspace) return;
    
    const unsub = workspace.addEventListener('showToast' as any, (e: any) => {
      const { message, type = 'info' } = e.details || {};
      if (message) {
        const id = Math.random().toString(36).substring(2, 9);
        setToasts(prev => [...prev, { id, message, type }]);
        setTimeout(() => {
          setToasts(prev => prev.filter(t => t.id !== id));
        }, 5000);
      }
    });

    (workspace as any).showToast = (message: string, type: 'success' | 'warning' | 'info' | 'error' = 'info') => {
      workspace.emit('showToast' as any, { message, type });
    };

    return unsub;
  }, [workspace]);

  // Listen to board selection and switch workspace / open embedded IDE (Part 2, 3, 6)
  useEffect(() => {
    const unsubFPGAProject = workspace.addEventListener('openFPGAProject', () => {
      // Transition from Schematic to dedicated FPGA Workspace (Part 2 / 3)
      setWorkspace('fpga_development', workspace);
      triggerUpdate();
    });

    const unsubEmbeddedProject = workspace.addEventListener('openEmbeddedProject' as any, (e: any) => {
      setActiveEmbeddedProject({
        componentId: e.details.componentId,
        definitionId: e.details.definitionId,
        name: e.details.name
      });
      triggerUpdate();
    });

    return () => {
      unsubFPGAProject();
      unsubEmbeddedProject();
    };
  }, [workspace, setWorkspace]);

  // Handle active selection synchronization & shortcut/command redraws
  useEffect(() => {
    const unsubSelection = workspace.addEventListener('selectionChange', () => {
      const selectedId = Array.from(workspace.selection.selectedComponentIds)[0];
      if (selectedId) {
        const comp = workspace.componentManager.getComponent(selectedId);
        setSelectedComponent(comp || null);
      } else {
        setSelectedComponent(null);
      }
      triggerUpdate();
    });
    const unsubRestore = workspace.addEventListener('stateRestore' as any, (e: any) => {
      const reason = e?.details?.reason;
      if (reason === 'reset') resetLabSimulation(workspace);
      if (
        reason === 'shortcut' ||
        reason === 'command' ||
        reason === 'load' ||
        reason === 'reset' ||
        reason === 'simulation_step'
      ) {
        triggerUpdate();
      }
    });

    return () => {
      unsubSelection();
      unsubRestore();
    };
  }, [workspace, triggerUpdate]);

  // Kernel states synchronization
  useEffect(() => {
    const kernel = SimulationKernel.getInstance();

    const syncStateFromKernel = (shouldRender = true) => {
      const state = kernel.getState();
      const nextSimulating = state === 'RUNNING' || state === 'PAUSED' || state === 'STEPPING';
      setIsSimulatingState((prev) => (prev === nextSimulating ? prev : nextSimulating));
      setSimulationStatus((prev) => (prev === state ? prev : state));
      if (shouldRender) {
        triggerUpdate();
      }
    };

    const handleLifecycleEvent = () => {
      syncStateFromKernel(true);
      if (kernel.getState() === 'STOPPED') clearDmmReading();
    };

    const handleTickEvent = () => {
      syncStateFromKernel(true);
    };

    syncStateFromKernel(false);

    const unsubStart = kernel.addListener('SimulationStarted', handleLifecycleEvent);
    const unsubStop = kernel.addListener('SimulationStopped', handleLifecycleEvent);
    const unsubPause = kernel.addListener('SimulationPaused', handleLifecycleEvent);
    const unsubResume = kernel.addListener('SimulationResumed', handleLifecycleEvent);
    const unsubTick = kernel.addListener('TickCompleted', handleTickEvent);
    const unsubReset = kernel.addListener('SimulationReset', handleLifecycleEvent);

    return () => {
      unsubStart();
      unsubStop();
      unsubPause();
      unsubResume();
      unsubTick();
      unsubReset();
    };
  }, [triggerUpdate]);

  const componentCount = countPlacedCircuitParts(workspace.componentManager.getAllComponents());
  const wireCount = workspace.wireManager ? workspace.wireManager.getWires().length : 0;

  // Run simulation solver on updates or simulation toggle
  useEffect(() => {
    const components = workspace.componentManager.getAllComponents();
    const wires = workspace.wireManager ? workspace.wireManager.getWires() : [];

    components.forEach(comp => {
      comp.pins.forEach(pin => {
        const isConnected = wires.some(w =>
          (w.from === comp.id && w.fromPin === pin.name) ||
          (w.to === comp.id && w.toPin === pin.name)
        );
        pin.setConnected(isConnected);
      });
    });

    netlist.rebuild(wires, components as any);
    scheduler.setComponents(components as any);

    const simEngine = SimulationEngine.getInstance();
    simEngine.setContext(workspace);

    if (!isSimulating) {
      components.forEach(comp => {
        if (comp.definitionId === 'led') {
          comp.properties.on = false;
        }
      });
      scheduler.reset();
      simEngine.stop();
    } else {
      // While simulating, the background SimulationKernel ticker handles step execution asynchronously.
      // We do not execute synchronous solver/step logic here to prevent React state-update infinite loops.
    }

    workspace.emit('stateRestore', { reason: 'simulation' });
  }, [
    isSimulating,
    workspace,
    netlist,
    scheduler,
    componentCount,
    wireCount,
  ]);

  const handleSaveBeforeLeave = React.useCallback((): boolean => {
    try {
      const draftKey = `ssvisionlab_draft_${activeProjectId || 'default'}`;
      const serialized = ProjectSerializer.serialize(workspace, projectName, 'Saved draft before leaving.');
      const payload = {
        id: activeProjectId || 'default',
        projectName,
        savedAt: new Date().toISOString(),
        workspaceData: serialized,
        embeddedProject: activeWorkspace === 'microcontroller' ? embeddedProject : null,
      };
      window.localStorage.setItem(draftKey, JSON.stringify(payload));
      void saveProjectRecord(payload.id, payload, { name: projectName });
      setLastSavedCircuitSnapshot(computeCircuitSnapshot());
      return true;
    } catch {
      workspace.emit('showToast' as any, {
        message: 'Could not save local draft. Please export your project before leaving.',
        type: 'error',
      });
      return false;
    }
  }, [activeProjectId, activeWorkspace, computeCircuitSnapshot, embeddedProject, projectName, workspace]);

  const handleConfirmLeaveWorkspace = React.useCallback(() => {
    SimulationEngine.getInstance().stop();
    SimulationKernel.getInstance().stop();
    onRequestExitToHub?.();
  }, [onRequestExitToHub]);

  const handleDirectExportProject = React.useCallback(async () => {
    const family = getWorkspaceFamily(activeWorkspace);
    const localFamily: 'circuit' | 'microcontroller' =
      family === 'microcontroller' ? 'microcontroller' : 'circuit';
    const cleanName = projectName.trim() || 'Untitled Project';
    const filename = sanitizeProjectFilename(cleanName);

    setCircuitOperationProgress({
      status: 'running',
      action: 'export',
      label: `Exporting "${cleanName}"`,
      detail: `Packaging components, wiring${localFamily === 'microcontroller' ? ' & firmware' : ''}...`,
      progress: 40,
    });
    try {
      const circuitJson = ProjectSerializer.serialize(workspace, cleanName, 'Exported from SSVisionLab');
      const bundleJson = serializeWorkspaceLocalBundle({
        workspaceType: localFamily,
        name: cleanName,
        description: 'Exported from SSVisionLab',
        circuitJson,
        embeddedProject: localFamily === 'microcontroller' ? (embeddedProject as unknown as Record<string, unknown>) : null,
      });
      setCircuitOperationProgress({
        status: 'running',
        action: 'export',
        label: `Downloading ${filename}`,
        detail: `${Math.max(1, Math.round(bundleJson.length / 1024))} KB JSON bundle`,
        progress: 80,
      });
      await downloadProjectBlob(filename, bundleJson, 'application/json;charset=utf-8');
      setCircuitOperationProgress({
        status: 'success',
        action: 'export',
        label: `Downloaded ${filename}`,
        detail: 'Export completed cleanly.',
        progress: 100,
      });
      workspace.emit('showToast' as any, {
        message: `Downloaded ${filename}`,
        type: 'success',
      });
      window.setTimeout(() => setCircuitOperationProgress(IDLE_PROJECT_OPERATION), 2800);
    } catch (err: any) {
      const msg = err?.message || 'Could not export project.';
      setCircuitOperationProgress({
        status: 'error',
        action: 'export',
        label: 'Export failed',
        detail: msg,
        progress: 100,
      });
      workspace.emit('showToast' as any, { message: msg, type: 'error' });
    }
  }, [activeWorkspace, embeddedProject, projectName, workspace]);

  return (
    <div className="flex flex-col h-screen overflow-hidden text-slate-100 bg-[#060a12] font-sans" id="application-shell-root">
      
      {/* 1. Unified Workspace Host: FPGA Development Workbench wraps top bar, menu bar, and all windows */}
      <main className="flex-1 flex overflow-hidden relative" id="workspace-host-container">
        <FPGAWorkbench
          workspace={workspace}
          registry={registry}
          assetLoader={assetLoader}
          projectName={projectName}
          setProjectName={setProjectName}
          updateTrigger={updateTrigger}
          triggerUpdate={triggerUpdate}
          isSimulating={isSimulating}
          setIsSimulating={setIsSimulating}
          selectedComponent={selectedComponent}
          setSelectedComponent={setSelectedComponent}
          targetLabel={targetLabel}
          embeddedProject={embeddedProject}
          onUpdateEmbeddedProject={setEmbeddedProject}
          onNewCircuitProject={() => { setSaveLoadInitialTab('local'); setSaveLoadMode('new'); setSaveLoadOpen(true); }}
          onOpenCircuitProject={() => { setSaveLoadInitialTab('drive'); setSaveLoadMode('load'); setSaveLoadOpen(true); }}
          onSaveCircuitProject={() => { setSaveLoadInitialTab('local'); setSaveLoadMode('save'); setSaveLoadOpen(true); }}
          onSaveCircuitToDrive={() => { setSaveLoadInitialTab('drive'); setSaveLoadMode('save'); setSaveLoadOpen(true); }}
          onImportCircuitProject={() => { setSaveLoadInitialTab('local'); setSaveLoadMode('load'); setSaveLoadOpen(true); }}
          onExportCircuitProject={() => void handleDirectExportProject()}
          onShareCircuitProject={() => { setSaveLoadInitialTab('share'); setSaveLoadMode('share'); setSaveLoadOpen(true); }}
          onDeleteCircuitProject={() => { setSaveLoadInitialTab('drive'); setSaveLoadMode('delete'); setSaveLoadOpen(true); }}
          externalOperationProgress={circuitOperationProgress}
          onClearExternalOperationProgress={() => setCircuitOperationProgress(IDLE_PROJECT_OPERATION)}
          hasExternalUnsavedChanges={hasUnsavedCircuitChanges}
          loadedProjectTick={loadedProjectTick}
          resetProjectTick={resetProjectTick}
          onActiveDriveFolderIdChange={setActiveDriveFolderId}
          onSaveBeforeLeave={handleSaveBeforeLeave}
          onConfirmLeaveWorkspace={handleConfirmLeaveWorkspace}
          exitGuardRef={exitGuardRef}
        />
      </main>

      {/* 3. Canvas Status Bar (only relevant to Circuit Simulation & Microcontroller board) */}
      {activeWorkspace !== 'fpga_development' && (
        <StatusBar
          workspace={workspace}
          cursorPosition={{ x: 0, y: 0 }}
          selectedComponentName={selectedComponent ? selectedComponent.name : null}
          simulationStatus={simulationStatus}
          projectName={projectName}
        />
      )}

      {/* 4. Permanent Application Shell: Project Management dialogs with Google Drive */}
      <SaveLoadDialog
        workspace={workspace}
        isOpen={saveLoadOpen}
        mode={saveLoadMode}
        initialTab={saveLoadInitialTab}
        workspaceFamily={getWorkspaceFamily(activeWorkspace)}
        embeddedProject={activeWorkspace === 'microcontroller' ? (embeddedProject as unknown as Record<string, unknown>) : null}
        onLoadEmbeddedProject={(loaded) => setEmbeddedProject(loaded as unknown as EmbeddedProject)}
        onResetEmbeddedProject={() => {
          if (resolveWorkspaceForProject(activeProjectId) === 'microcontroller') {
            setEmbeddedProject(createInitialEmbeddedProject('Untitled Project', activeProjectId));
          }
        }}
        activeDriveFolderId={activeDriveFolderId}
        onActiveDriveFolderIdChange={setActiveDriveFolderId}
        onClose={() => setSaveLoadOpen(false)}
        onUpdate={() => {
          setLastSavedCircuitSnapshot(computeCircuitSnapshot());
          triggerUpdate();
        }}
        projectName={projectName}
        onProjectNameChange={setProjectName}
        onProjectLoaded={() => setLoadedProjectTick((t) => t + 1)}
        onProjectReset={() => setResetProjectTick((t) => t + 1)}
      />

      {/* Embedded Platform Workspace overlay */}
      {activeEmbeddedProject && (
        <EmbeddedPlatformIDE
          componentId={activeEmbeddedProject.componentId}
          definitionId={activeEmbeddedProject.definitionId}
          componentName={activeEmbeddedProject.name}
          onClose={() => setActiveEmbeddedProject(null)}
        />
      )}

      {/* 5. Toast Notifications Center */}
      <div className="fixed bottom-12 right-4 z-[9999] flex flex-col gap-2 max-w-sm pointer-events-none">
        {toasts.map(t => {
          let bgColor = 'bg-[#0f172a]/95 text-sky-400 border-sky-500/30';
          let icon = <Info className="w-4 h-4 shrink-0 text-sky-400" />;
          if (t.type === 'success') {
            bgColor = 'bg-[#061e14]/95 text-emerald-400 border-emerald-500/30';
            icon = <CheckCircle className="w-4 h-4 shrink-0 text-emerald-400" />;
          } else if (t.type === 'warning') {
            bgColor = 'bg-[#1c1204]/95 text-amber-400 border-amber-500/30';
            icon = <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />;
          } else if (t.type === 'error') {
            bgColor = 'bg-[#1e0a0a]/95 text-rose-400 border-rose-500/30';
            icon = <X className="w-4 h-4 shrink-0 text-rose-400" />;
          }
          return (
            <div
              key={t.id}
              className={`flex items-start gap-2.5 p-3 rounded-lg border shadow-xl backdrop-blur-sm pointer-events-auto transition-all animate-fade-in ${bgColor}`}
            >
              {icon}
              <div className="flex-1 text-[11px] font-medium leading-normal pr-1">{t.message}</div>
              <button
                onClick={() => setToasts(prev => prev.filter(x => x.id !== t.id))}
                className="text-slate-500 hover:text-slate-300 transition-colors shrink-0 p-0 border-none bg-transparent cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}
      </div>

    </div>
  );
};
