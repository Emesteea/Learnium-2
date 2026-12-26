import {
  DEFAULT_PROFILE_ID, dataDatabaseName, getCurrentProfileId, listProfiles,
  profileKey, syncDatabaseName, workspaceKey,
} from './profiles.js';
import { closeProfileFrame } from './profile-bridge.js';

const CLEANUP_KEY = workspaceKey('learnium2-cleaned-profiles');

function cleaned() {
  try { return new Set(JSON.parse(localStorage.getItem(CLEANUP_KEY) || '[]')); }
  catch { return new Set(); }
}

function removeDatabase(name) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    const timer = setTimeout(() => reject(new Error('Close other Learnium tabs to finish removing the deleted profile.')), 5000);
    request.onsuccess = () => { clearTimeout(timer); resolve(); };
    request.onerror = () => { clearTimeout(timer); reject(request.error || new Error('Could not remove the profile data.')); };
    request.onblocked = () => {
      clearTimeout(timer);
      reject(new Error('Close other Learnium tabs to finish removing the deleted profile.'));
    };
  });
}

let running = null;

export function cleanupDeletedProfiles() {
  if (running) return running;
  running = (async () => {
    for (const profile of listProfiles({ includeDeleted: true }).filter((p) => p.deleted)) {
      if (cleaned().has(profile.id)) continue;
      const cleanup = async () => {
        await closeProfileFrame(profile.id);
        if (profile.id === getCurrentProfileId()) {
          const { closeDatabase } = await import('./db.js');
          const { closeSyncDatabases } = await import('./sync/storage.js');
          await closeDatabase();
          await closeSyncDatabases();
        }
        await removeDatabase(dataDatabaseName(profile.id));
        if (profile.id === DEFAULT_PROFILE_ID) {
          // The original sync database also stores the account's shared Google connection.
          const { accountTransaction } = await import('./sync/storage.js');
          await accountTransaction(['meta', 'records'], 'readwrite', (tx) => {
            tx.objectStore('records').clear();
            for (const key of ['engine', 'pendingSync', 'localRecovery']) tx.objectStore('meta').delete(key);
          });
        } else {
          await removeDatabase(syncDatabaseName(profile.id));
        }
        const done = cleaned();
        done.add(profile.id);
        try { localStorage.setItem(CLEANUP_KEY, JSON.stringify([...done])); } catch { /* Cleanup can run again. */ }
      };
      try {
        if (navigator.locks) await navigator.locks.request(profileKey('learnium-2-sync', profile.id), cleanup);
        else await cleanup();
      } catch (error) {
        console.warn('Could not finish removing a deleted profile:', error);
      }
    }
  })().finally(() => { running = null; });
  return running;
}
