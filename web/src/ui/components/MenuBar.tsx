import React, { useState } from 'react';
import { Workspace } from '../../editor/workspace/Workspace';
import * as LucideIcons from 'lucide-react';
import { ChevronDown } from 'lucide-react';
import { useWorkspaceManager, WorkspaceType } from '../../core/services/WorkspaceContext';
import { WorkspaceRegistry } from '../../core/workspace/WorkspaceRegistry';
import { PlaceComponentCommand, DeleteComponentCommand } from '../../editor/commands/Command';
import { ERCManager } from '../../electronics/electrical/ERCManager';
import { ValidationReportModal } from './library/ValidationReportModal';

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
  const { activeWorkspace, setWorkspace, getWorkspaceLabel, layouts, updateLayout } = useWorkspaceManager();
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const [isWorkspaceDropdownOpen, setIsWorkspaceDropdownOpen] = useState(false);
  const [isValidationReportOpen, setIsValidationReportOpen] = useState(false);

  const workspaceOptions = WorkspaceRegistry.getAll().map(opt => {
    const IconComp = (LucideIcons as any)[opt.icon] || LucideIcons.LayoutGrid;
    const colorClass = opt.id === 'schematic' ? 'text-cyan-400' : opt.id === 'logic_simulation' ? 'text-emerald-400' : 'text-rose-400';
    return {
      id: opt.id as WorkspaceType,
      label: opt.name,
      icon: <IconComp className={`w-3.5 h-3.5 ${colorClass}`} />,
      desc: opt.description
    };
  });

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
        { 
          label: 'Cut', 
          action: () => {
            if (workspace) {
              const selectedIds = workspace.selection.selectedComponentIds;
              if (selectedIds.length > 0) {
                const comp = workspace.componentManager.getComponent(selectedIds[0]);
                if (comp) {
                  const serialized = {
                    definitionId: comp.definitionId,
                    transform: comp.transform,
                    properties: comp.properties,
                    metadata: comp.metadata
                  };
                  localStorage.setItem('ssvisionlab_clipboard_component', JSON.stringify(serialized));
                  const command = new DeleteComponentCommand(workspace, [comp], undefined, onUpdate);
                  workspace.commandManager.execute(command);
                  onUpdate?.();
                }
              }
            }
          }
        },
        { 
          label: 'Copy', 
          action: () => {
            if (workspace) {
              const selectedIds = workspace.selection.selectedComponentIds;
              if (selectedIds.length > 0) {
                const comp = workspace.componentManager.getComponent(selectedIds[0]);
                if (comp) {
                  const serialized = {
                    definitionId: comp.definitionId,
                    transform: comp.transform,
                    properties: comp.properties,
                    metadata: comp.metadata
                  };
                  localStorage.setItem('ssvisionlab_clipboard_component', JSON.stringify(serialized));
                }
              }
            }
          } 
        },
        { 
          label: 'Paste', 
          action: () => {
            if (workspace) {
              const serializedStr = localStorage.getItem('ssvisionlab_clipboard_component');
              if (serializedStr) {
                const serialized = JSON.parse(serializedStr);
                const newId = `${serialized.definitionId}_${Date.now()}`;
                const newTransform = {
                  position: {
                    x: (serialized.transform?.position?.x ?? 0) + 40,
                    y: (serialized.transform?.position?.y ?? 0) + 40,
                  },
                  rotation: serialized.transform?.rotation ?? 0,
                  scale: serialized.transform?.scale ?? { x: 1, y: 1 }
                };
                const command = new PlaceComponentCommand(
                  workspace,
                  newId,
                  serialized.definitionId,
                  newTransform,
                  serialized.properties,
                  serialized.metadata,
                  undefined,
                  onUpdate
                );
                workspace.commandManager.execute(command);
                onUpdate?.();
              }
            }
          } 
        }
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
        { 
          label: 'Place Connection Wire', 
          action: () => {
            if (workspace) {
              (workspace as any).currentTool = 'wire';
              workspace.emit('toolChange' as any, { tool: 'wire' });
              onUpdate?.();
            }
          }
        },
        { 
          label: 'Browse Components', 
          action: () => {
            if (workspace) {
              const current = layouts[activeWorkspace];
              if (current.propertyPanelWidth === 0) {
                updateLayout(activeWorkspace, { propertyPanelWidth: 280 });
              }
              onUpdate?.();
            }
          } 
        }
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
        { 
          label: 'Logic Analyzer Waveform Viewer', 
          action: () => {
            if (workspace) {
              updateLayout(activeWorkspace, { isBottomOpen: true });
              workspace.emit('selectBottomTab' as any, { tab: 'analyzer' });
              onUpdate?.();
            }
          } 
        },
        { 
          label: 'UART Serial Terminal Host', 
          action: () => {
            if (workspace) {
              updateLayout(activeWorkspace, { isBottomOpen: true });
              workspace.emit('selectBottomTab' as any, { tab: 'uart' });
              onUpdate?.();
            }
          } 
        },
        { 
          label: 'Verify Pin Conflicts', 
          action: () => {
            if (workspace) {
              const comps = workspace.componentManager.getAllComponents();
              const wires = workspace.wireManager ? workspace.wireManager.getWires() : [];
              const violations = ERCManager.getInstance().runChecks(comps, wires);
              if (violations.length === 0) {
                if (typeof (workspace as any).showToast === 'function') {
                  (workspace as any).showToast('Electrical Rules Check (ERC) Completed Successfully: ✓ No pin conflicts, floating inputs, or short circuits detected.', 'success');
                }
              } else {
                const violationSummary = violations.map(v => `[${v.severity}] ${v.description}`).join('; ');
                if (typeof (workspace as any).showToast === 'function') {
                  (workspace as any).showToast(`ERC completed with ${violations.length} violation(s): ${violationSummary.slice(0, 120)}...`, 'warning');
                }
              }
            } else {
              console.warn('No active workspace to verify.');
            }
          } 
        }
      ]
    },
    {
      id: 'window',
      label: 'Window',
      items: [
        { 
          label: 'Toggle Explorer Panel', 
          action: () => {
            const current = layouts[activeWorkspace];
            const newWidth = current.propertyPanelWidth > 0 ? 0 : 280;
            updateLayout(activeWorkspace, { propertyPanelWidth: newWidth });
            onUpdate?.();
          } 
        },
        { 
          label: 'Toggle Properties Inspector', 
          action: () => {
            const current = layouts[activeWorkspace];
            const newWidth = current.sidebarWidth > 0 ? 0 : 310;
            updateLayout(activeWorkspace, { sidebarWidth: newWidth });
            onUpdate?.();
          } 
        }
      ]
    },
    {
      id: 'help',
      label: 'Help',
      items: [
        { 
          label: 'IDE Technical Documentation', 
          action: () => setIsValidationReportOpen(true) 
        },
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

        <div className="h-4 w-px bg-[#1e293b]/60 mx-1" />
        
        {/* Workspace Swapper */}
        <div className="relative">
          <button
            onClick={() => {
              setIsWorkspaceDropdownOpen(!isWorkspaceDropdownOpen);
              setActiveMenu(null);
            }}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#101622] hover:bg-[#1e293b]/60 border border-[#1e293b]/80 text-[#94a3b8] hover:text-slate-100 transition-all font-medium text-[10px] uppercase tracking-wider cursor-pointer"
          >
            {workspaceOptions.find(opt => opt.id === activeWorkspace)?.icon}
            <span>{getWorkspaceLabel(activeWorkspace)}</span>
            <ChevronDown className="w-3 h-3 text-[#475569]" />
          </button>

          {isWorkspaceDropdownOpen && (
            <div className="absolute top-7 left-0 w-64 bg-[#090d13] border border-[#1e293b] rounded-md shadow-2xl py-1 z-[60]">
              <div className="px-2.5 py-1 text-[9px] uppercase tracking-wider text-slate-500 font-bold border-b border-[#1e293b]/50 mb-1">
                Select Active Workspace
              </div>
              {workspaceOptions.map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => {
                    setWorkspace(opt.id, workspace);
                    setIsWorkspaceDropdownOpen(false);
                    onUpdate?.();
                  }}
                  className={`w-full text-left px-3 py-2 flex flex-col gap-0.5 hover:bg-[#1e293b] transition-colors cursor-pointer ${
                    activeWorkspace === opt.id ? 'bg-[#101622] text-cyan-400 font-semibold' : 'text-[#8a99ad]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-[11px] font-semibold">
                    {opt.icon}
                    <span className={activeWorkspace === opt.id ? 'text-slate-100' : ''}>{opt.label}</span>
                  </div>
                  <span className="text-[9px] text-[#475569] leading-tight pl-5">
                    {opt.desc}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Far Right: Clean, empty space */}
      <div className="flex items-center space-x-2">
      </div>

      {/* Global overlay to close open menus */}
      {(activeMenu || isWorkspaceDropdownOpen) && (
        <div 
          onClick={() => {
            setActiveMenu(null);
            setIsWorkspaceDropdownOpen(false);
          }}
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

      {/* Validation Report Modal */}
      <ValidationReportModal 
        isOpen={isValidationReportOpen} 
        onClose={() => setIsValidationReportOpen(false)} 
      />
    </div>
  );
};

