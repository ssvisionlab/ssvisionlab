import React from 'react';
import { WorkspaceContextData } from '../../core/workspace/WorkspaceRegistry';
import { LeftSidebar } from '../panels/LeftSidebar';
import { RightSidebar } from '../panels/RightSidebar';
import { WorkspaceView } from '../../editor/workspace/WorkspaceView';
import { BottomConsole } from '../panels/BottomConsole';
import { Toolbar } from '../components/Toolbar';
import { DeleteComponentCommand } from '../../editor/commands/Command';
import { Component } from '../../electronics/component/Component';
import { useWorkspaceManager } from '../../core/services/WorkspaceContext';

export const SchematicWorkspace: React.FC<WorkspaceContextData> = ({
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

  return (
    <div className="flex-1 flex flex-col overflow-hidden text-slate-100 bg-[#0b0f19]" id="schematic-workspace-root">
      {/* Schematic Toolbar */}
      <Toolbar
        workspace={workspace}
        isSimulating={isSimulating}
        onToggleSimulation={handleToggleSimulation}
        onUpdate={triggerUpdate}
      />

      <div className="flex-1 flex overflow-hidden relative">
        {/* Left Component Library */}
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
          />

          {/* Bottom Console */}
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

        {/* Right Sidebar Properties Panel */}
        <RightSidebar
          workspace={workspace}
          selectedComponent={selectedComponent}
          onDeleteComponent={handleDeleteComponent}
          onUpdate={triggerUpdate}
          width={sidebarWidth}
        />
      </div>
    </div>
  );
};
