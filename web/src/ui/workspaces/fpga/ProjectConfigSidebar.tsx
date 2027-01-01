import React, { useEffect, useState } from 'react';
import {
  SlidersHorizontal,
  Edit3,
  Cpu,
  Box,
  Clock,
  Wrench,
  ChevronDown,
  HardDrive,
  Loader2,
  Save,
  FolderOpen,
  Upload,
  Download,
  Trash2,
} from 'lucide-react';
import { useFPGAContext } from './FPGAWorkbenchContext';
import { useWindowMouseDrag } from '../../hooks/useWindowMouseDrag';
import {
  SIMULATOR_OPTIONS,
  formatFrequencyMHz,
} from './workbenchHelpers';
import { isDuplicateProjectName } from '../../../core/utils/projectFileTransfer';

interface ProjectConfigSidebarProps {
  isOpen: boolean;
}

export const ProjectConfigSidebar: React.FC<ProjectConfigSidebarProps> = ({ isOpen }) => {
  const {
    project,
    projectMeta,
    updateProjectMeta,
    updateFrequencyMHz,
    handleRename,
    driveProjects,
    savedProjects,
    showToast,
    authStatus,
    isDriveSyncing,
    handleSave,
    signInWithGoogle,
    openProjectsHub,
    importProjectJson,
    exportProjectJson,
    deleteProject,
  } = useFPGAContext();

  const [sidebarWidth, setSidebarWidth] = useState(272);
  const [nameDraft, setNameDraft] = useState(project?.name ?? 'Untitled Project');
  const [topDraft, setTopDraft] = useState(projectMeta.topModule);
  const [freqDraft, setFreqDraft] = useState(
    formatFrequencyMHz(project?.settings.frequencyHz ?? 100_000_000)
  );
  const [freqError, setFreqError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const importInputRef = React.useRef<HTMLInputElement>(null);
  const attachResizeListeners = useWindowMouseDrag();

  useEffect(() => {
    setNameDraft(project?.name ?? 'Untitled Project');
  }, [project?.name]);

  useEffect(() => {
    setTopDraft(projectMeta.topModule);
  }, [projectMeta.topModule]);

  useEffect(() => {
    setFreqDraft(formatFrequencyMHz(project?.settings.frequencyHz ?? 100_000_000));
    setFreqError(null);
  }, [project?.settings.frequencyHz]);

  if (!project) return null;

  const trimmedDraft = nameDraft.trim();
  const otherProjectNames = [
    ...driveProjects.filter((d) => d.driveFolderId !== project.id).map((d) => d.name),
    ...savedProjects.filter((s) => s.id !== project.id).map((s) => s.project.name),
  ];
  const isDuplicateDraft =
    trimmedDraft.length > 0 &&
    trimmedDraft !== project.name &&
    isDuplicateProjectName(trimmedDraft, otherProjectNames);

  const commitName = () => {
    const trimmed = nameDraft.trim();
    if (!trimmed) {
      setNameDraft(project.name);
      return;
    }
    if (trimmed === project.name) {
      return;
    }
    if (isDuplicateProjectName(trimmed, otherProjectNames)) {
      showToast(`A project named "${trimmed}" already exists. Choose a different name.`, 'warning');
      setNameDraft(project.name);
      return;
    }
    const renamed = handleRename(trimmed);
    if (renamed) {
      showToast(`Renamed project to "${trimmed}".`, 'success');
    } else {
      setNameDraft(project.name);
    }
  };

  const commitTopModule = () => {
    const sanitized = topDraft.trim().replace(/[^a-zA-Z0-9_]/g, '');
    if (!sanitized) {
      setTopDraft(projectMeta.topModule);
      return;
    }
    setTopDraft(sanitized);
    if (sanitized !== projectMeta.topModule) {
      updateProjectMeta({ topModule: sanitized });
    }
  };

  const commitFrequency = () => {
    const ok = updateFrequencyMHz(freqDraft);
    if (!ok) {
      setFreqError('Enter a value between 0.001 and 1000 MHz.');
      return;
    }
    setFreqError(null);
  };

  const handleResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = sidebarWidth;
    attachResizeListeners((moveEvent) => {
      setSidebarWidth(Math.max(220, Math.min(520, startWidth + moveEvent.clientX - startX)));
    });
  };

  return (
    <aside
      aria-label="Project Config Sidebar"
      className={`shrink-0 h-full max-w-[85vw] bg-[#0b111e] border-r border-[#1b2438] overflow-hidden transition-[width] duration-200 ease-out flex flex-col absolute md:relative inset-y-0 left-0 z-40 shadow-2xl md:shadow-none ${
        isOpen ? '' : 'w-0 border-r-0'
      }`}
      style={{ width: isOpen ? sidebarWidth : 0 }}
    >
      <div className="w-full h-full flex flex-col overflow-y-auto scrollbar-thin">
        {/* Header */}
        <div className="h-12 px-4 border-b border-[#182235] flex items-center gap-2 shrink-0">
          <SlidersHorizontal size={14} className="text-indigo-400" />
          <span className="text-[11px] font-bold uppercase tracking-[0.09em] text-slate-100">
            PROJECT CONFIG
          </span>
        </div>

        <div className="p-4 flex flex-col gap-5 text-slate-200">
          {/* Project Identity */}
          <section className="flex flex-col gap-1.5">
            <label
              htmlFor="fpga-project-identity"
              className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400"
            >
              <Edit3 size={11} className="text-slate-500" />
              Project Identity
            </label>
            <div className="relative flex items-center">
              <input
                id="fpga-project-identity"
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
                    setNameDraft(project.name);
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                className={`w-full h-9 pl-3 pr-8 rounded-lg bg-[#090e19] border focus:outline-none text-[12px] font-semibold text-white transition-colors ${
                  isDuplicateDraft
                    ? 'border-rose-500/70 focus:border-rose-400'
                    : 'border-[#222f4a] focus:border-indigo-500'
                }`}
              />
              <Edit3 size={12} className="text-slate-500 absolute right-2.5 pointer-events-none" />
            </div>
            {isDuplicateDraft && (
              <p className="text-[11px] text-rose-300 leading-snug">
                A project named &ldquo;{trimmedDraft}&rdquo; already exists. Choose a different name.
              </p>
            )}
          </section>

          {/* Target Platform */}
          <section className="flex flex-col gap-2">
            <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
              <Cpu size={11} className="text-slate-500" />
              Target Platform
            </span>
            <div className="h-9 px-3 rounded-lg bg-[#090e19] border border-[#222f4a] flex items-center text-[12px] font-medium text-slate-200">
              {projectMeta.platform}
            </div>
            <div className="px-3 py-2.5 rounded-lg bg-[#0e1526] border border-[#1d2942] flex flex-col gap-1">
              <span className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                Part Identifier
              </span>
              <span className="text-[11px] font-mono font-semibold text-indigo-300 tracking-wide">
                {projectMeta.part}
              </span>
            </div>
          </section>

          {/* Top-Level Entity */}
          <section className="flex flex-col gap-1.5">
            <label
              htmlFor="fpga-top-entity"
              className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400"
            >
              <Box size={11} className="text-slate-500" />
              Top-Level Entity
            </label>
            <input
              id="fpga-top-entity"
              type="text"
              value={topDraft}
              onChange={(e) => setTopDraft(e.target.value)}
              onBlur={commitTopModule}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              }}
              className="w-full h-9 px-3 rounded-lg bg-[#090e19] border border-[#222f4a] focus:border-indigo-500 focus:outline-none text-[12px] font-mono font-medium text-white transition-colors"
            />
            <p className="text-[10.5px] leading-relaxed text-slate-500">
              Synthesizer entry module containing ports matched with constraint ports.
            </p>
          </section>

          {/* Clock Constraints */}
          <section className="flex flex-col gap-1.5">
            <label
              htmlFor="fpga-clock-target"
              className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400"
            >
              <Clock size={11} className="text-slate-500" />
              Clock Constraints
            </label>
            <input
              id="fpga-clock-target"
              type="text"
              value={freqDraft}
              onChange={(e) => {
                setFreqDraft(e.target.value);
                if (freqError) setFreqError(null);
              }}
              onBlur={commitFrequency}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              }}
              className={`w-full h-9 px-3 rounded-lg bg-[#090e19] border focus:outline-none text-[12px] font-mono tabular-nums font-medium text-white transition-colors ${
                freqError ? 'border-rose-500/80' : 'border-[#222f4a] focus:border-indigo-500'
              }`}
            />
            {freqError && (
              <span className="text-[10px] text-rose-400">{freqError}</span>
            )}
          </section>

          {/* Toolchain Config */}
          <section className="flex flex-col gap-2">
            <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
              <Wrench size={11} className="text-slate-500" />
              Toolchain Config
            </span>

            <div className="relative h-9 rounded-lg bg-[#090e19] border border-[#222f4a] flex items-center justify-between px-3">
              <span className="text-[11px] text-slate-400 shrink-0">Simulator</span>
              <div className="relative flex items-center">
                <select
                  aria-label="Simulator Engine"
                  value={projectMeta.simulator}
                  onChange={(e) => updateProjectMeta({ simulator: e.target.value })}
                  className="appearance-none bg-transparent text-right pr-5 text-[11.5px] font-semibold text-white focus:outline-none cursor-pointer"
                >
                  {SIMULATOR_OPTIONS.map((opt) => (
                    <option key={opt} value={opt} className="bg-[#0f1728] text-white">
                      {opt}
                    </option>
                  ))}
                </select>
                <ChevronDown size={12} className="text-slate-400 absolute right-0 pointer-events-none" />
              </div>
            </div>

            <div className="h-9 rounded-lg bg-[#090e19] border border-[#222f4a] flex items-center justify-between px-3">
              <span className="text-[11px] text-slate-400">Synthesizer</span>
              <span className="text-[11.5px] font-semibold font-mono text-white">
                {projectMeta.synthesizer}
              </span>
            </div>

            <div className="h-9 rounded-lg bg-[#090e19] border border-[#222f4a] flex items-center justify-between px-3">
              <span className="text-[11px] text-slate-400">Place &amp; Route</span>
              <span className="text-[11.5px] font-semibold font-mono text-white">
                {projectMeta.pnr}
              </span>
            </div>
          </section>

          {/* Storage & Google Drive (shared across all 3 workspaces) */}
          <section className="flex flex-col gap-2 pt-3 border-t border-[#182235]">
            <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
              Storage &amp; Google Drive
            </span>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,.ssvision.json,application/json"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                try {
                  const text = await file.text();
                  importProjectJson(text);
                } catch {
                  showToast('Could not read the selected project file.', 'error');
                }
              }}
              className="hidden"
              aria-label="Import FPGA Project File"
            />
            <button
              type="button"
              onClick={() => {
                if (authStatus === 'signed_in') {
                  void handleSave();
                } else {
                  void signInWithGoogle();
                }
              }}
              disabled={isDriveSyncing}
              className="h-9 px-3 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/45 text-sky-200 text-[12px] font-semibold flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              {isDriveSyncing ? <Loader2 size={14} className="animate-spin" /> : <HardDrive size={14} />}
              <span>{authStatus === 'signed_in' ? 'Save to Google Drive' : 'Connect & Save to Drive'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={isDriveSyncing}
              className="h-9 px-3 rounded-lg bg-[#0e1526] hover:bg-[#152039] border border-[#1f2c48] text-emerald-300 text-[12px] font-medium flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              <Save size={14} />
              <span>Save Project</span>
            </button>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                disabled={isDriveSyncing}
                className="h-9 px-2.5 rounded-lg bg-[#0e1526] hover:bg-[#152039] border border-[#1f2c48] text-teal-300 text-[11.5px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
              >
                <Upload size={13} />
                <span>Import</span>
              </button>
              <button
                type="button"
                onClick={() => void exportProjectJson()}
                disabled={isDriveSyncing}
                className="h-9 px-2.5 rounded-lg bg-[#0e1526] hover:bg-[#152039] border border-[#1f2c48] text-sky-300 text-[11.5px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
              >
                <Download size={13} />
                <span>Download</span>
              </button>
            </div>
            <button
              type="button"
              onClick={openProjectsHub}
              className="h-9 px-3 rounded-lg bg-[#0e1526] hover:bg-[#152039] border border-[#1f2c48] text-slate-200 text-[12px] font-medium flex items-center gap-2 transition-colors cursor-pointer"
            >
              <FolderOpen size={14} className="text-indigo-300" />
              <span>Projects Hub</span>
            </button>

            {confirmingDelete ? (
              <div className="rounded-lg bg-rose-950/35 border border-rose-500/45 p-2.5 flex flex-col gap-2">
                <span className="text-[11px] text-rose-200 leading-snug">
                  Delete <span className="font-semibold text-white">"{project.name}"</span>?
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(false)}
                    className="flex-1 h-8 rounded bg-[#162038] hover:bg-[#1e2c4c] text-slate-200 text-[11px] font-medium border border-[#2a3b61] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = project.id;
                      setConfirmingDelete(false);
                      void deleteProject(targetId);
                    }}
                    disabled={isDriveSyncing}
                    className="flex-1 h-8 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold border-none cursor-pointer disabled:opacity-60"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                disabled={isDriveSyncing}
                className="h-9 px-3 rounded-lg bg-[#0e1526] hover:bg-rose-500/15 border border-[#1f2c48] hover:border-rose-500/40 text-rose-300 text-[12px] font-medium flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                <Trash2 size={14} />
                <span>Delete Project</span>
              </button>
            )}
          </section>
        </div>
      </div>
      {isOpen && (
        <div
          onMouseDown={handleResize}
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize project configuration sidebar"
          className="hidden md:block absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-indigo-400/60 z-10"
        />
      )}
    </aside>
  );
};
