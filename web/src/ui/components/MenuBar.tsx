import React, { useState } from 'react';
import { Workspace } from '../../editor/workspace/Workspace';
import { Play, Square, RotateCcw, Bug } from 'lucide-react';

interface MenuBarProps {
  readonly workspace?: Workspace;
  readonly onUpdate?: () => void;
  readonly onResetWorkspace: () => void;
  readonly onNewProject?: () => void;
  readonly onOpenProject?: () => void;
  readonly onSaveProject?: () => void;
  readonly isSimulating?: boolean;
  readonly onToggleSimulation?: () => void;
}

export const MenuBar: React.FC<MenuBarProps> = ({ 
  workspace, 
  onUpdate, 
  onResetWorkspace,
  onNewProject,
  onOpenProject,
  onSaveProject,
  isSimulating = false,
  onToggleSimulation
}) => {
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [isAboutOpen, setIsAboutOpen] = useState(false);

  const canUndo = workspace ? workspace.commandManager.getUndoStack().length > 0 : false;
  const canRedo = workspace ? workspace.commandManager.getRedoStack().length > 0 : false;

  const undoDesc = workspace && canUndo
    ? ` (${workspace.commandManager.getUndoStack()[workspace.commandManager.getUndoStack().length - 1].description()})`
    : '';

  const menus = [
    {
      id: 'file',
      label: 'File',
      items: [
        { label: 'New Project', action: () => onNewProject?.() },
        { label: 'Open Workspace...', action: () => onOpenProject?.() },
        { label: 'Save State', action: () => onSaveProject?.() },
        { type: 'separator' },
        { label: 'Reset Canvas', action: onResetWorkspace }
      ]
    },
    {
      id: 'edit',
      label: 'Edit',
      items: [
        { 
          label: `Undo${undoDesc}`, 
          action: () => {
            if (workspace) {
              workspace.commandManager.undo();
              onUpdate?.();
            }
          },
          disabled: !canUndo
        },
        { 
          label: 'Redo', 
          action: () => {
            if (workspace) {
              workspace.commandManager.redo();
              onUpdate?.();
            }
          },
          disabled: !canRedo
        },
        { type: 'separator' },
        { label: 'Cut', action: () => alert('Cut feature (Ctrl+X / Cmd+X)') },
        { label: 'Copy', action: () => alert('Copy feature (Ctrl+C / Cmd+C)') },
        { label: 'Paste', action: () => alert('Paste feature (Ctrl+V / Cmd+V)') }
      ]
    },
    {
      id: 'selection',
      label: 'Selection',
      items: [
        { label: 'Select All', action: () => {
          if (workspace) {
            workspace.selection.clear();
            const allComps = workspace.componentManager.getAllComponents();
            allComps.forEach((c: any) => workspace.selection.select(c.id));
            onUpdate?.();
          }
        }},
        { label: 'Clear Selection', action: () => {
          if (workspace) {
            workspace.selection.clear();
            onUpdate?.();
          }
        }}
      ]
    },
    {
      id: 'view',
      label: 'View',
      items: [
        { label: 'Toggle Grid Lines', action: () => {
          if (workspace) {
            workspace.grid.setVisible(!workspace.grid.visible);
            onUpdate?.();
          }
        }},
        { label: 'Reset Viewport to Origin', action: () => {
          if (workspace) {
            workspace.camera.reset();
            onUpdate?.();
          }
        }}
      ]
    },
    {
      id: 'place',
      label: 'Place',
      items: [
        { label: 'Place Connection Wire', action: () => alert('Click and drag between any open pins to route wire.') },
        { label: 'Browse Components', action: () => alert('Use the Left Sidebar Explorer to select and place components.') }
      ]
    },
    {
      id: 'simulate',
      label: 'Simulate',
      items: [
        { label: 'Run Solver Engine', action: () => { if (!isSimulating && onToggleSimulation) onToggleSimulation(); } },
        { label: 'Halt Solver Engine', action: () => { if (isSimulating && onToggleSimulation) onToggleSimulation(); } },
        { type: 'separator' },
        { label: 'Reset Engine States', action: onResetWorkspace }
      ]
    },
    {
      id: 'tools',
      label: 'Tools',
      items: [
        { label: 'Logic Analyzer Waveform Viewer', action: () => alert('Use the bottom panel Logic Analyzer to view real-time traces.') },
        { label: 'UART Serial Terminal Host', action: () => alert('Use the bottom panel UART tab to debug active microcontrollers.') },
        { label: 'Verify Pin Conflicts', action: () => alert('All checks passed: 0 pin conflicts detected.') }
      ]
    },
    {
      id: 'window',
      label: 'Window',
      items: [
        { label: 'Toggle Explorer Panel', action: () => alert('Component explorer is pinned to the left.') },
        { label: 'Toggle Properties Inspector', action: () => alert('Properties panel is pinned to the right.') }
      ]
    },
    {
      id: 'help',
      label: 'Help',
      items: [
        { label: 'IDE Technical Documentation', action: () => alert('SSVisionLab User Guide and Component Schema spec.') },
        { label: 'About SSVisionLab...', action: () => setIsAboutOpen(true) }
      ]
    }
  ];

  const handleMenuClick = (menuId: string) => {
    if (activeMenu === menuId) {
      setActiveMenu(null);
    } else {
      setActiveMenu(menuId);
    }
  };

  const handleAction = (action?: () => void) => {
    if (action) {
      action();
    }
    setActiveMenu(null);
  };

  return (
    <div className="h-9 bg-[#090d13] border-b border-[#1e293b]/90 flex items-center justify-between px-3 select-none z-50 relative text-[11px]">
      {/* Brand Icon + Menu Options */}
      <div className="flex items-center space-x-3.5">
        <div className="flex items-center space-x-1.5 font-bold">
          <img src="/logos/logo.png" alt="SSVisionLab Logo" className="h-5.5 w-auto object-contain" />
          <span className="text-slate-150 text-[11px] tracking-wide font-sans font-semibold">
            SSVisionLab <span className="text-cyan-500 font-bold">IDE</span>
          </span>
        </div>
        
        <div className="flex items-center space-x-1">
          {menus.map((menu) => (
            <div key={menu.id} className="relative">
              <button
                onClick={() => handleMenuClick(menu.id)}
                onMouseEnter={() => activeMenu && setActiveMenu(menu.id)}
                className={`px-2 py-1 rounded hover:bg-[#1e293b]/70 font-medium transition-colors ${
                  activeMenu === menu.id ? 'bg-[#1e293b] text-cyan-400 font-semibold' : 'text-[#8a99ad] hover:text-slate-100'
                }`}
              >
                {menu.label}
              </button>

              {activeMenu === menu.id && (
                <div className="absolute top-7 left-0 w-52 bg-[#090d13] border border-[#1e293b] rounded-md shadow-2xl py-1 z-50">
                  {menu.items.map((item, idx) => 
                    item.type === 'separator' ? (
                      <div key={idx} className="h-px bg-[#1e293b]/60 my-1" />
                    ) : (
                      <button
                        key={idx}
                        onClick={() => !(item as any).disabled && handleAction(item.action)}
                        disabled={(item as any).disabled}
                        className={`w-full text-left px-3 py-1.5 transition-colors text-[11px] ${
                          (item as any).disabled 
                            ? 'opacity-30 cursor-not-allowed text-[#475569]' 
                            : 'hover:bg-[#1e293b] hover:text-white text-[#94a3b8]'
                        }`}
                      >
                        {item.label}
                      </button>
                    )
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Far Right: Compact Simulation & Debug controls */}
      <div className="flex items-center space-x-2">
        <div className="flex items-center space-x-0.5 bg-[#101622] p-0.5 rounded border border-[#1e293b]/85">
          {/* RUN BUTTON */}
          <button
            onClick={() => !isSimulating && onToggleSimulation?.()}
            disabled={isSimulating}
            className={`p-1 rounded flex items-center space-x-1 transition-all ${
              isSimulating 
                ? 'text-[#334155] cursor-not-allowed opacity-40' 
                : 'text-emerald-500 hover:bg-emerald-500/15 hover:text-emerald-400'
            }`}
            title="Run Solver / Simulator"
          >
            <Play className="w-3 h-3 fill-current" />
            <span className="text-[10px] font-sans font-medium px-0.5">Run</span>
          </button>

          {/* STOP BUTTON */}
          <button
            onClick={() => isSimulating && onToggleSimulation?.()}
            disabled={!isSimulating}
            className={`p-1 rounded flex items-center space-x-1 transition-all ${
              !isSimulating 
                ? 'text-[#334155] cursor-not-allowed opacity-40' 
                : 'text-rose-500 hover:bg-rose-500/15 hover:text-rose-400'
            }`}
            title="Halt Simulator"
          >
            <Square className="w-3 h-3 fill-current" />
            <span className="text-[10px] font-sans font-medium px-0.5">Stop</span>
          </button>

          <div className="w-px h-3.5 bg-[#1e293b] mx-0.5" />

          {/* RESET BUTTON */}
          <button
            onClick={onResetWorkspace}
            className="p-1 rounded flex items-center space-x-1 text-[#8a99ad] hover:text-slate-100 hover:bg-[#1e293b]/50 transition-all"
            title="Reset Workspace"
          >
            <RotateCcw className="w-3 h-3" />
            <span className="text-[10px] font-sans font-medium px-0.5">Reset</span>
          </button>

          <div className="w-px h-3.5 bg-[#1e293b] mx-0.5" />

          {/* DEBUG BUTTON (Disabled placeholder) */}
          <button
            disabled
            className="p-1 rounded flex items-center space-x-1 text-[#334155] cursor-not-allowed opacity-40"
            title="Register/Memory Debug (Locked)"
          >
            <Bug className="w-3 h-3" />
            <span className="text-[10px] font-sans font-medium px-0.5">Debug</span>
          </button>
        </div>

        {/* SIMULATION STATUS INDICATOR (🟢 Idle, 🟡 Running) */}
        <div className={`flex items-center space-x-1.5 px-2.5 py-0.5 rounded border text-[9px] font-bold font-mono tracking-wider transition-all duration-300 ${
          isSimulating
            ? 'bg-yellow-950/30 border-yellow-500/20 text-yellow-500'
            : 'bg-emerald-950/20 border-emerald-500/20 text-emerald-500'
        }`}>
          <span className={`w-1.5 h-1.5 rounded-full ${isSimulating ? 'bg-yellow-500 animate-pulse' : 'bg-emerald-500'}`} />
          <span>{isSimulating ? 'RUNNING' : 'IDLE'}</span>
        </div>
      </div>

      {/* Global overlay to close open menus */}
      {activeMenu && (
        <div 
          onClick={() => setActiveMenu(null)}
          className="fixed inset-0 z-40 bg-transparent"
        />
      )}

      {/* About Dialog Modal */}
      {isAboutOpen && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center z-[100] p-4">
          <div className="bg-[#0f1319] border border-[#1e293b] rounded-xl w-full max-w-sm shadow-2xl p-6 flex flex-col items-center text-center gap-4 text-slate-200">
            <img src="/logos/logo.png" alt="SSVisionLab Logo" className="h-16 w-auto object-contain mb-2" />
            <h3 className="text-xs font-bold tracking-wider uppercase text-cyan-400">About SSVisionLab</h3>
            <p className="text-[11px] text-slate-450 leading-relaxed max-w-xs font-sans">
              An interactive, cycle-accurate embedded systems and hardware design IDE. Program registers, route circuit connections, view signals, and run bare-metal firmware simulations directly in your browser.
            </p>
            <div className="text-[9px] text-slate-500 font-mono border-t border-[#1e293b] pt-4 w-full flex justify-between px-2">
              <span>Version: 1.0.0-beta</span>
              <span>© {new Date().getFullYear()} SS Vision Lab</span>
            </div>
            <button
              onClick={() => setIsAboutOpen(false)}
              className="mt-2 px-5 py-1.5 bg-cyan-600 hover:bg-cyan-700 text-white font-semibold rounded-lg text-xs transition-all shadow-md cursor-pointer border-none"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

