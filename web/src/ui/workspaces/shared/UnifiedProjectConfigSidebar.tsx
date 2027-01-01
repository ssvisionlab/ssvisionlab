import React, { useEffect, useState } from 'react';
import {
  SlidersHorizontal,
  Edit3,
  Cpu,
  FolderPlus,
  FolderOpen,
  Save,
  HardDrive,
  Loader2,
  FileCode2,
  ChevronDown,
  Upload,
  Download,
  Trash2,
} from 'lucide-react';
import { DEFAULT_DEVICES, DEFAULT_PROGRAMMERS } from '../../panels/EmbeddedPlatform/constants';
import type { EmbeddedProject } from '../../panels/EmbeddedPlatform/types';
import type { WorkspaceFamily } from '../../../core/services/workspaceRouting';
import { isDuplicateProjectName } from '../../../core/utils/projectFileTransfer';

interface UnifiedProjectConfigSidebarProps {
  isOpen: boolean;
  workspaceFamily: Exclude<WorkspaceFamily, 'fpga'>;
  workspaceLabel: string;
  targetLabel: string;
  projectName: string;
  existingProjectNames?: string[];
  componentCount: number;
  wireCount: number;
  onRenameProject: (nextName: string) => boolean | void;
  onNewProject: () => void;
  onOpenProject: () => void;
  onSaveProject: () => void;
  onSaveToDrive: () => void;
  onImportProject?: () => void;
  onExportProject?: () => void;
  onDeleteProject?: () => void;
  isDriveSyncing?: boolean;
  driveConnectedLabel?: string | null;
  // Microcontroller-specific fields (when workspaceFamily === 'microcontroller')
  embeddedProject?: EmbeddedProject | null;
  onUpdateEmbeddedProject?: React.Dispatch<React.SetStateAction<EmbeddedProject>>;
  onOpenFirmwareFile?: (path: string) => void;
}

export const UnifiedProjectConfigSidebar: React.FC<UnifiedProjectConfigSidebarProps> = ({
  isOpen,
  workspaceFamily,
  workspaceLabel,
  targetLabel,
  projectName,
  existingProjectNames = [],
  componentCount,
  wireCount,
  onRenameProject,
  onNewProject,
  onOpenProject,
  onSaveProject,
  onSaveToDrive,
  onImportProject,
  onExportProject,
  onDeleteProject,
  isDriveSyncing = false,
  driveConnectedLabel = null,
  embeddedProject = null,
  onUpdateEmbeddedProject,
  onOpenFirmwareFile,
}) => {
  const [nameDraft, setNameDraft] = useState(projectName);

  useEffect(() => {
    setNameDraft(projectName);
  }, [projectName]);

  const trimmedDraft = nameDraft.trim();
  const isDuplicateDraft =
    trimmedDraft.length > 0 &&
    trimmedDraft !== projectName &&
    isDuplicateProjectName(trimmedDraft, existingProjectNames, projectName);

  const commitName = () => {
    const trimmed = nameDraft.trim();
    if (!trimmed) {
      setNameDraft(projectName);
      return;
    }
    if (trimmed === projectName) {
      return;
    }
    if (isDuplicateProjectName(trimmed, existingProjectNames, projectName)) {
      onRenameProject(trimmed);
      setNameDraft(projectName);
      return;
    }
    const ok = onRenameProject(trimmed);
    if (ok === false) {
      setNameDraft(projectName);
    }
  };

  const accentIcon = workspaceFamily === 'microcontroller' ? 'text-amber-400' : 'text-cyan-400';
  const focusBorder = workspaceFamily === 'microcontroller' ? 'focus:border-amber-400' : 'focus:border-cyan-400';
  const activeDevice = embeddedProject
    ? DEFAULT_DEVICES.find((d) => d.id === embeddedProject.deviceId) || DEFAULT_DEVICES[0]
    : null;

  return (
    <aside
      aria-label="Project Config Sidebar"
      className={`shrink-0 h-full bg-[#0b111e] border-r border-[#1b2438] overflow-hidden transition-[width] duration-200 ease-out flex flex-col absolute md:static inset-y-0 left-0 z-40 shadow-2xl md:shadow-none ${
        isOpen ? 'w-[272px] max-w-[85vw]' : 'w-0 border-r-0'
      }`}
    >
      <div className="w-[272px] h-full flex flex-col overflow-y-auto scrollbar-thin">
        {/* Identical Header Shell Across All 3 Workspaces */}
        <div className="h-12 px-4 border-b border-[#182235] flex items-center gap-2 shrink-0">
          <SlidersHorizontal size={14} className={accentIcon} />
          <span className="text-[11px] font-bold uppercase tracking-[0.09em] text-slate-100">
            PROJECT CONFIG
          </span>
        </div>

        <div className="p-4 flex flex-col gap-5 text-slate-200">
          {/* 1. Project Identity */}
          <section className="flex flex-col gap-1.5">
            <label
              htmlFor="unified-project-identity"
              className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400"
            >
              <Edit3 size={11} className="text-slate-500" />
              Project Identity
            </label>
            <div className="relative flex items-center">
              <input
                id="unified-project-identity"
                type="text"
                value={nameDraft}
                aria-invalid={isDuplicateDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={commitName}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (isDuplicateDraft) return;
                    (e.target as HTMLInputElement).blur();
                  }
                  if (e.key === 'Escape') {
                    setNameDraft(projectName);
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                className={`w-full h-9 pl-3 pr-8 rounded-lg bg-[#090e19] border ${
                  isDuplicateDraft
                    ? 'border-rose-500/70 focus:border-rose-400'
                    : `border-[#222f4a] ${focusBorder}`
                } focus:outline-none text-[12px] font-semibold text-white transition-colors`}
              />
              <Edit3 size={12} className="text-slate-500 absolute right-2.5 pointer-events-none" />
            </div>
            {isDuplicateDraft && (
              <p className="text-[11px] text-rose-300 leading-snug">
                A project named &ldquo;{trimmedDraft}&rdquo; already exists. Choose a different name.
              </p>
            )}
          </section>

          {/* 2. Target Platform */}
          <section className="flex flex-col gap-2">
            <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
              <Cpu size={11} className="text-slate-500" />
              Target Platform
            </span>
            <div className="h-9 px-3 rounded-lg bg-[#090e19] border border-[#222f4a] flex items-center text-[12px] font-medium text-slate-200">
              {activeDevice ? activeDevice.name : targetLabel}
            </div>
            <div className="px-3 py-2.5 rounded-lg bg-[#0e1526] border border-[#1d2942] flex flex-col gap-1">
              <span className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                Workspace
              </span>
              <span className={`text-[11px] font-mono font-semibold tracking-wide ${accentIcon}`}>
                {workspaceLabel}
              </span>
            </div>
          </section>

          {/* 3. Workspace-Specific Settings */}
          {workspaceFamily === 'circuit' && (
            <section className="flex flex-col gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                Circuit Summary
              </span>
              <div className="grid grid-cols-2 gap-2">
                <div className="px-3 py-2 rounded-lg bg-[#090e19] border border-[#222f4a]">
                  <div className="text-[9.5px] uppercase text-slate-500 font-semibold">Parts</div>
                  <div className="text-[15px] font-mono font-bold text-white tabular-nums">{componentCount}</div>
                </div>
                <div className="px-3 py-2 rounded-lg bg-[#090e19] border border-[#222f4a]">
                  <div className="text-[9.5px] uppercase text-slate-500 font-semibold">Wires</div>
                  <div className="text-[15px] font-mono font-bold text-white tabular-nums">{wireCount}</div>
                </div>
              </div>
            </section>
          )}

          {workspaceFamily === 'microcontroller' && embeddedProject && onUpdateEmbeddedProject && activeDevice && (
            <>
              <section className="flex flex-col gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                  MCU Configuration
                </span>
                <div className="relative h-9 rounded-lg bg-[#090e19] border border-[#222f4a] flex items-center px-2.5">
                  <select
                    aria-label="Target MCU Device"
                    value={embeddedProject.deviceId}
                    onChange={(e) => {
                      const nextDev = DEFAULT_DEVICES.find((d) => d.id === e.target.value);
                      if (!nextDev) return;
                      onUpdateEmbeddedProject((prev) => ({
                        ...prev,
                        deviceId: nextDev.id,
                        settings: {
                          ...prev.settings,
                          baudRate: nextDev.supportedBaudRates.includes(115200)
                            ? 115200
                            : nextDev.supportedBaudRates[0],
                          programmerId: nextDev.defaultProgrammerId,
                        },
                      }));
                    }}
                    className="w-full appearance-none bg-transparent pr-5 text-[11.5px] font-medium text-white focus:outline-none cursor-pointer"
                  >
                    {DEFAULT_DEVICES.map((d) => (
                      <option key={d.id} value={d.id} className="bg-[#0f1728] text-white">
                        {d.family} · {d.name.split(' ').slice(1).join(' ')}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={12} className="text-slate-400 absolute right-2.5 pointer-events-none" />
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                  <div className="px-2.5 py-2 rounded-lg bg-[#090e19] border border-[#222f4a]">
                    <div className="text-[9px] font-sans uppercase text-slate-500 font-semibold">Flash</div>
                    <div className="text-white font-semibold">{activeDevice.flashKb} KB</div>
                  </div>
                  <div className="px-2.5 py-2 rounded-lg bg-[#090e19] border border-[#222f4a]">
                    <div className="text-[9px] font-sans uppercase text-slate-500 font-semibold">SRAM</div>
                    <div className="text-white font-semibold">{activeDevice.sramKb} KB</div>
                  </div>
                </div>

                <div className="relative h-9 rounded-lg bg-[#090e19] border border-[#222f4a] flex items-center justify-between px-3">
                  <span className="text-[11px] text-slate-400">Programmer</span>
                  <select
                    aria-label="Programmer Interface"
                    value={embeddedProject.settings.programmerId}
                    onChange={(e) =>
                      onUpdateEmbeddedProject((prev) => ({
                        ...prev,
                        settings: { ...prev.settings, programmerId: e.target.value },
                      }))
                    }
                    className="appearance-none bg-transparent text-right pr-1 text-[11px] font-semibold text-white focus:outline-none cursor-pointer"
                  >
                    {DEFAULT_PROGRAMMERS.map((p) => (
                      <option key={p.id} value={p.id} className="bg-[#0f1728] text-white">
                        {p.id}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-slate-400">Optimization</span>
                  <div className="grid grid-cols-5 gap-1">
                    {(['O0', 'O1', 'O2', 'O3', 'Os'] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() =>
                          onUpdateEmbeddedProject((prev) => ({
                            ...prev,
                            settings: { ...prev.settings, optimization: opt },
                          }))
                        }
                        className={`py-1 rounded text-[10px] font-mono font-bold border cursor-pointer ${
                          embeddedProject.settings.optimization === opt
                            ? 'bg-amber-500/15 border-amber-400/50 text-amber-300'
                            : 'bg-[#090e19] border-[#222f4a] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        -{opt}
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              <section className="flex flex-col gap-1.5 pt-2 border-t border-[#182235]">
                <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                  Firmware Files
                </span>
                <div className="flex flex-col gap-0.5">
                  {Object.values(embeddedProject.files).map((file) => (
                    <button
                      key={file.path}
                      type="button"
                      onClick={() => onOpenFirmwareFile?.(file.path)}
                      className={`w-full px-2.5 py-1.5 rounded-md text-left flex items-center gap-2 text-[11px] font-mono transition-colors cursor-pointer ${
                        embeddedProject.activeFilePath === file.path
                          ? 'bg-amber-500/15 text-amber-200 border border-amber-500/30'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-[#131d32] border border-transparent'
                      }`}
                    >
                      <FileCode2 size={12} className="text-amber-400 shrink-0" />
                      <span className="truncate">{file.name}</span>
                    </button>
                  ))}
                </div>
              </section>
            </>
          )}

          {/* 4. Shared Project & Google Drive Actions (identical across all workspaces) */}
          <section className="flex flex-col gap-2 pt-3 border-t border-[#182235]">
            <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
              Storage &amp; Google Drive
            </span>

            <button
              type="button"
              onClick={onSaveToDrive}
              disabled={isDriveSyncing}
              className="h-9 px-3 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/45 text-sky-200 text-[12px] font-semibold flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              {isDriveSyncing ? <Loader2 size={14} className="animate-spin" /> : <HardDrive size={14} />}
              <span>Save to Google Drive</span>
            </button>
            {driveConnectedLabel && (
              <span className="text-[10px] text-slate-500 truncate px-1">{driveConnectedLabel}</span>
            )}

            <button
              type="button"
              onClick={onSaveProject}
              className="h-9 px-3 rounded-lg bg-[#0e1526] hover:bg-[#152039] border border-[#1f2c48] text-emerald-300 text-[12px] font-medium flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Save size={14} />
              <span>Save Project</span>
            </button>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={onImportProject ?? onOpenProject}
                className="h-9 px-2.5 rounded-lg bg-[#0e1526] hover:bg-[#152039] border border-[#1f2c48] text-teal-300 text-[11.5px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Upload size={13} />
                <span>Import</span>
              </button>
              <button
                type="button"
                onClick={onExportProject ?? onSaveProject}
                className="h-9 px-2.5 rounded-lg bg-[#0e1526] hover:bg-[#152039] border border-[#1f2c48] text-sky-300 text-[11.5px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Download size={13} />
                <span>Download</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onOpenProject}
              className="h-9 px-3 rounded-lg bg-[#0e1526] hover:bg-[#152039] border border-[#1f2c48] text-slate-200 text-[12px] font-medium flex items-center gap-2 transition-colors cursor-pointer"
            >
              <FolderOpen size={14} className="text-indigo-300" />
              <span>Open / Manage Saved</span>
            </button>
            <button
              type="button"
              onClick={onNewProject}
              className="h-9 px-3 rounded-lg bg-[#0e1526] hover:bg-[#152039] border border-[#1f2c48] text-slate-300 text-[12px] font-medium flex items-center gap-2 transition-colors cursor-pointer"
            >
              <FolderPlus size={14} className="text-cyan-300" />
              <span>Create / New Project</span>
            </button>
            {onDeleteProject && (
              <button
                type="button"
                onClick={onDeleteProject}
                className="h-9 px-3 rounded-lg bg-[#0e1526] hover:bg-rose-500/15 border border-[#1f2c48] hover:border-rose-500/40 text-rose-300 text-[12px] font-medium flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Trash2 size={14} />
                <span>Delete Project</span>
              </button>
            )}
          </section>
        </div>
      </div>
    </aside>
  );
};
