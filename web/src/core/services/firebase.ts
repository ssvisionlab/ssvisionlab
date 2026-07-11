import { initializeApp } from 'firebase/app';
import { getAnalytics } from 'firebase/analytics';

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

// Initialize Analytics if in browser environment safely
export const analytics = (() => {
  try {
    return typeof window !== 'undefined' ? getAnalytics(app) : null;
  } catch (error) {
    console.warn("Firebase Analytics failed to initialize (likely running in a sandboxed iframe):", error);
    return null;
  }
})();
