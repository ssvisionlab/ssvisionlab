import React from 'react';
import {
  Cloud,
  CloudOff,
  Loader2,
  LogOut,
  RefreshCw,
  UserRound,
} from 'lucide-react';
import type { GoogleAuthUser } from '../../core/cloud/firebaseAuth';
import type { DriveSyncState } from '../../storage/driveSync';

export type UnifiedAccountStatus =
  | 'guest'
  | 'anonymous'
  | 'signing_in'
  | 'signed_in'
  | 'needs_reauth';

interface AccountSyncControlsProps {
  status: UnifiedAccountStatus;
  user: GoogleAuthUser | null;
  driveSync: DriveSyncState;
  onOpenSignIn: () => void;
  onReconnect: () => void;
  onSyncNow: () => void;
  onRequestSignOut: () => void;
  compactSyncLabelOnNarrow?: boolean;
}

export const AccountSyncControls: React.FC<AccountSyncControlsProps> = ({
  status,
  user,
  driveSync,
  onOpenSignIn,
  onReconnect,
  onSyncNow,
  onRequestSignOut,
  compactSyncLabelOnNarrow = true,
}) => {
  const needsReconnect =
    status === 'needs_reauth' ||
    (status === 'signed_in' && driveSync.status === 'reconnect');
  const isGoogleUser =
    Boolean(user) && (status === 'signed_in' || status === 'needs_reauth');

  if (isGoogleUser && user) {
    const avatarLabel = user.email || user.displayName || 'Google Account';
    const initial = (user.displayName || user.email || 'G')[0].toUpperCase();
    const syncLabel =
      driveSync.status === 'anonymous_local' ? 'Sync Drive' : driveSync.label;
    const syncTitle = driveSync.lastSyncedAt
      ? `Last synced: ${new Date(driveSync.lastSyncedAt).toLocaleTimeString()} — click to sync now`
      : 'Click to sync with Google Drive';

    return (
      <div className="flex items-center gap-1.5 sm:gap-2 pl-0.5 sm:pl-1 shrink-0">
        {needsReconnect ? (
          <button
            type="button"
            data-testid="account-reconnect-drive-btn"
            onClick={onReconnect}
            title="Google Drive access expired — click to reconnect (local saving stays active)"
            aria-label="Reconnect Drive"
            className="h-9 sm:h-8 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors whitespace-nowrap"
          >
            <RefreshCw size={12} className="shrink-0" />
            <span>Reconnect Drive</span>
          </button>
        ) : (
          <button
            type="button"
            data-testid="account-sync-status-btn"
            onClick={onSyncNow}
            disabled={driveSync.status === 'syncing'}
            title={syncTitle}
            className={`${compactSyncLabelOnNarrow ? 'hidden sm:inline-flex' : 'inline-flex'} items-center gap-1.5 h-8 px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors disabled:opacity-75 ${
              driveSync.status === 'syncing'
                ? 'bg-sky-500/15 border-sky-400/40 text-sky-200'
                : driveSync.status === 'offline'
                  ? 'bg-amber-500/15 border-amber-400/40 text-amber-200 hover:bg-amber-500/25'
                  : driveSync.status === 'synced'
                    ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-200 hover:bg-emerald-500/20'
                    : 'bg-sky-500/10 border-sky-400/30 text-sky-200 hover:bg-sky-500/20'
            }`}
          >
            {driveSync.status === 'syncing' ? (
              <Loader2 size={12} className="animate-spin shrink-0" />
            ) : driveSync.status === 'offline' ? (
              <CloudOff size={12} className="shrink-0" />
            ) : (
              <Cloud size={12} className="shrink-0" />
            )}
            <span>{syncLabel}</span>
          </button>
        )}

        {user.photoURL ? (
          <img
            src={user.photoURL}
            alt={avatarLabel}
            title={avatarLabel}
            className={`w-8 h-8 md:w-7 md:h-7 rounded-full border object-cover shrink-0 ${
              needsReconnect ? 'border-amber-400/55' : 'border-[#2e3d62]'
            }`}
            referrerPolicy="no-referrer"
          />
        ) : (
          <div
            title={avatarLabel}
            className={`w-8 h-8 md:w-7 md:h-7 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 border ${
              needsReconnect
                ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                : 'bg-indigo-500/25 border-indigo-400/40 text-indigo-200'
            }`}
          >
            {initial}
          </div>
        )}

        <button
          type="button"
          data-testid="account-sign-out-btn"
          onClick={onRequestSignOut}
          title="Sign out"
          aria-label="Sign out of Google Drive"
          className="w-9 h-9 md:w-8 md:h-8 rounded-lg bg-[#11192c] hover:bg-[#1c2742] border border-[#22304e] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
        >
          <LogOut size={14} />
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1 sm:gap-1.5 pl-0.5 sm:pl-1 shrink-0">
      <span
        title="Projects and private ICs stay in IndexedDB locally"
        className="hidden md:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-[#11192b] border border-[#24324f] text-slate-300 text-[11px] font-medium whitespace-nowrap"
      >
        <UserRound size={12} className="text-slate-400 shrink-0" />
        <span>Anonymous · Local</span>
      </span>
      <button
        type="button"
        data-testid="account-sign-in-btn"
        onClick={onOpenSignIn}
        disabled={status === 'signing_in'}
        className="h-9 md:h-8 px-2.5 sm:px-3 rounded-lg bg-[#f8fafc] hover:bg-white text-[#0f172a] border border-slate-300 text-[11.5px] font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors whitespace-nowrap disabled:opacity-60"
      >
        {status === 'signing_in' ? (
          <Loader2 size={13} className="animate-spin text-slate-600 shrink-0" />
        ) : (
          <Cloud size={13} className="text-sky-700 shrink-0" />
        )}
        <span>{status === 'signing_in' ? 'Signing in...' : 'Sign in & Sync Drive'}</span>
      </button>
    </div>
  );
};
