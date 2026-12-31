import React from 'react';
import { CheckCircle2, AlertCircle, Loader2, X } from 'lucide-react';

export type ProjectOperationAction =
  | 'save'
  | 'drive_save'
  | 'load'
  | 'import'
  | 'export'
  | 'delete'
  | 'duplicate'
  | 'create';

export interface ProjectOperationState {
  status: 'idle' | 'running' | 'success' | 'error';
  action?: ProjectOperationAction;
  label: string;
  detail?: string;
  progress: number;
}

export const IDLE_PROJECT_OPERATION: ProjectOperationState = {
  status: 'idle',
  label: '',
  detail: '',
  progress: 0,
};

interface OperationProgressBarProps {
  operation: ProjectOperationState;
  onDismiss?: () => void;
  compact?: boolean;
  className?: string;
}

interface ProgressStripProps {
  progress: number;
  status: ProjectOperationState['status'];
  label: string;
  indeterminate?: boolean;
  className?: string;
  testId?: string;
}

export const ProgressStrip: React.FC<ProgressStripProps> = ({
  progress,
  status,
  label,
  indeterminate = false,
  className = '',
  testId,
}) => {
  const pct = Math.max(0, Math.min(100, Math.round(progress)));
  const fillClass =
    status === 'success'
      ? 'bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400 shadow-[0_0_10px_rgba(16,185,129,0.8)]'
      : status === 'error'
        ? 'bg-gradient-to-r from-rose-500 via-red-400 to-amber-400 shadow-[0_0_10px_rgba(244,63,94,0.85)]'
        : indeterminate
          ? 'topbar-progress-indeterminate bg-gradient-to-r from-violet-600 via-fuchsia-500 to-indigo-400 shadow-[0_0_14px_rgba(139,92,246,0.95)]'
          : 'bg-gradient-to-r from-violet-600 via-purple-500 to-indigo-400 shadow-[0_0_14px_rgba(139,92,246,0.95)]';

  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={status === 'running' ? pct : 100}
      aria-label={label}
      data-testid={testId}
      className={`w-full h-[3px] bg-[#141a2b]/95 overflow-hidden ${className}`}
    >
      <div
        className={`h-full transition-all duration-200 ease-out ${fillClass}`}
        style={
          status === 'running' && indeterminate
            ? undefined
            : { width: `${status === 'running' ? Math.max(8, pct) : 100}%` }
        }
      />
    </div>
  );
};

export const OperationProgressBar: React.FC<OperationProgressBarProps> = ({
  operation,
  onDismiss,
  compact = false,
  className = '',
}) => {
  if (operation.status === 'idle') return null;

  const pct = Math.max(0, Math.min(100, Math.round(operation.progress)));

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col gap-1.5 text-slate-100 ${compact ? 'text-[11px]' : 'text-xs'} ${className}`}
    >
      <div className="flex items-center justify-between gap-2.5 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          {operation.status === 'running' ? (
            <Loader2 size={14} className="animate-spin text-sky-400 shrink-0" />
          ) : operation.status === 'success' ? (
            <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle size={14} className="text-rose-400 shrink-0" />
          )}
          <span className="text-[12px] font-semibold truncate">{operation.label}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] font-mono tabular-nums font-bold text-slate-300">
            {pct}%
          </span>
          {onDismiss && operation.status !== 'running' && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss progress"
              className="text-slate-400 hover:text-white bg-transparent border-none p-0.5 cursor-pointer"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {operation.detail && (
        <div className="text-[11px] text-slate-400 truncate leading-snug">
          {operation.detail}
        </div>
      )}

      <ProgressStrip
        progress={operation.progress}
        status={operation.status}
        label={operation.label}
        indeterminate={operation.status === 'running' && operation.progress <= 0}
      />
    </div>
  );
};
