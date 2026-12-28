import { profileKey, workspaceKey } from '../profiles.js';
export const DATA_STORES = ['challenges', 'entries', 'sessions', 'annotations', 'settings', 'imports'];
export const QUEUE_PREFIX = '__learnium2-sync__:';
export const CONTROL_KEY = '__learnium2-sync-control';
export const APPLIED_KEY = '__learnium2-sync-applied';
const ENABLED_KEY = workspaceKey('learnium2-sync-tracking');

const originals = new WeakMap();
let channel;
const listeners = new Set();

export const recordKey = (store, id) => JSON.stringify([store, id]);
export const primaryKey = (store, row) => (store === 'settings' ? row?.key : row?.id);

export function isInternalSetting(key) {
  return typeof key === 'string' && (key.startsWith(QUEUE_PREFIX) || key === CONTROL_KEY || key === APPLIED_KEY);
}

export function isPortable(store, id) {
  if (!DATA_STORES.includes(store) || typeof id !== 'string' || !id) return false;
  if (store !== 'settings') return true;
  return !isInternalSetting(id) && id !== 'backupFolder' && id !== 'lastAutomaticBackupAt';
}

export function trackingEnabled() {
  try { return localStorage.getItem(ENABLED_KEY) === '1'; } catch { return memoryEnabled; }
}
let memoryEnabled = false;

export function setTrackingEnabled(enabled) {
  memoryEnabled = enabled;
  try {
    if (enabled) localStorage.setItem(ENABLED_KEY, '1');
    else localStorage.removeItem(ENABLED_KEY);
  } catch { /* The sync engine also reconciles the full database. */ }
}

export function onLocalChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getChannel() {
  if (!channel && typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(profileKey('learnium-2-sync'));
    channel.onmessage = (event) => {
      for (const listener of listeners) listener({ ...event.data, remoteTab: true });
    };
    channel.unref?.();
  }
  return channel;
}
getChannel();

export function notifyChange(detail = { type: 'local' }) {
  for (const listener of listeners) listener(detail);
  try { getChannel()?.postMessage(detail); } catch { /* Notifications are optional. */ }
}

export function randomId() {
  return globalThis.crypto.randomUUID();
}

export function queueRow(store, id) {
  return { key: QUEUE_PREFIX + recordKey(store, id), value: { store, id, token: randomId() } };
}

const pendingWrites = new Set();

function trackWrite(tx) {
  const promise = new Promise((resolve) => {
    const finish = () => {
      pendingWrites.delete(promise);
      resolve();
    };
    tx.addEventListener('complete', finish, { once: true });
    tx.addEventListener('abort', finish, { once: true });
  });
  pendingWrites.add(promise);
}

export async function waitForLocalWrites() {
  // Allow queued save operations to start their transactions.
  await new Promise((resolve) => setTimeout(resolve, 0));
  while (pendingWrites.size) await Promise.all([...pendingWrites]);
}

export function rawTransaction(db, names, mode = 'readonly') {
  const original = originals.get(db);
  const tx = original ? original.call(db, names, mode) : db.transaction(names, mode);
  if (mode === 'readwrite') trackWrite(tx);
  return tx;
}

// Record each changed key in the same transaction as the user's data.
// The existing database version stays unchanged for compatibility with Chess Notebook.
export function instrumentDatabase(db) {
  if (originals.has(db)) return db;
  const original = db.transaction;
  originals.set(db, original);

  db.transaction = function (storeNames, mode = 'readonly', ...rest) {
    const tx = createTransaction.call(db, storeNames, mode, ...rest);
    if (mode === 'readwrite') trackWrite(tx);
    return tx;
  };

  function createTransaction(storeNames, mode = 'readonly', ...rest) {
    const names = typeof storeNames === 'string' ? [storeNames] : [...storeNames];
    if (mode !== 'readwrite' || !trackingEnabled() || !names.some((name) => DATA_STORES.includes(name))) {
      return original.call(db, storeNames, mode, ...rest);
    }
    const expanded = names.includes('settings') ? names : [...names, 'settings'];
    const tx = original.call(db, expanded, mode, ...rest);
    const objectStore = tx.objectStore.bind(tx);
    const settings = objectStore('settings');
    const wrappers = new Map();
    let changed = false;

    const mark = (store, id) => {
      if (!isPortable(store, id)) return;
      settings.put(queueRow(store, id));
      changed = true;
    };

    tx.addEventListener('complete', () => {
      if (changed) notifyChange({ type: 'local' });
    });

    tx.objectStore = function (name) {
      if (wrappers.has(name)) return wrappers.get(name);
      const store = objectStore(name);
      if (!DATA_STORES.includes(name)) return store;
      const put = store.put.bind(store);
      const add = store.add.bind(store);
      const del = store.delete.bind(store);
      const clear = store.clear.bind(store);
      store.put = (value, ...args) => {
        const result = put(value, ...args);
        mark(name, primaryKey(name, value));
        return result;
      };
      store.add = (value, ...args) => {
        const result = add(value, ...args);
        mark(name, primaryKey(name, value));
        return result;
      };
      store.delete = (id) => {
        const result = del(id);
        mark(name, id);
        return result;
      };
      store.clear = () => {
        const request = store.getAllKeys();
        request.addEventListener('success', () => {
          for (const id of request.result) mark(name, id);
        });
        return clear();
      };
      wrappers.set(name, store);
      return store;
    };
    return tx;
  };
  return db;
}
