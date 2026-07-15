import React, { useEffect, useMemo, useState } from 'react';
import { ComponentRegistry } from '../../electronics/component/ComponentRegistry';
import { NetlistGraph } from '../../electronics/electrical/NetlistGraph';
import { Scheduler } from '../../core/services/Scheduler';
import { AssetLoader } from '../../core/services/AssetLoader';
import { PinManager } from '../../electronics/component/PinManager';
import { ComponentManager } from '../../electronics/component/ComponentManager';
import { ComponentRenderer } from '../../core/services/render/ComponentRenderer';
import { Workspace } from '../../editor/workspace/Workspace';
import { Component } from '../../electronics/component/Component';

// Shell UI Parts
import { MenuBar } from '../components/MenuBar';
import { StatusBar } from '../components/StatusBar';
import { SaveLoadDialog } from '../dialogs/SaveLoadDialog';
import { EmbeddedPlatformIDE } from './EmbeddedPlatform/EmbeddedPlatformIDE';
import { IDEShell } from '../shell/IDEShell';
import { FPGAWorkbenchProvider } from '../workspaces/fpga/FPGAWorkbenchContext';

import { GenericComponentDefinitionLoader } from '../../core/registry/GenericComponentDefinitionLoader';
import { SimulationEngine } from '../../electronics/simulation/SimulationEngine';
import { SimulationKernel } from '../../electronics/simulation/SimulationKernel';
import { useWorkspaceManager } from '../../core/services/WorkspaceContext';
import { useProjectStore } from '../../core/state/useProjectStore';

// Import workspace registration system (Part 4)
import { WorkspaceRegistry } from '../../core/workspace/WorkspaceRegistry';
import '../workspaces'; // This runs registration on module load!
import { Info, AlertTriangle, CheckCircle, X } from 'lucide-react';

export const Simulator: React.FC = () => {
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

    // Register categories & standard definitions
    reg.registerCategory({ id: 'passives', displayName: 'Passive' });
    reg.registerCategory({ id: 'logic', displayName: 'Logic' });
    reg.registerCategory({ id: 'mcus', displayName: 'MCU' });
    reg.registerCategory({ id: 'fpgas', displayName: 'FPGA' });
    reg.registerCategory({ id: 'sensors', displayName: 'Sensors' });
    reg.registerCategory({ id: 'displays', displayName: 'Displays' });
    reg.registerCategory({ id: 'comm', displayName: 'Communication' });
    reg.registerCategory({ id: 'power', displayName: 'Power' });
    reg.registerCategory({ id: 'arithmetic', displayName: 'Arithmetic' });
    reg.registerCategory({ id: 'sequential', displayName: 'Sequential' });
    reg.registerCategory({ id: 'sources', displayName: 'Sources' });
    reg.registerCategory({ id: 'semiconductors', displayName: 'Semiconductors' });
    reg.registerCategory({ id: 'transistors', displayName: 'Transistors' });
    reg.registerCategory({ id: 'analogICs', displayName: 'Analog ICs' });
    reg.registerCategory({ id: 'mixedSignal', displayName: 'Mixed-Signal' });
    reg.registerCategory({ id: 'instruments', displayName: 'Instruments' });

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

  // Load parallel generic components from the new component-library
  useEffect(() => {
    GenericComponentDefinitionLoader.getInstance().loadAndRegisterAll(registry);
  }, [registry]);

  const { activeWorkspace, setWorkspace } = useWorkspaceManager();
  const activeProjectId = useProjectStore((state) => state.activeProjectId);

  // Synchronize active workspace with selected project family (e.g. FPGA vs schematic)
  useEffect(() => {
    if (activeProjectId) {
      const isFPGA = activeProjectId === 'basys3_fpga' || activeProjectId.includes('basys3') || activeProjectId.includes('fpga');
      if (isFPGA && activeWorkspace !== 'fpga_development') {
        setWorkspace('fpga_development', workspace);
      } else if (!isFPGA && activeWorkspace === 'fpga_development') {
        setWorkspace('schematic', workspace);
      }
    }
  }, [activeProjectId, activeWorkspace, setWorkspace, workspace]);

  // App Shell / Project States (Part 1)
  const [updateTrigger, setUpdateTrigger] = useState(0);
  const [projectName, setProjectName] = useState('Untitled Project');
  const [saveLoadOpen, setSaveLoadOpen] = useState(false);
  const [saveLoadMode, setSaveLoadMode] = useState<'save' | 'load' | 'new'>('save');

  const [selectedComponent, setSelectedComponent] = useState<Component | null>(null);

  // Embedded project overlay state (Part 9 preservation)
  const [activeEmbeddedProject, setActiveEmbeddedProject] = useState<{
    componentId: string;
    definitionId: string;
    name: string;
  } | null>(null);

  // Simulation states
  const [isSimulating, setIsSimulatingState] = useState(false);

  const setIsSimulating = (simulating: boolean) => {
    const simEngine = SimulationEngine.getInstance();
    if (simulating) {
      simEngine.run();
    } else {
      simEngine.stop();
    }
  };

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

  const triggerUpdate = React.useCallback(() => setUpdateTrigger(prev => prev + 1), []);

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

  // Handle active selection synchronization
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

    return unsubSelection;
  }, [workspace]);

  // Kernel states synchronization
  useEffect(() => {
    const kernel = SimulationKernel.getInstance();
    
    const handleEvent = (_event: any) => {
      const state = kernel.getState();
      setIsSimulatingState(state === 'RUNNING' || state === 'PAUSED' || state === 'STEPPING');
      triggerUpdate();
    };

    // Initialize state on mount/re-render
    const initialState = kernel.getState();
    setIsSimulatingState(initialState === 'RUNNING' || initialState === 'PAUSED' || initialState === 'STEPPING');

    const unsubStart = kernel.addListener('SimulationStarted', handleEvent);
    const unsubStop = kernel.addListener('SimulationStopped', handleEvent);
    const unsubPause = kernel.addListener('SimulationPaused', handleEvent);
    const unsubResume = kernel.addListener('SimulationResumed', handleEvent);
    const unsubTick = kernel.addListener('TickCompleted', handleEvent);
    const unsubReset = kernel.addListener('SimulationReset', handleEvent);

    return () => {
      unsubStart();
      unsubStop();
      unsubPause();
      unsubResume();
      unsubTick();
      unsubReset();
    };
  }, [triggerUpdate]);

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
    workspace.componentManager.getAllComponents().length, 
    workspace.wireManager ? workspace.wireManager.getWires().length : 0
  ]);

  // Simulation action triggers
  const handleResetSimulation = () => {
    SimulationKernel.getInstance().reset();
    workspace.reset();
    triggerUpdate();
  };

  // Get active workspace config from Registration (Part 4 / 5)
  const activeWorkspaceConfig = WorkspaceRegistry.get(activeWorkspace);
  const WorkspaceComponent = activeWorkspaceConfig?.entryComponent;

  if (activeWorkspace === 'fpga_development') {
    return (
      <FPGAWorkbenchProvider>
        <IDEShell />
      </FPGAWorkbenchProvider>
    );
  }

  return (
    <div className="flex flex-col h-screen overflow-hidden text-slate-100 bg-[#060a12] font-sans" id="application-shell-root">
      
      {/* 1. Permanent Application Shell: Menu Bar */}
      <MenuBar
        workspace={workspace}
        onUpdate={triggerUpdate}
        onResetWorkspace={handleResetSimulation}
        onNewProject={() => { setSaveLoadMode('new'); setSaveLoadOpen(true); }}
        onOpenProject={() => { setSaveLoadMode('load'); setSaveLoadOpen(true); }}
        onSaveProject={() => { setSaveLoadMode('save'); setSaveLoadOpen(true); }}
        isSimulating={isSimulating}
        onToggleSimulation={() => setIsSimulating(!isSimulating)}
      />

      {/* 2. Workspace Host: Loads exactly one workspace layout from registry */}
      <main className="flex-1 flex overflow-hidden relative" id="workspace-host-container">
        {WorkspaceComponent ? (
          <WorkspaceComponent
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
          />
        ) : (
          <div className="flex-1 flex items-center justify-center text-slate-400 gap-2">
            <Info className="text-cyan-400" size={20} />
            <span>Workspace {activeWorkspace} not registered in engineering library.</span>
          </div>
        )}
      </main>

      {/* 3. Permanent Application Shell: Global Status Bar */}
      <StatusBar
        workspace={workspace}
        cursorPosition={{ x: 0, y: 0 }}
        selectedComponentName={selectedComponent ? selectedComponent.name : null}
        isSimulating={isSimulating}
        projectName={projectName}
      />

      {/* 4. Permanent Application Shell: Project Management dialogs */}
      <SaveLoadDialog
        workspace={workspace}
        isOpen={saveLoadOpen}
        mode={saveLoadMode}
        onClose={() => setSaveLoadOpen(false)}
        onUpdate={triggerUpdate}
        projectName={projectName}
        onProjectNameChange={setProjectName}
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
