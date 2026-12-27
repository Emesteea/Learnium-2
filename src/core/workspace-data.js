import { dataDatabaseName, DEFAULT_PROFILE_ID, MAIN_WORKSPACE, syncDatabaseName } from './profiles.js';
import { DATA_STORES, isInternalSetting, isPortable, primaryKey, queueRow } from './sync/tracking.js';

function open(name) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('challenges')) {
        const store = db.createObjectStore('challenges', { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt');
      }
      if (!db.objectStoreNames.contains('entries')) {
        const store = db.createObjectStore('entries', { keyPath: 'id' });
        store.createIndex('challengeId', 'challengeId');
        store.createIndex('parentId', 'parentId');
        store.createIndex('updatedAt', 'updatedAt');
        store.createIndex('type', 'type');
      }
      if (!db.objectStoreNames.contains('sessions')) {
        const store = db.createObjectStore('sessions', { keyPath: 'id' });
        store.createIndex('challengeId', 'challengeId');
        store.createIndex('entryId', 'entryId');
        store.createIndex('completedAt', 'completedAt');
      }
      if (!db.objectStoreNames.contains('annotations')) {
        const store = db.createObjectStore('annotations', { keyPath: 'id' });
        store.createIndex('entryId', 'entryId');
      }
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('imports')) db.createObjectStore('imports', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Close other Learnium tabs and try again.'));
  });
}

export async function workspaceTransaction(workspace, profile, mode, callback) {
  const db = await open(dataDatabaseName(profile, workspace));
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(DATA_STORES, mode);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error || new Error('Could not save the transferred data.'));
      tx.onerror = () => { /* The transaction abort reports the error. */ };
      const data = {};
      let remaining = DATA_STORES.length;
      for (const name of DATA_STORES) {
        const request = tx.objectStore(name).getAll();
        request.onsuccess = () => {
          data[name] = request.result;
          remaining--;
          if (remaining) return;
          try {
            result = callback(data, tx);
          } catch (error) {
            tx.abort();
            reject(error);
          }
        };
      }
    });
  } finally {
    db.close();
  }
}

export async function readWorkspaceData(workspace, profile) {
  return workspaceTransaction(workspace, profile, 'readonly', (data) => ({
    ...data,
    settings: data.settings.filter((row) => !isInternalSetting(row.key)),
  }));
}

export function hasLearningData(data) {
  return ['challenges', 'entries', 'sessions', 'annotations', 'imports'].some((name) => (data[name] || []).length > 0) ||
    (data.settings || []).some((row) => row.key.startsWith('module:') || row.key.includes('-asset:'));
}

// Add records without replacing existing content. A marker makes interrupted transfers safe to retry.
export async function appendWorkspaceData(workspace, profile, incoming, transferId) {
  return workspaceTransaction(workspace, profile, 'readwrite', (data, tx) => {
    const marker = `transfer:${transferId}`;
    if (data.settings.some((row) => row.key === marker)) return false;
    const write = (store, row) => {
      tx.objectStore(store).put(row);
      const id = primaryKey(store, row);
      if (isPortable(store, id)) tx.objectStore('settings').put(queueRow(store, id));
    };
    for (const store of DATA_STORES) {
      const existing = new Map((data[store] || []).map((row) => [primaryKey(store, row), row]));
      for (const row of incoming[store] || []) {
        const id = primaryKey(store, row);
        if (store === 'settings' && (!isPortable(store, id))) continue;
        const previous = existing.get(id);
        if (previous) {
          if (JSON.stringify(previous) === JSON.stringify(row)) continue;
          if (store === 'settings' || store === 'imports') continue;
          throw new Error('Some transferred content conflicts with existing content. Your original data has been kept.');
        }
        write(store, row);
      }
    }
    tx.objectStore('settings').put({ key: marker, value: new Date().toISOString() });
    return true;
  });
}

function deleteDatabase(name) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    const timer = setTimeout(() => reject(new Error('Close other Learnium tabs to remove local account data.')), 5000);
    request.onsuccess = () => { clearTimeout(timer); resolve(); };
    request.onerror = () => { clearTimeout(timer); reject(request.error); };
    request.onblocked = () => { /* Wait for other tabs to close their connections. */ };
  });
}

export async function deleteWorkspaceDatabases(workspace, profiles) {
  const ids = new Set(['default', ...profiles.map((p) => p.id)]);
  for (const id of ids) {
    // The earlier Chess Notebook app shares this original database.
    if (!(workspace === MAIN_WORKSPACE && id === DEFAULT_PROFILE_ID)) {
      await deleteDatabase(dataDatabaseName(id, workspace));
    }
    await deleteDatabase(syncDatabaseName(id, workspace));
  }
}
