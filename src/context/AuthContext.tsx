import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  auth,
  db,
  ensureAuthPersistence,
  googleProvider,
  isStandalonePWA,
  testFirestoreConnection,
} from '../lib/firebase.ts';
import { clearSensitiveOfflineData, getPendingOfflineLeads } from '../lib/offlineQueue.ts';
import { ensureUserProfile } from '../services/leadTrackService.ts';
import type { EffectiveScope, Profile, UserRole } from '../types/index.ts';

function formatAuthErrorMessage(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
  switch (code) {
    case 'auth/unauthorized-domain':
      return `Sign-in is not authorized for ${host}. Add this domain under Firebase Authentication Authorized domains.`;
    case 'auth/network-request-failed':
      return 'Unable to reach Google Sign-In. Check your internet connection and try again.';
    case 'auth/popup-blocked':
      return 'Sign-in pop-up was blocked in this app window. Allow pop-ups or open LeadTrack in your main browser and sign in there.';
    case 'auth/operation-not-supported-in-this-environment':
      return 'This installed app window cannot complete Google Sign-In directly. Open LeadTrack in your main browser and sign in there.';
    case 'auth/web-storage-unsupported':
      return 'Browser storage is restricted in this window. Enable cookies/storage or open LeadTrack in your main browser.';
    case 'auth/missing-initial-state':
      return 'Sign-in session was reset during redirect. Try again, or open LeadTrack in your main browser.';
    default:
      // Generic login error message (TC02)
      return 'Invalid sign-in attempt. Please verify your account credentials and try again.';
  }
}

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
  const redirectErrorRef = useRef('');

  const refreshPendingCount = useCallback(async () => {
    const items = await getPendingOfflineLeads();
    setPendingOfflineCount(items.length);
  }, []);

  useEffect(() => {
    testFirestoreConnection();
    refreshPendingCount();
  }, [refreshPendingCount]);

  useEffect(() => {
    let cancelled = false;
    let profileUnsub: (() => void) | null = null;

    // Resolve any pending signInWithRedirect response before clearing errors
    void ensureAuthPersistence()
      .then(() => getRedirectResult(auth))
      .catch((err) => {
        if (cancelled) return;
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          return;
        }
        console.error('Google redirect sign-in error:', code, err);
        const msg = formatAuthErrorMessage(err);
        redirectErrorRef.current = msg;
        setAuthError(msg);
      });

    const unsub = onAuthStateChanged(auth, async (user) => {
      if (profileUnsub) {
        profileUnsub();
        profileUnsub = null;
      }

      setFirebaseUser(user);
      setDeactivatedReason('');
      setPreviewScopeState(null);

      if (!user) {
        setProfile(null);
        if (!redirectErrorRef.current) {
          setAuthError('');
        }
        setAuthReady(true);
        return;
      }

      redirectErrorRef.current = '';
      setAuthError('');

      try {
        const ensured = await ensureUserProfile(user);
        if (!ensured) {
          const emailLabel = user.email ? ` for ${user.email}` : '';
          const msg = `Access restricted${emailLabel}. Ask Master Admin to add this exact email under Team → Add DO or Add Agent, then sign in again.`;
          redirectErrorRef.current = msg;
          setProfile(null);
          setAuthError(msg);
          await signOut(auth);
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
      } catch (err) {
        console.error('Profile verification failed:', err);
        const msg =
          user.emailVerified === false
            ? 'Your Google account email is not verified. Verify your email and try again.'
            : 'Unable to verify account permissions. Ask Master Admin to check your Team invite and try again.';
        redirectErrorRef.current = msg;
        setProfile(null);
        setAuthError(msg);
        await signOut(auth).catch(() => {});
        setAuthReady(true);
      }
    });

    return () => {
      cancelled = true;
      unsub();
      if (profileUnsub) profileUnsub();
    };
  }, []);

  const loginWithGoogle = useCallback(async () => {
    redirectErrorRef.current = '';
    setAuthError('');
    setDeactivatedReason('');
    await ensureAuthPersistence();
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      console.error('Google popup sign-in error:', code, err);

      const standalone = isStandalonePWA();
      const shouldFallbackToRedirect =
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/web-storage-unsupported' ||
        (standalone && code === 'auth/internal-error');

      if (shouldFallbackToRedirect) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          console.error('Google redirect fallback error:', redirectErr);
          const msg = formatAuthErrorMessage(redirectErr);
          redirectErrorRef.current = msg;
          setAuthError(msg);
          return;
        }
      }

      const msg = formatAuthErrorMessage(err);
      redirectErrorRef.current = msg;
      setAuthError(msg);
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
