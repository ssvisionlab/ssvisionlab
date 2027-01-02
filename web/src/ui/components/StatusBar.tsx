import React from 'react';
import { Workspace } from '../../editor/workspace/Workspace';

interface StatusBarProps {
  readonly workspace: Workspace;
  readonly cursorPosition: { readonly x: number; readonly y: number };
  readonly selectedComponentName: string | null;
  readonly simulationStatus: 'RUNNING' | 'PAUSED' | 'STEPPING' | 'RESETTING' | 'STOPPED';
  readonly projectName: string;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  workspace,
  cursorPosition,
  selectedComponentName,
  simulationStatus,
  projectName
}) => {
  const zoomPercent = Math.round(workspace.camera.zoom * 100);
  const activeTool = (workspace as any).currentTool || 'SELECT';
  const selectionCount = workspace.selection.selectedComponentIds.length;
  const simulationColor = simulationStatus === 'RUNNING'
    ? 'text-emerald-500'
    : simulationStatus === 'PAUSED'
      ? 'text-amber-400'
      : simulationStatus === 'STEPPING'
        ? 'text-cyan-400'
        : simulationStatus === 'RESETTING'
          ? 'text-sky-400'
        : 'text-slate-500';
  const simulationDotColor = simulationStatus === 'RUNNING'
    ? 'bg-emerald-500'
    : simulationStatus === 'PAUSED'
      ? 'bg-amber-400'
      : simulationStatus === 'STEPPING'
        ? 'bg-cyan-400'
        : simulationStatus === 'RESETTING'
          ? 'bg-sky-400'
        : 'bg-slate-500';

  return (
    <div className="hidden md:flex h-6 bg-[#0f1319] border-t border-[#1e293b] items-center justify-between px-4 text-[10px] text-[#64748b] select-none font-mono overflow-hidden">
      {/* Left Area: Project & Component Context */}
      <div className="flex items-center space-x-2 min-w-0">
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${simulationDotColor}`} />
        <span className="text-slate-400 font-bold max-w-[110px] sm:max-w-[150px] truncate" title={projectName}>
          {projectName}
        </span>
        <span className="text-[#334155] hidden sm:inline">|</span>
        
        {selectedComponentName ? (
          <span className="text-[#94a3b8] hidden sm:inline truncate max-w-[160px]">Selected: {selectedComponentName}</span>
        ) : (
          <span className="text-slate-650 hidden sm:inline">No Selection</span>
        )}

        {workspace.selectedPins.length > 0 && (
          <>
            <span className="text-[#334155] hidden lg:inline">|</span>
            <span className="text-amber-500 hidden lg:inline truncate">
              Pins: {workspace.selectedPins.map(p => `${p.parentComponentId.split('_')[0].toUpperCase()}.${p.name}`).join(' ↔ ')}
            </span>
          </>
        )}
      </div>

      {/* Right Area: Tool, Grid, Snap, Selection, Zoom, Simulation, Coordinates */}
      <div className="flex items-center space-x-2.5 sm:space-x-3.5 shrink-0 tabular-nums">
        <div className="hidden md:flex items-center space-x-1">
          <span className="text-[#334155]">TOOL:</span>
          <span className="text-cyan-400 font-semibold uppercase">{activeTool}</span>
        </div>

        <span className="text-[#334155] hidden md:inline">|</span>

        <div className="hidden sm:flex items-center space-x-1">
          <span className="text-[#334155]">GRID:</span>
          <span className={workspace.grid.visible ? 'text-emerald-400 font-semibold' : 'text-slate-600'}>
            {workspace.grid.visible ? `ON (${workspace.grid.snapSize}px)` : 'OFF'}
          </span>
        </div>

        <span className="text-[#334155] hidden lg:inline">|</span>

        <div className="hidden lg:flex items-center space-x-1">
          <span className="text-[#334155]">SNAP:</span>
          <span className={workspace.grid.snapEnabled ? 'text-cyan-400 font-semibold' : 'text-rose-500 font-semibold'}>
            {workspace.grid.snapEnabled ? 'ENABLED' : 'DISABLED'}
          </span>
        </div>

        <span className="text-[#334155] hidden lg:inline">|</span>

        <div className="hidden md:flex items-center space-x-1">
          <span className="text-[#334155]">SEL:</span>
          <span className={selectionCount > 0 ? 'text-amber-500 font-semibold' : 'text-slate-500'}>
            {selectionCount}
          </span>
        </div>

        <span className="text-[#334155] hidden sm:inline">|</span>

        <div className="flex items-center space-x-1">
          <span className="text-[#334155]">ZOOM:</span>
          <span className="text-cyan-400 font-semibold">{zoomPercent}%</span>
        </div>

        <span className="text-[#334155]">|</span>

        <div className="flex items-center space-x-1">
          <span className="text-[#334155]">SIM:</span>
          <span className={`${simulationColor} font-semibold`}>
            {simulationStatus}
          </span>
        </div>

        <span className="text-[#334155] hidden xl:inline">|</span>

        <div className="hidden xl:flex items-center space-x-1 text-slate-500">
          <span>X: {cursorPosition.x} Y: {cursorPosition.y}</span>
        </div>
      </div>
    </div>
  );
};

