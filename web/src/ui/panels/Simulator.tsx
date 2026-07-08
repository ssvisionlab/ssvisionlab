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
import { DeleteComponentCommand, PlaceWireCommand } from '../../editor/commands/Command';
import { Component } from '../../electronics/component/Component';

// Shell UI Parts
import { MenuBar } from '../components/MenuBar';
import { RightSidebar } from './RightSidebar';
import { LeftSidebar } from './LeftSidebar';
import { WorkspaceView } from '../../editor/workspace/WorkspaceView';
import { BottomConsole } from './BottomConsole';
import { StatusBar } from '../components/StatusBar';
import { SaveLoadDialog } from '../dialogs/SaveLoadDialog';

import { ComponentDefinitionLoader } from '../../electronics/component/ComponentDefinitionLoader';
import { SimulationEngine } from '../../electronics/simulation/SimulationEngine';

// Empty mock simulation constructor class mapping (SOLID requirement)
class MockSimulation {
  constructor(public readonly component: any) {}
}

export const Simulator: React.FC = () => {
  // 1. Initialize core engines once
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

    const defLoader = ComponentDefinitionLoader.getInstance();

    // Load and register unified components from the component definition system
    try {
      const ledDef = defLoader.loadFromFolder('led', MockSimulation);
      reg.registerComponent(ledDef);

      const resistorDef = defLoader.loadFromFolder('resistor', MockSimulation);
      reg.registerComponent(resistorDef);

      const arduinoDef = defLoader.loadFromFolder('arduino_uno', MockSimulation);
      reg.registerComponent(arduinoDef);

      const batteryDef = defLoader.loadFromFolder('battery', MockSimulation);
      reg.registerComponent(batteryDef);

      const switchDef = defLoader.loadFromFolder('switch', MockSimulation);
      reg.registerComponent(switchDef);

      const groundDef = defLoader.loadFromFolder('ground', MockSimulation);
      reg.registerComponent(groundDef);

      const capacitorDef = defLoader.loadFromFolder('capacitor', MockSimulation);
      reg.registerComponent(capacitorDef);

      const diodeDef = defLoader.loadFromFolder('diode', MockSimulation);
      reg.registerComponent(diodeDef);

      const zenerDiodeDef = defLoader.loadFromFolder('zener_diode', MockSimulation);
      reg.registerComponent(zenerDiodeDef);

      const inductorDef = defLoader.loadFromFolder('inductor', MockSimulation);
      reg.registerComponent(inductorDef);

      const potentiometerDef = defLoader.loadFromFolder('potentiometer', MockSimulation);
      reg.registerComponent(potentiometerDef);

      const pushButtonDef = defLoader.loadFromFolder('push_button', MockSimulation);
      reg.registerComponent(pushButtonDef);

      const fuseDef = defLoader.loadFromFolder('fuse', MockSimulation);
      reg.registerComponent(fuseDef);

      const switchSpstDef = defLoader.loadFromFolder('switch_spst', MockSimulation);
      reg.registerComponent(switchSpstDef);
    } catch (err) {
      console.error('Error loading component library definitions:', err);
    }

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

  // 2. State & Render trigger ticks
  const [updateTrigger, setUpdateTrigger] = useState(0);
  const triggerUpdate = () => setUpdateTrigger(prev => prev + 1);

  // Selected Component state
  const [selectedComponent, setSelectedComponent] = useState<Component | null>(null);

  // Panel layout sizes
  const [propertyPanelWidth, setPropertyPanelWidth] = useState(280);
  const [sidebarWidth, setSidebarWidth] = useState(285);
  const [bottomPanelHeight, setBottomPanelHeight] = useState(180);
  const [isBottomOpen, setIsBottomOpen] = useState(false);
  
  // Simulation trigger state
  const [isSimulating, setIsSimulating] = useState(false);

  // Cursor coordinates
  const [cursorPos, setCursorPos] = useState({ x: 0, y: 0 });

  // Project state
  const [projectName, setProjectName] = useState('My Schematic Project');

  // Project save/load dialog states
  const [saveLoadOpen, setSaveLoadOpen] = useState(false);
  const [saveLoadMode, setSaveLoadMode] = useState<'save' | 'load' | 'new'>('save');

  // Check for shared project in URL hash on mount
  useEffect(() => {
    const loadSharedProject = async () => {
      const hash = window.location.hash;
      if (hash && hash.startsWith('#project=')) {
        try {
          const b64 = hash.substring('#project='.length);
          if (b64) {
            const jsonString = decodeURIComponent(atob(b64));
            const data = await ProjectSerializer.deserialize(workspace, jsonString);
            if (data?.metadata?.name) {
              setProjectName(data.metadata.name);
            }
            triggerUpdate();
            // Clear hash so it doesn't re-trigger or pollute URL forever
            window.location.hash = '';
          }
        } catch (err) {
          console.error('Failed to parse shared project from URL:', err);
        }
      }
    };
    const timer = setTimeout(loadSharedProject, 300);
    return () => clearTimeout(timer);
  }, [workspace]);

  // Sync workspace events with React state
  useEffect(() => {
    const unsubHistory = workspace.addEventListener('historyChange', () => {
      triggerUpdate();
    });
    
    const unsubSelection = workspace.addEventListener('selectionChange', (e) => {
      const selectedIds = e.details.selectedIds || [];
      if (selectedIds.length > 0) {
        const comp = workspace.componentManager.getComponent(selectedIds[selectedIds.length - 1]);
        setSelectedComponent(comp || null);
      } else {
        setSelectedComponent(null);
      }
      triggerUpdate();
    });

    const unsubPinSelection = workspace.addEventListener('pinSelectionChange' as any, () => {
      if (workspace.selectedPins.length === 2) {
        const pinA = workspace.selectedPins[0];
        const pinB = workspace.selectedPins[1];
        workspace.clearPinSelection();

        const newWire = {
          id: `wire_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          from: pinA.parentDeviceId,
          fromPin: pinA.name,
          to: pinB.parentDeviceId,
          toPin: pinB.name,
          color: '#10b981',
          startComponentId: pinA.parentDeviceId,
          startPin: pinA.name,
          endComponentId: pinB.parentDeviceId,
          endPin: pinB.name,
          segments: [],
          style: 'solid'
        };

        const cmd = new PlaceWireCommand(workspace, newWire, () => {
          workspace.emit('stateRestore', { reason: 'simulation' });
        });
        workspace.commandManager.execute(cmd);
      }
      triggerUpdate();
    });

    const unsubPinInteraction = workspace.addEventListener('pinInteractionChange' as any, () => {
      triggerUpdate();
    });

    const unsubTool = workspace.addEventListener('toolChange' as any, () => {
      triggerUpdate();
    });

    return () => {
      unsubHistory();
      unsubSelection();
      unsubPinSelection();
      unsubPinInteraction();
      unsubTool();
    };
  }, [workspace]);

  // Handle panel resizing
  const handlePropertyResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = propertyPanelWidth;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const dx = moveEvent.clientX - startX;
      setPropertyPanelWidth(Math.max(180, Math.min(450, startWidth + dx)));
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const handleSidebarResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = sidebarWidth;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const dx = moveEvent.clientX - startX;
      setSidebarWidth(Math.max(180, Math.min(450, startWidth - dx)));
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  // Sync selection with state
  const handleSelectComponent = (comp: Component | null) => {
    setSelectedComponent(comp);
    triggerUpdate();
  };

  const handleDeleteComponent = (id: string) => {
    try {
      const selectedIds = [...workspace.selection.selectedComponentIds];
      const targetIds = (selectedIds.includes(id) || selectedIds.length > 1) ? selectedIds : [id];
      const compsToDelete = targetIds
        .map(cid => workspace.componentManager.getComponent(cid))
        .filter((c): c is Component => !!c);

      if (compsToDelete.length > 0) {
        const cmd = new DeleteComponentCommand(workspace, compsToDelete, handleSelectComponent, triggerUpdate);
        workspace.commandManager.execute(cmd);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleSimulation = () => {
    const nextState = !isSimulating;
    setIsSimulating(nextState);
    if (nextState) {
      setIsBottomOpen(true);
      SimulationEngine.getInstance().run();
    } else {
      SimulationEngine.getInstance().stop();
    }
  };

  // Run simulation solver on updates or simulation toggle
  useEffect(() => {
    const components = workspace.componentManager.getAllComponents();
    const wires = workspace.wireManager ? workspace.wireManager.getWires() : [];

    // 1. Sync pin.setConnected states
    components.forEach(comp => {
      comp.pins.forEach(pin => {
        const isConnected = wires.some(w =>
          (w.from === comp.id && w.fromPin === pin.name) ||
          (w.to === comp.id && w.toPin === pin.name)
        );
        pin.setConnected(isConnected);
      });
    });

    // Rebuild netlist graph and update scheduler
    netlist.rebuild(wires, components as any);
    scheduler.setComponents(components as any);

    // Sync Simulation Context
    const simEngine = SimulationEngine.getInstance();
    simEngine.setContext(workspace);

    // 2. Solve circuit state
    if (!isSimulating) {
      components.forEach(comp => {
        if (comp.definitionId === 'led') {
          comp.properties.on = false;
        }
      });
      scheduler.reset();
      simEngine.stop();
    } else {
      simEngine.solve();
      // Step the scheduler to process clock and component evaluation events if any
      scheduler.step(1000);
    }

    // Force canvas refresh
    workspace.emit('stateRestore', { reason: 'simulation' });
  }, [isSimulating, updateTrigger, workspace, netlist, scheduler]);

  return (
    <div className="flex flex-col h-screen overflow-hidden text-slate-100 bg-[#0b0f19]">
      {/* Top Menu Bar */}
      <MenuBar
        workspace={workspace}
        onUpdate={triggerUpdate}
        onResetWorkspace={() => {
          workspace.reset();
          SimulationEngine.getInstance().reset();
          setIsSimulating(false);
          triggerUpdate();
        }}
        onNewProject={() => { setSaveLoadMode('new'); setSaveLoadOpen(true); }}
        onOpenProject={() => { setSaveLoadMode('load'); setSaveLoadOpen(true); }}
        onSaveProject={() => { setSaveLoadMode('save'); setSaveLoadOpen(true); }}
        isSimulating={isSimulating}
        onToggleSimulation={handleToggleSimulation}
      />

      {/* Main Content Workspace Layout */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Left Side: Component Library */}
        <LeftSidebar
          workspace={workspace}
          registry={registry}
          width={propertyPanelWidth}
        />

        {/* Resizer Handle Left */}
        <div
          onMouseDown={handlePropertyResize}
          className="w-1 cursor-col-resize hover:bg-cyan-500/50 bg-[#1e293b]/40 border-r border-[#1e293b]/80 transition-colors z-10"
        />

        {/* Center Canvas Area */}
        <div className="flex-1 flex flex-col min-w-0">
          <WorkspaceView
            workspace={workspace}
            registry={registry}
            assetLoader={assetLoader}
            onSelectComponent={handleSelectComponent}
            onCursorMove={(x, y) => setCursorPos({ x, y })}
            updateTrigger={updateTrigger}
            onUpdate={triggerUpdate}
          />

          {/* Bottom Diagnostics Panel */}
          {isBottomOpen && (
            <BottomConsole
              height={bottomPanelHeight}
              onResize={setBottomPanelHeight}
              onClose={() => setIsBottomOpen(false)}
            />
          )}
        </div>

        {/* Resizer Handle Right */}
        <div
          onMouseDown={handleSidebarResize}
          className="w-1 cursor-col-resize hover:bg-cyan-500/50 bg-[#1e293b]/40 border-l border-[#1e293b]/80 transition-colors z-10"
        />

        {/* Right Side: Properties Panel */}
        <RightSidebar
          workspace={workspace}
          selectedComponent={selectedComponent}
          onDeleteComponent={handleDeleteComponent}
          onUpdate={triggerUpdate}
          width={sidebarWidth}
        />
      </div>

      {/* Bottom Status Bar */}
      <StatusBar
        workspace={workspace}
        cursorPosition={cursorPos}
        selectedComponentName={selectedComponent ? selectedComponent.name : null}
        isSimulating={isSimulating}
        projectName={projectName}
      />

      {/* Save/Load Overlay Modal */}
      <SaveLoadDialog
        workspace={workspace}
        isOpen={saveLoadOpen}
        mode={saveLoadMode}
        onClose={() => setSaveLoadOpen(false)}
        onUpdate={triggerUpdate}
        projectName={projectName}
        onProjectNameChange={setProjectName}
      />
    </div>
  );
};
