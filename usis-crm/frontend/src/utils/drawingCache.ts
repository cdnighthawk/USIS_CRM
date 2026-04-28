const DB_NAME = 'construction-drawings';
const STORE_NAME = 'drawings';
const CACHE_NAME = 'drawing-cache-v1';

let dbPromise: Promise<IDBDatabase> | null = null;

interface CachedDrawingRecord {
  key: string;
  blob: Blob;
  version: string;
  timestamp: number;
}

const getCacheKey = (projectId: number, drawingId: number, version: string) => `${projectId}-${drawingId}-${version || 'v1'}`;

const initDB = (): Promise<IDBDatabase> => {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };

    request.onsuccess = (event) => resolve((event.target as IDBOpenDBRequest).result);
    request.onerror = () => reject(request.error || new Error('Failed to open drawing cache database'));
  });

  return dbPromise;
};

const supportsCacheApi = () => typeof caches !== 'undefined' && typeof caches.open === 'function';

export const cacheDrawing = async (
  projectId: number,
  drawingId: number,
  blob: Blob,
  version: string = '1',
): Promise<void> => {
  try {
    const db = await initDB();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);

    const record: CachedDrawingRecord = {
      key: getCacheKey(projectId, drawingId, version),
      blob,
      version,
      timestamp: Date.now(),
    };

    store.put(record);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to write drawing cache'));
      tx.onabort = () => reject(tx.error || new Error('Drawing cache write aborted'));
    });

    if (supportsCacheApi()) {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(
        `/api/drawings/${drawingId}/viewer`,
        new Response(blob, {
          headers: {
            'Content-Type': blob.type || 'application/pdf',
            'X-Drawing-Cache-Version': version,
          },
        }),
      );
    }
  } catch (err) {
    console.warn('Failed to cache drawing (non-critical)', err);
  }
};

export const getCachedDrawing = async (
  projectId: number,
  drawingId: number,
  version?: string,
): Promise<Blob | null> => {
  try {
    const db = await initDB();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const request = store.get(getCacheKey(projectId, drawingId, version || 'v1'));
    const record = await new Promise<CachedDrawingRecord | undefined>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result as CachedDrawingRecord | undefined);
      request.onerror = () => reject(request.error || new Error('Failed to read drawing cache'));
    });

    if (!record) return null;
    if (version && record.version && record.version !== version) return null;
    return record.blob || null;
  } catch (err) {
    console.warn('Cache read failed', err);
    return null;
  }
};

export const clearCachedDrawing = async (projectId: number, drawingId: number): Promise<void> => {
  try {
    const db = await initDB();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const request = store.getAllKeys();
      request.onsuccess = () => resolve((request.result || []).filter((key) => String(key).startsWith(`${projectId}-${drawingId}-`)));
      request.onerror = () => reject(request.error || new Error('Failed to enumerate drawing cache keys'));
    });
    keys.forEach((key) => store.delete(key));
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to clear drawing cache'));
      tx.onabort = () => reject(tx.error || new Error('Drawing cache clear aborted'));
    });

    if (supportsCacheApi()) {
      const cache = await caches.open(CACHE_NAME);
      await cache.delete(`/api/drawings/${drawingId}/viewer`);
    }
  } catch (err) {
    console.warn('Failed to clear cached drawing', err);
  }
};
