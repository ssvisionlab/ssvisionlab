import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Search,
  Plus,
  Copy,
  Trash2,
  FolderOpen,
  Cpu,
  HardDrive,
  RefreshCw,
  Loader2,
  AlertTriangle,
  Upload,
  Download,
} from 'lucide-react';
import { useFPGAContext } from './FPGAWorkbenchContext';
import {
  ProjectTemplateId,
  isConstraintFile,
  isHdlDesignFile,
} from './workbenchHelpers';
import { DRIVE_ROOT_FOLDER_NAME } from '../../../core/cloud/driveManifest';
import { GoogleSignInButton } from '../../components/GoogleSignInButton';
import { OperationProgressBar } from '../../components/OperationProgressBar';
import { isDuplicateProjectName } from '../../../core/utils/projectFileTransfer';

const TEMPLATES: Array<{ id: ProjectTemplateId; label: string; desc: string }> = [
  { id: 'blank', label: 'Blank Basys 3', desc: 'Switches mapped directly to LEDs with XDC.' },
  { id: 'blinky', label: 'LED Blinky', desc: 'Clock divider driving LED[0] at 100 MHz.' },
  { id: 'counter', label: '16-Bit Counter', desc: 'Synchronous counter with reset switch.' },
];

interface PendingDelete {
  id: string;
  name: string;
  isDrive: boolean;
}

export const ProjectsHubModal: React.FC = () => {
  const {
    showProjectsHub,
    closeProjectsHub,
    savedProjects,
    driveProjects,
    authStatus,
    authUser,
    authError,
    isDriveLoading,
    isDriveSyncing,
    isAutoFlowRunning,
    activeJob,
    driveError,
    activeBackendProjectId,
    signInWithGoogle,
    refreshDriveProjects,
    project,
    createNewProject,
    switchProject,
    duplicateProject,
    deleteProject,
    importProjectJson,
    exportProjectJson,
    operationProgress,
    clearOperationProgress,
    showToast,
  } = useFPGAContext();

  const [query, setQuery] = useState('');
  const [newName, setNewName] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<ProjectTemplateId>('blank');
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const importInputRef = React.useRef<HTMLInputElement>(null);

  const isSignedIn = authStatus === 'signed_in';
  const hasWorkspaceSession =
    authStatus === 'signed_in' ||
    authStatus === 'needs_reauth' ||
    authStatus === 'anonymous';
  const isWorkspaceRunActive =
    isAutoFlowRunning || activeJob.status === 'running';

  useEffect(() => {
    if (!showProjectsHub) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pendingDelete) {
          setPendingDelete(null);
        } else {
          closeProjectsHub();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showProjectsHub, pendingDelete, closeProjectsHub]);

  const displayedItems = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (isSignedIn) {
      const base = driveProjects.map((entry) => ({
        id: entry.driveFolderId,
        name: entry.name,
        part: entry.meta.part,
        platform: entry.meta.platform,
        project: entry.project,
        meta: entry.meta,
        isDrive: true,
      }));
      if (!needle) return base;
      return base.filter(
        (item) =>
          item.name.toLowerCase().includes(needle) ||
          item.part.toLowerCase().includes(needle) ||
          item.platform.toLowerCase().includes(needle)
      );
    }

    const base = savedProjects.map((entry) => ({
      id: entry.id,
      name: entry.project.name,
      part: entry.meta.part,
      platform: entry.meta.platform,
      project: entry.project,
      meta: entry.meta,
      isDrive: false,
    }));
    if (!needle) return base;
    return base.filter(
      (item) =>
        item.name.toLowerCase().includes(needle) ||
        item.part.toLowerCase().includes(needle) ||
        item.platform.toLowerCase().includes(needle)
    );
  }, [isSignedIn, driveProjects, savedProjects, query]);

  const allExistingNames = useMemo(
    () => (isSignedIn ? driveProjects.map((e) => e.name) : savedProjects.map((e) => e.project.name)),
    [isSignedIn, driveProjects, savedProjects]
  );

  if (!showProjectsHub) return null;

  const candidateLabel = newName.trim() || 'Untitled Project';
  const isNameDuplicate = Boolean(newName.trim()) && isDuplicateProjectName(newName, allExistingNames);
  const isDefaultDuplicate = !newName.trim() && isDuplicateProjectName('Untitled Project', allExistingNames);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isNameDuplicate || isDefaultDuplicate) {
      showToast(`A project named "${candidateLabel}" already exists. Choose a different name.`, 'warning');
      return;
    }
    await createNewProject(candidateLabel, selectedTemplate);
    setNewName('');
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);
    await deleteProject(target.id);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Projects Hub"
      onClick={closeProjectsHub}
    >
      <div
        className="w-full max-w-3xl max-h-[85vh] rounded-2xl bg-[#0b111f] border border-[#22304e] flex flex-col overflow-hidden relative"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#1b2438] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#181f44] border border-[#2d3870] flex items-center justify-center shrink-0">
              {isSignedIn ? (
                <HardDrive size={17} className="text-sky-300" />
              ) : (
                <Cpu size={17} className="text-indigo-300" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-[16px] font-bold text-white leading-tight">Projects Hub</h2>
                <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                  {isSignedIn
                    ? `Google Drive · ${DRIVE_ROOT_FOLDER_NAME}`
                    : authStatus === 'anonymous'
                      ? 'Local browser projects'
                      : 'Sign in required'}
                </span>
              </div>
              <p className="text-[11.5px] text-slate-400 mt-0.5 truncate">
                {isSignedIn
                  ? `Durable project.json manifests stored in your Drive (${authUser?.email || 'connected'}).`
                  : authStatus === 'anonymous'
                    ? 'Anonymous projects are stored only in this browser; Google Drive projects require Google sign-in.'
                    : 'Sign in with Google or continue anonymously to create local projects.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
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
              aria-label="Import FPGA Project Bundle"
            />
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              disabled={isDriveSyncing || isWorkspaceRunActive || !hasWorkspaceSession}
              title="Import Project (.json / .ssvision.json)"
              className="h-8 px-3 rounded-lg bg-[#111a2e] hover:bg-[#192642] border border-[#25365a] text-teal-300 text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Upload size={13} />
              <span className="hidden sm:inline">Import</span>
            </button>
            {isSignedIn && (
              <button
                type="button"
                onClick={() => void refreshDriveProjects()}
                disabled={isDriveLoading}
                title="Refresh Google Drive projects"
                aria-label="Refresh Google Drive projects"
                className="w-8 h-8 rounded-lg hover:bg-[#19233a] text-slate-400 hover:text-white flex items-center justify-center bg-transparent border border-[#22304e] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={14} className={isDriveLoading ? 'animate-spin' : ''} />
              </button>
            )}
            <button
              type="button"
              onClick={closeProjectsHub}
              aria-label="Close Projects Hub"
              className="w-8 h-8 rounded-lg hover:bg-[#19233a] text-slate-400 hover:text-white flex items-center justify-center bg-transparent border border-transparent cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="p-6 flex flex-col gap-5 overflow-y-auto flex-1 scrollbar-thin">
          <OperationProgressBar
            operation={operationProgress}
            onDismiss={clearOperationProgress}
          />
          {/* Google Drive connection prompt for local-only sessions */}
          {!isSignedIn && (
            <div className="rounded-xl bg-[#0f1830] border border-[#233459] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[12.5px] font-bold text-white">
                  {authStatus === 'needs_reauth'
                    ? 'Reconnect Google Drive to access your saved projects'
                    : 'Save projects directly to your Google Drive'}
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                  Stores each project as a <span className="font-mono text-slate-300">project.json</span> manifest inside your visible{' '}
                  <span className="text-slate-200 font-semibold">{DRIVE_ROOT_FOLDER_NAME}</span> folder using minimal file access.
                </p>
                {authError && (
                  <p className="text-[11px] text-amber-300 mt-1">{authError}</p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <GoogleSignInButton
                  onClick={() => void signInWithGoogle()}
                  disabled={authStatus === 'signing_in'}
                  label={
                    authStatus === 'signing_in'
                      ? 'Connecting...'
                      : authStatus === 'needs_reauth'
                        ? 'Reconnect Google'
                        : 'Sign in with Google'
                  }
                  compact
                />
              </div>
            </div>
          )}

          {/* Drive Error Banner */}
          {isSignedIn && driveError && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-[12px] text-amber-200 min-w-0">
                <AlertTriangle size={15} className="shrink-0" />
                <span className="truncate">{driveError}</span>
              </div>
              <button
                type="button"
                onClick={() => void refreshDriveProjects()}
                className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {/* Create New Project Bar */}
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="rounded-xl bg-[#0e1526] border border-[#1f2c48] p-4 flex flex-col gap-3"
          >
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  placeholder="New project name (e.g. VGA Controller)"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  aria-invalid={isNameDuplicate}
                  className={`flex-1 h-9 px-3 rounded-lg bg-[#080d18] border focus:outline-none text-[12.5px] text-white ${
                    isNameDuplicate
                      ? 'border-rose-500/70 focus:border-rose-400'
                      : 'border-[#22304e] focus:border-indigo-500'
                  }`}
                />
                <button
                  type="submit"
                  disabled={
                    isDriveSyncing ||
                    isWorkspaceRunActive ||
                    !hasWorkspaceSession ||
                    isNameDuplicate ||
                    isDefaultDuplicate
                  }
                  className="h-9 px-4 rounded-lg bg-[#232b62] hover:bg-[#2f3a82] border border-indigo-400/50 text-white text-[12px] font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isDriveSyncing ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                  Create Project
                </button>
              </div>
              {isNameDuplicate && (
                <p className="text-[11px] text-rose-300">
                  A project named &ldquo;{newName.trim()}&rdquo; already exists. Choose a different name.
                </p>
              )}
              {!newName.trim() && isDefaultDuplicate && (
                <p className="text-[11px] text-amber-300/90">
                  Enter a unique project name (&ldquo;Untitled Project&rdquo; already exists).
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {TEMPLATES.map((tpl) => {
                const active = selectedTemplate === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setSelectedTemplate(tpl.id)}
                    className={`text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#192046] border-indigo-400/60 text-white'
                        : 'bg-[#090e19] border-[#1d2942] text-slate-300 hover:border-[#31446c]'
                    }`}
                  >
                    <div className="text-[11.5px] font-bold">{tpl.label}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">{tpl.desc}</div>
                  </button>
                );
              })}
            </div>
          </form>

          {/* Search */}
          <div className="relative">
            <Search size={14} className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={
                isSignedIn
                  ? 'Search Google Drive projects by name or device part...'
                  : 'Search saved projects by name or device part...'
              }
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#080d18] border border-[#1f2c48] focus:border-indigo-500 focus:outline-none text-[12.5px] text-white"
            />
          </div>

          {/* Loading Skeleton */}
          {isSignedIn && isDriveLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-[#1f2c48] bg-[#0e1526] p-4 h-36 animate-pulse flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="h-4 w-1/2 bg-[#1a253f] rounded" />
                    <div className="h-3 w-1/3 bg-[#162038] rounded" />
                  </div>
                  <div className="h-8 w-20 bg-[#162038] rounded-lg" />
                </div>
              ))}
            </div>
          ) : displayedItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#23304c] py-10 px-4 text-center flex flex-col items-center gap-2">
              <p className="text-[13px] font-semibold text-slate-300">
                {isSignedIn && !query.trim()
                  ? `No projects in "${DRIVE_ROOT_FOLDER_NAME}" yet`
                  : 'No matching projects found'}
              </p>
              <p className="text-[11.5px] text-slate-500 max-w-md">
                {isSignedIn && !query.trim()
                  ? 'Create your first project above to store it in your Google Drive folder as a project.json manifest.'
                  : 'Try clearing your search or create a new project above.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {displayedItems.map((entry) => {
                const isActive = entry.id === project?.id;
                const files = Object.values(entry.project.files || {});
                const hdlCount = files.filter(isHdlDesignFile).length;
                const xdcCount = files.filter(isConstraintFile).length;

                return (
                  <div
                    key={entry.id}
                    className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                      isActive
                        ? 'bg-[#121a33] border-indigo-400/55'
                        : 'bg-[#0e1526] border-[#1f2c48] hover:border-[#2e4066]'
                    }`}
                  >
                    <div className="flex flex-col gap-1.5 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-[13.5px] font-bold text-white truncate">
                          {entry.name}
                        </h3>
                        <span
                          className={`text-[9.5px] font-bold uppercase tracking-[0.08em] shrink-0 ${
                            isActive ? 'text-emerald-400' : entry.isDrive ? 'text-sky-400' : 'text-slate-500'
                          }`}
                        >
                          {isActive ? 'Active' : entry.isDrive ? 'Drive' : 'Local'}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-indigo-300 truncate">
                        {entry.part}
                      </span>
                      <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-slate-400 mt-1">
                        <span>{hdlCount} Modules</span>
                        <span>•</span>
                        <span>{xdcCount} XDC</span>
                      </div>
                      {isActive && entry.isDrive && activeBackendProjectId && (
                        <div className="text-[10px] font-mono text-slate-500 truncate">
                          Session ID: {activeBackendProjectId}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#1c2740]">
                      <button
                        type="button"
                        disabled={isDriveSyncing || isWorkspaceRunActive || !hasWorkspaceSession}
                        onClick={() => void switchProject(entry.id)}
                        className="h-8 px-3 rounded-lg bg-[#19233d] hover:bg-[#243256] border border-[#2c3f6b] text-white text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <FolderOpen size={12} />
                        {isActive ? 'Current' : 'Open'}
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          title="Download / Export Project JSON"
                          aria-label={`Download ${entry.name}`}
                          disabled={isDriveSyncing}
                          onClick={() => void exportProjectJson(entry.project, entry.meta)}
                          className="w-8 h-8 rounded-lg bg-[#0b111f] hover:bg-[#13223b] border border-[#1f2c48] hover:border-sky-400/45 text-sky-300 hover:text-sky-200 flex items-center justify-center cursor-pointer transition-colors disabled:opacity-60"
                        >
                          <Download size={13} />
                        </button>
                        <button
                          type="button"
                          title="Duplicate Project"
                          aria-label={`Duplicate ${entry.name}`}
                          disabled={isDriveSyncing}
                          onClick={() => void duplicateProject(entry.id)}
                          className="w-8 h-8 rounded-lg bg-[#0b111f] hover:bg-[#19233d] border border-[#1f2c48] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors disabled:opacity-60"
                        >
                          <Copy size={13} />
                        </button>
                        <button
                          type="button"
                          title="Delete Project"
                          aria-label={`Delete ${entry.name}`}
                          disabled={isDriveSyncing || (isWorkspaceRunActive && isActive)}
                          onClick={() => {
                            setPendingDelete({
                              id: entry.id,
                              name: entry.name,
                              isDrive: entry.isDrive,
                            });
                          }}
                          className="w-8 h-8 rounded-lg bg-[#0b111f] hover:bg-rose-500/15 border border-[#1f2c48] hover:border-rose-500/40 text-slate-400 hover:text-rose-300 flex items-center justify-center cursor-pointer transition-colors disabled:opacity-60"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Confirmation Modal for Deleting Google Drive or Local Projects */}
        {pendingDelete && (
          <div
            className="absolute inset-0 z-10 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
            role="alertdialog"
            aria-modal="true"
            aria-label="Confirm Project Deletion"
            onClick={() => setPendingDelete(null)}
          >
            <div
              className="w-full max-w-md rounded-2xl bg-[#0e1526] border border-rose-500/40 p-6 flex flex-col gap-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center shrink-0">
                  <AlertTriangle size={17} className="text-rose-400" />
                </div>
                <div>
                  <h3 className="text-[15px] font-bold text-white">
                    {pendingDelete.isDrive ? 'Delete project from Google Drive?' : 'Delete saved project?'}
                  </h3>
                  <p className="text-[12px] text-slate-300 mt-1.5 leading-relaxed">
                    {pendingDelete.isDrive ? (
                      <>
                        This will permanently delete{' '}
                        <span className="font-semibold text-white">"{pendingDelete.name}"</span> and its{' '}
                        <span className="font-mono text-slate-200">project.json</span> manifest from your{' '}
                        <span className="text-slate-100">{DRIVE_ROOT_FOLDER_NAME}</span> folder.
                      </>
                    ) : (
                      <>
                        This will remove <span className="font-semibold text-white">"{pendingDelete.name}"</span> from your local saved projects. Download a backup JSON first if needed.
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setPendingDelete(null)}
                  className="h-9 px-4 rounded-lg bg-[#162038] hover:bg-[#1e2c4c] border border-[#2a3b61] text-slate-200 text-[12px] font-semibold cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void confirmDelete()}
                  className="h-9 px-4 rounded-lg bg-rose-600 hover:bg-rose-500 border border-rose-400/50 text-white text-[12px] font-bold cursor-pointer transition-colors"
                >
                  {pendingDelete.isDrive ? 'Delete from Drive' : 'Delete Project'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
