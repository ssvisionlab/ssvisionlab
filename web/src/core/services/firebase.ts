import { initializeApp } from 'firebase/app';
import { getAnalytics } from 'firebase/analytics';
import {
  getAuth,
  GoogleAuthProvider,
  linkWithPopup,
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  signOut,
  type User,
  type UserCredential
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: "AIzaSyAE7w5qbh3IErHHMD1mMVJH6h59VflrbHE",
  authDomain: "ssvisionlab-46026.firebaseapp.com",
  projectId: "ssvisionlab-46026",
  storageBucket: "ssvisionlab-46026.firebasestorage.app",
  messagingSenderId: "339489251252",
  appId: "1:339489251252:web:8cfc2799fbf7bf33ef5ce1",
  measurementId: "G-0F22ZMT8XY"
};

// Initialize Firebase
export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

const googleDriveProvider = new GoogleAuthProvider();
googleDriveProvider.addScope('https://www.googleapis.com/auth/drive.file');
googleDriveProvider.setCustomParameters({ prompt: 'select_account' });

let googleDriveAccessToken: string | null = null;
let anonymousSignIn: Promise<User> | null = null;

export async function signInWithGoogleDrive(): Promise<User> {
  const currentUser = auth.currentUser;
  let result: UserCredential;
  try {
    result = currentUser?.isAnonymous
      ? await linkWithPopup(currentUser, googleDriveProvider)
      : await signInWithPopup(auth, googleDriveProvider);
  } catch (error) {
    if ((error as { code?: string }).code !== 'auth/credential-already-in-use') throw error;
    result = await signInWithPopup(auth, googleDriveProvider);
  }
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Google did not return a Drive access token. Check the Drive scope configuration.');
  }
  googleDriveAccessToken = credential.accessToken;
  return result.user;
}

export async function getFirebaseIdToken(): Promise<string> {
  await auth.authStateReady();
  let user = auth.currentUser;
  if (!user) {
    anonymousSignIn ??= signInAnonymously(auth).then(result => result.user).finally(() => {
      anonymousSignIn = null;
    });
    user = await anonymousSignIn;
  }
  return user.getIdToken();
}

export function getGoogleDriveAccessToken(): string | null {
  return googleDriveAccessToken;
}

export function onFirebaseUserChanged(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

export async function signOutFromFirebase(): Promise<void> {
  googleDriveAccessToken = null;
  await signOut(auth);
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
