import React, { useState } from 'react';
import { WorkspaceContextData } from '../../core/registry/WorkspaceRegistry';
import { WorkspaceView } from '../../editor/workspace/WorkspaceView';
import { BottomConsole, type BottomConsoleTab } from '../panels/BottomConsole';
import { Component } from '../../electronics/component/Component';
import { SimulationKernel } from '../../electronics/simulation/SimulationKernel';
import { useWindowMouseDrag } from '../hooks/useWindowMouseDrag';
import { DerivationBottomPlayer, DerivationParametersPanel } from '../panels/DerivationWorkspaceDock';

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
  const [isDesktopRightOpen, setIsDesktopRightOpen] = useState(true);
  const [isMobileRightOpen, setIsMobileRightOpen] = useState(false);
  const [simDefaultTab, setSimDefaultTab] = useState<BottomConsoleTab>('simulation');
  const attachResizeListeners = useWindowMouseDrag();

  React.useEffect(() => {
    if (isSimulating) {
      setSimDefaultTab('simulation');
      setIsDesktopRightOpen(true);
    }
  }, [isSimulating]);

  React.useEffect(() => {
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
      setIsDesktopRightOpen(true);
    }
  };

  const handleStepSimulation = () => {
    SimulationKernel.getInstance().step();
    workspace.emit('stateRestore', { reason: 'simulation_step' });
    setSimDefaultTab('simulation');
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

  const renderRightSimPanel = (onClosePanel: () => void) => (
    <div
      className="flex flex-col h-full bg-[#0b0f19] border-l border-[#1e293b] overflow-hidden"
      style={{ width: rightSidebarWidth }}
    >
      {/* Compact Virtual Instruments Launcher (Virtual CRO, Logic Analyzer, Diagnostics, DMM, Probe) */}
      <DerivationBottomPlayer workspace={workspace} dock="side" />

      {/* Simulation Console (Sim, Nets, Issues, Log, Wave) */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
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
      </div>
    </div>
  );

  return (
    <div
      className="flex-1 flex flex-col overflow-hidden text-slate-100 bg-[#060a13]"
      id="logic-simulation-workspace-root"
    >
      <div className="flex-1 flex overflow-hidden relative min-h-0">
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
            isBottomOpen={false}
            panelPosition="right"
            workspaceMode="simulation"
          />
        </div>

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
    </div>
  );
};
