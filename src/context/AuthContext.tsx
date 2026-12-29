import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  testFirestoreConnection,
} from '../lib/firebase.ts';
import { clearSensitiveOfflineData, getPendingOfflineLeads } from '../lib/offlineQueue.ts';
import { ensureUserProfile } from '../services/leadTrackService.ts';
import type { EffectiveScope, Profile, UserRole } from '../types/index.ts';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: Profile | null;
  authReady: boolean;
  authError: string;
  deactivatedReason: string;
  pendingOfflineCount: number;
  setPendingOfflineCount: (count: number) => void;
  effectiveScope: EffectiveScope;
  setPreviewScope: (scope: EffectiveScope | null) => void;
  loginWithGoogle: () => Promise<void>;
  logout: (confirmDiscardOffline?: boolean) => Promise<void>;
  refreshPendingCount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState('');
  const [deactivatedReason, setDeactivatedReason] = useState('');
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);
  const [previewScope, setPreviewScopeState] = useState<EffectiveScope | null>(null);

  const refreshPendingCount = useCallback(async () => {
    const items = await getPendingOfflineLeads();
    setPendingOfflineCount(items.length);
  }, []);

  useEffect(() => {
    testFirestoreConnection();
    refreshPendingCount();
  }, [refreshPendingCount]);

  useEffect(() => {
    let profileUnsub: (() => void) | null = null;

    const unsub = onAuthStateChanged(auth, async (user) => {
      if (profileUnsub) {
        profileUnsub();
        profileUnsub = null;
      }

      setFirebaseUser(user);
      setAuthError('');
      setDeactivatedReason('');
      setPreviewScopeState(null);

      if (!user) {
        setProfile(null);
        setAuthReady(true);
        return;
      }

      try {
        const ensured = await ensureUserProfile(user);
        if (!ensured) {
          setProfile(null);
          setAuthError('Access restricted. Your account has not been provisioned by an administrator.');
          setAuthReady(true);
          return;
        }
        if (!ensured.isActive) {
          setProfile(null);
          setDeactivatedReason('Your account has been deactivated. Contact your Development Officer or Master Admin.');
          await signOut(auth);
          setAuthReady(true);
          return;
        }
        setProfile(ensured);
        setAuthReady(true);

        // Live profile watcher: blocks open sessions immediately upon deactivation (TC04)
        profileUnsub = onSnapshot(
          doc(db, 'profiles', user.uid),
          async (snap) => {
            if (!snap.exists()) return;
            const live = snap.data() as Profile;
            if (!live.isActive) {
              setProfile(null);
              setDeactivatedReason('Your account was deactivated by an administrator. This session has been closed.');
              await clearSensitiveOfflineData(true);
              await signOut(auth);
            } else {
              setProfile(live);
            }
          },
          () => {
            // Silently ignore listener close during logout
          }
        );
      } catch {
        setProfile(null);
        setAuthError('Unable to verify account permissions. Please try again.');
        setAuthReady(true);
      }
    });

    return () => {
      unsub();
      if (profileUnsub) profileUnsub();
    };
  }, []);

  const loginWithGoogle = useCallback(async () => {
    setAuthError('');
    setDeactivatedReason('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      // Generic login error message (TC02)
      setAuthError('Invalid sign-in attempt. Please verify your account credentials and try again.');
    }
  }, []);

  const logout = useCallback(async (clearQueue = true) => {
    await clearSensitiveOfflineData(clearQueue);
    setPendingOfflineCount(0);
    setPreviewScopeState(null);
    setProfile(null);
    await signOut(auth);
  }, []);

  const setPreviewScope = useCallback(
    (scope: EffectiveScope | null) => {
      // Only verified Master Admin may switch preview perspectives
      if (profile?.role !== 'master_admin') return;
      setPreviewScopeState(scope);
    },
    [profile?.role]
  );

  const effectiveScope: EffectiveScope =
    previewScope && profile?.role === 'master_admin'
      ? previewScope
      : {
          role: (profile?.role || 'agent') as UserRole,
          doId: profile?.doId,
          agentId: profile?.agentId,
          isPreviewing: false,
          label:
            profile?.role === 'master_admin'
              ? 'Master Admin'
              : profile?.role === 'do'
                ? 'Development Officer'
                : 'Agent',
        };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        authReady,
        authError,
        deactivatedReason,
        pendingOfflineCount,
        setPendingOfflineCount,
        effectiveScope,
        setPreviewScope,
        loginWithGoogle,
        logout,
        refreshPendingCount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
