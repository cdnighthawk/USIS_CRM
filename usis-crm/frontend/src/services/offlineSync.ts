import React from 'react';
import apiService from './api';

export type OfflineActionType =
  | 'timesheet_entry'
  | 'punch_item'
  | 'photo_review'
  | 'quote_draft'
  | 'ai_review_request';

export interface OfflineQueuedAction<TPayload = any> {
  id: string;
  type: OfflineActionType;
  payload: TPayload;
  createdAt: number;
  updatedAt: number;
  attempts: number;
  status: 'queued' | 'syncing' | 'synced' | 'failed';
  error?: string | null;
}

export interface OfflineSyncResult {
  id: string;
  status: 'synced' | 'failed' | 'queued';
  error?: string | null;
  data?: any;
}

export interface OfflineSyncSnapshot {
  online: boolean;
  syncing: boolean;
  queuedCount: number;
  failedCount: number;
  lastSyncedAt: number | null;
}

const DB_NAME = 'usis-crm-offline';
const DB_VERSION = 1;
const QUEUE_STORE = 'queue';
const DRAFT_STORE = 'drafts';
const META_STORE = 'meta';

const LAST_SYNC_KEY = 'lastSyncedAt';

let dbPromise: Promise<IDBDatabase> | null = null;
let syncInFlight: Promise<OfflineSyncResult[]> | null = null;
let subscribers: Set<(snapshot: OfflineSyncSnapshot) => void> = new Set();
let listenersAttached = false;
let snapshotCache: OfflineSyncSnapshot = {
  online: typeof navigator !== 'undefined' ? navigator.onLine : true,
  syncing: false,
  queuedCount: 0,
  failedCount: 0,
  lastSyncedAt: null,
};

const createId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const ensureListeners = () => {
  if (listenersAttached || typeof window === 'undefined') return;
  listenersAttached = true;
  window.addEventListener('online', emitSnapshot);
  window.addEventListener('offline', emitSnapshot);
};

const initDb = (): Promise<IDBDatabase> => {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(QUEUE_STORE)) {
        db.createObjectStore(QUEUE_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(DRAFT_STORE)) {
        db.createObjectStore(DRAFT_STORE, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: 'key' });
      }
    };

    request.onsuccess = (event) => resolve((event.target as IDBOpenDBRequest).result);
    request.onerror = () => reject(request.error || new Error('Unable to open offline sync database'));
  });

  return dbPromise;
};

const readAll = async <T>(storeName: string): Promise<T[]> => {
  const db = await initDb();
  return new Promise<T[]>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const request = store.getAll();

    request.onsuccess = () => resolve((request.result || []) as T[]);
    request.onerror = () => reject(request.error || new Error(`Failed to read ${storeName}`));
  });
};

const writeRecord = async <T extends Record<string, any>>(storeName: string, record: T): Promise<void> => {
  const db = await initDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error(`Failed to write ${storeName}`));
    tx.onabort = () => reject(tx.error || new Error(`Failed to write ${storeName}`));
  });
};

const deleteRecord = async (storeName: string, id: IDBValidKey): Promise<void> => {
  const db = await initDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error(`Failed to delete from ${storeName}`));
    tx.onabort = () => reject(tx.error || new Error(`Failed to delete from ${storeName}`));
  });
};

const getRecord = async <T>(storeName: string, key: IDBValidKey): Promise<T | undefined> => {
  const db = await initDb();
  return new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const request = store.get(key);
    request.onsuccess = () => resolve(request.result as T | undefined);
    request.onerror = () => reject(request.error || new Error(`Failed to read ${storeName}`));
  });
};

const emitSnapshot = async () => {
  snapshotCache = await getSnapshot();
  subscribers.forEach((listener) => listener(snapshotCache));
  return snapshotCache;
};

export const getSnapshot = async (): Promise<OfflineSyncSnapshot> => {
  const queue = await readAll<OfflineQueuedAction>(QUEUE_STORE);
  const meta = (await getRecord<{ key: string; value: number }>(META_STORE, LAST_SYNC_KEY))?.value || null;
  const failedCount = queue.filter((item) => item.status === 'failed').length;
  const queuedCount = queue.filter((item) => item.status === 'queued' || item.status === 'syncing' || item.status === 'failed').length;
  return {
    online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    syncing: Boolean(syncInFlight),
    queuedCount,
    failedCount,
    lastSyncedAt: meta,
  };
};

export const subscribeOfflineSync = (listener: (snapshot: OfflineSyncSnapshot) => void): (() => void) => {
  ensureListeners();
  subscribers.add(listener);
  void emitSnapshot().then(listener).catch(() => undefined);
  return () => subscribers.delete(listener);
};

export const loadOfflineDraft = async <T = any>(key: string): Promise<T | null> => {
  const record = await getRecord<{ key: string; value: T }>(DRAFT_STORE, key);
  return (record?.value ?? null) as T | null;
};

export const saveOfflineDraft = async <T = any>(key: string, value: T): Promise<void> => {
  await writeRecord(DRAFT_STORE, { key, value, updatedAt: Date.now() });
};

export const clearOfflineDraft = async (key: string): Promise<void> => {
  await deleteRecord(DRAFT_STORE, key);
};

export const queueOfflineAction = async <TPayload = any>(
  type: OfflineActionType,
  payload: TPayload,
  options?: { id?: string; status?: OfflineQueuedAction['status'] }
): Promise<OfflineQueuedAction<TPayload>> => {
  const now = Date.now();
  const record: OfflineQueuedAction<TPayload> = {
    id: options?.id || createId(),
    type,
    payload,
    createdAt: now,
    updatedAt: now,
    attempts: 0,
    status: options?.status || 'queued',
  };
  await writeRecord(QUEUE_STORE, record);
  void emitSnapshot();
  return record;
};

export const listQueuedActions = async (): Promise<OfflineQueuedAction[]> => readAll<OfflineQueuedAction>(QUEUE_STORE);

export const clearQueuedAction = async (id: string): Promise<void> => {
  await deleteRecord(QUEUE_STORE, id);
  void emitSnapshot();
};

export const updateQueuedAction = async (action: OfflineQueuedAction): Promise<void> => {
  await writeRecord(QUEUE_STORE, { ...action, updatedAt: Date.now() });
  void emitSnapshot();
};

const toBase64Images = async (files: Array<{ name?: string; type?: string; dataUrl?: string }>) => {
  return files.map((file) => ({
    data_url: file.dataUrl || '',
    name: file.name || 'offline-photo',
    mime_type: file.type || 'image/jpeg',
  }));
};

export const syncQueuedActions = async (): Promise<OfflineSyncResult[]> => {
  // Offline queue pattern for field crews – syncs with existing RFP/portal/CO flows
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return [];
  }

  if (syncInFlight) return syncInFlight;

  syncInFlight = (async () => {
    const queue = await listQueuedActions();
    const pending = queue.filter((item) => item.status !== 'synced');
    if (!pending.length) {
      await writeRecord(META_STORE, { key: LAST_SYNC_KEY, value: Date.now() });
      await emitSnapshot();
      return [];
    }

    const syncingQueue: OfflineQueuedAction[] = pending.map((action) => ({
      ...action,
      status: 'syncing' as const,
      attempts: action.attempts + 1,
      updatedAt: Date.now(),
    }));
    for (const action of syncingQueue) {
      await updateQueuedAction(action);
    }

    let results: OfflineSyncResult[] = [];
    try {
      const response = await apiService.post('/offline/sync', {
        actions: pending.map((action) => ({
          id: action.id,
          type: action.type,
          payload: action.payload,
          createdAt: action.createdAt,
          updatedAt: action.updatedAt,
          attempts: action.attempts,
          status: action.status,
        })),
      });
      const payload = (response as any)?.data ?? response;
      results = Array.isArray(payload?.results) ? payload.results : Array.isArray(payload?.data?.results) ? payload.data.results : [];
    } catch (error: any) {
      const message = error?.response?.data?.message || error?.message || 'Sync failed';
      results = pending.map((action) => ({ id: action.id, status: 'failed', error: message }));
    }

    const resultsById = new Map(results.map((result) => [result.id, result]));
    for (const action of pending) {
      const result = resultsById.get(action.id);
      if (!result || result.status === 'synced') {
        await clearQueuedAction(action.id);
        resultsById.set(action.id, { id: action.id, status: 'synced' });
      } else {
        await updateQueuedAction({ ...action, status: 'failed', error: result.error || 'Sync failed', attempts: action.attempts + 1, updatedAt: Date.now() });
      }
    }

    await writeRecord(META_STORE, { key: LAST_SYNC_KEY, value: Date.now() });
    await emitSnapshot();
    return Array.from(resultsById.values());
  })();

  try {
    return await syncInFlight;
  } finally {
    syncInFlight = null;
  }
};

export const queuePhotoReview = async (payload: {
  project_id: number;
  prompt?: string;
  create_items?: boolean;
  photos: Array<{ name?: string; type?: string; dataUrl?: string }>;
}) => queueOfflineAction('photo_review', payload);

export const queuePunchItem = async (payload: Record<string, any>) => queueOfflineAction('punch_item', payload);

export const queueTimesheetEntry = async (payload: Record<string, any>) => queueOfflineAction('timesheet_entry', payload);

export const queueAiReviewRequest = async (payload: Record<string, any>) => queueOfflineAction('ai_review_request', payload);

export const queueQuoteDraft = async (payload: Record<string, any>) => queueOfflineAction('quote_draft', payload);

export const fileToDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Unable to read file'));
    reader.readAsDataURL(file);
  });

export const filesToDataUrls = async (files: File[]): Promise<Array<{ name: string; type: string; dataUrl: string }>> => {
  const output: Array<{ name: string; type: string; dataUrl: string }> = [];
  for (const file of files) {
    output.push({
      name: file.name,
      type: file.type || 'image/jpeg',
      dataUrl: await fileToDataUrl(file),
    });
  }
  return output;
};

export const offlineStatusToColor = (snapshot: OfflineSyncSnapshot): 'success' | 'warning' | 'error' => {
  if (!snapshot.online) return 'error';
  if (snapshot.syncing || snapshot.failedCount > 0 || snapshot.queuedCount > 0) return 'warning';
  return 'success';
};

export const offlineStatusLabel = (snapshot: OfflineSyncSnapshot): string => {
  if (!snapshot.online) return 'Offline';
  if (snapshot.syncing) return 'Syncing';
  if (snapshot.failedCount > 0) return 'Needs sync';
  if (snapshot.queuedCount > 0) return 'Queued';
  return 'Online';
};

export const useOfflineSync = () => {
  const [snapshot, setSnapshot] = React.useState<OfflineSyncSnapshot>(snapshotCache);

  React.useEffect(() => {
    ensureListeners();
    let mounted = true;
    const unsubscribe = subscribeOfflineSync((next) => {
      if (mounted) setSnapshot(next);
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const syncNow = React.useCallback(async () => {
    const results = await syncQueuedActions();
    const next = await getSnapshot();
    setSnapshot(next);
    return results;
  }, []);

  return {
    ...snapshot,
    statusColor: offlineStatusToColor(snapshot),
    statusLabel: offlineStatusLabel(snapshot),
    syncNow,
    queueAction: queueOfflineAction,
    queueTimesheetEntry,
    queuePunchItem,
    queuePhotoReview,
    queueAiReviewRequest,
    queueQuoteDraft,
    saveDraft: saveOfflineDraft,
    loadDraft: loadOfflineDraft,
    clearDraft: clearOfflineDraft,
  };
};

export const offlineSync = {
  queueAction: queueOfflineAction,
  queueTimesheetEntry,
  queuePunchItem,
  queuePhotoReview,
  queueAiReviewRequest,
  queueQuoteDraft,
  syncQueuedActions,
  listQueuedActions,
  loadDraft: loadOfflineDraft,
  saveDraft: saveOfflineDraft,
  clearDraft: clearOfflineDraft,
  getSnapshot,
  subscribe: subscribeOfflineSync,
  filesToDataUrls,
  fileToDataUrl,
  toBase64Images,
};
