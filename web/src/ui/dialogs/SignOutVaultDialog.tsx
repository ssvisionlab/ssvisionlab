import React, { useEffect } from 'react';
import { AlertTriangle, HardDrive, LogOut, Trash2, X } from 'lucide-react';

export interface SignOutVaultDialogProps {
  isOpen: boolean;
  isBusy?: boolean;
  userLabel?: string | null;
  onCancel: () => void;
  onSignOutKeepLocal: () => void;
  onSignOutClearLocal: () => void;
}

export const SignOutVaultDialog: React.FC<SignOutVaultDialogProps> = ({
  isOpen,
  isBusy = false,
  userLabel = null,
  onCancel,
  onSignOutKeepLocal,
  onSignOutClearLocal,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isBusy) {
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, isBusy, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="signout-vault-title"
      data-testid="signout-vault-dialog"
      className="fixed inset-0 z-[140] bg-[#04070f]/80 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={() => {
        if (!isBusy) onCancel();
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[#0b111e] border border-[#22304e] shadow-[0_24px_64px_rgba(0,0,0,0.72)] p-6 flex flex-col gap-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center text-amber-300 shrink-0">
              <LogOut size={16} />
            </div>
            <div className="min-w-0">
              <h2 id="signout-vault-title" className="text-base font-bold text-white leading-snug">
                Sign out of Google Drive?
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                {userLabel ? `Signed in as ${userLabel}. ` : ''}
                Choose whether to keep or clear your local browser IndexedDB projects and private ICs.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isBusy}
            aria-label="Cancel sign out"
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-white hover:bg-[#172136] flex items-center justify-center bg-transparent border-none cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X size={15} />
          </button>
        </div>

        <div className="rounded-xl bg-[#080d17] border border-[#1d2840] p-3 text-[11.5px] text-slate-300 flex items-start gap-2 leading-snug">
          <AlertTriangle size={15} className="text-amber-300 shrink-0 mt-0.5" />
          <span>
            Clearing local data deletes cached projects and private custom ICs stored in this browser (<span className="font-mono text-slate-200">ssvisionlab_vault</span>).
          </span>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={isBusy}
            data-testid="signout-keep-local-btn"
            onClick={onSignOutKeepLocal}
            className="w-full min-h-[42px] px-4 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/45 text-sky-200 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <HardDrive size={14} />
            <span>Sign out &amp; Keep Local Data</span>
          </button>
          <button
            type="button"
            disabled={isBusy}
            data-testid="signout-clear-local-btn"
            onClick={onSignOutClearLocal}
            className="w-full min-h-[42px] px-4 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/45 text-rose-200 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Trash2 size={14} />
            <span>Sign out &amp; Clear Local Data</span>
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            className="w-full min-h-[38px] px-4 rounded-xl bg-[#11192b] hover:bg-[#19243d] border border-[#24324f] text-slate-300 text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
