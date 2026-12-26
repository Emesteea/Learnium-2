import { DEFAULT_PROFILE_ID, syncDatabaseName } from '../profiles.js';
const DB_NAME = syncDatabaseName();
const ACCOUNT_DB_NAME = syncDatabaseName(DEFAULT_PROFILE_ID);
const DB_VERSION = 1;

const databases = new Map();

export function idbRequest(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Database request failed.'));
  });
}

function openDatabase(name = DB_NAME) {
  if (databases.has(name)) return databases.get(name);
  const opening = new Promise((resolve, reject) => {
    const request = indexedDB.open(name, DB_VERSION);
    let settled = false;
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('records')) db.createObjectStore('records', { keyPath: 'key' });
    };
    request.onsuccess = () => {
      const db = request.result;
      if (settled) {
        db.close();
        return;
      }
      settled = true;
      const reset = () => {
        if (databases.get(name) === opening) databases.delete(name);
      };
      db.onversionchange = () => {
        db.close();
        reset();
      };
      db.onclose = reset;
      resolve(db);
    };
    request.onerror = () => {
      settled = true;
      reject(request.error || new Error('Could not open sync storage.'));
    };
    request.onblocked = () => {
      settled = true;
      reject(new Error('Sync storage is blocked by another tab. Close other Learnium tabs and retry.'));
    };
  });
  databases.set(name, opening);
  opening.catch(() => {
    if (databases.get(name) === opening) databases.delete(name);
  });
  return opening;
}

// The callback may chain IndexedDB requests, but must not await other asynchronous work.
export async function syncTransaction(stores, mode, callback, name = DB_NAME) {
  const db = await openDatabase(name);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode || 'readonly');
    let result;
    let failed = false;
    let failure;
    let requestError;

    const fail = (error) => {
      if (!failed) {
        failed = true;
        failure = error;
      }
      try { tx.abort(); } catch { /* The transaction has already finished. */ }
    };

    tx.oncomplete = () => {
      if (failed) reject(failure);
      else resolve(result);
    };
    tx.onabort = () => {
      reject(failed ? failure : (tx.error || requestError || new Error('Sync storage transaction was aborted.')));
    };
    tx.onerror = (event) => {
      requestError = event?.target?.error || tx.error;
    };

    try {
      const value = callback(tx);
      if (value && typeof value.then === 'function') {
        Promise.resolve(value).then((resolved) => { result = resolved; }, fail);
      } else {
        result = value;
      }
    } catch (error) {
      fail(error);
      // If the transaction already finished, abort cannot deliver the error.
      reject(error);
    }
  });
}

export async function getMeta(key) {
  const row = await syncTransaction('meta', 'readonly', (tx) => idbRequest(tx.objectStore('meta').get(key)));
  return row?.value;
}

export async function setMeta(key, value) {
  await syncTransaction('meta', 'readwrite', (tx) => {
    tx.objectStore('meta').put({ key, value });
  });
}

export async function deleteMeta(key) {
  await syncTransaction('meta', 'readwrite', (tx) => {
    tx.objectStore('meta').delete(key);
  });
}

export async function getAllSync(store) {
  return syncTransaction(store, 'readonly', (tx) => idbRequest(tx.objectStore(store).getAll()));
}

// All profiles in one Learnium account share the original profile's Google connection.
export function accountTransaction(stores, mode, callback, workspace) {
  const name = workspace === undefined ? ACCOUNT_DB_NAME : syncDatabaseName(DEFAULT_PROFILE_ID, workspace);
  return syncTransaction(stores, mode, callback, name);
}

export async function getAccountMeta(key, workspace) {
  const row = await accountTransaction('meta', 'readonly', (tx) => idbRequest(tx.objectStore('meta').get(key)), workspace);
  return row?.value;
}

export async function closeSyncDatabases() {
  const openings = [...databases.values()];
  databases.clear();
  for (const opening of openings) {
    const db = await opening.catch(() => null);
    db?.close();
  }
}
