import { DEFAULT_PROFILE_ID, MAIN_WORKSPACE, getWorkspace, getWorkspaceId, removeWorkspace, workspaceKey } from './profiles.js';
import { DATA_STORES } from './sync/tracking.js';
import { deleteWorkspaceDatabases, workspaceTransaction } from './workspace-data.js';

const PENDING_KEY = 'learnium2-pending-erase';
const WORKSPACE_KEYS = [
  'learnium2-active-profile-seen', 'learnium2-auto-backup-profiles', 'learnium2-cleaned-profiles',
  'learnium2-pending-active-profile', 'learnium2-sync-tracking', 'learnium2-purged-profiles',
];

function pending() {
  try {
    const value = JSON.parse(localStorage.getItem(PENDING_KEY) || '[]');
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}

function savePending(list) {
  try {
    if (list.length) localStorage.setItem(PENDING_KEY, JSON.stringify(list));
    else localStorage.removeItem(PENDING_KEY);
  } catch { /* Erasing continues in this visit. */ }
}

function clearKeys(entry) {
  const keys = WORKSPACE_KEYS.map((key) => workspaceKey(key, entry.workspace));
  keys.push(`learnium2-account:${entry.workspace}`);
  if (entry.accountId) {
    keys.push(`learnium2-community-role:${entry.accountId}`, `learnium2-community-admin:${entry.accountId}`,
      `learnium2-dismissed-announcements:${entry.accountId}`);
  }
  if (entry.guest) keys.push('learnium2-read-announcements', 'learnium2-dismissed-announcements');
  for (const key of keys) {
    try { localStorage.removeItem(key); } catch { /* Optional cached state. */ }
  }
}

async function erase(entry) {
  const current = entry.workspace === getWorkspaceId();
  if (current) {
    const [{ closeDatabase }, { closeSyncDatabases }, { closeProfileFrame }] = await Promise.all([
      import('./db.js'), import('./sync/storage.js'), import('./profile-bridge.js'),
    ]);
    for (const profile of entry.profiles) await closeProfileFrame(profile.id).catch(() => {});
    await closeDatabase();
    await closeSyncDatabases();
  }
  if (entry.workspace === MAIN_WORKSPACE) {
    await workspaceTransaction(MAIN_WORKSPACE, DEFAULT_PROFILE_ID, 'readwrite', (_, tx) => {
      for (const store of DATA_STORES) tx.objectStore(store).clear();
    });
  }
  await deleteWorkspaceDatabases(entry.workspace, entry.profiles);
  clearKeys(entry);
}

// Remove a workspace's local data. An interrupted removal finishes the next time Learnium opens.
export async function eraseWorkspace(workspace, { accountId = '', guest = false } = {}) {
  const ws = getWorkspace(workspace);
  const entry = { workspace, accountId, guest, profiles: (ws?.profiles || []).map((p) => ({ id: p.id })) };
  savePending([...pending().filter((item) => item.workspace !== workspace), entry]);
  removeWorkspace(workspace);
  clearKeys(entry);
  try {
    await erase(entry);
    savePending(pending().filter((item) => item.workspace !== workspace));
  } catch (error) {
    console.warn('Local data removal will finish on the next start:', error);
  }
}

export async function finishPendingErasures() {
  for (const entry of pending()) {
    const ws = getWorkspace(entry.workspace);
    if (ws && (ws.owner || ws.guest || !ws.transferred)) {
      savePending(pending().filter((item) => item.workspace !== entry.workspace));
      continue;
    }
    try {
      await erase(entry);
      savePending(pending().filter((item) => item.workspace !== entry.workspace));
    } catch (error) {
      console.warn('Could not finish removing local data:', error);
    }
  }
}
