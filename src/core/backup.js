import {
  getCurrentProfile, getCurrentProfileId, getProfile, listProfiles,
  isBackgroundProfile, workspaceKey, validProfileId,
} from './profiles.js';
import { rememberBeforeRestore } from './sync/engine.js';
import { getAll, getSetting, replaceAllData, setSetting, STORE_NAMES } from './db.js';
import { listModules } from './modules.js';
import { cleanModuleData } from './syllabus/data/cleanup.js';
import { isInternalSetting } from './sync/tracking.js';
import { safeFilename, startOfDayStamp } from './utils.js';

const FORMAT = 'chess-notebook-backup';
const VERSION = 1;
let backupTimer;
let statusListener = () => {};

export function setBackupStatusListener(listener) {
  statusListener = typeof listener === 'function' ? listener : () => {};
}

function announce(status, message) {
  statusListener({ status, message });
}

export async function createBackupPayload() {
  // Core always backs up every store, including data from modules that are not currently registered.
  const storeNames = new Set([...STORE_NAMES, ...listModules().flatMap((module) => module.data?.stores || [])]);
  const data = Object.fromEntries(await Promise.all([...storeNames].map(async (name) => [name, await getAll(name)])));
  data.settings = data.settings.filter((item) => item.key !== 'backupFolder');
  return {
    format: FORMAT,
    formatVersion: VERSION,
    appVersion: '1.0.0',
    createdAt: new Date().toISOString(),
    // File-system handles are device-local and cannot be restored from a portable JSON file.
    data,
  };
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function validateBackupRecords(data) {
  const uniqueIds = (store) => {
    const seen = new Set();
    for (const row of data[store]) {
      const key = store === 'settings' ? row.key : row.id;
      if (typeof key !== 'string' || !key || seen.has(key)) throw new Error(`The backup contains a missing or duplicate key in ${store}.`);
      seen.add(key);
    }
    return seen;
  };
  const challengeIds = uniqueIds('challenges');
  const entryIds = uniqueIds('entries');
  uniqueIds('sessions');
  uniqueIds('annotations');
  uniqueIds('imports');
  uniqueIds('settings');
  const entriesById = new Map(data.entries.map((entry) => [entry.id, entry]));
  for (const entry of data.entries) {
    if (!challengeIds.has(entry.challengeId)) throw new Error(`Entry “${entry.title || entry.id}” refers to a missing challenge.`);
    if (entry.parentId) {
      const parent = entriesById.get(entry.parentId);
      if (!parent || parent.challengeId !== entry.challengeId || parent.type !== 'item') throw new Error(`Entry “${entry.title || entry.id}” has an invalid parent.`);
    }
  }
  for (const entry of data.entries) {
    const visited = new Set([entry.id]);
    let parentId = entry.parentId;
    while (parentId) {
      if (visited.has(parentId)) throw new Error('The backup contains a circular Item hierarchy.');
      visited.add(parentId);
      parentId = entriesById.get(parentId)?.parentId || null;
    }
  }
  for (const session of data.sessions) {
    if (session.challengeId && !challengeIds.has(session.challengeId)) throw new Error('A training session refers to a missing challenge.');
    if (session.entryId && !entryIds.has(session.entryId)) throw new Error('A training session refers to a missing entry.');
  }
  for (const annotation of data.annotations) {
    if (!entryIds.has(annotation.entryId)) throw new Error('An analysis comment or board mark refers to a missing entry.');
  }
}

export const MULTI_PROFILE_FORMAT = 'learnium-2-profiles-backup';

export function downloadBackupPayload(payload, filename = `learnium-2-backup-${startOfDayStamp()}.json`) {
  downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), filename);
}

function profileInfo(profile = getCurrentProfile()) {
  return { id: profile.id, name: profile.name };
}

export async function createProfilesBackup(ids = listProfiles().map((profile) => profile.id)) {
  if (!ids.length) throw new Error('Select at least one profile to export.');
  const { callProfile } = await import('./profile-bridge.js');
  const profiles = [];
  for (const id of [...new Set(ids)]) {
    const profile = getProfile(id);
    if (!profile || profile.deleted) throw new Error('One of the selected profiles no longer exists.');
    const payload = id === getCurrentProfileId() ? await createBackupPayload() : await callProfile(id, 'exportData');
    profiles.push({ ...profileInfo(profile), data: payload.data });
  }
  const createdAt = new Date().toISOString();
  if (profiles.length === 1) {
    const [profile] = profiles;
    return {
      format: FORMAT,
      formatVersion: VERSION,
      appVersion: '1.0.0',
      createdAt,
      profile: profileInfo(profile),
      data: profile.data,
    };
  }
  return {
    format: MULTI_PROFILE_FORMAT,
    formatVersion: VERSION,
    appVersion: '1.0.0',
    createdAt,
    profiles,
  };
}

export async function downloadProfilesBackup(ids) {
  const payload = await createProfilesBackup(ids);
  downloadBackupPayload(payload);
  announce('success', 'Backup downloaded.');
  return payload;
}

export async function downloadFullBackup() {
  const payload = await createBackupPayload();
  payload.profile = profileInfo();
  downloadBackupPayload(payload);
  announce('success', 'Backup downloaded.');
  return payload;
}

function normalizeData(input) {
  if (!input || typeof input !== 'object' || !Array.isArray(input.challenges) || !Array.isArray(input.entries)) {
    throw new Error('This file is not a supported Learnium 2 or Chess Notebook backup.');
  }
  const data = { ...input };
  for (const store of ['challenges', 'entries', 'sessions', 'annotations', 'imports', 'settings']) {
    if (data[store] == null) data[store] = [];
    if (!Array.isArray(data[store]) || data[store].some((item) => !item || typeof item !== 'object' || Array.isArray(item))) {
      throw new Error(`The backup contains invalid ${store} data.`);
    }
  }
  if (data.challenges.some((item) => !item.id) || data.entries.some((item) => !item.id)) throw new Error('The backup is missing required record IDs.');
  data.settings = data.settings.filter((item) => item.key !== 'backupFolder' && !isInternalSetting(item.key));
  validateBackupRecords(data);
  return data;
}

export async function validateProfileData(input) {
  const data = cleanModuleData(normalizeData(input), listModules());
  for (const module of listModules()) {
    await module.data?.prepareRestore?.(data);
    if (module.data?.validate) {
      const prefix = `module:${module.id}:`;
      for (const setting of data.settings) {
        if (typeof setting.key === 'string' && setting.key.startsWith(prefix)) {
          await module.data.validate(setting.value, setting.key.slice(prefix.length));
        }
      }
    }
  }
  return data;
}

export async function readBackupFile(file) {
  let parsed;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error('This file is not a supported Learnium 2 or Chess Notebook backup.');
  }
  if (parsed?.format === 'learnium-2-item') throw new Error('This file contains a single Item. Open a challenge and choose Import > Import item.');
  if (!parsed || typeof parsed !== 'object' || ![FORMAT, MULTI_PROFILE_FORMAT].includes(parsed.format)) {
    throw new Error('This file is not a supported Learnium 2 or Chess Notebook backup.');
  }
  if (parsed.formatVersion > VERSION) throw new Error('This backup was created by a newer app version.');
  let profiles;
  if (parsed.format === MULTI_PROFILE_FORMAT) {
    if (!Array.isArray(parsed.profiles) || !parsed.profiles.length) throw new Error('This backup does not contain any profiles.');
    profiles = parsed.profiles;
  } else {
    profiles = [{
      id: parsed.profile?.id,
      name: parsed.profile?.name || 'Imported profile',
      data: parsed.data,
    }];
  }
  const result = [];
  for (const [index, profile] of profiles.entries()) {
    if (!profile || typeof profile !== 'object') throw new Error('This backup contains an invalid profile.');
    result.push({
      id: validProfileId(profile.id) ? profile.id : `imported-${index}`,
      name: typeof profile.name === 'string' && profile.name.trim() ? profile.name.trim().slice(0, 40) : `Imported profile ${index + 1}`,
      data: await validateProfileData(profile.data),
    });
  }
  return { createdAt: parsed.createdAt || '', profiles: result };
}

export async function restoreProfileData(input, { remember = true } = {}) {
  const data = await validateProfileData(input);
  const { withSyncLock } = await import('./sync/engine.js');
  await withSyncLock(async () => {
    const settings = await getAll('settings');
    const preservedSettings = settings.filter((item) => item.key === 'backupFolder');
    if (remember) await rememberBeforeRestore();
    await replaceAllData(data, preservedSettings);
  });
}

export async function restoreBackupFile(file) {
  const backup = await readBackupFile(file);
  if (backup.profiles.length !== 1) throw new Error('Choose which profiles to restore from this backup.');
  const data = backup.profiles[0].data;
  await downloadFullBackup();
  await restoreProfileData(data);
  announce('success', 'Backup restored. Reload the app to see restored data.');
}

export async function connectBackupFolder() {
  if (!('showDirectoryPicker' in window)) throw new Error('Automatic folder backups are not supported in this browser. Use Download backup instead.');
  const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
  const permission = await handle.requestPermission({ mode: 'readwrite' });
  if (permission !== 'granted') throw new Error('Folder access was not granted.');
  await setSetting('backupFolder', handle);
  rememberBackupFolder(getCurrentProfileId());
  announce('success', 'Backup folder connected.');
  await writeAutomaticBackup();
  return handle.name;
}

export async function getBackupFolderStatus() {
  const handle = await getSetting('backupFolder');
  if (!handle) return { connected: false, name: '' };
  try {
    const permission = await handle.queryPermission({ mode: 'readwrite' });
    return { connected: permission === 'granted', name: handle.name, needsPermission: permission !== 'granted' };
  } catch {
    return { connected: false, name: handle.name, needsPermission: true };
  }
}

const FOLDER_KEY = workspaceKey('learnium2-auto-backup-profiles');

function folderProfiles() {
  try {
    const ids = JSON.parse(localStorage.getItem(FOLDER_KEY) || '[]');
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
}

function rememberBackupFolder(id) {
  try {
    const ids = folderProfiles();
    if (!ids.includes(id)) localStorage.setItem(FOLDER_KEY, JSON.stringify([...ids, id]));
  } catch { /* The current profile can still write its own backups. */ }
}

export function scheduleAutomaticBackup() {
  if (isBackgroundProfile()) return;
  clearTimeout(backupTimer);
  backupTimer = setTimeout(() => {
    flushAutomaticBackup().catch((error) => announce('error', error.message));
  }, 900);
}

let automaticRunning = Promise.resolve();

export function flushAutomaticBackup() {
  clearTimeout(backupTimer);
  backupTimer = null;
  const run = async () => {
    const profiles = listProfiles();
    const current = getCurrentProfileId();
    if (profiles.length === 1) {
      await writeAutomaticBackup();
      return;
    }
    const { callProfile } = await import('./profile-bridge.js');
    const candidates = new Set([current, 'default', ...folderProfiles()]);
    const targets = [];
    for (const profile of profiles) {
      if (!candidates.has(profile.id)) continue;
      const hasFolder = profile.id === current
        ? Boolean(await getSetting('backupFolder'))
        : await callProfile(profile.id, 'hasAutomaticBackup');
      if (hasFolder) {
        rememberBackupFolder(profile.id);
        targets.push(profile.id);
      }
    }
    if (!targets.length) return;
    const payload = await createProfilesBackup(profiles.map((profile) => profile.id));
    for (const id of targets) {
      if (id === current) await writeAutomaticBackup(payload);
      else await callProfile(id, 'automaticBackup', payload);
    }
  };
  const result = automaticRunning.catch(() => {}).then(run);
  automaticRunning = result;
  return result;
}

export async function flushPendingAutomaticBackup() {
  if (backupTimer) await flushAutomaticBackup();
  else await automaticRunning.catch(() => {});
}

export async function writeAutomaticBackup(prepared = null) {
  const handle = await getSetting('backupFolder');
  if (!handle) return;
  rememberBackupFolder(getCurrentProfileId());
  const permission = await handle.queryPermission({ mode: 'readwrite' });
  if (permission !== 'granted') {
    announce('warning', 'Automatic backup needs folder permission. Download a backup or reconnect the folder.');
    return;
  }
  announce('pending', 'Saving automatic backup…');
  let payload = prepared;
  if (!payload) {
    if (!isBackgroundProfile() && listProfiles().length > 1) payload = await createProfilesBackup();
    else {
      payload = await createBackupPayload();
      payload.profile = profileInfo();
    }
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `learnium-2-auto-${stamp}.json`;
  const fileHandle = await handle.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  const content = JSON.stringify(payload);
  await writable.write(content);
  await writable.close();
  const verify = await fileHandle.getFile();
  const text = await verify.text();
  const parsed = JSON.parse(text);
  if (parsed.format !== payload.format || text !== content) throw new Error('Automatic backup verification failed.');
  const versions = [];
  for await (const [name, entry] of handle.entries()) {
    // Include backups written before Learnium 2 renamed its automatic backup files.
    const match = /^(?:learnium-2|chess-notebook)-auto-(.+\.json)$/.exec(name);
    if (entry.kind === 'file' && match) versions.push({ name, timestamp: match[1] });
  }
  versions.sort((a, b) => a.timestamp < b.timestamp ? -1 : a.timestamp > b.timestamp ? 1 : a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  while (versions.length > 5) {
    const oldest = versions.shift();
    await handle.removeEntry(oldest.name);
  }
  await setSetting('lastAutomaticBackupAt', payload.createdAt);
  announce('success', 'Automatic backup saved.');
}

export async function getBackupSummary() {
  const [folder, last] = await Promise.all([getBackupFolderStatus(), getSetting('lastAutomaticBackupAt')]);
  return { ...folder, lastAutomaticBackupAt: last || '' };
}

export function backupFilename(label = '') {
  return `learnium-2-${safeFilename(label || 'backup')}-${startOfDayStamp()}.json`;
}
