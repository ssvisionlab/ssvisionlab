import React, { useState } from 'react';
import { WorkspaceContextData } from '../../core/workspace/WorkspaceRegistry';
import { LeftSidebar } from '../panels/LeftSidebar';
import { RightSidebar } from '../panels/RightSidebar';
import { WorkspaceView } from '../../editor/workspace/WorkspaceView';
import { BottomConsole } from '../panels/BottomConsole';
import { DeleteComponentCommand } from '../../editor/commands/Command';
import { Component } from '../../electronics/component/Component';
import { useWorkspaceManager } from '../../core/services/WorkspaceContext';
import { 
  Play, 
  Square, 
  RotateCcw, 
  SkipForward, 
  Eye, 
  EyeOff, 
  Sliders, 
  Clock, 
  MousePointer,
  Cable
} from 'lucide-react';

export const LogicSimulationWorkspace: React.FC<WorkspaceContextData> = ({
  workspace,
  registry,
  assetLoader,
  updateTrigger,
  triggerUpdate,
  isSimulating,
  setIsSimulating,
  selectedComponent,
  setSelectedComponent
}) => {
  const { activeWorkspace, layouts, updateLayout } = useWorkspaceManager();
  const currentLayout = layouts[activeWorkspace];

  const propertyPanelWidth = currentLayout.propertyPanelWidth;
  const sidebarWidth = currentLayout.sidebarWidth;
  const bottomPanelHeight = currentLayout.bottomPanelHeight;
  const isBottomOpen = currentLayout.isBottomOpen;

  const setPropertyPanelWidth = (width: number) => {
    updateLayout(activeWorkspace, { propertyPanelWidth: width });
  };
  const setSidebarWidth = (width: number) => {
    updateLayout(activeWorkspace, { sidebarWidth: width });
  };
  const setBottomPanelHeight = (height: number) => {
    updateLayout(activeWorkspace, { bottomPanelHeight: height });
  };
  const setIsBottomOpen = (open: boolean) => {
    updateLayout(activeWorkspace, { isBottomOpen: open });
  };

  const [clockFreq, setClockFreq] = useState<number>(10); // Hz
  const [activeInspectorTab, setActiveInspectorTab] = useState<'properties' | 'inspector'>('properties');

  const currentTool = (workspace as any).currentTool;

  const setSelectMode = () => {
    (workspace as any).currentTool = null;
    workspace.emit('toolChange' as any, { tool: null });
    triggerUpdate();
  };

  const setWireMode = () => {
    (workspace as any).currentTool = 'wire';
    workspace.emit('toolChange' as any, { tool: 'wire' });
    triggerUpdate();
  };

  // Panel Resizing Handlers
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

  const handleStepSimulation = () => {
    // Single step evaluation
    workspace.emit('stateRestore', { reason: 'simulation_step' });
    triggerUpdate();
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden text-slate-100 bg-[#0b0f19]" id="logic-simulation-workspace-root">
      
      {/* Logic-Specific High-Density Toolbar */}
      <div className="h-12 bg-[#090d15] border-b border-[#1e293b]/80 flex items-center justify-between px-4 select-none">
        
        {/* Left Side: Gate Execution Controls & Simulation Speed */}
        <div className="flex items-center space-x-2">
          
          <div className="flex items-center bg-[#101520] px-1 py-1 rounded-lg border border-[#1e293b] gap-0.5">
            <button
              onClick={handleToggleSimulation}
              className={`p-1.5 rounded flex items-center gap-1.5 text-xs font-bold transition-all cursor-pointer border-none ${
                isSimulating 
                  ? 'bg-rose-500 hover:bg-rose-600 text-white shadow-md' 
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-md'
              }`}
            >
              {isSimulating ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
              <span>{isSimulating ? 'Stop' : 'Run Sim'}</span>
            </button>

            <button
              onClick={handleStepSimulation}
              disabled={!isSimulating}
              className={`p-1.5 rounded flex items-center text-[#94a3b8] transition-all border-none ${
                !isSimulating ? 'text-slate-700 cursor-not-allowed bg-transparent' : 'hover:bg-[#1e293b] hover:text-slate-100 cursor-pointer bg-transparent'
              }`}
              title="Step Clock Cycle (F)"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={() => {
                workspace.reset();
                triggerUpdate();
              }}
              className="p-1.5 rounded flex items-center text-[#94a3b8] hover:bg-[#1e293b] hover:text-slate-100 transition-all cursor-pointer border-none bg-transparent"
              title="Reset Circuit"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="h-4 w-px bg-[#1e293b]/80" />

          {/* Clock Rate slider */}
          <div className="flex items-center gap-2 bg-[#101520] px-2.5 py-1.5 rounded-lg border border-[#1e293b] text-xs">
            <Clock className="w-3.5 h-3.5 text-cyan-400" />
            <span className="font-mono text-[10px] text-slate-400 font-semibold uppercase">Freq:</span>
            <input 
              type="range" 
              min="1" 
              max="50" 
              value={clockFreq}
              onChange={(e) => setClockFreq(Number(e.target.value))}
              className="w-16 accent-cyan-500 cursor-pointer h-1 bg-slate-800 rounded-lg appearance-none"
            />
            <span className="font-mono text-[11px] text-cyan-400 font-bold w-10">{clockFreq}Hz</span>
          </div>

          <div className="h-4 w-px bg-[#1e293b]/80" />

          {/* Tool Modes Selector */}
          <div className="flex items-center space-x-1 bg-[#101520] p-1 rounded-lg border border-[#1e293b]">
            <button
              onClick={setSelectMode}
              className={`p-1.5 rounded flex items-center space-x-1 text-xs font-medium transition-all cursor-pointer border-none ${
                !currentTool || currentTool === 'select'
                  ? 'bg-cyan-950/40 text-cyan-400 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-slate-200 bg-transparent'
              }`}
              title="Select Component (Esc)"
            >
              <MousePointer className="w-3.5 h-3.5" />
              <span className="text-[11px] font-sans">Select</span>
            </button>

            <button
              onClick={setWireMode}
              className={`p-1.5 rounded flex items-center space-x-1 text-xs font-medium transition-all cursor-pointer border-none ${
                currentTool === 'wire'
                  ? 'bg-cyan-950/40 text-cyan-400 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-slate-200 bg-transparent'
              }`}
              title="Route Connection Wire (W)"
            >
              <Cable className="w-3.5 h-3.5" />
              <span className="text-[11px] font-sans">Wire Tool</span>
            </button>
          </div>

        </div>

        {/* Right Side: Grid toggling and diagnostics */}
        <div className="flex items-center gap-2">
          {/* Status badge */}
          <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[10px] font-bold font-mono tracking-wider transition-all duration-300 ${
            isSimulating
              ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-400'
              : 'bg-slate-950/40 border-slate-800 text-slate-500'
          }`}>
            <span className={`w-1 h-1 rounded-full ${isSimulating ? 'bg-emerald-500 animate-ping' : 'bg-slate-600'}`} />
            <span>{isSimulating ? 'SOLVER ACTIVE' : 'SOLVER IDLE'}</span>
          </div>

          <button
            onClick={() => {
              workspace.grid.setVisible(!workspace.grid.visible);
              triggerUpdate();
            }}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-all cursor-pointer ${
              workspace.grid.visible 
                ? 'bg-cyan-950/30 border-cyan-500/30 text-cyan-400' 
                : 'bg-[#141b27]/40 border-[#1e293b] text-[#64748b] hover:text-slate-300'
            }`}
          >
            {workspace.grid.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span className="text-[11px]">Grid</span>
          </button>
        </div>

      </div>

      <div className="flex-1 flex overflow-hidden relative">
        {/* Left Component Library (Will dynamically filter to Digital/Logic because activeWorkspace is logic_simulation) */}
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
            onCursorMove={() => {}}
            updateTrigger={updateTrigger}
            onUpdate={triggerUpdate}
          />

          {/* Bottom Logic Waveform/Console Drawer */}
          {isBottomOpen && (
            <BottomConsole
              height={bottomPanelHeight}
              onResize={setBottomPanelHeight}
              onClose={() => setIsBottomOpen(false)}
              workspace={workspace}
            />
          )}
        </div>

        {/* Resizer Handle Right */}
        <div
          onMouseDown={handleSidebarResize}
          className="w-1 cursor-col-resize hover:bg-cyan-500/50 bg-[#1e293b]/40 border-l border-[#1e293b]/80 transition-colors z-10"
        />

        {/* Right Side: Properties & Logic Inspector */}
        <div className="flex flex-col border-l border-[#1e293b]/80 bg-[#090d14]" style={{ width: sidebarWidth }}>
          <div className="h-9 bg-[#0b0f19] border-b border-[#1e293b]/60 flex items-center px-1 shrink-0">
            <button
              onClick={() => setActiveInspectorTab('properties')}
              className={`flex-1 text-center py-1.5 text-[10px] font-bold uppercase tracking-wider transition-all border-none cursor-pointer ${
                activeInspectorTab === 'properties' ? 'text-cyan-400 border-b-2 border-cyan-400 bg-[#101520]/60' : 'text-slate-500 hover:text-slate-300 bg-transparent'
              }`}
            >
              Properties
            </button>
            <button
              onClick={() => setActiveInspectorTab('inspector')}
              className={`flex-1 text-center py-1.5 text-[10px] font-bold uppercase tracking-wider transition-all border-none cursor-pointer ${
                activeInspectorTab === 'inspector' ? 'text-emerald-400 border-b-2 border-emerald-400 bg-[#101520]/60' : 'text-slate-500 hover:text-slate-300 bg-transparent'
              }`}
            >
              Logic Inspector
            </button>
          </div>

          <div className="flex-1 overflow-y-auto">
            {activeInspectorTab === 'properties' ? (
              <RightSidebar
                workspace={workspace}
                selectedComponent={selectedComponent}
                onDeleteComponent={handleDeleteComponent}
                onUpdate={triggerUpdate}
                width={sidebarWidth}
              />
            ) : (
              <div className="p-4 flex flex-col gap-4">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-400 uppercase tracking-wide">
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Interactive Logic Debugger</span>
                </div>
                {selectedComponent ? (
                  <div className="bg-[#101622] rounded-lg border border-[#1e293b]/80 p-3.5 flex flex-col gap-3">
                    <div className="border-b border-[#1e293b]/60 pb-2">
                      <div className="text-xs font-bold text-slate-100 font-sans">{selectedComponent.name}</div>
                      <div className="text-[10px] font-mono text-slate-500 mt-0.5">ID: {selectedComponent.id}</div>
                    </div>

                    <div className="flex flex-col gap-2">
                      <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">Pin Logic States:</div>
                      {selectedComponent.pins?.map((pin: any, idx: number) => {
                        const pinVal = pin.value !== undefined ? pin.value : (selectedComponent.properties?.on ? 1 : 0);
                        return (
                          <div key={idx} className="flex justify-between items-center text-xs font-mono bg-[#0b0f15] py-1.5 px-2.5 rounded border border-[#1e293b]/40">
                            <span className="text-slate-400">{pin.name}</span>
                            <div className="flex items-center gap-1.5">
                              <span className={`w-2 h-2 rounded-full ${pinVal ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]' : 'bg-slate-700'}`} />
                              <span className={pinVal ? 'text-emerald-400 font-bold' : 'text-slate-500'}>
                                {pinVal ? 'HIGH (1)' : 'LOW (0)'}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-500 text-center py-8 italic bg-[#101622]/40 rounded-lg border border-dashed border-[#1e293b]/60 font-sans">
                    Select a component on the canvas to inspect real-time logic node voltages.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

      </div>
    </div>
  );
};
