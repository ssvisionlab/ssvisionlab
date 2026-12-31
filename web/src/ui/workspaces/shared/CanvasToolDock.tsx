import React from 'react';
import {
  MousePointer2,
  Hand,
  Cable,
  CircleDot,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Maximize,
  Grid as GridIcon,
  Trash2,
  Wand2,
  LayoutGrid,
} from 'lucide-react';

export interface CanvasToolDockProps {
  readonly toolMode: 'select' | 'wire' | 'junction';
  readonly onSelectMode: () => void;
  readonly onWireMode: () => void;
  readonly onJunctionMode?: () => void;
  readonly panActive?: boolean;
  readonly autoPan?: boolean;
  readonly onPanMode?: () => void;
  readonly toolsLocked?: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly zoomPercent: number;
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onResetZoom: () => void;
  readonly onFitView: () => void;
  readonly gridVisible: boolean;
  readonly onToggleGrid: () => void;
  readonly onAutoRoute?: () => void;
  readonly canAutoRoute?: boolean;
  readonly onAutoLayout?: () => void;
  readonly canAutoLayout?: boolean;
  readonly canDelete?: boolean;
  readonly onDelete?: () => void;
  readonly desktopTestId?: string;
  readonly mobileTestId?: string;
  readonly desktopRightClass?: string;
}

/**
 * Shared floating canvas tool dock used across ALL canvas workspaces.
 * Slot order is strictly fixed so controls never jump between views:
 *   1. Select | Wire, then Junction when supported by the canvas
 *   2. Undo   | Redo
 *   3. Zoom In | Zoom Out
 *   4. True-scale Zoom % (tap to reset to 100%)
 *   5. Fit View | Grid
 *   6. Auto Route | Auto Layout (external canvas organization tools)
 *   7. (Optional trailing slot) Delete selected
 */
export const CanvasToolDock: React.FC<CanvasToolDockProps> = ({
  toolMode,
  onSelectMode,
  onWireMode,
  onJunctionMode,
  panActive = false,
  autoPan = false,
  onPanMode,
  toolsLocked = false,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  zoomPercent,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onFitView,
  gridVisible,
  onToggleGrid,
  onAutoRoute,
  canAutoRoute = false,
  onAutoLayout,
  canAutoLayout = false,
  canDelete = false,
  onDelete,
  desktopTestId = 'canvas-floating-controls',
  mobileTestId = 'canvas-mobile-controls',
  desktopRightClass = 'right-3',
}) => {
  const isSelect = toolMode === 'select';
  const isWire = toolMode === 'wire';
  const isJunction = toolMode === 'junction';

  const desktopBtnBase =
    'h-7 rounded-lg border flex items-center justify-center transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed';
  const desktopNeutral =
    'bg-[#11192b] hover:bg-[#19253f] border-[#22304a] text-slate-300 hover:text-white';

  const mobileBtnBase =
    'w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed';
  const mobileNeutral = 'bg-[#11192b] border-[#22304a] text-slate-200';

  return (
    <>
      {/* Desktop right-edge vertical capsule */}
      <div className={`hidden md:flex absolute ${desktopRightClass} inset-y-2 z-20 flex-col justify-center pointer-events-none`}>
        <div
          data-testid={desktopTestId}
          className="touch-coarse-dock pointer-events-auto max-h-full overflow-y-auto scrollbar-none flex flex-col gap-1.5 w-[74px] p-1.5 rounded-2xl bg-[#0a101d]/95 backdrop-blur-md border border-[#24324c] shadow-[0_14px_40px_rgba(0,0,0,0.6)] font-sans text-slate-200"
        >
          {/* 1. Select / Wire (hidden when toolsLocked, e.g. Sim mode) */}
          {!toolsLocked && (
            <>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  data-testid="tool-select-btn"
                  onClick={onSelectMode}
                  title="Select / Move Items (Esc)"
                  aria-label="Select"
                  aria-pressed={isSelect && !panActive}
                  className={`h-8 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                    isSelect && !panActive
                      ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-300'
                      : 'bg-[#11192b] border-[#22304a] text-slate-400 hover:text-white'
                  }`}
                >
                  <MousePointer2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="tool-wire-btn"
                  onClick={onWireMode}
                  title="Wire (W)"
                  aria-label="Wire"
                  aria-pressed={isWire && !panActive}
                  className={`h-8 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                    isWire && !panActive
                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                      : 'bg-[#11192b] border-[#22304a] text-slate-400 hover:text-white'
                  }`}
                >
                  <Cable className="w-3.5 h-3.5" />
                </button>
              </div>
              {onJunctionMode && (
                <button
                  type="button"
                  data-testid="tool-junction-btn"
                  onClick={onJunctionMode}
                  title="Junction (J): click a wire to split it or empty grid to place a node"
                  aria-label="Junction"
                  aria-pressed={isJunction}
                  className={`w-full h-7 rounded-lg border flex items-center justify-center gap-1 text-[9px] font-semibold transition-colors cursor-pointer ${
                    isJunction
                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                      : 'bg-[#11192b] border-[#22304a] text-slate-400 hover:text-white'
                  }`}
                >
                  <CircleDot className="w-3 h-3" />
                  <span>Junction</span>
                </button>
              )}
            </>
          )}
          {onPanMode && (
            <button
              type="button"
              data-testid="tool-pan-btn"
              onClick={onPanMode}
              title={autoPan ? 'Auto-Pan active by default — drag empty canvas to move' : 'Move / Pan Canvas (H or Space)'}
              aria-label="Move Canvas"
              aria-pressed={panActive || autoPan}
              className={`w-full h-7 rounded-lg border flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                panActive || autoPan
                  ? 'bg-amber-500/20 border-amber-400/55 text-amber-300'
                  : 'bg-[#11192b] border-[#22304a] text-slate-300 hover:bg-[#19253f] hover:text-white'
              }`}
            >
              <Hand className="w-3 h-3 shrink-0" />
              <span>Move</span>
            </button>
          )}

          {/* 2. Undo / Redo (hidden when toolsLocked, e.g. Sim mode) */}
          {!toolsLocked && (
            <>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  disabled={!canUndo}
                  onClick={onUndo}
                  title="Undo (Ctrl+Z)"
                  aria-label="Undo"
                  className={`${desktopBtnBase} ${desktopNeutral}`}
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!canRedo}
                  onClick={onRedo}
                  title="Redo (Ctrl+Y)"
                  aria-label="Redo"
                  className={`${desktopBtnBase} ${desktopNeutral}`}
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="h-px bg-[#1f2b42]" />
            </>
          )}

          {/* 3. Zoom In / Out */}
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={onZoomIn}
              title="Zoom In"
              aria-label="Zoom In"
              className={`${desktopBtnBase} ${desktopNeutral}`}
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onZoomOut}
              title="Zoom Out"
              aria-label="Zoom Out"
              className={`${desktopBtnBase} ${desktopNeutral}`}
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 4. True-scale zoom readout (click for 100%) */}
          <button
            type="button"
            onClick={onResetZoom}
            title="Reset Zoom to 100%"
            aria-label={`Zoom ${zoomPercent} percent, reset to 100 percent`}
            className="w-full h-6 rounded-md bg-[#11192b] hover:bg-[#1a253d] border border-[#22304a] text-slate-100 hover:text-white transition-colors font-mono font-bold text-[10.5px] cursor-pointer tabular-nums"
          >
            {zoomPercent}%
          </button>

          {/* 5. Fit View / Grid */}
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={onFitView}
              title="Fit View"
              aria-label="Fit View"
              className={`${desktopBtnBase} ${desktopNeutral}`}
            >
              <Maximize className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleGrid}
              title="Toggle Grid"
              aria-label="Grid"
              aria-pressed={gridVisible}
              className={`${desktopBtnBase} ${
                gridVisible
                  ? 'bg-cyan-950/70 border-cyan-500/45 text-cyan-300 hover:bg-cyan-900/60'
                  : 'bg-[#11192b] border-[#22304a] text-slate-500 hover:bg-[#19253f] hover:text-slate-300'
              }`}
            >
              <GridIcon className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 6. External Auto Route / Auto Layout */}
          {(onAutoRoute || onAutoLayout) && !toolsLocked && (
            <>
              <div className="h-px bg-[#1f2b42]" />
              <div className="grid grid-cols-2 gap-1">
                {onAutoRoute && (
                  <button
                    type="button"
                    data-testid="dock-auto-route-btn"
                    disabled={!canAutoRoute}
                    onClick={onAutoRoute}
                    title="Auto Route Wires Outside Components"
                    aria-label="Auto Route Wires"
                    className={`${desktopBtnBase} bg-indigo-950/50 hover:bg-indigo-900/60 border-indigo-500/40 text-indigo-300 hover:text-white`}
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                  </button>
                )}
                {onAutoLayout && (
                  <button
                    type="button"
                    data-testid="dock-auto-layout-btn"
                    disabled={!canAutoLayout}
                    onClick={onAutoLayout}
                    title="Auto Layout Components & Clean Wires"
                    aria-label="Auto Layout Components"
                    className={`${desktopBtnBase} bg-violet-950/50 hover:bg-violet-900/60 border-violet-500/40 text-violet-300 hover:text-white`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </>
          )}

          {/* 7. Optional trailing contextual delete (never shifts earlier slots) */}
          {!toolsLocked && canDelete && onDelete && (
            <>
              <div className="h-px bg-[#1f2b42]" />
              <button
                type="button"
                onClick={onDelete}
                title="Delete Selected"
                aria-label="Delete Selected"
                className="w-full h-7 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/45 text-rose-300 flex items-center justify-center cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Mobile bottom thumb bar — identical fixed slot order, >= 44px touch targets */}
      <div
        data-testid={mobileTestId}
        className="flex md:hidden absolute bottom-[max(0.625rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-20 max-w-[calc(100%-16px)] overflow-x-auto scrollbar-none items-center gap-1 p-1 rounded-2xl bg-[#0a101d]/95 backdrop-blur-md border border-[#24324c] shadow-[0_10px_30px_rgba(0,0,0,0.65)]"
      >
        {!toolsLocked && (
          <>
            <button
              type="button"
              data-testid="mobile-mode-select"
              onClick={onSelectMode}
              aria-label="Select"
              aria-pressed={isSelect && !panActive}
              className={`${mobileBtnBase} ${
                isSelect && !panActive
                  ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                  : 'bg-[#11192b] border-[#22304a] text-slate-400'
              }`}
            >
              <MousePointer2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              data-testid="mobile-mode-wire"
              onClick={onWireMode}
              aria-label="Wire"
              aria-pressed={isWire && !panActive}
              className={`${mobileBtnBase} ${
                isWire && !panActive
                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                  : 'bg-[#11192b] border-[#22304a] text-slate-400'
              }`}
            >
              <Cable className="w-4 h-4" />
            </button>
            {onJunctionMode && (
              <button
                type="button"
                data-testid="mobile-mode-junction"
                onClick={onJunctionMode}
                title="Click a wire to split it or empty grid to place a junction"
                aria-label="Junction"
                aria-pressed={isJunction}
                className={`${mobileBtnBase} ${
                  isJunction
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                    : 'bg-[#11192b] border-[#22304a] text-slate-400'
                }`}
              >
                <CircleDot className="w-4 h-4" />
              </button>
            )}
          </>
        )}
        {onPanMode && (
          <button
            type="button"
            data-testid="mobile-mode-pan"
            onClick={onPanMode}
            aria-label="Move Canvas"
            aria-pressed={panActive || autoPan}
            className={`${mobileBtnBase} ${
              panActive || autoPan
                ? 'bg-amber-500/20 border-amber-400/55 text-amber-200'
                : 'bg-[#11192b] border-[#22304a] text-slate-400'
            }`}
          >
            <Hand className="w-4 h-4" />
          </button>
        )}
        {!toolsLocked && (
          <>
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              aria-label="Undo"
              className={`${mobileBtnBase} ${mobileNeutral}`}
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              aria-label="Redo"
              className={`${mobileBtnBase} ${mobileNeutral}`}
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </>
        )}
        <button
          type="button"
          onClick={onZoomOut}
          aria-label="Zoom Out"
          className={`${mobileBtnBase} ${mobileNeutral}`}
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onResetZoom}
          aria-label={`Zoom ${zoomPercent} percent`}
          className="h-11 px-2 rounded-xl bg-[#11192b] border border-[#22304a] text-slate-100 font-mono font-bold text-[11px] flex items-center justify-center shrink-0 cursor-pointer tabular-nums"
        >
          {zoomPercent}%
        </button>
        <button
          type="button"
          onClick={onZoomIn}
          aria-label="Zoom In"
          className={`${mobileBtnBase} ${mobileNeutral}`}
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onFitView}
          aria-label="Fit View"
          className={`${mobileBtnBase} ${mobileNeutral}`}
        >
          <Maximize className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onToggleGrid}
          aria-label="Grid"
          aria-pressed={gridVisible}
          className={`${mobileBtnBase} ${
            gridVisible
              ? 'bg-cyan-950/70 border-cyan-500/45 text-cyan-300'
              : 'bg-[#11192b] border-[#22304a] text-slate-400'
          }`}
        >
          <GridIcon className="w-4 h-4" />
        </button>
        {!toolsLocked && onAutoRoute && (
          <button
            type="button"
            disabled={!canAutoRoute}
            onClick={onAutoRoute}
            aria-label="Auto Route Wires"
            className={`${mobileBtnBase} bg-indigo-950/60 border-indigo-500/40 text-indigo-300`}
          >
            <Wand2 className="w-4 h-4" />
          </button>
        )}
        {!toolsLocked && onAutoLayout && (
          <button
            type="button"
            disabled={!canAutoLayout}
            onClick={onAutoLayout}
            aria-label="Auto Layout Components"
            className={`${mobileBtnBase} bg-violet-950/60 border-violet-500/40 text-violet-300`}
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
        )}
        {!toolsLocked && canDelete && onDelete && (
          <button
            type="button"
            onClick={onDelete}
            aria-label="Delete"
            className="w-11 h-11 rounded-xl bg-rose-950/70 border border-rose-500/45 text-rose-300 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>
    </>
  );
};

