import React, { useEffect, useState } from 'react';
import { SlidersHorizontal, Edit3, FolderPlus, FolderOpen, Save, Cpu } from 'lucide-react';
import { isDuplicateProjectName } from '../../../core/utils/projectFileTransfer';

interface CircuitProjectSidebarProps {
  isOpen: boolean;
  workspaceLabel: string;
  targetLabel: string;
  projectName: string;
  existingProjectNames?: string[];
  onRenameProject: (nextName: string) => void;
  onNewProject: () => void;
  onOpenProject: () => void;
  onSaveProject: () => void;
}

export const CircuitProjectSidebar: React.FC<CircuitProjectSidebarProps> = ({
  isOpen,
  workspaceLabel,
  targetLabel,
  projectName,
  existingProjectNames = [],
  onRenameProject,
  onNewProject,
  onOpenProject,
  onSaveProject,
}) => {
  const [nameDraft, setNameDraft] = useState(projectName);
  const [renameError, setRenameError] = useState<string | null>(null);

  useEffect(() => {
    setNameDraft(projectName);
    setRenameError(null);
  }, [projectName]);

  const commitName = () => {
    const trimmed = nameDraft.trim();
    if (!trimmed) {
      setNameDraft(projectName);
      setRenameError(null);
      return;
    }
    if (isDuplicateProjectName(trimmed, existingProjectNames, projectName)) {
      setRenameError(`"${trimmed}" already exists. Choose a different name.`);
      return;
    }
    setRenameError(null);
    if (trimmed !== projectName) {
      onRenameProject(trimmed);
    }
  };

  return (
    <aside
      aria-label="Circuit Project Sidebar"
      className={`shrink-0 h-full bg-[#0b111e] border-r border-[#1b2438] overflow-hidden transition-[width] duration-200 ease-out flex flex-col ${
        isOpen ? 'w-[256px]' : 'w-0 border-r-0'
      }`}
    >
      <div className="w-[256px] h-full flex flex-col overflow-y-auto scrollbar-thin">
        {/* Header */}
        <div className="h-12 px-4 border-b border-[#182235] flex items-center gap-2 shrink-0">
          <SlidersHorizontal size={14} className="text-cyan-400" />
          <span className="text-[11px] font-bold uppercase tracking-[0.09em] text-slate-100">
            PROJECT
          </span>
        </div>

        <div className="p-4 flex flex-col gap-5 text-slate-200">
          {/* Project Identity */}
          <div className="flex flex-col gap-2">
            <label
              htmlFor="circuit-project-name"
              className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400"
            >
              <Edit3 size={11} className="text-cyan-400" />
              <span>Project Name</span>
            </label>
            <input
              id="circuit-project-name"
              type="text"
              value={nameDraft}
              onChange={(e) => {
                setNameDraft(e.target.value);
                if (renameError) setRenameError(null);
              }}
              onBlur={commitName}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  setNameDraft(projectName);
                  setRenameError(null);
                  e.currentTarget.blur();
                }
              }}
              placeholder="Enter project name..."
              className={`w-full h-9 px-3 rounded-lg bg-[#0e1526] border text-[12.5px] font-medium text-white outline-none transition-colors ${
                renameError
                  ? 'border-rose-500/70 focus:border-rose-400'
                  : 'border-[#1f2c48] focus:border-cyan-400/70'
              }`}
            />
            {renameError && (
              <p className="text-[10.5px] text-rose-300 leading-snug">{renameError}</p>
            )}
          </div>

          {/* Target Context */}
          <div className="flex flex-col gap-2">
            <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
              <Cpu size={11} className="text-cyan-400" />
              <span>Target</span>
            </span>
            <div className="px-3 py-2 rounded-lg bg-[#0e1526] border border-[#1f2c48] flex flex-col gap-0.5">
              <span className="text-[12px] font-semibold text-white">{targetLabel}</span>
              <span className="text-[10.5px] text-slate-400">{workspaceLabel}</span>
            </div>
          </div>

          {/* Project Actions */}
          <div className="flex flex-col gap-2 pt-3 border-t border-[#182235]">
            <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
              Actions
            </span>
            <button
              type="button"
              onClick={onNewProject}
              className="h-9 px-3 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-200 text-[12px] font-semibold flex items-center gap-2 transition-colors cursor-pointer"
            >
              <FolderPlus size={14} />
              <span>Create / New Project</span>
            </button>
            <button
              type="button"
              onClick={onOpenProject}
              className="h-9 px-3 rounded-lg bg-[#0e1526] hover:bg-[#152039] border border-[#1f2c48] text-slate-200 text-[12px] font-medium flex items-center gap-2 transition-colors cursor-pointer"
            >
              <FolderOpen size={14} className="text-sky-400" />
              <span>Open Saved Project</span>
            </button>
            <button
              type="button"
              onClick={onSaveProject}
              className="h-9 px-3 rounded-lg bg-[#0e1526] hover:bg-[#152039] border border-[#1f2c48] text-emerald-300 text-[12px] font-medium flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Save size={14} />
              <span>Save Project</span>
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};
