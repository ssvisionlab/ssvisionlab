import React from 'react';
import { useWorkbenchStore } from '../../core/state/useWorkbenchStore';
import { HardwareManager } from '../panels/FPGAPlatform/HardwareManager';
import { SearchPanel } from './panels/SearchPanel';

export const SideBar: React.FC = () => {
  const activePanel = useWorkbenchStore(state => state.layout.activeSidebarPanel);
  const width = useWorkbenchStore(state => state.layout.sidebarWidth);
  const setSidebarWidth = useWorkbenchStore(state => state.setSidebarWidth);

  const renderPanel = () => {
    switch (activePanel) {
      case 'explorer':
        return (
          <div id="sidebar-explorer-portal" className="h-full w-full">
            <div className="flex flex-col h-full bg-[#0d1117] items-center justify-center p-4 text-center">
              <span className="text-[10px] text-slate-650 font-mono">Workspace loading...</span>
            </div>
          </div>
        );
      case 'search':
        return <SearchPanel />;
      case 'hardware':
        return <HardwareManager />;
      default:
        return <div id="sidebar-explorer-portal" className="h-full w-full" />;
    }
  };

  const handleResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = width;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const delta = moveEvent.clientX - startX;
      setSidebarWidth(Math.max(170, Math.min(600, startWidth + delta)));
    };

    const onMouseUp = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  };

  return (
    <div
      className="relative flex flex-col bg-[#0d1117] border-r border-[#30363d] shrink-0 z-20"
      style={{ width }}
    >
      <div className="flex-1 overflow-hidden">
        {renderPanel()}
      </div>

      {/* Resize Handle */}
      <div
        onMouseDown={handleResize}
        className="absolute top-0 right-[-3px] w-[6px] h-full cursor-col-resize hover:bg-cyan-500/50 z-30 transition-colors"
      />
    </div>
  );
};
