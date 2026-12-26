import { getAll } from '../../../core/db.js';
import { scheduleAutomaticBackup } from '../../../core/backup.js';
import { cleanHtml, now, uid } from '../utils/index.js';
import { MODULE_ID, assetKey, commit, documentKey, validateAsset } from './storage.js';

const STORES = ['challenges', 'entries', 'sessions', 'assets', 'settings', 'imports'];

export async function readLegacyBackup(file) {
  let parsed;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error('This file is not a readable JSON backup.');
  }
  if (
    !parsed ||
    parsed.format !== 'general-learning-notebook-backup' ||
    !parsed.data ||
    typeof parsed.data !== 'object' ||
    parsed.version > 1
  ) {
    throw new Error('This is not a supported General Learning backup.');
  }
  if (!Array.isArray(parsed.data.challenges) || !Array.isArray(parsed.data.entries)) {
    throw new Error('The General Learning backup is missing its challenges or content.');
  }
  const data = {};
  for (const store of STORES) {
    const rows = parsed.data[store] ?? [];
    if (!Array.isArray(rows) || rows.some((row) => !row || typeof row !== 'object' || Array.isArray(row))) {
      throw new Error(`The backup contains invalid ${store} data.`);
    }
    data[store] = rows;
  }
  const unique = (store, keyName = 'id') => {
    const ids = new Set();
    for (const row of data[store]) {
      const key = row[keyName];
      if (typeof key !== 'string' || !key || ids.has(key)) {
        throw new Error(`The backup contains a missing or duplicate key in ${store}.`);
      }
      ids.add(key);
    }
    return ids;
  };
  const challengeIds = unique('challenges');
  const entryIds = unique('entries');
  unique('sessions');
  unique('assets');
  unique('imports');
  unique('settings', 'key');
  const entries = new Map(data.entries.map((row) => [row.id, row]));
  for (const row of data.entries) {
    if (!challengeIds.has(row.challengeId)) {
      throw new Error(`Entry “${row.title || row.id}” refers to a missing challenge.`);
    }
    if (row.parentId) {
      const parent = entries.get(row.parentId);
      if (!parent || parent.type !== 'item' || parent.challengeId !== row.challengeId) {
        throw new Error(`Entry “${row.title || row.id}” has an invalid Item parent.`);
      }
    }
  }
  for (const row of data.entries) {
    const seen = new Set([row.id]);
    let parent = row.parentId;
    while (parent) {
      if (seen.has(parent)) throw new Error('The backup contains a circular Item hierarchy.');
      seen.add(parent);
      parent = entries.get(parent)?.parentId || null;
    }
  }
  for (const session of data.sessions) {
    if (session.challengeId && !challengeIds.has(session.challengeId)) {
      throw new Error('A practice session refers to a missing challenge.');
    }
    if (session.entryId && !entryIds.has(session.entryId)) {
      throw new Error('A practice session refers to a missing entry.');
    }
    if (
      session.entryId &&
      session.challengeId &&
      entries.get(session.entryId).challengeId !== session.challengeId
    ) {
      throw new Error('A practice session links an entry from another challenge.');
    }
  }
  for (const asset of data.assets) {
    if (
      !entryIds.has(asset.entryId) ||
      typeof asset.base64 !== 'string' ||
      asset.challengeId !== entries.get(asset.entryId).challengeId
    ) {
      throw new Error(`Attachment “${asset.fileName || asset.id}” is invalid or has no linked entry.`);
    }
    validateAsset(asset);
  }
  data.entries = data.entries.map((row) =>
    ['lesson', 'note'].includes(row.type) ? { ...row, content: cleanHtml(row.content || '') } : row,
  );
  return data;
}

// Add copies of the selected challenges. Existing Learnium challenges are preserved.
export async function importLegacyBackup(data, selectedIds, { storage, targetChallenge = null } = {}) {
  const selected = data.challenges.filter(
    (challenge) => selectedIds.includes(challenge.id) && !challenge.deletedAt,
  );
  if (!selected.length) throw new Error('Select at least one challenge to import.');
  if (targetChallenge && selected.length !== 1) {
    throw new Error('Select one challenge to add its content to the current challenge.');
  }
  const existingChallenges = await getAll('challenges');
  const existingEntries = targetChallenge
    ? (await getAll('entries')).filter(
        (entry) => entry.challengeId === targetChallenge.id && !entry.deletedAt,
      )
    : [];
  const writes = { challenges: [], entries: [], sessions: [], imports: [], settings: [] };
  let order = existingChallenges.reduce((max, row) => Math.max(max, Number(row.sortOrder) || 0), -1) + 1;
  const rootEntries = existingEntries.filter((entry) => !entry.parentId);
  const rootOrder = rootEntries.reduce((max, row) => Math.max(max, Number(row.sortOrder) || 0), -1) + 1;

  for (const old of selected) {
    const challengeId = targetChallenge?.id || uid();
    if (!targetChallenge) {
      writes.challenges.push({
        ...old,
        id: challengeId,
        moduleId: MODULE_ID,
        sortOrder: order,
        originalOrder: order,
        version: old.version || 1,
        legacyId: old.id,
      });
      order += 1;
    }
    const oldEntries = new Map(
      data.entries.filter((entry) => entry.challengeId === old.id).map((entry) => [entry.id, entry]),
    );
    const visible = (entry) => {
      let current = entry;
      while (current) {
        if (current.deletedAt) return false;
        current = current.parentId ? oldEntries.get(current.parentId) : null;
      }
      return true;
    };
    const entries = [...oldEntries.values()].filter(visible);
    const entryIds = new Map(entries.map((entry) => [entry.id, uid()]));
    const assets = data.assets.filter((asset) => asset.challengeId === old.id && entryIds.has(asset.entryId));
    const assetIds = new Map(assets.map((asset) => [asset.id, uid()]));

    for (const entry of entries) {
      const next = {
        ...entry,
        id: entryIds.get(entry.id),
        challengeId,
        moduleId: MODULE_ID,
        parentId: entry.parentId ? entryIds.get(entry.parentId) : null,
      };
      if (entry.assetId && assetIds.has(entry.assetId)) next.assetId = assetIds.get(entry.assetId);
      if (targetChallenge && !entry.parentId && rootEntries.length) {
        next.sortOrder = rootOrder + (Number(entry.sortOrder) || 0);
        next.originalOrder = rootOrder + (Number(entry.originalOrder) || 0);
      }
      writes.entries.push(next);
    }
    for (const asset of assets) {
      const { blob, ...rest } = asset;
      const next = {
        ...rest,
        id: assetIds.get(asset.id),
        challengeId,
        entryId: entryIds.get(asset.entryId),
      };
      writes.settings.push({ key: assetKey(challengeId, next.id), value: next });
    }
    for (const session of data.sessions) {
      const owner = session.challengeId || oldEntries.get(session.entryId)?.challengeId;
      if (owner !== old.id) continue;
      if (session.entryId && !entryIds.has(session.entryId)) continue;
      writes.sessions.push({
        ...session,
        id: uid(),
        challengeId,
        moduleId: MODULE_ID,
        ...(session.entryId ? { entryId: entryIds.get(session.entryId) } : {}),
      });
    }
    for (const record of data.imports) {
      if (record.challengeId !== old.id) continue;
      writes.imports.push({ ...record, id: uid(), challengeId, moduleId: MODULE_ID });
    }
    if (!targetChallenge) {
      const sorts = {};
      const prefix = `sort:${old.id}:`;
      for (const setting of data.settings) {
        if (!setting.key.startsWith(prefix)) continue;
        const name = setting.key.slice(prefix.length);
        if (name === 'root') sorts.root = setting.value;
        else if (entryIds.has(name)) sorts[entryIds.get(name)] = setting.value;
      }
      writes.settings.push({
        key: documentKey(challengeId),
        value: { version: 1, sorts, importedAt: now() },
      });
    }
  }
  await commit(writes);
  storage?.sync(writes);
  scheduleAutomaticBackup();
  return {
    challenges: writes.challenges.length,
    entries: writes.entries.length,
  };
}
