import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';

// Firebase Web App configuration is public by design. Access to clinic data is
// enforced by Firebase Authentication, server-side role checks and Firestore
// Security Rules—not by hiding this configuration.
const firebaseConfig = {
  apiKey: "AIzaSyDGvRBLFdBLloc-Asm1qHkBdMCFEmRbPWI",
  authDomain: "tanvi-call-assistant.firebaseapp.com",
  projectId: "tanvi-call-assistant",
  storageBucket: "tanvi-call-assistant.firebasestorage.app",
  messagingSenderId: "1016371153106",
  appId: "1:1016371153106:web:8ed2b86b82014965c8450b",
  measurementId: "G-TEM7KM11TQ",
};

export const firebaseClientConfigured = Boolean(
  firebaseConfig.apiKey &&
  firebaseConfig.authDomain &&
  firebaseConfig.projectId &&
  firebaseConfig.appId
);

let authInstance: Auth | null = null;

if (firebaseClientConfigured) {
  const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  authInstance = getAuth(app);
}

export const firebaseAuth = authInstance;
