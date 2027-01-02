import React from 'react';
import { WorkspaceContextData } from '../../core/registry/WorkspaceRegistry';
import { LeftSidebar } from '../panels/LeftSidebar';
import { RightSidebar } from '../panels/RightSidebar';
import { WorkspaceView } from '../../editor/workspace/WorkspaceView';
import { BottomConsole } from '../panels/BottomConsole';
import { DeleteComponentCommand } from '../../editor/commands/Command';
import { Component } from '../../electronics/component/Component';
import type { CircuitVerificationStatus } from '../../electronics/electrical/circuitVerification';
import { useWindowMouseDrag } from '../hooks/useWindowMouseDrag';
import { DerivationBottomPlayer, DerivationParametersPanel } from '../panels/DerivationWorkspaceDock';
import { setLabDockOpen, useLabInstruments } from '../panels/labInstrumentsStore';

export interface SchematicWorkspaceProps extends WorkspaceContextData {
  readonly verificationStatus?: CircuitVerificationStatus;
  readonly onVerifyDesign?: () => void;
}

export const SchematicWorkspace: React.FC<SchematicWorkspaceProps> = ({
  workspace,
  registry,
  assetLoader,
  updateTrigger,
  triggerUpdate,
  isSimulating,
  setIsSimulating,
  selectedComponent,
  setSelectedComponent,
  verificationStatus = 'unverified',
  onVerifyDesign,
}) => {
  const [rightSidebarWidth, setRightSidebarWidth] = React.useState(280);
  const [bottomPanelHeight, setBottomPanelHeight] = React.useState(220);
  const [isBottomOpen, setIsBottomOpen] = React.useState(false);
  const [bottomDefaultTab, setBottomDefaultTab] = React.useState<'problems' | 'netlist' | 'console'>('problems');
  const [isDesktopRightOpen, setIsDesktopRightOpen] = React.useState(true);
  const [rightDrawerTab, setRightDrawerTab] = React.useState<'components' | 'properties'>('components');
  const [mobilePartsOpen, setMobilePartsOpen] = React.useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = React.useState(false);
  const lab = useLabInstruments(workspace);
  const attachResizeListeners = useWindowMouseDrag();
  const prevHasSelectionRef = React.useRef(false);

  React.useEffect(() => {
    if (lab.dockOpen) setIsBottomOpen(false);
  }, [lab.dockOpen]);

  const handleToggleBottomPanel = React.useCallback(() => {
    setLabDockOpen(false);
    setIsBottomOpen((prev) => !prev);
  }, []);

  // Design workspace must never run simulation
  React.useEffect(() => {
    if (isSimulating) {
      setIsSimulating(false);
    }
  }, [isSimulating, setIsSimulating]);

  // Listen to workspace panel toggle & placement events
  React.useEffect(() => {
    const unsubTool = workspace.addEventListener('toolChange' as any, (e: any) => {
      if (e?.details?.tool && e.details.tool !== 'select' && e.details.tool !== 'wire' && e.details.tool !== 'junction') {
        setMobilePartsOpen(false);
      }
    });
    const unsubExplorer = workspace.addEventListener('toggleExplorerPanel' as any, (e: any) => {
      const explicitOpen = typeof e?.details?.open === 'boolean' ? e.details.open : null;
      if (typeof window !== 'undefined' && window.innerWidth < 1280) {
        setMobileInspectorOpen(false);
        setMobilePartsOpen(prev => (explicitOpen !== null ? explicitOpen : !prev));
      } else {
        setRightDrawerTab('components');
        setIsDesktopRightOpen(prev => {
          if (explicitOpen !== null) return explicitOpen;
          return rightDrawerTab === 'components' ? !prev : true;
        });
      }
    });
    const unsubInspector = workspace.addEventListener('toggleInspectorPanel' as any, () => {
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        setMobilePartsOpen(false);
        setMobileInspectorOpen(prev => !prev);
      } else {
        setRightDrawerTab('properties');
        setIsDesktopRightOpen(prev => (rightDrawerTab === 'properties' ? !prev : true));
      }
    });
    const unsubBottomTab = workspace.addEventListener('selectBottomTab' as any, (e: any) => {
      const tab = e?.details?.tab;
      if (tab === 'problems' || tab === 'netlist' || tab === 'console') {
        setLabDockOpen(false);
        setBottomDefaultTab(tab);
        setIsBottomOpen(true);
      } else if (tab) {
        setLabDockOpen(false);
        setBottomDefaultTab('problems');
        setIsBottomOpen(true);
      }
    });
    const unsubToggleBottom = workspace.addEventListener('toggleBottomPanel' as any, handleToggleBottomPanel);
    return () => {
      unsubTool();
      unsubExplorer();
      unsubInspector();
      unsubBottomTab();
      unsubToggleBottom();
    };
  }, [workspace, rightDrawerTab, handleToggleBottomPanel]);

  // Handle right panel resizing (drag left border inward/outward)
  const handleRightSidebarResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = rightSidebarWidth;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const dx = moveEvent.clientX - startX;
      setRightSidebarWidth(Math.max(200, Math.min(460, startWidth - dx)));
    };

    attachResizeListeners(onMouseMove);
  };

  const handleSelectComponent = (comp: Component | null) => {
    setSelectedComponent(comp);
    if (comp) {
      setRightDrawerTab('properties');
      setIsDesktopRightOpen(true);
    }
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

  const hasSelection = Boolean(
    selectedComponent ||
      workspace.selection.selectedComponentIds.length > 0 ||
      workspace.selectedWireId
  );

  React.useEffect(() => {
    const prev = prevHasSelectionRef.current;
    prevHasSelectionRef.current = hasSelection;
    if (hasSelection && !prev) {
      setRightDrawerTab('properties');
      if (typeof window === 'undefined' || window.innerWidth >= 1280) {
        setIsDesktopRightOpen(true);
      }
    } else if (!hasSelection && prev) {
      setRightDrawerTab('components');
      setMobileInspectorOpen(false);
    }
  }, [hasSelection]);

  const handleToggleRightSlide = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 1280) {
      if (mobileInspectorOpen || mobilePartsOpen) {
        setMobileInspectorOpen(false);
        setMobilePartsOpen(false);
      } else {
        setMobilePartsOpen(true);
      }
    } else {
      setIsDesktopRightOpen((prev) => !prev);
    }
  };

  const handleOpenComponentLibrary = () => {
    setMobileInspectorOpen(false);
    if (typeof window !== 'undefined' && window.innerWidth < 1280) {
      setMobilePartsOpen(true);
    } else {
      setRightDrawerTab('components');
      setIsDesktopRightOpen(true);
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden text-slate-100 bg-[#060a13]" id="schematic-workspace-root">
      <div className="flex-1 flex overflow-hidden relative">
        {/* Canvas Area */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          <WorkspaceView
            workspace={workspace}
            registry={registry}
            assetLoader={assetLoader}
            onSelectComponent={handleSelectComponent}
            onCursorMove={() => {}}
            updateTrigger={updateTrigger}
            onUpdate={triggerUpdate}
            isSimulating={false}
            isRightOpen={isDesktopRightOpen || mobilePartsOpen || mobileInspectorOpen}
            onToggleRightSlide={handleToggleRightSlide}
            isBottomOpen={isBottomOpen}
            onToggleBottomSlide={handleToggleBottomPanel}
            isPartsOpen={mobilePartsOpen}
            onTogglePartsDrawer={() => {
              setMobileInspectorOpen(false);
              setMobilePartsOpen((prev) => !prev);
            }}
            onOpenMobileInspector={() => {
              setMobilePartsOpen(false);
              setMobileInspectorOpen((prev) => !prev);
            }}
            isMobileInspectorOpen={mobileInspectorOpen}
            workspaceMode="design"
            verificationStatus={verificationStatus}
            onVerifyDesign={onVerifyDesign}
          />

          {!isBottomOpen && (
            <DerivationBottomPlayer
              workspace={workspace}
              onOpenComponentLibrary={handleOpenComponentLibrary}
            />
          )}

          {/* Verification Bottom Console (Issues, Nets, Log only) */}
          {isBottomOpen && (
            <BottomConsole
              mode="verification"
              height={bottomPanelHeight}
              onResize={setBottomPanelHeight}
              onClose={() => setIsBottomOpen(false)}
              workspace={workspace}
              defaultTab={bottomDefaultTab}
            />
          )}
        </div>

        {/* Docked Side Parameters & Step Flow Checklist Panel */}
        <DerivationParametersPanel workspace={workspace} />

        {/* Desktop Right Sidebar (Components Library + Properties Inspector) */}
        {!isSimulating && isDesktopRightOpen && (
          <div
            className="hidden xl:flex h-full shrink-0"
            data-testid={rightDrawerTab === 'components' ? 'desktop-parts-sidebar' : 'desktop-inspector-sidebar'}
          >
            <div
              onMouseDown={handleRightSidebarResize}
              className="w-1 cursor-col-resize hover:bg-cyan-500/50 bg-[#1e293b]/40 border-l border-[#1e293b]/80 transition-colors z-10"
            />
            <div className="flex flex-col h-full overflow-hidden bg-[#090e1a]" style={{ width: rightSidebarWidth }}>
              <div className="px-2 pt-2 pb-1.5 border-b border-[#182235] bg-[#080c17] border-l border-l-[#1d2840] shrink-0">
                <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#060a13] border border-[#182235]">
                  <button
                    type="button"
                    data-testid="right-drawer-tab-components"
                    onClick={() => setRightDrawerTab('components')}
                    className={`h-6 rounded-md text-[10px] font-bold uppercase tracking-wider cursor-pointer border-none transition-colors ${
                      rightDrawerTab === 'components'
                        ? 'bg-[#162038] text-cyan-300'
                        : 'bg-transparent text-slate-400 hover:text-white'
                    }`}
                  >
                    Components
                  </button>
                  <button
                    type="button"
                    data-testid="right-drawer-tab-properties"
                    onClick={() => setRightDrawerTab('properties')}
                    className={`h-6 rounded-md text-[10px] font-bold uppercase tracking-wider cursor-pointer border-none transition-colors ${
                      rightDrawerTab === 'properties'
                        ? 'bg-[#162038] text-sky-300'
                        : 'bg-transparent text-slate-400 hover:text-white'
                    }`}
                  >
                    Properties
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-0 overflow-hidden">
                {rightDrawerTab === 'components' ? (
                  <LeftSidebar
                    workspace={workspace}
                    registry={registry}
                    width={rightSidebarWidth}
                    side="right"
                    onClose={() => setIsDesktopRightOpen(false)}
                  />
                ) : (
                  <RightSidebar
                    workspace={workspace}
                    selectedComponent={selectedComponent}
                    onDeleteComponent={handleDeleteComponent}
                    onUpdate={triggerUpdate}
                    onClose={() => setIsDesktopRightOpen(false)}
                    width={rightSidebarWidth}
                  />
                )}
              </div>
            </div>
          </div>
        )}

        {/* Slide-Over Component Library (< xl, right-docked) */}
        {!isSimulating && mobilePartsOpen && (
          <>
            <div
              className="xl:hidden fixed inset-0 bg-slate-950/60 backdrop-blur-[1px] z-30"
              onClick={() => setMobilePartsOpen(false)}
            />
            <div
              data-testid="mobile-parts-drawer"
              className="xl:hidden absolute inset-y-0 right-0 z-40 w-[296px] max-w-[88vw] flex flex-col bg-[#090e1a] border-l border-[#1d2840] shadow-2xl"
            >
              <div className="flex-1 overflow-hidden">
                <LeftSidebar
                  workspace={workspace}
                  registry={registry}
                  width={296}
                  side="right"
                  onClose={() => setMobilePartsOpen(false)}
                />
              </div>
            </div>
          </>
        )}

        {/* Slide-Over Properties Inspector (< xl) — opens on explicit Inspect tap */}
        {mobileInspectorOpen && (
          <>
            <div
              className="xl:hidden absolute inset-0 bg-slate-950/60 backdrop-blur-[1px] z-30"
              onClick={() => setMobileInspectorOpen(false)}
            />
            <div className="xl:hidden absolute inset-y-0 right-0 z-40 flex h-full max-w-[88vw] shadow-2xl">
              <RightSidebar
                workspace={workspace}
                selectedComponent={selectedComponent}
                onDeleteComponent={handleDeleteComponent}
                onUpdate={triggerUpdate}
                onClose={() => setMobileInspectorOpen(false)}
                width={rightSidebarWidth}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
};
