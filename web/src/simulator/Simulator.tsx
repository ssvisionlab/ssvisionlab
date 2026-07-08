import React, { useEffect, useMemo, useState } from 'react';
import { ComponentRegistry } from '../core/registry/ComponentRegistry';
import { AssetLoader } from '../core/assets/AssetLoader';
import { PinManager } from '../core/pin/PinManager';
import { ComponentManager } from '../core/component/ComponentManager';
import { ComponentRenderer } from '../core/render/ComponentRenderer';
import { Workspace, DeleteComponentCommand, ProjectSerializer, PlaceWireCommand } from '../core/workspace';
import { Component } from '../core/component/Component';

// Shell UI Parts
import { MenuBar } from './components/MenuBar';
import { RightSidebar } from './components/RightSidebar';
import { LeftSidebar } from './components/LeftSidebar';
import { WorkspaceView } from './components/WorkspaceView';
import { BottomConsole } from './components/BottomConsole';
import { StatusBar } from './components/StatusBar';
import { SaveLoadDialog } from './components/SaveLoadDialog';

import { ComponentDefinitionLoader } from '../core/registry/ComponentDefinitionLoader';

// Empty mock simulation constructor class mapping (SOLID requirement)
class MockSimulation {
  constructor(public readonly component: any) {}
}

// Double-directed BFS passive circuit solver determining polar LED status
function solvePassiveCircuit(components: Component[], wires: any[]): Set<string> {
  const adj = new Map<string, string[]>();

  const addEdge = (u: string, v: string) => {
    u = u.toUpperCase();
    v = v.toUpperCase();
    if (!adj.has(u)) adj.set(u, []);
    if (!adj.has(v)) adj.set(v, []);
    adj.get(u)!.push(v);
  };

  // 1. Connect wires (undirected/bidirectional edges between pins)
  wires.forEach(w => {
    const pinA = `${w.from}_${w.fromPin}`;
    const pinB = `${w.to}_${w.toPin}`;
    addEdge(pinA, pinB);
    addEdge(pinB, pinA);
  });

  // 2. Connect internally through components
  components.forEach(comp => {
    if (comp.definitionId === 'resistor') {
      addEdge(`${comp.id}_p1`, `${comp.id}_p2`);
      addEdge(`${comp.id}_p2`, `${comp.id}_p1`);
    } else if (comp.definitionId === 'switch') {
      if (comp.properties.closed) {
        addEdge(`${comp.id}_p1`, `${comp.id}_p2`);
        addEdge(`${comp.id}_p2`, `${comp.id}_p1`);
      }
    } else if (comp.definitionId === 'led') {
      // LEDs only conduct from Anode to Cathode (forward biased)
      const anodeKey = `${comp.id}_anode`.toUpperCase();
      const cathodeKey = `${comp.id}_cathode`.toUpperCase();
      if (!adj.has(anodeKey)) adj.set(anodeKey, []);
      adj.get(anodeKey)!.push(cathodeKey);
    }
  });

  // 3. Traversal from Batteries to check closed loops
  const batteries = components.filter(c => c.definitionId === 'battery');
  const onLeds = new Set<string>();

  batteries.forEach(bat => {
    const posStart = `${bat.id}_positive`.toUpperCase();
    const negTarget = `${bat.id}_negative`.toUpperCase();

    // BFS 1: Find all pins reachable from Battery +
    const reachableFromPos = new Set<string>();
    const queuePos: string[] = [posStart];
    reachableFromPos.add(posStart);

    while (queuePos.length > 0) {
      const curr = queuePos.shift()!;
      const neighbors = adj.get(curr) || [];
      neighbors.forEach(n => {
        if (!reachableFromPos.has(n)) {
          reachableFromPos.add(n);
          queuePos.push(n);
        }
      });
    }

    // BFS 2: Backwards BFS from Battery - to find all pins that can reach Battery -
    const revAdj = new Map<string, string[]>();
    for (const [u, neighbors] of adj.entries()) {
      neighbors.forEach(v => {
        if (!revAdj.has(v)) revAdj.set(v, []);
        revAdj.get(v)!.push(u);
      });
    }

    const reachableToNeg = new Set<string>();
    const queueNeg: string[] = [negTarget];
    reachableToNeg.add(negTarget);

    while (queueNeg.length > 0) {
      const curr = queueNeg.shift()!;
      const neighbors = revAdj.get(curr) || [];
      neighbors.forEach(n => {
        if (!reachableToNeg.has(n)) {
          reachableToNeg.add(n);
          queueNeg.push(n);
        }
      });
    }

    // LED is ON if anode is reachable from Battery+ and cathode can reach Battery-
    components.forEach(comp => {
      if (comp.definitionId === 'led') {
        const anodeKey = `${comp.id}_anode`.toUpperCase();
        const cathodeKey = `${comp.id}_cathode`.toUpperCase();
        if (reachableFromPos.has(anodeKey) && reachableToNeg.has(cathodeKey)) {
          onLeds.add(comp.id);
        }
      }
    });
  });

  return onLeds;
}

export const Simulator: React.FC = () => {
  // 1. Initialize core engines once
  const { workspace, registry, assetLoader } = useMemo(() => {
    const reg = new ComponentRegistry();
    const loader = new AssetLoader();
    const pin = new PinManager();
    const comp = new ComponentManager(reg, loader, pin);
    const render = new ComponentRenderer();
    const ws = new Workspace(comp, render);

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
    } catch (err) {
      console.error('Error loading component library definitions:', err);
    }

    return {
      registry: reg,
      assetLoader: loader,
      pinManager: pin,
      componentManager: comp,
      componentRenderer: render,
      workspace: ws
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
          endPin: pinB.name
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

    // 2. Solve circuit state
    if (!isSimulating) {
      components.forEach(comp => {
        if (comp.definitionId === 'led') {
          comp.properties.on = false;
        }
      });
    } else {
      const ledsOn = solvePassiveCircuit(components, wires);
      components.forEach(comp => {
        if (comp.definitionId === 'led') {
          comp.properties.on = ledsOn.has(comp.id);
        }
      });
    }

    // Force canvas refresh
    workspace.emit('stateRestore', { reason: 'simulation' });
  }, [isSimulating, updateTrigger, workspace]);

  return (
    <div className="flex flex-col h-screen overflow-hidden text-slate-100 bg-[#0b0f19]">
      {/* Top Menu Bar */}
      <MenuBar
        workspace={workspace}
        onUpdate={triggerUpdate}
        onResetWorkspace={() => { workspace.reset(); triggerUpdate(); }}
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
