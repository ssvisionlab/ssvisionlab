import React, { useEffect } from 'react';
import { AlertCircle, UserRound, X } from 'lucide-react';
import { GoogleSignInButton } from '../components/GoogleSignInButton';

interface SignInDialogProps {
  isOpen: boolean;
  isBusy: boolean;
  errorMessage?: string | null;
  promptMessage?: string | null;
  onClose: () => void;
  onContinueWithGoogle: () => void;
  onContinueAnonymously?: () => void;
}

export const SignInDialog: React.FC<SignInDialogProps> = ({
  isOpen,
  isBusy,
  errorMessage = null,
  promptMessage = null,
  onClose,
  onContinueWithGoogle,
  onContinueAnonymously,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isBusy) {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, isBusy, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sign-in-dialog-title"
      className="fixed inset-0 z-[130] bg-[#04070f]/80 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={() => {
        if (!isBusy) onClose();
      }}
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-[#0b111e] border border-[#22304e] shadow-[0_24px_64px_rgba(0,0,0,0.72)] p-6 flex flex-col gap-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1 min-w-0">
            <h2
              id="sign-in-dialog-title"
              className="text-lg font-bold text-white tracking-tight leading-snug"
            >
              Sign in to continue
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              {promptMessage ||
                'Choose Google for Drive projects or continue anonymously for a local workspace.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            aria-label="Close sign in dialog"
            className="w-9 h-9 rounded-lg text-slate-400 hover:text-white hover:bg-[#172136] flex items-center justify-center bg-transparent border-none cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex flex-col gap-3">
          <GoogleSignInButton
            onClick={onContinueWithGoogle}
            disabled={isBusy}
            label={isBusy ? 'Connecting...' : 'Continue with Google'}
            className="w-full min-h-[44px]"
          />
          {onContinueAnonymously && (
            <button
              type="button"
              onClick={onContinueAnonymously}
              disabled={isBusy}
              className="w-full min-h-[44px] rounded-lg bg-[#121b2d] hover:bg-[#19243a] border border-[#2b3b5c] text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <UserRound size={14} />
              Continue anonymously (local only)
            </button>
          )}
        </div>

        {errorMessage && (
          <div className="rounded-lg bg-rose-500/10 border border-rose-400/35 px-3 py-2.5 flex items-start gap-2 text-xs text-rose-200 leading-snug">
            <AlertCircle size={15} className="text-rose-300 shrink-0 mt-0.5" />
            <span className="break-words min-w-0">{errorMessage}</span>
          </div>
        )}

        <p className="text-[11px] text-slate-500 leading-relaxed text-center">
          Google projects sync to Drive. Anonymous projects stay in this browser.
        </p>
      </div>
    </div>
  );
};
