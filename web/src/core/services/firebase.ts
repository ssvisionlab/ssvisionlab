import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAnalytics } from 'firebase/analytics';
import {
  User,
  browserLocalPersistence,
  getAuth,
  onAuthStateChanged,
  setPersistence,
  signInAnonymously,
} from 'firebase/auth';
import { markAnonymousTabActive } from '../cloud/tokenCache';

const firebaseConfig = {
  apiKey: "AIzaSyAE7w5qbh3IErHHMD1mMVJH6h59VflrbHE",
  authDomain: "ssvisionlab-46026.firebaseapp.com",
  projectId: "ssvisionlab-46026",
  storageBucket: "ssvisionlab-46026.firebasestorage.app",
  messagingSenderId: "339489251252",
  appId: "1:339489251252:web:8cfc2799fbf7bf33ef5ce1",
  measurementId: "G-0F22ZMT8XY"
};

// Initialize Firebase for project ssvisionlab-46026
export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

// Keep Firebase Auth sessions persistent across reloads and browser restarts.
export const authPersistenceReady: Promise<void> =
  typeof window !== 'undefined'
    ? setPersistence(auth, browserLocalPersistence).catch(() => {
        // Gracefully fall back if a strict iframe environment denies local persistence.
      })
    : Promise.resolve();

// Shared promise to avoid creating multiple anonymous users on concurrent API calls.
let authReadyPromise: Promise<void> | null = null;
let anonymousSignInPromise: Promise<User> | null = null;

function waitForAuthInit(): Promise<void> {
  if (!authReadyPromise) {
    if (typeof auth.authStateReady === 'function') {
      authReadyPromise = auth.authStateReady();
    } else {
      authReadyPromise = new Promise<void>((resolve) => {
        const unsub = onAuthStateChanged(auth, () => {
          unsub();
          resolve();
        });
      });
    }
  }
  return authReadyPromise;
}

/**
 * Waits for Firebase Auth to initialize. If no user is signed in,
 * signs in anonymously so protected backend API requests carry a valid ID token.
 */
export async function ensureFirebaseUser(): Promise<User> {
  await waitForAuthInit();
  if (auth.currentUser) {
    if (auth.currentUser.isAnonymous) {
      markAnonymousTabActive(auth.currentUser.uid, false);
    }
    return auth.currentUser;
  }
  if (!anonymousSignInPromise) {
    anonymousSignInPromise = signInAnonymously(auth)
      .then((cred) => {
        markAnonymousTabActive(cred.user.uid, false);
        return cred.user;
      })
      .catch((err: unknown) => {
        const code = (err as { code?: string })?.code;
        if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
          throw new Error(
            'Anonymous sign-in is disabled in Firebase Console (project ssvisionlab-46026 → Authentication → Sign-in method). Enable Anonymous sign-in or sign in with Google.'
          );
        }
        throw err;
      })
      .finally(() => {
        anonymousSignInPromise = null;
      });
  }
  return anonymousSignInPromise;
}

/**
 * Returns a force-refreshed Firebase ID token for the current signed-in user
 * (signing in anonymously first if needed). Never returns a Google OAuth access
 * token or Firebase API key.
 */
export async function getFirebaseIdToken(): Promise<string> {
  let user = await ensureFirebaseUser();
  try {
    return await user.getIdToken(true);
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (
      !user.isAnonymous ||
      (code !== 'auth/user-token-expired' && code !== 'auth/invalid-user-token')
    ) {
      throw error;
    }

    if (auth.currentUser?.uid === user.uid) {
      await auth.signOut();
    }
    user = await ensureFirebaseUser();
    return user.getIdToken(true);
  }
}

// Initialize Analytics if in browser environment safely
export const analytics = (() => {
  try {
    return typeof window !== 'undefined' ? getAnalytics(app) : null;
  } catch (error) {
    console.warn("Firebase Analytics failed to initialize (likely running in a sandboxed iframe):", error);
    return null;
  }
})();
