import { openDatabase } from '../db.js';
import {
  DATA_STORES, QUEUE_PREFIX, APPLIED_KEY, isInternalSetting, isPortable,
  primaryKey, recordKey, rawTransaction, notifyChange,
} from './tracking.js';

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('Local storage transaction failed.'));
    tx.onerror = () => reject(tx.error || new Error('Local storage transaction failed.'));
  });
}

function result(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readLocal() {
  const db = await openDatabase();
  const tx = rawTransaction(db, DATA_STORES, 'readonly');
  const finished = done(tx);
  const requests = DATA_STORES.map((name) => result(tx.objectStore(name).getAll()));
  const rows = await Promise.all(requests);
  await finished;
  const data = Object.fromEntries(DATA_STORES.map((name, index) => [name, []]));
  const queue = new Map();
  DATA_STORES.forEach((name, index) => {
    for (const row of rows[index]) {
      if (name === 'settings' && isInternalSetting(row.key)) {
        if (row.key.startsWith(QUEUE_PREFIX)) queue.set(recordKey(row.value.store, row.value.id), row);
        continue;
      }
      data[name].push(row);
    }
  });
  return { data, queue };
}

export async function applyLocal(journal) {
  const db = await openDatabase();
  const tx = rawTransaction(db, DATA_STORES, 'readwrite');
  const finished = done(tx);
  let changed = false;
  let concurrent = false;
  let skipped = [];
  try {
    const settings = tx.objectStore('settings');
    const marker = await result(settings.get(APPLIED_KEY));
    if (marker?.value !== journal.id) {
      const currentQueue = new Map();
      const settingsRows = await result(settings.getAll());
      for (const row of settingsRows) {
        if (row.key.startsWith(QUEUE_PREFIX)) currentQueue.set(recordKey(row.value.store, row.value.id), row);
      }
      const expected = new Map(journal.queue.map(([key, token]) => [key, token]));
      for (const [key, row] of currentQueue) {
        if (expected.get(key) !== row.value.token) concurrent = true;
      }
      for (const key of expected.keys()) {
        if (!currentQueue.has(key)) concurrent = true;
      }

      for (const write of journal.writes) {
        const key = recordKey(write.store, write.id);
        const currentToken = currentQueue.get(key)?.value.token;
        if (currentToken !== expected.get(key)) {
          concurrent = true;
          skipped.push(key);
          continue;
        }
        const store = tx.objectStore(write.store);
        if (write.value === null) store.delete(write.id);
        else store.put(write.value);
        changed = true;
      }
      for (const [key, token] of expected) {
        const current = currentQueue.get(key);
        if (current && current.value.token === token) settings.delete(current.key);
      }
      settings.put({ key: APPLIED_KEY, value: journal.id, skipped });
    } else {
      skipped = marker.skipped || [];
    }
    await finished;
  } catch (error) {
    try { tx.abort(); } catch { /* Already completed or aborted. */ }
    await finished.catch(() => {});
    throw error;
  }
  if (changed) notifyChange({ type: 'remote' });
  return { changed, concurrent, skipped };
}

export async function pendingCount() {
  const db = await openDatabase();
  const tx = rawTransaction(db, ['settings'], 'readonly');
  const keys = await result(tx.objectStore('settings').getAllKeys(
    IDBKeyRange.bound(QUEUE_PREFIX, QUEUE_PREFIX + '\uffff'),
  ));
  return keys.length;
}

export function portableEntries(data) {
  const map = new Map();
  for (const store of DATA_STORES) {
    for (const value of data[store] || []) {
      const id = primaryKey(store, value);
      if (isPortable(store, id)) map.set(recordKey(store, id), { store, id, value });
    }
  }
  return map;
}
