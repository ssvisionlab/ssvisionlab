import React, { useState } from 'react';
import { WorkspaceContextData } from '../../core/registry/WorkspaceRegistry';
import { WorkspaceView } from '../../editor/workspace/WorkspaceView';
import { BottomConsole, type BottomConsoleTab } from '../panels/BottomConsole';
import { Component } from '../../electronics/component/Component';
import { SimulationKernel } from '../../electronics/simulation/SimulationKernel';
import { DerivationBottomPlayer, DerivationParametersPanel } from '../panels/DerivationWorkspaceDock';

export const LogicSimulationWorkspace: React.FC<WorkspaceContextData> = ({
  workspace,
  registry,
  assetLoader,
  updateTrigger,
  triggerUpdate,
  isSimulating,
  setIsSimulating,
  setSelectedComponent,
}) => {
  const [simulationPanelWidth, setSimulationPanelWidth] = useState(340);
  const [isDesktopSimulationPanelOpen, setIsDesktopSimulationPanelOpen] = useState(true);
  const [isMobileSimulationPanelOpen, setIsMobileSimulationPanelOpen] = useState(false);
  const [simDefaultTab, setSimDefaultTab] = useState<BottomConsoleTab>('simulation');

  const openSimulationPanel = React.useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsMobileSimulationPanelOpen(true);
    } else {
      setIsDesktopSimulationPanelOpen(true);
    }
  }, []);

  const toggleSimulationPanel = React.useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsMobileSimulationPanelOpen((prev) => !prev);
    } else {
      setIsDesktopSimulationPanelOpen((prev) => !prev);
    }
  }, []);

  React.useEffect(() => {
    if (isSimulating) {
      setSimDefaultTab('simulation');
      openSimulationPanel();
    }
  }, [isSimulating, openSimulationPanel]);

  React.useEffect(() => {
    const unsubInspector = workspace.addEventListener('toggleInspectorPanel' as any, () => {
      toggleSimulationPanel();
    });
    const unsubBottomTab = workspace.addEventListener('selectBottomTab' as any, (e: any) => {
      const tab = e?.details?.tab;
      if (tab === 'simulation' || tab === 'netlist' || tab === 'problems' || tab === 'console' || tab === 'analyzer' || tab === 'solve') {
        setSimDefaultTab(tab);
      }
      openSimulationPanel();
    });
    const unsubToggleBottom = workspace.addEventListener('toggleBottomPanel' as any, () => {
      toggleSimulationPanel();
    });
    return () => {
      unsubInspector();
      unsubBottomTab();
      unsubToggleBottom();
    };
  }, [openSimulationPanel, toggleSimulationPanel, workspace]);

  const handleSelectComponent = (comp: Component | null) => {
    setSelectedComponent(comp);
    triggerUpdate();
  };

  const handleToggleSimulation = () => {
    const nextState = !isSimulating;
    setIsSimulating(nextState);
    if (nextState) {
      setSimDefaultTab('simulation');
      openSimulationPanel();
    }
  };

  const handleStepSimulation = () => {
    SimulationKernel.getInstance().step();
    workspace.emit('stateRestore', { reason: 'simulation_step' });
    setSimDefaultTab('simulation');
    openSimulationPanel();
    triggerUpdate();
  };

  const handleResetAll = () => {
    SimulationKernel.getInstance().reset();
    workspace.reset();
    triggerUpdate();
  };

  return (
    <div
      className="flex-1 flex flex-col overflow-hidden text-slate-100 bg-[#060a13]"
      id="logic-simulation-workspace-root"
    >
      <div className="flex-1 flex overflow-hidden relative min-h-0">
        {/* Center Simulation Canvas */}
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
            isRightOpen={isDesktopSimulationPanelOpen || isMobileSimulationPanelOpen}
            onToggleRightSlide={toggleSimulationPanel}
            isBottomOpen={isDesktopSimulationPanelOpen || isMobileSimulationPanelOpen}
            onToggleBottomSlide={toggleSimulationPanel}
            panelPosition="right"
            workspaceMode="simulation"
          />

          {/* Docked Non-Overlapping Step-by-Step Derivation Player */}
          <DerivationBottomPlayer workspace={workspace} />
        </div>

        {/* Simulation Dock replaces the unused component inspector */}
        {isDesktopSimulationPanelOpen && (
          <div className="hidden md:flex h-full shrink-0" data-testid="desktop-simulation-right-slide">
            <BottomConsole
              dock="right"
              width={simulationPanelWidth}
              onResizeWidth={setSimulationPanelWidth}
              onClose={() => setIsDesktopSimulationPanelOpen(false)}
              workspace={workspace}
              defaultTab={simDefaultTab}
              isSimulating={isSimulating}
              onToggleSimulation={handleToggleSimulation}
              onStepSimulation={handleStepSimulation}
              onResetWorkspace={handleResetAll}
            />
          </div>
        )}

        {/* Docked Side Parameters & Step Flow Checklist Panel */}
        <DerivationParametersPanel workspace={workspace} />

        {/* Mobile Simulation Dock */}
        {isMobileSimulationPanelOpen && (
          <>
            <div
              className="md:hidden absolute inset-0 bg-slate-950/60 backdrop-blur-[1px] z-30"
              onClick={() => setIsMobileSimulationPanelOpen(false)}
            />
            <div
              data-testid="mobile-simulation-right-drawer"
              className="md:hidden absolute inset-y-0 right-0 z-40 flex h-full w-[min(390px,88vw)] max-w-[88vw] shadow-2xl"
            >
              <BottomConsole
                dock="right"
                width={simulationPanelWidth}
                onClose={() => setIsMobileSimulationPanelOpen(false)}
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
