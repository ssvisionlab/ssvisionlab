import {
  GoogleAuthProvider,
  User,
  deleteUser,
  getRedirectResult,
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  signInWithRedirect,
} from 'firebase/auth';
import { auth, authPersistenceReady } from '../services/firebase';
import { DRIVE_SCOPE } from './driveManifest';
import {
  clearAnonymousTabMarkers,
  clearDriveTokenFromStorage,
  clearGoogleSessionState,
  isAnonymousTabActive,
  isCachedTokenValid,
  markAnonymousTabActive,
  markGoogleTabActive,
  markGoogleTabClosed,
  readDriveTokenFromStorage,
  saveDriveTokenToStorage,
  shouldFallbackToPkce,
  shouldTreatAnonymousSessionAsExplicit,
  type CachedDriveToken,
} from './tokenCache';
export { shouldFallbackToPkce };

export const DRIVE_APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
export const SCOPES = [DRIVE_SCOPE, DRIVE_APPDATA_SCOPE] as const;

export interface GoogleAuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

export interface SignInOptions {
  loginHint?: string | null;
  forceConsent?: boolean;
}

function buildGoogleProvider(options: SignInOptions = {}): GoogleAuthProvider {
  const nextProvider = new GoogleAuthProvider();
  for (const scope of SCOPES) {
    nextProvider.addScope(scope);
  }
  const params: Record<string, string> = {};
  if (options.forceConsent) {
    params.prompt = 'select_account consent';
  } else if (options.loginHint) {
    params.login_hint = options.loginHint;
  } else {
    params.prompt = 'select_account';
  }
  nextProvider.setCustomParameters(params);
  return nextProvider;
}

// Flag to avoid racing onAuthStateChanged during interactive sign-in popup.
let isSigningIn = false;
let isExplicitAnonymousSignInPending = false;
// Short-lived cached OAuth access token (bound to uid + expiry, mirrored in storage).
let cachedTokenEntry: CachedDriveToken | null = null;
// Cached Firebase ID token for the active anonymous user so pagehide keepalive can delete the account.
let activeAnonymousIdToken: string | null = null;
let activeAnonymousUid: string | null = null;
let activeGoogleUid: string | null = null;
let leaveCleanupAttached = false;
let anonymousDeleteSent = false;
const googleSessionCloseHandlers = new Set<() => void>();

function fireKeepaliveAnonymousDelete(): void {
  if (anonymousDeleteSent || !activeAnonymousIdToken) return;
  const apiKey = auth.app.options.apiKey;
  if (!apiKey) return;

  anonymousDeleteSent = true;
  const url = `https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${encodeURIComponent(apiKey)}`;
  const body = JSON.stringify({ idToken: activeAnonymousIdToken });

  try {
    // keepalive lets the browser complete the DELETE request even after the tab closes.
    void fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Ignore network failures during teardown
  }

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' });
      navigator.sendBeacon(url, blob);
    }
  } catch {
    // Ignore sendBeacon failures
  }
}

function attachLeaveLifecycleListener(): void {
  if (leaveCleanupAttached || typeof window === 'undefined') return;
  leaveCleanupAttached = true;

  const onLeavePage = (event: PageTransitionEvent) => {
    // Ignore bfcache restoration candidates; fire only when actually leaving/closing.
    if (event.persisted) return;

    // 1. Anonymous accounts are automatically deleted when leaving the website.
    if (activeAnonymousIdToken && activeAnonymousUid) {
      clearAnonymousTabMarkers();
      fireKeepaliveAnonymousDelete();
      const user = auth.currentUser;
      if (user && user.isAnonymous) {
        void deleteUser(user).catch(() => {});
      }
      return;
    }

    // 2. Google accounts close their active runtime session on website close,
    //    while keeping Firebase persistence + unexpired Drive token in localStorage
    //    so reopening automatically logs the user back in.
    if (activeGoogleUid) {
      cachedTokenEntry = null;
      markGoogleTabClosed(activeGoogleUid);
      for (const handler of googleSessionCloseHandlers) {
        try {
          handler();
        } catch {
          // Ignore teardown errors during pagehide
        }
      }
    }
  };

  window.addEventListener('pagehide', onLeavePage);
}

async function cacheAnonymousUserState(user: User, explicit: boolean): Promise<void> {
  activeAnonymousUid = user.uid;
  activeGoogleUid = null;
  anonymousDeleteSent = false;
  markAnonymousTabActive(user.uid, explicit);
  attachLeaveLifecycleListener();
  try {
    activeAnonymousIdToken = await user.getIdToken();
  } catch {
    activeAnonymousIdToken = null;
  }
}

function clearAnonymousTracking(): void {
  activeAnonymousIdToken = null;
  activeAnonymousUid = null;
  anonymousDeleteSent = false;
  clearAnonymousTabMarkers();
}

export async function deleteCurrentAnonymousAccount(): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.isAnonymous) {
    clearAnonymousTracking();
    return;
  }
  try {
    await deleteUser(user);
  } catch {
    // Fall back to keepalive delete endpoint if SDK call requires fresh token or fails
    if (!activeAnonymousIdToken) {
      try {
        activeAnonymousIdToken = await user.getIdToken();
      } catch {
        // Ignore token fetch failure
      }
    }
    fireKeepaliveAnonymousDelete();
    try {
      await auth.signOut();
    } catch {
      // Ignore sign-out fallback error
    }
  } finally {
    clearAnonymousTracking();
  }
}

function mapFirebaseUser(user: User): GoogleAuthUser {
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
  };
}

function resolveValidToken(expectedUid?: string | null): string | null {
  if (isCachedTokenValid(cachedTokenEntry, expectedUid)) {
    return cachedTokenEntry.accessToken;
  }
  const restored = readDriveTokenFromStorage(expectedUid);
  if (restored) {
    cachedTokenEntry = restored;
    return restored.accessToken;
  }
  cachedTokenEntry = null;
  return null;
}

export type DriveAuthEvent =
  | { type: 'token_refreshed'; user: GoogleAuthUser; accessToken: string }
  | { type: 'token_invalidated'; user: GoogleAuthUser | null; needsConsent: boolean }
  | { type: 'signed_out' };

type DriveAuthEventListener = (event: DriveAuthEvent) => void;
const driveAuthEventListeners = new Set<DriveAuthEventListener>();
let lastKnownNeedsConsent = false;

export function subscribeDriveAuthEvents(listener: DriveAuthEventListener): () => void {
  driveAuthEventListeners.add(listener);
  return () => {
    driveAuthEventListeners.delete(listener);
  };
}

function emitDriveAuthEvent(event: DriveAuthEvent): void {
  for (const listener of Array.from(driveAuthEventListeners)) {
    try {
      listener(event);
    } catch {
      // Isolate subscriber errors
    }
  }
}

export function getDriveNeedsConsent(): boolean {
  return lastKnownNeedsConsent;
}

export function notifyDriveAuthInvalidated(needsConsent: boolean = false): void {
  lastKnownNeedsConsent = needsConsent;
  cachedTokenEntry = null;
  clearDriveTokenFromStorage();
  const user = auth.currentUser && !auth.currentUser.isAnonymous ? mapFirebaseUser(auth.currentUser) : null;
  emitDriveAuthEvent({ type: 'token_invalidated', user, needsConsent });
}

export function notifyDriveTokenRefreshed(user: GoogleAuthUser, accessToken: string): void {
  lastKnownNeedsConsent = false;
  activeGoogleUid = user.uid;
  markGoogleTabActive(user.uid);
  cachedTokenEntry = saveDriveTokenToStorage(accessToken, user.uid);
  emitDriveAuthEvent({ type: 'token_refreshed', user, accessToken: cachedTokenEntry.accessToken });
}

export function initGoogleAuth(
  onSignedIn: (user: GoogleAuthUser, accessToken: string) => void,
  onSignedOut: (userStillSignedIn: GoogleAuthUser | null) => void,
  onAnonymous?: (user: GoogleAuthUser) => void,
  onSessionClose?: () => void
): () => void {
  attachLeaveLifecycleListener();
  if (onSessionClose) {
    googleSessionCloseHandlers.add(onSessionClose);
  }

  const unsubEvents = subscribeDriveAuthEvents((event) => {
    if (event.type === 'token_refreshed') {
      onSignedIn(event.user, event.accessToken);
    } else if (event.type === 'token_invalidated') {
      onSignedOut(event.user);
    } else if (event.type === 'signed_out') {
      onSignedOut(null);
    }
  });

  const unsubAuth = onAuthStateChanged(auth, (user: User | null) => {
    if (user && !user.isAnonymous) {
      clearAnonymousTracking();
      activeGoogleUid = user.uid;
      markGoogleTabActive(user.uid);
      const mapped = mapFirebaseUser(user);
      const token = resolveValidToken(user.uid);
      if (token) {
        lastKnownNeedsConsent = false;
        onSignedIn(mapped, token);
      } else if (!isSigningIn) {
        // User remains auto-logged-in via Firebase; Drive token expired and needs a 1-click refresh.
        onSignedOut(mapped);
      }
    } else if (user && user.isAnonymous) {
      activeGoogleUid = null;
      cachedTokenEntry = null;
      clearDriveTokenFromStorage();
      // If user previously left/closed the tab and an anonymous account lingered, auto-delete it now.
      if (!isSigningIn && !isAnonymousTabActive(user.uid)) {
        void deleteCurrentAnonymousAccount().finally(() => {
          onSignedOut(null);
        });
        return;
      }
      const isExplicit = shouldTreatAnonymousSessionAsExplicit(
        user.uid,
        isExplicitAnonymousSignInPending
      );
      void cacheAnonymousUserState(user, isExplicit);
      if (isExplicit && onAnonymous) {
        onAnonymous(mapFirebaseUser(user));
      } else {
        onSignedOut(null);
      }
    } else {
      activeGoogleUid = null;
      cachedTokenEntry = null;
      lastKnownNeedsConsent = false;
      clearDriveTokenFromStorage();
      clearGoogleSessionState();
      clearAnonymousTracking();
      onSignedOut(null);
    }
  });

  return () => {
    if (onSessionClose) {
      googleSessionCloseHandlers.delete(onSessionClose);
    }
    unsubEvents();
    unsubAuth();
  };
}

export function formatGoogleAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  const message = (err as { message?: string })?.message ?? '';
  const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
  const suffix = code ? ` (${code})` : '';

  if (code === 'auth/unauthorized-domain') {
    return `Domain "${host}" is not authorized in Firebase project ssvisionlab-46026. Add "${host}" under Authentication → Settings → Authorized domains${suffix}.`;
  }
  if (code === 'auth/popup-blocked') {
    return `Browser blocked the Google Sign-In pop-up. Allow pop-ups or open the app in a new tab${suffix}.`;
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return `Google Sign-In window closed before completing${suffix}.`;
  }
  if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
    return `This sign-in provider is disabled in Firebase Console → Authentication → Sign-in method (project ssvisionlab-46026)${suffix}.`;
  }
  if (code === 'auth/operation-not-supported-in-this-environment' || code === 'auth/web-storage-unsupported') {
    return `Browser storage/pop-up is blocked in this embedded view. Open the app directly in a full browser tab and sign in again${suffix}.`;
  }
  if (code === 'auth/network-request-failed') {
    return `Network error reaching Google Sign-In. Check your connection and try again${suffix}.`;
  }
  if (code === 'auth/internal-error') {
    return `Google Sign-In returned an internal error. Verify third-party cookies/pop-ups are allowed and that OAuth origins include "${host}"${suffix}.`;
  }
  if (code === 'auth/invalid-api-key') {
    return `Firebase API key was rejected for project ssvisionlab-46026${suffix}.`;
  }
  if (/access.?denied|verification|unverified|blocked/i.test(message)) {
    return `Google blocked access because the app is unverified or your email is not listed under Google Auth Platform → Audience → Test users${suffix}.`;
  }
  return `${message || 'Google Sign-In failed. Please allow pop-ups and try again.'}${suffix}`;
}

export async function signInWithGoogleDrive(
  options: SignInOptions = {}
): Promise<{
  user: GoogleAuthUser;
  accessToken: string;
}> {
  try {
    isSigningIn = true;
    await authPersistenceReady;
    const prevAnonUser = auth.currentUser?.isAnonymous ? auth.currentUser : null;
    const provider = buildGoogleProvider(options);
    let result;
    try {
      result = await signInWithPopup(auth, provider);
    } catch (popupErr: any) {
      if (
        popupErr?.code === 'auth/popup-blocked' ||
        popupErr?.code === 'auth/popup-closed-by-user' ||
        popupErr?.code === 'auth/cancelled-popup-request'
      ) {
        await signInWithRedirect(auth, provider);
        return new Promise(() => {});
      }
      throw popupErr;
    }
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to obtain Google Drive access token from sign-in.');
    }
    if (prevAnonUser && prevAnonUser.uid !== result.user.uid) {
      void deleteUser(prevAnonUser).catch(() => {});
    }
    clearAnonymousTracking();
    const mapped = mapFirebaseUser(result.user);
    lastKnownNeedsConsent = false;
    activeGoogleUid = mapped.uid;
    markGoogleTabActive(mapped.uid);
    cachedTokenEntry = saveDriveTokenToStorage(credential.accessToken, mapped.uid);
    emitDriveAuthEvent({
      type: 'token_refreshed',
      user: mapped,
      accessToken: cachedTokenEntry.accessToken,
    });
    return {
      user: mapped,
      accessToken: cachedTokenEntry.accessToken,
    };
  } catch (err) {
    const code = (err as { code?: string })?.code ?? '';
    const message = (err as { message?: string })?.message ?? '';
    if (typeof console !== 'undefined') {
      console.error('[GoogleAuth] Sign-in failed:', {
        code,
        message,
        host: typeof window !== 'undefined' ? window.location.hostname : '',
        authDomain: auth.config.authDomain,
      });
    }
    const wrapped = new Error(formatGoogleAuthError(err)) as Error & { code?: string };
    if (code) wrapped.code = code;
    throw wrapped;
  } finally {
    isSigningIn = false;
  }
}

export async function signInAnonymouslySession(): Promise<GoogleAuthUser> {
  try {
    isExplicitAnonymousSignInPending = true;
    isSigningIn = true;
    await authPersistenceReady;
    activeGoogleUid = null;
    clearDriveAccessToken();
    clearGoogleSessionState();
    const result = await signInAnonymously(auth);
    await cacheAnonymousUserState(result.user, true);
    return mapFirebaseUser(result.user);
  } catch (err) {
    const code = (err as { code?: string })?.code ?? '';
    const message = (err as { message?: string })?.message ?? '';
    if (typeof console !== 'undefined') {
      console.error('[AnonAuth] Sign-in failed:', { code, message });
    }
    throw new Error(formatGoogleAuthError(err));
  } finally {
    isSigningIn = false;
    isExplicitAnonymousSignInPending = false;
  }
}

export function getDriveAccessToken(): string | null {
  const currentUid =
    auth.currentUser && !auth.currentUser.isAnonymous ? auth.currentUser.uid : undefined;
  return resolveValidToken(currentUid);
}

export function clearDriveAccessToken(): void {
  cachedTokenEntry = null;
  clearDriveTokenFromStorage();
}

export async function signOutGoogleDrive(): Promise<void> {
  activeGoogleUid = null;
  cachedTokenEntry = null;
  lastKnownNeedsConsent = false;
  clearDriveTokenFromStorage();
  clearGoogleSessionState();
  if (auth.currentUser?.isAnonymous) {
    await deleteCurrentAnonymousAccount();
    emitDriveAuthEvent({ type: 'signed_out' });
    return;
  }
  clearAnonymousTracking();
  await auth.signOut();
  emitDriveAuthEvent({ type: 'signed_out' });
}

if (typeof window !== 'undefined') {
  void getRedirectResult(auth)
    .then((result) => {
      if (result) {
        const credential = GoogleAuthProvider.credentialFromResult(result);
        if (credential?.accessToken) {
          const mapped = mapFirebaseUser(result.user);
          activeGoogleUid = mapped.uid;
          markGoogleTabActive(mapped.uid);
          cachedTokenEntry = saveDriveTokenToStorage(credential.accessToken, mapped.uid);
          emitDriveAuthEvent({
            type: 'token_refreshed',
            user: mapped,
            accessToken: cachedTokenEntry.accessToken,
          });
        }
      }
    })
    .catch(() => {});
}
