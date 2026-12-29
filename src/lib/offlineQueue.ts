import type { OfflineLeadDraft } from '../types/index.ts';

const DB_NAME = 'leadtrack_offline_db';
const DB_VERSION = 2; // Schema versioning preserves unsynced records across app updates (TC27)
const STORE_PENDING = 'pending_leads';
const STORE_CACHE = 'lead_cache';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      // Preserve existing object stores & unsynced data on version upgrades
      if (!db.objectStoreNames.contains(STORE_PENDING)) {
        const store = db.createObjectStore(STORE_PENDING, { keyPath: 'idempotencyKey' });
        store.createIndex('syncStatus', 'syncStatus', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_CACHE)) {
        db.createObjectStore(STORE_CACHE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return `${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

export async function enqueueOfflineLead(draft: OfflineLeadDraft): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_PENDING, 'readwrite');
    tx.objectStore(STORE_PENDING).put(draft);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save offline lead'));
  });
  db.close();
}

export async function getPendingOfflineLeads(): Promise<OfflineLeadDraft[]> {
  try {
    const db = await openDB();
    const items = await new Promise<OfflineLeadDraft[]>((resolve, reject) => {
      const tx = db.transaction(STORE_PENDING, 'readonly');
      const req = tx.objectStore(STORE_PENDING).getAll();
      req.onsuccess = () => resolve((req.result as OfflineLeadDraft[]) || []);
      req.onerror = () => reject(req.error ?? new Error('Failed to read offline queue'));
    });
    db.close();
    return items.sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));
  } catch {
    return [];
  }
}

export async function updateOfflineLeadStatus(
  idempotencyKey: string,
  syncStatus: OfflineLeadDraft['syncStatus'],
  lastError?: string
): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_PENDING, 'readwrite');
    const store = tx.objectStore(STORE_PENDING);
    const getReq = store.get(idempotencyKey);
    getReq.onsuccess = () => {
      const record = getReq.result as OfflineLeadDraft | undefined;
      if (record) {
        record.syncStatus = syncStatus;
        if (lastError !== undefined) record.lastError = lastError;
        store.put(record);
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to update offline lead'));
  });
  db.close();
}

export async function removeOfflineLead(idempotencyKey: string): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_PENDING, 'readwrite');
    tx.objectStore(STORE_PENDING).delete(idempotencyKey);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to remove offline lead'));
  });
  db.close();
}

export async function saveCacheSnapshot(key: string, data: unknown): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CACHE, 'readwrite');
      tx.objectStore(STORE_CACHE).put({ key, data, updatedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Non-fatal cache write failure
  }
}

/** Clears cached sensitive lead data (and optionally pending queue) on logout (TC26). */
export async function clearSensitiveOfflineData(clearPendingQueue = true): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const stores = clearPendingQueue ? [STORE_CACHE, STORE_PENDING] : [STORE_CACHE];
      const tx = db.transaction(stores, 'readwrite');
      for (const s of stores) tx.objectStore(s).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore if unavailable
  }

  try {
    sessionStorage.clear();
    // Clear any app-scoped local caches while preserving non-sensitive UI state if needed
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('leadtrack_')) keysToRemove.push(k);
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore storage errors
  }

  // Clear service worker runtime caches containing API responses (keep static app shell)
  if (typeof caches !== 'undefined') {
    try {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((n) => n.toLowerCase().includes('api') || n.toLowerCase().includes('data'))
          .map((n) => caches.delete(n))
      );
    } catch {
      // Ignore cache clear failure
    }
  }
}
