import React, { useMemo, useState } from 'react';
import {
  Activity,
  Cpu,
  Lightbulb,
  Play,
  Power,
  RotateCcw,
  SkipForward,
  Square,
  ToggleLeft,
  ToggleRight,
  X,
  Zap,
} from 'lucide-react';
import { WorkspaceContextData } from '../../core/registry/WorkspaceRegistry';
import { WorkspaceView } from '../../editor/workspace/WorkspaceView';
import { BottomConsole, type BottomConsoleTab } from '../panels/BottomConsole';
import { RightSidebar } from '../panels/RightSidebar';
import { Component } from '../../electronics/component/Component';
import { SimulationKernel } from '../../electronics/simulation/SimulationKernel';
import {
  isSwitchClosed,
  isSwitchDefinitionId,
  toggleSwitchComponent,
} from '../../electronics/electrical/realWorldSpecs';
import { buildComponentLabelMap } from '../../editor/workspace/schematicAnnotations';

export const LogicSimulationWorkspace: React.FC<WorkspaceContextData> = ({
  workspace,
  registry,
  assetLoader,
  updateTrigger,
  triggerUpdate,
  isSimulating,
  setIsSimulating,
  selectedComponent,
  setSelectedComponent,
}) => {
  const [bottomPanelHeight, setBottomPanelHeight] = useState(220);
  const [rightSidebarWidth, setRightSidebarWidth] = useState(280);
  const [isDesktopLeftOpen, setIsDesktopLeftOpen] = useState(true);
  const [isMobileLeftOpen, setIsMobileLeftOpen] = useState(false);
  const [isDesktopRightOpen, setIsDesktopRightOpen] = useState(false);
  const [isMobileRightOpen, setIsMobileRightOpen] = useState(false);
  const [isDesktopBottomOpen, setIsDesktopBottomOpen] = useState(true);
  const [isMobileBottomOpen, setIsMobileBottomOpen] = useState(false);
  const [simDefaultTab, setSimDefaultTab] = useState<BottomConsoleTab>('simulation');

  React.useEffect(() => {
    if (isSimulating) {
      setSimDefaultTab('simulation');
      setIsDesktopBottomOpen(true);
    }
  }, [isSimulating]);

  React.useEffect(() => {
    const unsubExplorer = workspace.addEventListener('toggleExplorerPanel' as any, (e: any) => {
      const explicitOpen = typeof e?.details?.open === 'boolean' ? e.details.open : null;
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        setIsMobileLeftOpen((prev) => (explicitOpen !== null ? explicitOpen : !prev));
      } else {
        setIsDesktopLeftOpen((prev) => (explicitOpen !== null ? explicitOpen : !prev));
      }
    });
    const unsubInspector = workspace.addEventListener('toggleInspectorPanel' as any, () => {
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        setIsMobileRightOpen((prev) => !prev);
      } else {
        setIsDesktopRightOpen((prev) => !prev);
      }
    });
    const unsubBottomTab = workspace.addEventListener('selectBottomTab' as any, (e: any) => {
      const tab = e?.details?.tab;
      if (tab === 'simulation' || tab === 'netlist' || tab === 'problems' || tab === 'console' || tab === 'analyzer') {
        setSimDefaultTab(tab);
      }
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        setIsMobileBottomOpen(true);
      } else {
        setIsDesktopBottomOpen(true);
      }
    });
    const unsubToggleBottom = workspace.addEventListener('toggleBottomPanel' as any, () => {
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        setIsMobileBottomOpen((prev) => !prev);
      } else {
        setIsDesktopBottomOpen((prev) => !prev);
      }
    });
    return () => {
      unsubExplorer();
      unsubInspector();
      unsubBottomTab();
      unsubToggleBottom();
    };
  }, [workspace]);

  const handleSelectComponent = (comp: Component | null) => {
    setSelectedComponent(comp);
    if (comp) {
      setIsDesktopRightOpen(true);
    }
    triggerUpdate();
  };

  const hasSelection = Boolean(
    selectedComponent ||
      workspace.selection.selectedComponentIds.length > 0 ||
      workspace.selectedWireId
  );

  React.useEffect(() => {
    if (hasSelection) {
      setIsDesktopRightOpen(true);
    }
  }, [hasSelection]);

  const handleToggleSimulation = () => {
    const nextState = !isSimulating;
    setIsSimulating(nextState);
    if (nextState) {
      setSimDefaultTab('simulation');
      setIsDesktopBottomOpen(true);
    }
  };

  const handleStepSimulation = () => {
    SimulationKernel.getInstance().step();
    workspace.emit('stateRestore', { reason: 'simulation_step' });
    setSimDefaultTab('simulation');
    setIsDesktopBottomOpen(true);
    triggerUpdate();
  };

  const handleResetAll = () => {
    SimulationKernel.getInstance().reset();
    workspace.reset();
    triggerUpdate();
  };

  const handleToggleLeftSlide = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsMobileLeftOpen((prev) => !prev);
    } else {
      setIsDesktopLeftOpen((prev) => !prev);
    }
  };

  const handleToggleRightSlide = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsMobileRightOpen((prev) => !prev);
    } else {
      setIsDesktopRightOpen((prev) => !prev);
    }
  };

  const handleToggleBottomSlide = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsMobileBottomOpen((prev) => !prev);
    } else {
      setIsDesktopBottomOpen((prev) => !prev);
    }
  };

  const handleRightResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = rightSidebarWidth;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const dx = moveEvent.clientX - startX;
      setRightSidebarWidth(Math.max(200, Math.min(440, startWidth - dx)));
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const components = workspace.componentManager.getAllComponents();
  const labelMap = useMemo(() => buildComponentLabelMap(components), [components, updateTrigger]);

  const interactiveControls = useMemo(
    () =>
      components.filter((comp) => {
        const def = comp.definitionId.toLowerCase();
        return (
          isSwitchDefinitionId(def) ||
          def.includes('relay') ||
          def.includes('clock') ||
          def.includes('source') ||
          def.includes('battery') ||
          def.includes('vcc') ||
          def.includes('5v') ||
          def.includes('3v')
        );
      }),
    [components, updateTrigger]
  );

  const liveLoads = useMemo(
    () =>
      components.filter((comp) => {
        const def = comp.definitionId.toLowerCase();
        return (
          def.includes('led') ||
          def.includes('lamp') ||
          def.includes('bulb') ||
          def.includes('motor') ||
          def.includes('buzzer') ||
          def.includes('probe') ||
          def.includes('meter') ||
          def.includes('7seg')
        );
      }),
    [components, updateTrigger]
  );

  const handleOneTapToggle = (comp: Component) => {
    const def = comp.definitionId.toLowerCase();
    if (isSwitchDefinitionId(def)) {
      toggleSwitchComponent(comp);
      SimulationKernel.getInstance().step();
      workspace.emit('stateRestore', { reason: 'switch_toggle' });
      triggerUpdate();
      return;
    }
    workspace.selection.clear();
    workspace.selection.select(comp.id);
    handleSelectComponent(comp);
  };

  const renderLeftControlsContent = (onClose?: () => void) => (
    <div className="w-[264px] h-full bg-[#0f172a] border-r border-[#1e293b] flex flex-col text-slate-200 select-none shrink-0">
      <div className="h-10 px-3 border-b border-[#1e293b] bg-[#0b0f19] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Power className={`w-3.5 h-3.5 shrink-0 ${isSimulating ? 'text-emerald-400' : 'text-cyan-400'}`} />
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-200 truncate">
            Live Controls
          </span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Controls"
            className="w-7 h-7 rounded-md flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 border-none bg-transparent cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Big Child-Friendly Power Bar */}
      <div className="p-2.5 border-b border-[#1e293b] bg-[#0a101d] flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={handleToggleSimulation}
          className={`flex-1 h-10 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 border cursor-pointer transition-colors whitespace-nowrap ${
            isSimulating
              ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200 hover:bg-emerald-500/30'
              : 'bg-cyan-500/15 border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/25'
          }`}
        >
          {isSimulating ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
          <span>{isSimulating ? 'ON' : 'START'}</span>
        </button>
        <button
          type="button"
          onClick={handleStepSimulation}
          aria-label="Step"
          title="Step"
          className="w-10 h-10 rounded-xl bg-[#11192b] border border-[#22304a] text-cyan-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
        >
          <SkipForward className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleResetAll}
          aria-label="Reset"
          title="Reset"
          className="w-10 h-10 rounded-xl bg-[#11192b] border border-[#22304a] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      {/* 1-Tap Controls List */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-3 custom-scrollbar">
        <div>
          <div className="px-1 mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <span>Switches & Power</span>
            <span className="tabular-nums text-slate-500">{interactiveControls.length}</span>
          </div>
          {interactiveControls.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#1e293b] bg-[#0b1120] p-3 text-center text-[11px] text-slate-500">
              No switches or supplies placed yet.
            </div>
          ) : (
            <div className="space-y-1.5">
              {interactiveControls.map((comp) => {
                const isSwitch = isSwitchDefinitionId(comp.definitionId);
                const closed = isSwitchClosed(comp);
                const voltage = typeof comp.properties?.__simVoltage === 'number'
                  ? comp.properties.__simVoltage
                  : typeof comp.properties?.voltage === 'number'
                    ? comp.properties.voltage
                    : undefined;
                const label = labelMap.get(comp.id) || (comp.definition as any)?.displayName || (comp.definition as any)?.name || comp.definitionId;
                return (
                  <button
                    key={comp.id}
                    type="button"
                    onClick={() => handleOneTapToggle(comp)}
                    className={`w-full min-h-[44px] px-2.5 py-2 rounded-xl border flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                      isSwitch && closed
                        ? 'bg-emerald-950/50 border-emerald-500/45 text-emerald-100'
                        : 'bg-[#11192b] border-[#22304a] text-slate-200 hover:bg-[#17223a]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isSwitch ? (
                        closed ? (
                          <ToggleRight className="w-5 h-5 text-emerald-400 shrink-0" />
                        ) : (
                          <ToggleLeft className="w-5 h-5 text-slate-500 shrink-0" />
                        )
                      ) : (
                        <Zap className="w-4 h-4 text-amber-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{label}</div>
                        {voltage !== undefined && (
                          <div className="text-[10px] text-cyan-300 tabular-nums">
                            {Number(voltage).toFixed(2)} V
                          </div>
                        )}
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border shrink-0 ${
                        isSwitch
                          ? closed
                            ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                            : 'bg-slate-800 border-slate-700 text-slate-400'
                          : 'bg-amber-500/15 border-amber-400/30 text-amber-200'
                      }`}
                    >
                      {isSwitch ? (closed ? 'ON' : 'OFF') : 'SRC'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <div className="px-1 mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <span>Outputs & Loads</span>
            <span className="tabular-nums text-slate-500">{liveLoads.length}</span>
          </div>
          {liveLoads.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#1e293b] bg-[#0b1120] p-3 text-center text-[11px] text-slate-500">
              Double-tap any part on the board to check live voltage.
            </div>
          ) : (
            <div className="space-y-1.5">
              {liveLoads.map((comp) => {
                const label = labelMap.get(comp.id) || (comp.definition as any)?.displayName || (comp.definition as any)?.name || comp.definitionId;
                const active = Boolean(comp.properties?.__simActive || comp.properties?.active || (comp.properties?.__simVoltage ?? 0) > 1.2);
                const voltage = typeof comp.properties?.__simVoltage === 'number' ? comp.properties.__simVoltage : 0;
                return (
                  <button
                    key={comp.id}
                    type="button"
                    onClick={() => {
                      workspace.selection.clear();
                      workspace.selection.select(comp.id);
                      handleSelectComponent(comp);
                    }}
                    className={`w-full min-h-[44px] px-2.5 py-2 rounded-xl border flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                      active
                        ? 'bg-amber-950/40 border-amber-500/45 text-amber-100'
                        : 'bg-[#11192b] border-[#22304a] text-slate-200 hover:bg-[#17223a]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Lightbulb className={`w-4 h-4 shrink-0 ${active ? 'text-amber-400' : 'text-slate-500'}`} />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{label}</div>
                        <div className="text-[10px] text-cyan-300 tabular-nums">{voltage.toFixed(2)} V</div>
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border shrink-0 ${
                        active
                          ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                          : 'bg-slate-800 border-slate-700 text-slate-400'
                      }`}
                    >
                      {active ? 'ON' : 'OFF'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="px-3 py-2 border-t border-[#1e293b] bg-[#0b0f19] text-[10px] text-slate-400 flex items-center justify-between shrink-0">
        <span className="flex items-center gap-1">
          <Cpu className="w-3 h-3 text-cyan-400" />
          <span className="tabular-nums">{components.length} parts</span>
        </span>
        <span className="flex items-center gap-1">
          <Activity className="w-3 h-3 text-emerald-400" />
          <span>1-Tap / 2-Tap</span>
        </span>
      </div>
    </div>
  );

  return (
    <div
      className="flex-1 flex flex-col overflow-hidden text-slate-100 bg-[#060a13]"
      id="logic-simulation-workspace-root"
    >
      <div className="flex-1 flex overflow-hidden relative min-h-0">
        {/* Desktop Left Slide (1-Tap Live Controls) */}
        {isDesktopLeftOpen && (
          <div className="hidden md:flex h-full shrink-0" data-testid="desktop-simulation-left-slide">
            {renderLeftControlsContent(() => setIsDesktopLeftOpen(false))}
          </div>
        )}

        {/* Mobile Left Slide Drawer (< md) */}
        {isMobileLeftOpen && (
          <>
            <div
              className="md:hidden absolute inset-0 bg-slate-950/60 backdrop-blur-[1px] z-30"
              onClick={() => setIsMobileLeftOpen(false)}
            />
            <div
              data-testid="mobile-simulation-left-drawer"
              className="md:hidden absolute inset-y-0 left-0 z-40 flex h-full max-w-[85vw] shadow-2xl"
            >
              {renderLeftControlsContent(() => setIsMobileLeftOpen(false))}
            </div>
          </>
        )}

        {/* Center Simulation Canvas + Bottom Console Slide */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          <WorkspaceView
            workspace={workspace}
            registry={registry}
            assetLoader={assetLoader}
            onSelectComponent={handleSelectComponent}
            onCursorMove={() => {}}
            updateTrigger={updateTrigger}
            onUpdate={triggerUpdate}
            isSimulating={isSimulating}
            onToggleSimulation={handleToggleSimulation}
            onStepSimulation={handleStepSimulation}
            onResetWorkspace={handleResetAll}
            isLeftOpen={isDesktopLeftOpen || isMobileLeftOpen}
            onToggleLeftSlide={handleToggleLeftSlide}
            isRightOpen={isDesktopRightOpen || isMobileRightOpen}
            onToggleRightSlide={handleToggleRightSlide}
            isBottomOpen={isDesktopBottomOpen || isMobileBottomOpen}
            onToggleBottomSlide={handleToggleBottomSlide}
            panelPosition="bottom"
            workspaceMode="simulation"
          />

          {/* Desktop Bottom Slide (Simulation, Netlist, Problems, Console, Analyzer) */}
          {isDesktopBottomOpen && (
            <div className="hidden md:block shrink-0" data-testid="desktop-simulation-bottom-slide">
              <BottomConsole
                dock="bottom"
                height={bottomPanelHeight}
                onResize={setBottomPanelHeight}
                onClose={() => setIsDesktopBottomOpen(false)}
                workspace={workspace}
                defaultTab={simDefaultTab}
                isSimulating={isSimulating}
                onToggleSimulation={handleToggleSimulation}
                onStepSimulation={handleStepSimulation}
                onResetWorkspace={handleResetAll}
              />
            </div>
          )}
        </div>

        {/* Desktop Right Slide (Live Component & Voltage Inspector, hideDelete=true) */}
        {isDesktopRightOpen && (
          <div className="hidden md:flex h-full shrink-0" data-testid="desktop-simulation-right-slide">
            <div
              onMouseDown={handleRightResize}
              className="w-1 cursor-col-resize hover:bg-cyan-500/50 bg-[#1e293b]/40 border-l border-[#1e293b]/80 transition-colors z-10"
            />
            <RightSidebar
              workspace={workspace}
              selectedComponent={selectedComponent}
              onDeleteComponent={() => {}}
              onUpdate={triggerUpdate}
              onClose={() => setIsDesktopRightOpen(false)}
              width={rightSidebarWidth}
              hideDelete
            />
          </div>
        )}

        {/* Mobile Right Slide Drawer (< md) */}
        {isMobileRightOpen && (
          <>
            <div
              className="md:hidden absolute inset-0 bg-slate-950/60 backdrop-blur-[1px] z-30"
              onClick={() => setIsMobileRightOpen(false)}
            />
            <div
              data-testid="mobile-simulation-right-drawer"
              className="md:hidden absolute inset-y-0 right-0 z-40 flex h-full max-w-[88vw] shadow-2xl"
            >
              <RightSidebar
                workspace={workspace}
                selectedComponent={selectedComponent}
                onDeleteComponent={() => {}}
                onUpdate={triggerUpdate}
                onClose={() => setIsMobileRightOpen(false)}
                width={rightSidebarWidth}
                hideDelete
              />
            </div>
          </>
        )}

        {/* Mobile Bottom Slide Drawer (< md) */}
        {isMobileBottomOpen && (
          <>
            <div
              className="md:hidden absolute inset-0 bg-slate-950/60 backdrop-blur-[1px] z-30"
              onClick={() => setIsMobileBottomOpen(false)}
            />
            <div
              data-testid="mobile-simulation-bottom-drawer"
              className="md:hidden absolute inset-x-0 bottom-0 z-40 h-[55vh] max-h-[420px] flex flex-col shadow-2xl"
            >
              <BottomConsole
                dock="bottom"
                height={320}
                onClose={() => setIsMobileBottomOpen(false)}
                workspace={workspace}
                defaultTab={simDefaultTab}
                isSimulating={isSimulating}
                onToggleSimulation={handleToggleSimulation}
                onStepSimulation={handleStepSimulation}
                onResetWorkspace={handleResetAll}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
};
