import React from 'react';
import { Workspace } from '../../editor/workspace/Workspace';

interface StatusBarProps {
  readonly workspace: Workspace;
  readonly cursorPosition: { readonly x: number; readonly y: number };
  readonly selectedComponentName: string | null;
  readonly isSimulating: boolean;
  readonly projectName: string;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  workspace,
  cursorPosition,
  selectedComponentName,
  isSimulating,
  projectName
}) => {
  const zoomPercent = Math.round(workspace.camera.zoom * 100);
  const activeTool = (workspace as any).currentTool || 'SELECT';
  const selectionCount = workspace.selection.selectedComponentIds.length;

  return (
    <div className="h-6 bg-[#0f1319] border-t border-[#1e293b] flex items-center justify-between px-4 text-[10px] text-[#64748b] select-none font-mono">
      {/* Left Area: Project & Component Context */}
      <div className="flex items-center space-x-2">
        <span className={`w-1.5 h-1.5 rounded-full ${isSimulating ? 'bg-emerald-500 animate-pulse' : 'bg-slate-500'}`} />
        <span className="text-slate-400 font-bold max-w-[150px] truncate" title={projectName}>
          {projectName}
        </span>
        <span className="text-[#334155]">|</span>
        
        {selectedComponentName ? (
          <span className="text-[#94a3b8]">Selected: {selectedComponentName}</span>
        ) : (
          <span className="text-slate-650">No Selection</span>
        )}

        {workspace.selectedPins.length > 0 && (
          <>
            <span className="text-[#334155]">|</span>
            <span className="text-amber-500">
              Pins: {workspace.selectedPins.map(p => `${p.parentComponentId.split('_')[0].toUpperCase()}.${p.name}`).join(' ↔ ')}
            </span>
          </>
        )}
      </div>

      {/* Right Area: Tool, Grid, Snap, Selection, Zoom, Simulation, Coordinates */}
      <div className="flex items-center space-x-3.5">
        <div className="flex items-center space-x-1">
          <span className="text-[#334155]">TOOL:</span>
          <span className="text-cyan-400 font-semibold uppercase">{activeTool}</span>
        </div>

        <span className="text-[#334155]">|</span>

        <div className="flex items-center space-x-1">
          <span className="text-[#334155]">GRID:</span>
          <span className={workspace.grid.visible ? 'text-emerald-400 font-semibold' : 'text-slate-600'}>
            {workspace.grid.visible ? `ON (${workspace.grid.snapSize}px)` : 'OFF'}
          </span>
        </div>

        <span className="text-[#334155]">|</span>

        <div className="flex items-center space-x-1">
          <span className="text-[#334155]">SNAP:</span>
          <span className={workspace.grid.snapEnabled ? 'text-cyan-400 font-semibold' : 'text-rose-500 font-semibold'}>
            {workspace.grid.snapEnabled ? 'ENABLED' : 'DISABLED'}
          </span>
        </div>

        <span className="text-[#334155]">|</span>

        <div className="flex items-center space-x-1">
          <span className="text-[#334155]">SEL:</span>
          <span className={selectionCount > 0 ? 'text-amber-500 font-semibold' : 'text-slate-500'}>
            {selectionCount}
          </span>
        </div>

        <span className="text-[#334155]">|</span>

        <div className="flex items-center space-x-1">
          <span className="text-[#334155]">ZOOM:</span>
          <span className="text-cyan-400 font-semibold">{zoomPercent}%</span>
        </div>

        <span className="text-[#334155]">|</span>

        <div className="flex items-center space-x-1">
          <span className="text-[#334155]">SIM:</span>
          <span className={isSimulating ? 'text-emerald-500 font-semibold' : 'text-slate-500'}>
            {isSimulating ? 'RUNNING' : 'IDLE'}
          </span>
        </div>

        <span className="text-[#334155]">|</span>

        <div className="flex items-center space-x-1 text-slate-500">
          <span>X: {cursorPosition.x} Y: {cursorPosition.y}</span>
        </div>
      </div>
    </div>
  );
};

