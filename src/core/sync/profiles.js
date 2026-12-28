import { createDriveClient, profileDriveApp, PROFILE_REGISTRY_APP } from './drive.js';
import { currentAccountSession } from '../session.js';
import { syncCloudAccount } from '../cloud-account.js';
import { getConnection } from './auth.js';
import {
  DEFAULT_PROFILE_ID, listProfiles, mergeRemoteProfiles, markProfileSynced,
  validProfileId, workspaceKey,
} from '../profiles.js';

const FORMAT = 'learnium-2-profile';
const drive = createDriveClient({ app: PROFILE_REGISTRY_APP });

function metadata(profile) {
  return {
    format: FORMAT,
    version: 1,
    id: profile.id,
    name: profile.name,
    color: profile.color,
    createdAt: profile.createdAt || '',
    updatedAt: profile.updatedAt || '',
    deleted: Boolean(profile.deleted),
  };
}

function newer(a, b) {
  if (a.deleted !== b.deleted) return a.deleted ? a : b;
  const at = Date.parse(a.updatedAt || '') || 0;
  const bt = Date.parse(b.updatedAt || '') || 0;
  if (at !== bt) return at > bt ? a : b;
  return JSON.stringify(a.profile) >= JSON.stringify(b.profile) ? a : b;
}

async function synchronize() {
  const connection = await getConnection();
  if (!connection) return;
  const account = currentAccountSession();
  if (account?.state?.legacyProfilesImported) {
    await syncCloudAccount();
    return;
  }
  const files = await drive.list();
  const latest = new Map();
  const grouped = new Map();

  for (const file of files) {
    if (file.appProperties?.kind !== 'profile') {
      throw new Error('Google Drive contains profile information from a newer version of Learnium 2. Update the app to continue syncing.');
    }
    let value;
    try {
      value = JSON.parse(await drive.download(file));
    } catch (error) {
      if (error.code) throw error;
      throw new Error('Google Drive contains unreadable profile information.');
    }
    if (value.format !== FORMAT || value.version !== 1 || !validProfileId(value.id) ||
        typeof value.name !== 'string' || !value.name.trim()) {
      throw new Error('Google Drive contains unsupported profile information. Update Learnium 2 and try again.');
    }
    const entry = { ...value, deleted: Boolean(value.deleted), profile: value, file };
    const previous = latest.get(value.id);
    latest.set(value.id, previous ? newer(previous, entry) : entry);
    if (!grouped.has(value.id)) grouped.set(value.id, []);
    grouped.get(value.id).push(file);
  }

  await mergeRemoteProfiles([...latest.values()].map((entry) => entry.profile));

  if (account) {
    // Import profile information from earlier versions once. Cloudflare stores it afterwards.
    await syncCloudAccount({ legacyProfilesImported: true });
    return;
  }

  for (const profile of listProfiles({ includeDeleted: true })) {
    const remote = latest.get(profile.id);
    const untouchedDefault = profile.id === DEFAULT_PROFILE_ID && !profile.updatedAt && !profile.deleted;
    if (!profile.dirty && (remote || untouchedDefault)) continue;

    const current = await getConnection();
    if (!current || current.account.id !== connection.account.id) {
      throw new Error('The Google Drive connection changed. Please try again.');
    }

    const value = metadata(profile);
    if (remote && JSON.stringify(metadata(remote.profile)) === JSON.stringify(value)) {
      markProfileSynced(profile.id, profile.updatedAt);
      continue;
    }
    const prepared = await drive.prepare('profile', JSON.stringify(value), {
      name: profile.id,
      properties: { profileId: profile.id },
    });
    const saved = await drive.upload(prepared);
    markProfileSynced(profile.id, profile.updatedAt);

    // Keep the newest metadata and remove only files that this upload superseded.
    for (const old of grouped.get(profile.id) || []) {
      if (old.id === saved.id) continue;
      try { await drive.removeProfileMetadata(old); }
      catch { /* Extra profile metadata is harmless and will be cleaned up later. */ }
    }
  }
}

const PURGED_KEY = 'learnium2-purged-profiles';

// Remove Google Drive files left by profiles that were reset or deleted.
export async function purgeRetiredProfiles({ force = false } = {}) {
  const session = currentAccountSession();
  const retired = session?.state?.retiredProfiles || [];
  if (!retired.length || !await getConnection()) return;
  const key = workspaceKey(PURGED_KEY);
  let done = {};
  try { done = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch { done = {}; }
  const now = Date.now();
  for (const id of retired) {
    if (!validProfileId(id) || listProfiles().some((p) => p.id === id)) continue;
    // Recheck occasionally in case another device uploaded while the profile was being removed.
    if (!force && done[id] && now - done[id] < 6 * 60 * 60 * 1000) continue;
    await createDriveClient({ app: profileDriveApp(id) }).purge();
    done[id] = now;
    try { localStorage.setItem(key, JSON.stringify(done)); } catch { /* Cleanup can run again. */ }
  }
}

export async function syncProfileList() {
  if (globalThis.navigator?.locks) {
    return navigator.locks.request(workspaceKey('learnium-2-profile-sync'), synchronize);
  }
  return synchronize();
}

export async function withAccountSyncLock(callback) {
  if (globalThis.navigator?.locks) {
    return navigator.locks.request(workspaceKey('learnium-2-account-sync'), callback);
  }
  return callback();
}
