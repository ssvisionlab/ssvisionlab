import React from 'react';
import { WorkspaceContextData } from '../../core/registry/WorkspaceRegistry';
import { LeftSidebar } from '../panels/LeftSidebar';
import { RightSidebar } from '../panels/RightSidebar';
import { WorkspaceView } from '../../editor/workspace/WorkspaceView';
import { BottomConsole } from '../panels/BottomConsole';
import { DeleteComponentCommand } from '../../editor/commands/Command';
import { Component } from '../../electronics/component/Component';
import type { CircuitVerificationStatus } from '../../electronics/electrical/circuitVerification';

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
  const [propertyPanelWidth, setPropertyPanelWidth] = React.useState(280);
  const [sidebarWidth, setSidebarWidth] = React.useState(280);
  const [bottomPanelHeight, setBottomPanelHeight] = React.useState(220);
  const [isBottomOpen, setIsBottomOpen] = React.useState(false);
  const [bottomDefaultTab, setBottomDefaultTab] = React.useState<'problems' | 'netlist' | 'console'>('problems');
  const [isDesktopExplorerOpen, setIsDesktopExplorerOpen] = React.useState(true);
  const [isDesktopInspectorOpen, setIsDesktopInspectorOpen] = React.useState(false);
  const [mobilePartsOpen, setMobilePartsOpen] = React.useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = React.useState(false);

  // Design workspace must never run simulation
  React.useEffect(() => {
    if (isSimulating) {
      setIsSimulating(false);
    }
  }, [isSimulating, setIsSimulating]);

  // Auto-close mobile parts drawer when user picks a component to place
  React.useEffect(() => {
    const unsubTool = workspace.addEventListener('toolChange' as any, (e: any) => {
      if (e?.details?.tool && e.details.tool !== 'select' && e.details.tool !== 'wire' && e.details.tool !== 'junction') {
        setMobilePartsOpen(false);
      }
    });
    const unsubExplorer = workspace.addEventListener('toggleExplorerPanel' as any, (e: any) => {
      const explicitOpen = typeof e?.details?.open === 'boolean' ? e.details.open : null;
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        setMobilePartsOpen(prev => (explicitOpen !== null ? explicitOpen : !prev));
      } else {
        setIsDesktopExplorerOpen(prev => (explicitOpen !== null ? explicitOpen : !prev));
      }
    });
    const unsubInspector = workspace.addEventListener('toggleInspectorPanel' as any, () => {
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        setMobileInspectorOpen(prev => !prev);
      } else {
        setIsDesktopInspectorOpen(prev => !prev);
      }
    });
    const unsubBottomTab = workspace.addEventListener('selectBottomTab' as any, (e: any) => {
      const tab = e?.details?.tab;
      if (tab === 'problems' || tab === 'netlist' || tab === 'console') {
        setBottomDefaultTab(tab);
        setIsBottomOpen(true);
      } else if (tab) {
        setBottomDefaultTab('problems');
        setIsBottomOpen(true);
      }
    });
    const unsubToggleBottom = workspace.addEventListener('toggleBottomPanel' as any, () => {
      setIsBottomOpen((prev) => !prev);
    });
    return () => {
      unsubTool();
      unsubExplorer();
      unsubInspector();
      unsubBottomTab();
      unsubToggleBottom();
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

  const handleSelectComponent = (comp: Component | null) => {
    setSelectedComponent(comp);
    if (comp) {
      setIsDesktopInspectorOpen(true);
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
    if (hasSelection) {
      setIsDesktopInspectorOpen(true);
    } else {
      setMobileInspectorOpen(false);
    }
  }, [hasSelection]);

  const handleToggleLeftSlide = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setMobilePartsOpen((prev) => !prev);
    } else {
      setIsDesktopExplorerOpen((prev) => !prev);
    }
  };

  const handleToggleRightSlide = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setMobileInspectorOpen((prev) => !prev);
    } else {
      setIsDesktopInspectorOpen((prev) => !prev);
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden text-slate-100 bg-[#060a13]" id="schematic-workspace-root">
      <div className="flex-1 flex overflow-hidden relative">
        {/* Desktop Left Component Library — hidden while simulating so canvas gets maximum space */}
        {!isSimulating && isDesktopExplorerOpen && (
          <div className="hidden md:flex h-full shrink-0" data-testid="desktop-parts-sidebar">
            <LeftSidebar
              workspace={workspace}
              registry={registry}
              width={propertyPanelWidth}
              onClose={() => setIsDesktopExplorerOpen(false)}
            />
            <div
              onMouseDown={handlePropertyResize}
              className="w-1 cursor-col-resize hover:bg-cyan-500/50 bg-[#1e293b]/40 border-r border-[#1e293b]/80 transition-colors z-10"
            />
          </div>
        )}

        {/* Mobile Slide-Over Component Library (< md) */}
        {!isSimulating && mobilePartsOpen && (
          <>
            <div
              className="md:hidden fixed inset-0 bg-slate-950/60 backdrop-blur-[1px] z-30"
              onClick={() => setMobilePartsOpen(false)}
            />
            <div
              data-testid="mobile-parts-drawer"
              className="md:hidden absolute inset-y-0 left-0 z-40 w-[296px] max-w-[88vw] flex flex-col bg-[#090e1a] border-r border-[#1d2840] shadow-2xl"
            >
              <div className="flex-1 overflow-hidden">
                <LeftSidebar
                  workspace={workspace}
                  registry={registry}
                  width={296}
                  onClose={() => setMobilePartsOpen(false)}
                />
              </div>
            </div>
          </>
        )}

        {/* Canvas Area */}
        <div className="flex-1 flex flex-col min-w-0">
          <WorkspaceView
            workspace={workspace}
            registry={registry}
            assetLoader={assetLoader}
            onSelectComponent={handleSelectComponent}
            onCursorMove={() => {}}
            updateTrigger={updateTrigger}
            onUpdate={triggerUpdate}
            isSimulating={false}
            isLeftOpen={isDesktopExplorerOpen || mobilePartsOpen}
            onToggleLeftSlide={handleToggleLeftSlide}
            isRightOpen={isDesktopInspectorOpen || mobileInspectorOpen}
            onToggleRightSlide={handleToggleRightSlide}
            isBottomOpen={isBottomOpen}
            onToggleBottomSlide={() => setIsBottomOpen((prev) => !prev)}
            isPartsOpen={mobilePartsOpen}
            onTogglePartsDrawer={() => setMobilePartsOpen((prev) => !prev)}
            onOpenMobileInspector={() => setMobileInspectorOpen((prev) => !prev)}
            isMobileInspectorOpen={mobileInspectorOpen}
            workspaceMode="design"
            verificationStatus={verificationStatus}
            onVerifyDesign={onVerifyDesign}
          />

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

        {/* Desktop Right Sidebar Properties Panel (md+) */}
        {isDesktopInspectorOpen && (
          <div className="hidden md:flex h-full shrink-0" data-testid="desktop-inspector-sidebar">
            <div
              onMouseDown={handleSidebarResize}
              className="w-1 cursor-col-resize hover:bg-cyan-500/50 bg-[#1e293b]/40 border-l border-[#1e293b]/80 transition-colors z-10"
            />
            <RightSidebar
              workspace={workspace}
              selectedComponent={selectedComponent}
              onDeleteComponent={handleDeleteComponent}
              onUpdate={triggerUpdate}
              onClose={() => setIsDesktopInspectorOpen(false)}
              width={sidebarWidth}
            />
          </div>
        )}

        {/* Mobile Slide-Over Properties Inspector (< md) — opens on explicit Inspect tap */}
        {mobileInspectorOpen && (
          <>
            <div
              className="md:hidden absolute inset-0 bg-slate-950/60 backdrop-blur-[1px] z-30"
              onClick={() => setMobileInspectorOpen(false)}
            />
            <div className="md:hidden absolute inset-y-0 right-0 z-40 flex h-full max-w-[88vw] shadow-2xl">
              <RightSidebar
                workspace={workspace}
                selectedComponent={selectedComponent}
                onDeleteComponent={handleDeleteComponent}
                onUpdate={triggerUpdate}
                onClose={() => setMobileInspectorOpen(false)}
                width={sidebarWidth}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
};
