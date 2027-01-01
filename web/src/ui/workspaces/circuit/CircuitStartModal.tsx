import React, { useEffect, useState } from 'react';
import { FolderPlus, FolderOpen, ArrowLeft, Cpu, X } from 'lucide-react';
import { isDuplicateProjectName } from '../../../core/utils/projectFileTransfer';

interface CircuitStartModalProps {
  isOpen: boolean;
  workspaceLabel: string;
  targetLabel: string;
  existingProjectNames?: string[];
  onCreateProject: (name: string) => void;
  onOpenProject: () => void;
  onGoHome: () => void;
}

export const CircuitStartModal: React.FC<CircuitStartModalProps> = ({
  isOpen,
  workspaceLabel,
  targetLabel,
  existingProjectNames = [],
  onCreateProject,
  onOpenProject,
  onGoHome,
}) => {
  const [name, setName] = useState('');

  useEffect(() => {
    if (isOpen) {
      setName('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const trimmed = name.trim();
  const isDuplicate = trimmed.length > 0 && isDuplicateProjectName(trimmed, existingProjectNames);
  const canCreate = trimmed.length > 0 && !isDuplicate;
  const createBlankProject = () => {
    let blankName = 'Untitled Project';
    let suffix = 2;
    while (isDuplicateProjectName(blankName, existingProjectNames)) {
      blankName = `Untitled Project ${suffix++}`;
    }
    onCreateProject(blankName);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreate) return;
    onCreateProject(trimmed);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create Project"
      className="absolute inset-0 z-40 bg-[#050811]/90 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl bg-[#0b111e] border border-[#22304e] shadow-[0_24px_64px_rgba(0,0,0,0.65)] p-6 flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-cyan-500/10 border border-cyan-400/30 text-[10px] font-bold uppercase tracking-[0.09em] text-cyan-300">
                <Cpu size={11} />
                {targetLabel}
              </span>
              <span className="text-[11px] text-slate-400 truncate">{workspaceLabel}</span>
            </div>
            <button type="button" onClick={onGoHome} aria-label="Close project dialog" className="h-8 w-8 shrink-0 rounded-lg bg-transparent border-none text-slate-400 hover:text-white hover:bg-[#141d31] flex items-center justify-center cursor-pointer">
              <X size={15} />
            </button>
          </div>
          <h2 className="text-[20px] font-bold text-white tracking-tight">
            Create Your Project
          </h2>
          <p className="text-[12.5px] text-slate-400 leading-relaxed">
            Name your project before placing components so saves, labels, and netlists stay organized.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="new-circuit-project-input"
              className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-slate-400"
            >
              Project Name
            </label>
            <input
              id="new-circuit-project-input"
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={isDuplicate}
              placeholder="e.g. LED Blinker Project"
              className={`w-full h-10 px-3 rounded-lg bg-[#060a13] border text-[13px] text-white outline-none transition-colors ${
                isDuplicate
                  ? 'border-rose-500/70 focus:border-rose-400'
                  : 'border-[#22304e] focus:border-cyan-400/70'
              }`}
            />
            {isDuplicate && (
              <p className="text-[11px] text-rose-300">
                A project named &ldquo;{trimmed}&rdquo; already exists. Choose a different name.
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={!canCreate}
            className="h-10 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:bg-[#162033] disabled:text-slate-500 disabled:cursor-not-allowed text-[#04121a] font-bold text-[12.5px] flex items-center justify-center gap-2 transition-colors cursor-pointer border-none"
          >
            <FolderPlus size={15} />
            <span>Create Project</span>
          </button>
        </form>

        <button
          type="button"
          onClick={createBlankProject}
          className="h-10 rounded-lg bg-[#0e1526] hover:bg-[#16223b] border border-[#22304e] text-slate-200 text-[12px] font-semibold transition-colors cursor-pointer"
        >
          Continue to Blank Canvas
        </button>

        <div className="flex items-center justify-between pt-3 border-t border-[#182235] gap-3">
          <button
            type="button"
            onClick={onGoHome}
            className="px-3 py-1.5 rounded-lg bg-transparent hover:bg-[#141d31] text-slate-400 hover:text-slate-200 text-[12px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer border-none"
          >
            <ArrowLeft size={13} />
            <span>Cancel</span>
          </button>
          <button
            type="button"
            onClick={onOpenProject}
            className="px-3 py-1.5 rounded-lg bg-[#0e1526] hover:bg-[#16223b] border border-[#22304e] text-slate-200 text-[12px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <FolderOpen size={13} className="text-sky-400" />
            <span>Open Existing</span>
          </button>
        </div>
      </div>
    </div>
  );
};
