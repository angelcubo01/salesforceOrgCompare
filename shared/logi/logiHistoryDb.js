const DB_NAME = 'sfocLogiHistory';
const STORE = 'conversations';
let dbPromise;

export function withoutLegacyLogiHistoryMetadata(session) {
  const meta = session?.meta;
  if (!meta || (!Object.hasOwn(meta, 'tags') && !Object.hasOwn(meta, 'favorites'))) return session;
  const { tags, favorites, ...keptMetadata } = meta;
  return { ...session, meta: keptMetadata };
}

function openDb() {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('HISTORY_UNAVAILABLE'));
  if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 4);
    request.onupgradeneeded = (event) => {
      const store = request.result.objectStoreNames.contains(STORE)
        ? request.transaction.objectStore(STORE)
        : request.result.createObjectStore(STORE, { keyPath: 'key' });
      if (store.indexNames.contains('expiresAt')) store.deleteIndex('expiresAt');
      if (request.result.objectStoreNames.contains('conversationIndex')) request.result.deleteObjectStore('conversationIndex');
      if (!event.oldVersion) return;
      const requestCursor = store.openCursor();
      requestCursor.onsuccess = () => {
        const cursor = requestCursor.result;
        if (!cursor) return;
        const { expiresAt, session, ...entry } = cursor.value;
        const cleaned = withoutLegacyLogiHistoryMetadata(session);
        if (expiresAt !== undefined || cleaned !== session) cursor.update({ ...entry, session: cleaned });
        cursor.continue();
      };
    };
    request.onsuccess = () => { const db = request.result; db.onversionchange = () => { db.close(); dbPromise = null; }; resolve(db); };
    request.onerror = () => reject(request.error);
  }).catch((error) => { dbPromise = null; throw error; });
  return dbPromise;
}

export async function putLogiHistory(key, session) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const get = store.get(key);
    get.onsuccess = () => {
      if (!get.result || Number(get.result.session?.updatedAt || 0) <= session.updatedAt) {
        store.put({ key, session });
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('HISTORY_ABORTED'));
  });
}

export async function readLogiHistory(key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}

export async function listLogiHistory() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

export async function deleteLogiHistory(key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearLogiHistory() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('HISTORY_ABORTED'));
  });
}

export const clearLogiHistoryForTests = clearLogiHistory;
