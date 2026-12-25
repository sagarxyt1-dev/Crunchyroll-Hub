import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';

const BOOTSTRAPPED_ADMIN_EMAIL = 'shrijalfool6@gmail.com';

export interface CloudUserDoc {
  ownerId: string;
  publicId: string;
  username: string;
  referralCode: string;
  bonusDailyLimit: number;
  dailyUsedCount: number;
  dailyResetDate: string;
  totalGenerations: number;
  totalRedemptions: number;
  streakDays: number;
  rewardPoints: number;
  isBlocked: boolean;
}

interface FirebaseContextValue {
  authReady: boolean;
  firebaseUser: FirebaseUser | null;
  cloudProfile: CloudUserDoc | null;
  isFirebaseAdmin: boolean;
  signInWithGoogle: () => Promise<FirebaseUser>;
  signOutFirebase: () => Promise<void>;
  refreshCloudProfile: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue>({
  authReady: false,
  firebaseUser: null,
  cloudProfile: null,
  isFirebaseAdmin: false,
  signInWithGoogle: async () => {
    throw new Error('FirebaseProvider not mounted');
  },
  signOutFirebase: async () => {},
  refreshCloudProfile: async () => {},
});

function makePublicId(uid: string): string {
  const clean = uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return `USR-${clean.slice(0, 4)}-${clean.slice(4, 8)}`;
}

function makeReferralCode(uid: string): string {
  const clean = uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return `CRH${clean.slice(0, 6)}`;
}

function sanitizeUsername(displayName: string | null, email: string | null): string {
  const base = (displayName || email?.split('@')[0] || 'member').trim().slice(0, 38);
  return base.length >= 2 ? base : 'member';
}

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [cloudProfile, setCloudProfile] = useState<CloudUserDoc | null>(null);
  const [isFirebaseAdmin, setIsFirebaseAdmin] = useState(false);

  const ensureUserDocs = useCallback(async (u: FirebaseUser) => {
    const userPath = `users/${u.uid}`;
    const privatePath = `users/${u.uid}/private/info`;
    const today = new Date().toISOString().slice(0, 10);

    try {
      const snap = await getDoc(doc(db, 'users', u.uid));
      if (!snap.exists()) {
        const newProfile = {
          ownerId: u.uid,
          publicId: makePublicId(u.uid),
          username: sanitizeUsername(u.displayName, u.email),
          referralCode: makeReferralCode(u.uid),
          bonusDailyLimit: 0,
          dailyUsedCount: 0,
          dailyResetDate: today,
          totalGenerations: 0,
          totalRedemptions: 0,
          streakDays: 0,
          rewardPoints: 0,
          isBlocked: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(doc(db, 'users', u.uid), newProfile);
        setCloudProfile({
          ownerId: u.uid,
          publicId: newProfile.publicId,
          username: newProfile.username,
          referralCode: newProfile.referralCode,
          bonusDailyLimit: 0,
          dailyUsedCount: 0,
          dailyResetDate: today,
          totalGenerations: 0,
          totalRedemptions: 0,
          streakDays: 0,
          rewardPoints: 0,
          isBlocked: false,
        });
      } else {
        setCloudProfile(snap.data() as CloudUserDoc);
      }
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, userPath);
      } catch {
        // Non-blocking UI fallback when auth token email isn't verified
      }
    }

    if (u.email && u.emailVerified) {
      try {
        await setDoc(
          doc(db, 'users', u.uid, 'private', 'info'),
          {
            ownerId: u.uid,
            email: u.email.slice(0, 180),
            ...(u.photoURL ? { photoUrl: u.photoURL.slice(0, 600) } : {}),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, privatePath);
        } catch {
          // Non-blocking
        }
      }
    }

    // Check admin status
    if (u.emailVerified && u.email === BOOTSTRAPPED_ADMIN_EMAIL) {
      setIsFirebaseAdmin(true);
    } else {
      try {
        const adminSnap = await getDoc(doc(db, 'admins', u.uid));
        setIsFirebaseAdmin(adminSnap.exists() && adminSnap.data()?.isActive === true);
      } catch {
        setIsFirebaseAdmin(false);
      }
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setFirebaseUser(u);
      if (u) {
        await ensureUserDocs(u);
      } else {
        setCloudProfile(null);
        setIsFirebaseAdmin(false);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, [ensureUserDocs]);

  const signInWithGoogle = useCallback(async () => {
    const cred = await signInWithPopup(auth, googleProvider);
    await ensureUserDocs(cred.user);
    return cred.user;
  }, [ensureUserDocs]);

  const signOutFirebase = useCallback(async () => {
    await signOut(auth);
  }, []);

  const refreshCloudProfile = useCallback(async () => {
    if (!firebaseUser) return;
    await ensureUserDocs(firebaseUser);
  }, [firebaseUser, ensureUserDocs]);

  return (
    <FirebaseContext.Provider
      value={{
        authReady,
        firebaseUser,
        cloudProfile,
        isFirebaseAdmin,
        signInWithGoogle,
        signOutFirebase,
        refreshCloudProfile,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase() {
  return useContext(FirebaseContext);
}

export class FirebaseErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[#07070A] p-6 text-center text-white">
          <h1 className="font-display text-2xl font-semibold">Connection Error</h1>
          <p className="mt-2 max-w-md text-sm text-[#9A9AA8]">
            Unable to complete a database operation. Please refresh and try again.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 rounded-xl bg-[#F47521] px-5 py-2.5 text-sm font-semibold text-white"
          >
            Reload App
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
