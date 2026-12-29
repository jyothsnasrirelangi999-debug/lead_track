import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  setPersistence,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'jyothsnasrirelangi999@gmail.com';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function isStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  const displayStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    window.matchMedia?.('(display-mode: minimal-ui)').matches;
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return Boolean(displayStandalone || iosStandalone);
}

let persistencePromise: Promise<void> | null = null;
export function ensureAuthPersistence(): Promise<void> {
  if (!persistencePromise) {
    persistencePromise = setPersistence(auth, indexedDBLocalPersistence)
      .catch(() => setPersistence(auth, browserLocalPersistence))
      .catch((err) => {
        console.warn('Unable to enforce persistent auth storage:', err);
      });
  }
  return persistencePromise;
}

if (typeof window !== 'undefined') {
  void ensureAuthPersistence();
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function parseFriendlyError(err: unknown): string {
  if (!(err instanceof Error)) return 'An unexpected error occurred.';
  if (err.message.includes('DUPLICATE_MOBILE_TEAM')) {
    return 'A lead with this mobile number already exists in this Development Officer team.';
  }
  if (err.message.includes('STAGE_IN_USE')) {
    return 'This stage is currently used by existing leads and cannot be deleted. Deactivate it instead.';
  }
  if (err.message.includes('DO_HAS_ACTIVE_AGENTS')) {
    return 'Cannot deactivate this Development Officer while active agents are still assigned to their team. Transfer or deactivate the agents first.';
  }
  if (err.message.includes('permission-denied') || err.message.includes('Missing or insufficient permissions')) {
    return 'Access denied. You do not have permission to perform this action.';
  }
  try {
    const parsed = JSON.parse(err.message) as Partial<FirestoreErrorInfo>;
    if (parsed.error?.includes('Missing or insufficient permissions')) {
      return 'Access denied. You do not have permission to access this record.';
    }
    return parsed.error || err.message;
  } catch {
    return err.message;
  }
}

let connectionTested = false;
export async function testFirestoreConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
