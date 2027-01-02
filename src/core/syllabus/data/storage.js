import { getAll, getById, openDatabase } from '../../db.js';
import { scheduleAutomaticBackup } from '../../backup.js';
import { cleanHtml } from '../utils/index.js';
import { cleanReadingEntry } from '../reading.js';
import { listModules } from '../../modules.js';
import { cleanModuleData } from './cleanup.js';

export const MODULE_ID = 'general-learning';
export const ASSET_PREFIX = 'general-learning-asset:';
export const documentKey = (challengeId) => `module:${MODULE_ID}:${challengeId}`;
export const assetKey = (challengeId, assetId) =>
  `${ASSET_PREFIX}${encodeURIComponent(challengeId)}:${encodeURIComponent(assetId)}`;

export function bytesToBase64(bytes) {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) binary += String.fromCharCode(...bytes.subarray(i, i + step));
  return btoa(binary);
}

export function base64ToBlob(value, type) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: type || 'application/octet-stream' });
}

export async function serializeAsset(asset) {
  const { blob, ...rest } = asset;
  const base64 = blob ? bytesToBase64(new Uint8Array(await blob.arrayBuffer())) : rest.base64;
  if (typeof base64 !== 'string')
    throw new Error(`Attachment “${asset.fileName || asset.id}” has no file data.`);
  return { ...rest, base64 };
}

function isObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

export function validateAsset(asset) {
  if (
    !isObject(asset) ||
    typeof asset.id !== 'string' ||
    !asset.id ||
    typeof asset.challengeId !== 'string' ||
    typeof asset.entryId !== 'string' ||
    typeof asset.base64 !== 'string'
  ) {
    throw new Error('The backup contains an invalid General learning attachment.');
  }
  try {
    atob(asset.base64);
  } catch {
    throw new Error(`Attachment “${asset.fileName || asset.id}” contains invalid file data.`);
  }
}

export function validateDocument(value) {
  if (!isObject(value) || (value.sorts !== undefined && !isObject(value.sorts))) {
    throw new Error('The backup contains invalid General learning settings.');
  }
}

// Write and delete records together in Learnium Core's existing database.
export async function commit(writes = {}, deletes = {}) {
  const names = [...new Set([...Object.keys(writes), ...Object.keys(deletes)])].filter(
    (name) => (writes[name] || []).length || (deletes[name] || []).length,
  );
  if (!names.length) return;
  const db = await openDatabase();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(names, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error || new Error('Could not save General learning data.'));
    try {
      for (const name of names) {
        const store = tx.objectStore(name);
        for (const id of deletes[name] || []) store.delete(id);
        for (const row of writes[name] || []) store.put(row);
      }
    } catch (error) {
      try {
        tx.abort();
      } catch {
        // The transaction may already have ended.
      }
      reject(error);
    }
  });
}

// Persist the shared-tool cleanup for records already stored in this profile.
export async function cleanLocalSharedTools(data) {
  const modules = listModules().filter((module) => module.data?.outdatedSharedTools);
  if (!modules.length) return data;
  const probe = cleanModuleData({ ...data }, modules);
  const changed = probe.sessions.length !== data.sessions.length || probe.entries.some((row, i) => row !== data.entries[i]);
  if (!changed) return data;
  const db = await openDatabase();
  const result = await new Promise((resolve, reject) => {
    const tx = db.transaction(['challenges', 'entries', 'sessions'], 'readwrite');
    const stores = Object.fromEntries(['challenges', 'entries', 'sessions'].map((name) => [name, tx.objectStore(name)]));
    const current = {};
    let cleaned;
    let pending = 3;
    tx.oncomplete = () => resolve(cleaned);
    tx.onerror = tx.onabort = () => reject(tx.error || new Error('Could not update saved learning content.'));
    for (const [name, store] of Object.entries(stores)) {
      const request = store.getAll();
      request.onsuccess = () => {
        current[name] = request.result;
        if (--pending) return;
        cleaned = cleanModuleData({ ...current }, modules);
        cleaned.entries.forEach((row, i) => {
          if (row !== current.entries[i]) stores.entries.put(row);
        });
        const kept = new Set(cleaned.sessions.map((row) => row.id));
        for (const row of current.sessions) if (!kept.has(row.id)) stores.sessions.delete(row.id);
      };
    }
  });
  scheduleAutomaticBackup();
  return { ...data, ...result };
}

export function createSyllabusData(moduleId = MODULE_ID) {
  const prefix = moduleId === MODULE_ID ? ASSET_PREFIX : `${moduleId}-asset:`;
  return {
  stores: ['entries', 'sessions', 'imports', 'settings'],
  validate: validateDocument,
  prepareRestore(data) {
    const generalChallenges = new Set(
      data.challenges
        .filter((challenge) => challenge.moduleId === moduleId)
        .map((challenge) => challenge.id),
    );
    data.entries = data.entries.map((entry) =>
      generalChallenges.has(entry.challengeId) && ['lesson', 'note'].includes(entry.type)
        ? cleanReadingEntry(entry, cleanHtml)
        : entry,
    );
    const entries = new Map(data.entries.map((entry) => [entry.id, entry]));
    for (const setting of data.settings) {
      if (!setting.key.startsWith(prefix)) continue;
      const asset = setting.value;
      validateAsset(asset);
      const entry = entries.get(asset.entryId);
      if (!entry || entry.challengeId !== asset.challengeId || !generalChallenges.has(asset.challengeId)) {
        throw new Error(`Attachment “${asset.fileName || asset.id}” is invalid or has no linked entry.`);
      }
    }
  },
  };
}

export const generalData = createSyllabusData();

export function createStorage(context, moduleId = MODULE_ID) {
  const challengeId = context.challenge.id;
  const assetCache = new Map();

  function sync(writes, deletes = {}) {
    const appData = context.shared?.state?.appData;
    if (!appData) return;
    for (const name of ['challenges', 'entries', 'sessions']) {
      if (!writes[name] && !deletes[name]) continue;
      const removed = new Set(deletes[name] || []);
      const incoming = new Map((writes[name] || []).map((row) => [row.id, row]));
      const current = (appData[name] || [])
        .filter((row) => !removed.has(row.id))
        .map((row) => {
          if (!incoming.has(row.id)) return row;
          const next = incoming.get(row.id);
          incoming.delete(row.id);
          return next;
        });
      appData[name] = [...current, ...incoming.values()];
    }
    for (const setting of writes.settings || []) {
      if (setting.key.startsWith('module:')) {
        appData.moduleData = { ...appData.moduleData, [setting.key]: setting.value };
      }
    }
  }

  async function save(writes = {}, deletes = {}) {
    const stored = { ...writes };
    const assets = writes.assets || [];
    delete stored.assets;
    const removedAssets = deletes.assets || [];
    const removed = { ...deletes };
    delete removed.assets;

    for (const name of ['entries', 'sessions', 'imports']) {
      if (stored[name]) {
        stored[name] = stored[name].map((row) => {
          if (row.challengeId !== challengeId) throw new Error('This record belongs to another challenge.');
          return { ...row, moduleId };
        });
      }
    }
    const settings = [...(stored.settings || [])];
    for (const asset of assets) {
      if (asset.challengeId !== challengeId) throw new Error('This attachment belongs to another challenge.');
      settings.push({ key: `${moduleId}-asset:${encodeURIComponent(challengeId)}:${encodeURIComponent(asset.id)}`, value: await serializeAsset(asset) });
    }
    if (settings.length) stored.settings = settings;
    if (removedAssets.length) {
      removed.settings = [
        ...(removed.settings || []),
        ...removedAssets.map((id) => `${moduleId}-asset:${encodeURIComponent(challengeId)}:${encodeURIComponent(id)}`),
      ];
    }
    await commit(stored, removed);
    for (const id of removedAssets) assetCache.delete(id);
    for (const asset of assets) assetCache.set(asset.id, asset);
    sync(stored, removed);
    scheduleAutomaticBackup();
  }

  async function load() {
    const [entries, sessions, imports, settings, challenge] = await Promise.all([
      getAll('entries'),
      getAll('sessions'),
      getAll('imports'),
      getAll('settings'),
      getById('challenges', challengeId),
    ]);
    const own = (rows) => rows.filter((row) => row.challengeId === challengeId);
    const assets = settings
      .filter((setting) => setting.key.startsWith(`${moduleId}-asset:`) && setting.value?.challengeId === challengeId)
      .map(({ value }) => {
        if (assetCache.has(value.id)) return assetCache.get(value.id);
        const { base64, ...rest } = value;
        const asset = { ...rest, blob: base64ToBlob(base64, value.mimeType) };
        assetCache.set(value.id, asset);
        return asset;
      });
    return {
      challenges: [challenge || context.challenge],
      entries: own(entries),
      sessions: own(sessions),
      imports: own(imports),
      assets,
      settings: settings.filter((setting) => setting.key === documentKey(challengeId)),
    };
  }

  // Sorting preferences use the standard per-challenge module document.
  let preferenceQueue = Promise.resolve();
  const prefix = `sort:${challengeId}:`;
  async function getSetting(key) {
    await preferenceQueue.catch(() => {});
    const saved = await context.storage.load();
    const name = key.startsWith(prefix) ? key.slice(prefix.length) : key;
    return saved?.sorts?.[name];
  }
  function setSetting(key, value) {
    const task = preferenceQueue
      .catch(() => {})
      .then(async () => {
        const saved = (await context.storage.load()) || { version: 1, sorts: {} };
        const name = key.startsWith(prefix) ? key.slice(prefix.length) : key;
        await context.storage.save({
          ...saved,
          version: 1,
          sorts: { ...(saved.sorts || {}), [name]: value },
        });
      });
    preferenceQueue = task;
    return task;
  }

  return {
    load,
    save,
    sync,
    getSetting,
    put: (name, value) =>
      name === 'settings' ? setSetting(value.key, value.value) : save({ [name]: [value] }),
    putMany: (map) => save(map),
    remove: (name, id) => save({}, { [name]: [id] }),
  };
}
