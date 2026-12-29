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

export const OperationProgressBar: React.FC<OperationProgressBarProps> = ({
  operation,
  onDismiss,
  compact = false,
  className = '',
}) => {
  if (operation.status === 'idle') return null;

  const pct = Math.max(0, Math.min(100, Math.round(operation.progress)));

  const palette =
    operation.status === 'success'
      ? {
          wrap: 'bg-[#081d18] border-emerald-500/40 text-emerald-100',
          barTrack: 'bg-emerald-950/80',
          barFill: 'bg-emerald-400',
          pctText: 'text-emerald-300',
        }
      : operation.status === 'error'
        ? {
            wrap: 'bg-[#210f15] border-rose-500/40 text-rose-100',
            barTrack: 'bg-rose-950/80',
            barFill: 'bg-rose-400',
            pctText: 'text-rose-300',
          }
        : {
            wrap: 'bg-[#0b1528] border-sky-500/40 text-slate-100',
            barTrack: 'bg-[#12223d]',
            barFill: 'bg-sky-400',
            pctText: 'text-sky-300',
          };

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-xl border ${palette.wrap} ${compact ? 'px-3 py-2' : 'px-3.5 py-2.5'} flex flex-col gap-1.5 shadow-lg ${className}`}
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
          <span className={`text-[11px] font-mono tabular-nums font-bold ${palette.pctText}`}>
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

      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label={operation.label}
        className={`w-full h-1.5 rounded-full overflow-hidden ${palette.barTrack}`}
      >
        <div
          className={`h-full rounded-full transition-all duration-200 ease-out ${palette.barFill}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
};
