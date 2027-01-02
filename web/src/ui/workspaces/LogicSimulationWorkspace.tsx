import React, { useState } from 'react';
import { WorkspaceContextData } from '../../core/registry/WorkspaceRegistry';
import { WorkspaceView } from '../../editor/workspace/WorkspaceView';
import { BottomConsole, type BottomConsoleTab } from '../panels/BottomConsole';
import { Component } from '../../electronics/component/Component';
import { SimulationKernel } from '../../electronics/simulation/SimulationKernel';
import { useWindowMouseDrag } from '../hooks/useWindowMouseDrag';
import { DerivationBottomPlayer, DerivationParametersPanel } from '../panels/DerivationWorkspaceDock';
import { LeftSidebar } from '../panels/LeftSidebar';
import { openLabDock } from '../panels/labInstrumentsStore';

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
  const [rightSidebarWidth, setRightSidebarWidth] = useState(380);
  const [isDesktopRightOpen, setIsDesktopRightOpen] = useState(
    () => typeof window === 'undefined' || window.innerWidth >= 1100
  );
  const [isMobileRightOpen, setIsMobileRightOpen] = useState(false);
  const [isDesktopPartsOpen, setIsDesktopPartsOpen] = useState(
    () => typeof window === 'undefined' || window.innerWidth >= 1280
  );
  const [isMobilePartsOpen, setIsMobilePartsOpen] = useState(false);
  const [rightPanelTab, setRightPanelTab] = useState<'simulation' | 'instruments'>('simulation');
  const [simDefaultTab, setSimDefaultTab] = useState<BottomConsoleTab>('simulation');
  const attachResizeListeners = useWindowMouseDrag();

  React.useEffect(() => {
    if (isSimulating) {
      setSimDefaultTab('simulation');
      setRightPanelTab('simulation');
      setIsDesktopRightOpen(true);
    }
  }, [isSimulating]);

  React.useEffect(() => {
    const unsubParts = workspace.addEventListener('toggleExplorerPanel' as any, (e: any) => {
      const explicitOpen = typeof e?.details?.open === 'boolean' ? e.details.open : null;
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        setIsMobilePartsOpen((previous) => (explicitOpen === null ? !previous : explicitOpen));
      } else {
        setIsDesktopPartsOpen((previous) => (explicitOpen === null ? !previous : explicitOpen));
      }
    });
    const unsubTool = workspace.addEventListener('toolChange' as any, (e: any) => {
      const tool = e?.details?.tool;
      if (tool && tool !== 'select' && tool !== 'wire' && tool !== 'junction') {
        setIsMobilePartsOpen(false);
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
      if (tab === 'simulation' || tab === 'netlist' || tab === 'problems' || tab === 'console' || tab === 'analyzer' || tab === 'uart') {
        setSimDefaultTab(tab);
        setRightPanelTab('simulation');
      }
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        setIsMobileRightOpen(true);
      } else {
        setIsDesktopRightOpen(true);
      }
    });
    const unsubToggleBottom = workspace.addEventListener('toggleBottomPanel' as any, () => {
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        setIsMobileRightOpen((prev) => !prev);
      } else {
        setIsDesktopRightOpen((prev) => !prev);
      }
    });
    return () => {
      unsubParts();
      unsubTool();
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
      setRightPanelTab('simulation');
      setIsDesktopRightOpen(true);
    }
  };

  const handleStepSimulation = () => {
    SimulationKernel.getInstance().step();
    workspace.emit('stateRestore', { reason: 'simulation_step' });
    setSimDefaultTab('simulation');
    setRightPanelTab('simulation');
    setIsDesktopRightOpen(true);
    triggerUpdate();
  };

  const handleResetAll = () => {
    SimulationKernel.getInstance().reset();
    workspace.reset();
    triggerUpdate();
  };

  const handleToggleRightSlide = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsMobileRightOpen((prev) => !prev);
    } else {
      setIsDesktopRightOpen((prev) => !prev);
    }
  };

  const handleRightResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = rightSidebarWidth;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const dx = moveEvent.clientX - startX;
      setRightSidebarWidth(Math.max(300, Math.min(580, startWidth - dx)));
    };

    attachResizeListeners(onMouseMove);
  };

  const handleTogglePartsSlide = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setIsMobilePartsOpen((prev) => !prev);
    } else {
      setIsDesktopPartsOpen((prev) => !prev);
    }
  };

  const handleOpenComponentLibrary = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setIsMobilePartsOpen(true);
    } else {
      setIsDesktopPartsOpen(true);
    }
  };

  const renderRightSimPanel = (onClosePanel: () => void) => (
    <div
      className="flex flex-col h-full bg-[#0b0f19] border-l border-[#1e293b] overflow-hidden"
      style={{ width: rightSidebarWidth }}
    >
      <div className="h-9 shrink-0 flex items-center gap-1 border-b border-[#1e293b] bg-[#080c16] px-2">
        <button
          type="button"
          data-testid="right-panel-simulation-tab"
          aria-pressed={rightPanelTab === 'simulation'}
          onClick={() => setRightPanelTab('simulation')}
          className={`h-7 px-2.5 rounded-md text-[10px] font-bold uppercase tracking-wider border cursor-pointer ${
            rightPanelTab === 'simulation'
              ? 'bg-[#162038] border-cyan-400/40 text-cyan-300'
              : 'bg-transparent border-transparent text-slate-400 hover:text-white'
          }`}
        >
          Simulation
        </button>
        <button
          type="button"
          data-testid="right-panel-instruments-tab"
          aria-pressed={rightPanelTab === 'instruments'}
          onClick={() => {
            setRightPanelTab('instruments');
            openLabDock('cro');
          }}
          className={`h-7 px-2.5 rounded-md text-[10px] font-bold uppercase tracking-wider border cursor-pointer ${
            rightPanelTab === 'instruments'
              ? 'bg-[#162038] border-amber-400/40 text-amber-300'
              : 'bg-transparent border-transparent text-slate-400 hover:text-white'
          }`}
        >
          Bench Instruments
        </button>
        <button
          type="button"
          aria-label="Close simulation panel"
          onClick={onClosePanel}
          className="ml-auto w-7 h-7 rounded-md text-slate-500 hover:text-white hover:bg-[#172033] border-none bg-transparent cursor-pointer"
        >
          ×
        </button>
      </div>
      <div className="flex-1 min-h-0 overflow-hidden">
        {rightPanelTab === 'instruments' ? (
          <div className="h-full flex flex-col items-center justify-center gap-2 px-5 text-center">
            <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-amber-300">
              Bench instruments docked below
            </span>
            <span className="max-w-[300px] text-[10px] leading-relaxed text-slate-400">
              Instruments keep their faceplate proportions in the bottom dock. Select the PSU, signal generator, scope, logic analyzer, DMM, or probe there; wire source pins directly on the canvas.
            </span>
            <button
              type="button"
              data-testid="open-component-library"
              onClick={handleOpenComponentLibrary}
              className="mt-1 h-8 px-3 rounded-md border border-cyan-500/40 bg-cyan-500/10 text-[10px] font-bold text-cyan-200 hover:bg-cyan-500/20 cursor-pointer"
            >
              Open Component Library
            </button>
          </div>
        ) : (
          <BottomConsole
            dock="right"
            width={rightSidebarWidth}
            onClose={onClosePanel}
            workspace={workspace}
            defaultTab={simDefaultTab}
            isSimulating={isSimulating}
            onToggleSimulation={handleToggleSimulation}
            onStepSimulation={handleStepSimulation}
            onResetWorkspace={handleResetAll}
          />
        )}
      </div>
    </div>
  );

  return (
    <div
      className="flex-1 flex flex-col overflow-hidden text-slate-100 bg-[#060a13]"
      id="logic-simulation-workspace-root"
    >
      <div className="flex-1 flex overflow-hidden relative min-h-0">
        {isDesktopPartsOpen && (
          <div
            className="hidden lg:flex h-full shrink-0 border-r border-[#1e293b] bg-[#090e1a]"
            data-testid="desktop-parts-sidebar"
            style={{ width: 300 }}
          >
            <LeftSidebar workspace={workspace} registry={registry} width={300} />
          </div>
        )}

        {/* Full-Height Simulation Canvas (no bottom panel in Sim mode) */}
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
            isRightOpen={isDesktopRightOpen || isMobileRightOpen}
            onToggleRightSlide={handleToggleRightSlide}
            onToggleLeftSlide={handleTogglePartsSlide}
            isBottomOpen={false}
            panelPosition="right"
            workspaceMode="simulation"
          />
        </div>

        {isMobilePartsOpen && (
          <>
            <div
              className="lg:hidden absolute inset-0 bg-slate-950/60 backdrop-blur-[1px] z-30"
              onClick={() => setIsMobilePartsOpen(false)}
            />
            <div
              data-testid="mobile-parts-drawer"
              className="lg:hidden absolute inset-y-0 left-0 z-40 w-[296px] max-w-[88vw] flex flex-col bg-[#090e1a] border-r border-[#1d2840] shadow-2xl"
            >
              <LeftSidebar
                workspace={workspace}
                registry={registry}
                width={296}
                side="left"
                onClose={() => setIsMobilePartsOpen(false)}
              />
            </div>
          </>
        )}

        {/* Docked Side Parameters & Step Flow Checklist Panel */}
        <DerivationParametersPanel workspace={workspace} />

        {/* Desktop Unified Right Simulation Panel (Read-Only Telemetry + Virtual Instruments + Sim Console) */}
        {isDesktopRightOpen && (
          <div className="hidden md:flex h-full shrink-0" data-testid="desktop-simulation-right-slide">
            <div
              onMouseDown={handleRightResize}
              className="w-1 cursor-col-resize hover:bg-cyan-500/50 bg-[#1e293b]/40 border-l border-[#1e293b]/80 transition-colors z-10"
            />
            {renderRightSimPanel(() => setIsDesktopRightOpen(false))}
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
              className="md:hidden absolute inset-y-0 right-0 z-40 flex h-full max-w-[92vw] shadow-2xl"
            >
              {renderRightSimPanel(() => setIsMobileRightOpen(false))}
            </div>
          </>
        )}
      </div>
      {rightPanelTab === 'instruments' && (
        <div
          data-testid="bench-instrument-bottom-dock"
          className="w-full min-w-0 shrink-0 border-t border-[#1e293b]"
        >
          <DerivationBottomPlayer
            workspace={workspace}
            dock="bottom"
            onOpenComponentLibrary={handleOpenComponentLibrary}
          />
        </div>
      )}
    </div>
  );
};
