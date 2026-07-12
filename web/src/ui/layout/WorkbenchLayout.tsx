import React from 'react';
import { useWorkbenchStore } from '../../core/state/useWorkbenchStore';
import { useThemeStore } from '../../core/theme/ThemeSystem';

interface WorkbenchLayoutProps {
  readonly header: React.ReactNode;
  readonly sidebar?: React.ReactNode;
  readonly editor: React.ReactNode;
  readonly inspector?: React.ReactNode;
  readonly console?: React.ReactNode;
  readonly statusBar: React.ReactNode;
  readonly activeWorkspace: string;
}

export const WorkbenchLayout: React.FC<WorkbenchLayoutProps> = ({
  header,
  sidebar,
  editor,
  inspector,
  console: consolePanel,
  statusBar,
  activeWorkspace,
}) => {
  const layouts = useWorkbenchStore((state) => state.layouts[activeWorkspace] || {
    sidebarWidth: 280,
    propertyPanelWidth: 290,
    isBottomOpen: true,
    bottomPanelHeight: 200,
  });

  const updateLayout = useWorkbenchStore((state) => state.updateLayout);
  const colors = useThemeStore((state) => state.getColors());

  const handleSidebarResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = layouts.sidebarWidth;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = moveEvent.clientX - startX;
      const newWidth = Math.max(150, Math.min(500, startWidth + deltaX));
      updateLayout(activeWorkspace, { sidebarWidth: newWidth });
    };

    const handleMouseUp = () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  const handleInspectorResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = layouts.propertyPanelWidth;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = startX - moveEvent.clientX;
      const newWidth = Math.max(200, Math.min(600, startWidth + deltaX));
      updateLayout(activeWorkspace, { propertyPanelWidth: newWidth });
    };

    const handleMouseUp = () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  const handleConsoleResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = layouts.bottomPanelHeight;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const deltaY = startY - moveEvent.clientY;
      const newHeight = Math.max(80, Math.min(500, startHeight + deltaY));
      updateLayout(activeWorkspace, { bottomPanelHeight: newHeight });
    };

    const handleMouseUp = () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  return (
    <div className={`flex flex-col h-screen w-screen overflow-hidden ${colors.background} ${colors.text}`}>
      {/* Top Application Shell Header */}
      <header className="h-12 border-b shrink-0 z-30 shadow-md">
        {header}
      </header>

      {/* Main Workbench Body */}
      <div className="flex flex-1 overflow-hidden relative">
        {/* Left Drawer / Sidebar */}
        {sidebar && (
          <div 
            style={{ width: `${layouts.sidebarWidth}px` }} 
            className={`flex flex-col border-r h-full overflow-hidden shrink-0 z-20 transition-all ${colors.sidebarBackground} ${colors.border}`}
          >
            {sidebar}
          </div>
        )}

        {/* Resizer Handle for Left Sidebar */}
        {sidebar && (
          <div 
            onMouseDown={handleSidebarResize}
            className="w-[3px] hover:w-[6px] bg-slate-800/20 hover:bg-sky-500/50 cursor-col-resize h-full shrink-0 z-20 transition-colors"
          />
        )}

        {/* Central Layout Block: Editor + Console */}
        <div className="flex-1 flex flex-col h-full overflow-hidden relative">
          <div className="flex-1 overflow-hidden relative">
            {editor}
          </div>

          {/* Resizer Handle for Bottom Console */}
          {consolePanel && layouts.isBottomOpen && (
            <div 
              onMouseDown={handleConsoleResize}
              className="h-[3px] hover:h-[6px] bg-slate-800/20 hover:bg-sky-500/50 cursor-row-resize w-full shrink-0 z-20 transition-colors"
            />
          )}

          {/* Bottom Console Panel Drawer */}
          {consolePanel && layouts.isBottomOpen && (
            <div 
              style={{ height: `${layouts.bottomPanelHeight}px` }} 
              className={`border-t overflow-hidden shrink-0 z-20 ${colors.sidebarBackground} ${colors.border}`}
            >
              {consolePanel}
            </div>
          )}
        </div>

        {/* Resizer Handle for Right Inspector */}
        {inspector && (
          <div 
            onMouseDown={handleInspectorResize}
            className="w-[3px] hover:w-[6px] bg-slate-800/20 hover:bg-sky-500/50 cursor-col-resize h-full shrink-0 z-20 transition-colors"
          />
        )}

        {/* Right Drawer / Inspector */}
        {inspector && (
          <div 
            style={{ width: `${layouts.propertyPanelWidth}px` }} 
            className={`flex flex-col border-l h-full overflow-hidden shrink-0 z-20 ${colors.sidebarBackground} ${colors.border}`}
          >
            {inspector}
          </div>
        )}
      </div>

      {/* Bottom Application Shell Footer */}
      <footer className="h-6 border-t shrink-0 z-30">
        {statusBar}
      </footer>
    </div>
  );
};
export default WorkbenchLayout;
