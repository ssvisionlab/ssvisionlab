import React, { useEffect } from 'react';
import { AlertTriangle, Loader2, Save, X } from 'lucide-react';
import { getLeavePromptCopy, type LeavePromptReason } from '../../core/services/navigationFlow';

interface LeaveWorkspaceDialogProps {
  isOpen: boolean;
  reason: Exclude<LeavePromptReason, null>;
  destinationLabel?: string;
  projectName?: string;
  showSaveAction?: boolean;
  isSaving?: boolean;
  onStay: () => void;
  onSaveAndLeave?: () => void;
  onLeaveWithoutSaving: () => void;
}

export const LeaveWorkspaceDialog: React.FC<LeaveWorkspaceDialogProps> = ({
  isOpen,
  reason,
  destinationLabel = 'the hub',
  projectName,
  showSaveAction = true,
  isSaving = false,
  onStay,
  onSaveAndLeave,
  onLeaveWithoutSaving,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSaving) {
        event.preventDefault();
        event.stopPropagation();
        onStay();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, isSaving, onStay]);

  if (!isOpen) return null;

  const copy = getLeavePromptCopy(reason, destinationLabel);
  const canSave = showSaveAction && Boolean(onSaveAndLeave) && reason !== 'job_running';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="leave-workspace-title"
      className="fixed inset-0 z-[120] bg-[#04070f]/80 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={() => {
        if (!isSaving) onStay();
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[#0b111e] border border-[#22304e] shadow-[0_24px_64px_rgba(0,0,0,0.72)] p-6 flex flex-col gap-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-300 flex items-center justify-center shrink-0">
              <AlertTriangle size={18} />
            </div>
            <div className="flex flex-col gap-1 min-w-0">
              <h2
                id="leave-workspace-title"
                className="text-lg font-bold text-white tracking-tight leading-snug"
              >
                {copy.title}
              </h2>
              {projectName && (
                <p className="text-xs text-slate-400 truncate">
                  {projectName}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onStay}
            disabled={isSaving}
            aria-label="Stay in workspace"
            className="w-9 h-9 rounded-lg text-slate-400 hover:text-white hover:bg-[#172136] flex items-center justify-center bg-transparent border-none cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X size={16} />
          </button>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed">
          {copy.body}
        </p>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-2 border-t border-[#182235]">
          <button
            type="button"
            onClick={onStay}
            disabled={isSaving}
            className="min-h-[44px] sm:min-h-[38px] px-4 rounded-lg bg-[#11192b] hover:bg-[#19243d] border border-[#22304e] text-slate-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            {copy.stayLabel}
          </button>

          <button
            type="button"
            onClick={onLeaveWithoutSaving}
            disabled={isSaving}
            className="min-h-[44px] sm:min-h-[38px] px-4 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            {copy.leaveLabel}
          </button>

          {canSave && (
            <button
              type="button"
              onClick={onSaveAndLeave}
              disabled={isSaving}
              className="min-h-[44px] sm:min-h-[38px] px-4 rounded-lg bg-sky-500 hover:bg-sky-400 text-[#04101a] text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer border-none whitespace-nowrap disabled:opacity-60"
            >
              {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              <span>{isSaving ? 'Saving...' : copy.saveLabel}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
