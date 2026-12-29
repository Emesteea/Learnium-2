import { getAll, openDatabase } from '../db.js';
import { getChallengeModuleId, getModule } from '../modules.js';
import { getProfile } from '../profiles.js';
import { scheduleAutomaticBackup } from '../backup.js';
import { dateNow, nextOrder, sortEntries, uid } from '../utils.js';
import { serializeAsset } from '../syllabus/data/storage.js';
import { cleanSharedEntry } from '../syllabus/data/cleanup.js';
import { checkJson, invalid, isObject, list, materialType, text } from './content.js';

export const PACKAGE_FORMAT = 'learnium-community-challenge';
export const MAX_PACKAGE_BYTES = 15 * 1024 * 1024;
export const MAX_ENTRIES = 2000;

export function communityModule(id) {
  const module = getModule(id);
  if (!module?.community) throw new Error('This discipline does not support Community challenges in this version of Learnium.');
  return module;
}

export async function sha256(value) {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function unique(rows, name, limit = MAX_ENTRIES) {
  list(rows, name);
  if (rows.length > limit) invalid(`This challenge contains too many ${name}.`);
  const ids = new Set();
  for (const row of rows) {
    if (!isObject(row) || typeof row.id !== 'string' || !row.id || row.id.length > 500 || ids.has(row.id)) {
      invalid(`This challenge contains missing or duplicate identifiers in ${name}.`);
    }
    ids.add(row.id);
  }
  return ids;
}

function checkHierarchy(entries) {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  for (const entry of entries) {
    const seen = new Set([entry.id]);
    let parent = entry.parentId || null;
    while (parent) {
      const row = byId.get(parent);
      if (!row || row.type !== 'item') invalid(`“${entry.title || 'Content'}” has an invalid parent Item.`);
      if (seen.has(parent)) invalid('This challenge contains a circular Item hierarchy.');
      seen.add(parent);
      parent = row.parentId || null;
    }
  }
}

export async function loadPublishableChallenge(challengeId) {
  const [challenges, entries, annotations, settings] = await Promise.all([
    getAll('challenges'), getAll('entries'), getAll('annotations'), getAll('settings'),
  ]);
  const challenge = challenges.find((row) => row.id === challengeId && !row.deletedAt);
  if (!challenge) throw new Error('This challenge is no longer available in this profile.');
  const module = communityModule(getChallengeModuleId(challenge));
  let data = { challenges: [challenge], entries, annotations, settings };
  if (module.community.prepare) data = await module.community.prepare(data, challenge);
  const own = data.entries.filter((entry) => entry.challengeId === challengeId);
  const byId = new Map(own.map((entry) => [entry.id, entry]));
  const visible = own.filter((entry) => {
    const seen = new Set();
    let current = entry;
    while (current) {
      if (current.deletedAt || seen.has(current.id)) return false;
      seen.add(current.id);
      current = current.parentId ? byId.get(current.parentId) : null;
    }
    return true;
  }).map((entry) => {
    // Keep content visible if an older record lost its parent.
    return entry.parentId && !byId.has(entry.parentId) ? { ...entry, parentId: null } : entry;
  });
  return { challenge, module, data: { ...data, entries: visible } };
}

export function defaultSelection(entries) {
  const selected = new Set();
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  for (const entry of entries) {
    let current = entry;
    let include = true;
    const seen = new Set();
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      if (current.type === 'note') include = false;
      current = current.parentId ? byId.get(current.parentId) : null;
    }
    if (include) selected.add(entry.id);
  }
  return selected;
}

function cleanAttribution(value) {
  if (value == null) return null;
  if (!isObject(value)) invalid();
  return {
    listingId: text(value.listingId, 'source').slice(0, 100),
    title: text(value.title, 'source').slice(0, 200),
    creatorName: text(value.creatorName, 'source').slice(0, 100),
    creatorId: text(value.creatorId, 'source').slice(0, 200),
    allowRepublish: value.allowRepublish === true,
  };
}

async function normalize(input, { exporting = false, options = {} } = {}) {
  if (!isObject(input) || input.format !== PACKAGE_FORMAT) invalid('This file is not a Learnium Community challenge.');
  if (input.formatVersion !== 1) invalid('This challenge was published by a newer version of Learnium. Reload the app and try again.');
  checkJson(input);
  const module = communityModule(input.moduleId);
  const adapter = module.community;
  if (!isObject(input.challenge)) invalid();
  const entries = list(input.entries, 'syllabus');
  unique(entries, 'entries');
  checkHierarchy(entries);
  const assets = list(input.assets || [], 'attachments');
  unique(assets, 'attachments');
  if (assets.length && !adapter.attachments) invalid('This challenge contains unsupported attachments.');

  const entryIds = new Map(entries.map((entry, index) => [entry.id, exporting ? `entry-${index + 1}` : uid()]));
  const assetIds = new Map(assets.map((asset, index) => [asset.id, exporting ? `asset-${index + 1}` : uid()]));
  const context = { entries: entryIds, assets: assetIds, exporting, options };

  const cleanedAssets = [];
  const assetById = new Map();
  const entryById = new Map(entries.map((entry) => [entry.id, entry]));
  for (const original of assets) {
    const asset = await serializeAsset(original);
    const owner = entryById.get(asset.entryId);
    if (!owner || owner.assetId !== asset.id) invalid('This challenge contains an attachment without linked content.');
    const fileName = text(asset.fileName, 'file name');
    const mimeType = materialType(fileName);
    if (!mimeType) invalid(`The attachment “${fileName}” is not a supported file type.`);
    const base64 = text(asset.base64, 'attachment');
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64) || base64.length % 4 !== 0) invalid(`The attachment “${fileName}” contains invalid file data.`);
    const size = (base64.length / 4) * 3 - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0);
    const cleaned = { id: assetIds.get(asset.id), entryId: entryIds.get(asset.entryId), fileName, mimeType, size, base64 };
    cleanedAssets.push(cleaned);
    assetById.set(asset.id, cleaned);
  }

  const cleanedEntries = entries.map((entry, index) => {
    if (typeof entry.type !== 'string') invalid();
    const title = text(entry.title, 'title');
    const content = adapter.entry(cleanSharedEntry(entry, module.data?.outdatedSharedTools), context);
    const result = {
      ...content,
      id: entryIds.get(entry.id),
      parentId: entry.parentId ? entryIds.get(entry.parentId) : null,
      type: entry.type,
      title: title || 'Untitled',
      sortOrder: Number.isFinite(entry.sortOrder) ? entry.sortOrder : index,
      originalOrder: Number.isFinite(entry.originalOrder) ? entry.originalOrder : index,
    };
    if (entry.assetId) {
      const asset = assetById.get(entry.assetId);
      if (!asset || asset.entryId !== result.id) invalid(`The file for “${title}” is missing.`);
      Object.assign(result, { fileName: asset.fileName, mimeType: asset.mimeType, fileSize: asset.size });
    }
    return result;
  });

  const annotations = adapter.annotations
    ? adapter.annotations(list(input.annotations || [], 'annotations'), context)
    : [];
  return {
    format: PACKAGE_FORMAT,
    formatVersion: 1,
    moduleId: module.id,
    challenge: {
      title: text(input.challenge.title, 'challenge title'),
      description: text(input.challenge.description, 'description'),
      objective: text(input.challenge.objective, 'objective'),
    },
    entries: cleanedEntries,
    assets: cleanedAssets,
    annotations,
    attribution: cleanAttribution(input.attribution),
  };
}

export async function exportChallenge(loaded, { selected, options = {}, details = {}, publisherId = '' } = {}) {
  const { challenge, module, data } = loaded;
  const all = new Map(data.entries.map((entry) => [entry.id, entry]));
  const chosen = selected ? new Set(selected) : defaultSelection(data.entries);
  const included = data.entries.filter((entry) => {
    let current = entry;
    while (current) {
      if (!chosen.has(current.id)) return false;
      current = current.parentId ? all.get(current.parentId) : null;
    }
    return true;
  });
  if (!included.length) throw new Error('Select at least one content entry to publish.');
  const ids = new Set(included.map((entry) => entry.id));

  // Preserve the order the creator sees at each level.
  const document = data.settings.find((row) => row.key === `module:${module.id}:${challenge.id}`)?.value;
  const children = new Map();
  for (const entry of included) {
    const key = entry.parentId || '';
    if (!children.has(key)) children.set(key, []);
    children.get(key).push(entry);
  }
  const ordered = [];
  const visit = (parent) => {
    const mode = document?.sorts?.[parent || 'root']
      || data.settings.find((row) => row.key === `sort:${challenge.id}:${parent || 'root'}`)?.value
      || 'manual';
    const rows = sortEntries(children.get(parent) || [], typeof mode === 'string' ? mode : 'manual');
    rows.forEach((entry, index) => {
      ordered.push({ ...entry, sortOrder: index, originalOrder: index });
      visit(entry.id);
    });
  };
  visit('');

  const wantedAssets = new Set(included.map((entry) => entry.assetId).filter(Boolean));
  const prefix = `${module.id}-asset:`;
  const assets = module.community.attachments
    ? data.settings.filter((row) => row.key.startsWith(prefix) && row.value?.challengeId === challenge.id && wantedAssets.has(row.value.id)).map((row) => row.value)
    : [];
  const annotations = data.annotations.filter((row) => ids.has(row.entryId));

  let attribution = null;
  const source = challenge.community;
  if (isObject(source) && source.listingId) {
    const original = isObject(source.attribution) ? source.attribution : source;
    if (original.creatorId !== publisherId || !publisherId) {
      if (original.allowRepublish !== true) {
        throw new Error('The original creator shared this challenge for personal learning only. You cannot republish it to Community.');
      }
      attribution = {
        listingId: original.listingId,
        title: original.title || challenge.title,
        creatorName: original.creatorName || 'Learnium learner',
        creatorId: original.creatorId || '',
        allowRepublish: true,
      };
    }
  }

  const result = await normalize({
    format: PACKAGE_FORMAT,
    formatVersion: 1,
    moduleId: module.id,
    challenge: {
      title: details.title ?? String(challenge.title || ''),
      description: details.description ?? String(challenge.description || ''),
      objective: String(challenge.objective || ''),
    },
    entries: ordered,
    assets,
    annotations,
    attribution,
  }, { exporting: true, options });
  const serialized = JSON.stringify(result);
  if (new TextEncoder().encode(serialized).length > MAX_PACKAGE_BYTES) {
    throw new Error('This challenge is larger than 15 MB. Exclude some files or other content and try again.');
  }
  return result;
}

export async function validatePackage(input) {
  return normalize(input);
}

export async function savePackage(input, listing, { allowDuplicate = false, guard = () => {} } = {}) {
  const cleaned = await normalize(input);
  const module = communityModule(cleaned.moduleId);
  const challengeId = uid();
  const now = dateNow();
  const creatorId = listing.anonymous && !listing.isMine ? `anonymous-${listing.id}` : listing.creator?.id || '';
  const attribution = cleaned.attribution || {
    listingId: listing.id,
    title: listing.title,
    creatorName: listing.creator?.name || 'Learnium learner',
    creatorId,
    allowRepublish: listing.allowRepublish === true,
  };
  const entries = cleaned.entries.map((entry) => ({
    ...entry,
    ...(module.community.identify?.(entry) || { moduleId: module.id }),
    challengeId,
    completed: false,
    createdAt: now,
    updatedAt: now,
    version: 1,
  }));
  const annotations = cleaned.annotations.map((row) => ({
    ...row, id: uid(), challengeId, createdAt: now, updatedAt: now,
  }));
  const settings = [
    ...cleaned.assets.map((asset) => ({
      key: `${module.id}-asset:${encodeURIComponent(challengeId)}:${encodeURIComponent(asset.id)}`,
      value: { ...asset, challengeId, createdAt: now },
    })),
    ...(module.community.document?.(challengeId) || []),
  ];

  const db = await openDatabase();
  guard();
  if (getProfile()?.deleted) throw new Error('This profile has been deleted.');
  const challenge = await new Promise((resolve, reject) => {
    const tx = db.transaction(['challenges', 'entries', 'annotations', 'settings'], 'readwrite');
    let result;
    let failure;
    tx.oncomplete = () => resolve(result);
    tx.onerror = tx.onabort = () => reject(failure || tx.error || new Error('Could not add this challenge. Your existing challenges are unchanged.'));
    const request = tx.objectStore('challenges').getAll();
    request.onsuccess = () => {
      try {
        guard();
        const existing = request.result.filter((row) => !row.deletedAt);
        const duplicate = existing.find((row) => row.community?.listingId === listing.id);
        if (duplicate && !allowDuplicate) {
          const error = new Error('This challenge is already in the selected profile.');
          error.code = 'duplicate';
          throw error;
        }
        result = {
          id: challengeId,
          moduleId: module.id,
          title: listing.title || cleaned.challenge.title || 'Untitled',
          description: listing.description ?? cleaned.challenge.description,
          objective: cleaned.challenge.objective,
          startDate: '',
          targetDate: '',
          completed: false,
          completedAt: null,
          sortOrder: nextOrder(existing, 'sortOrder'),
          originalOrder: nextOrder(existing, 'originalOrder'),
          createdAt: now,
          updatedAt: now,
          version: 1,
          community: {
            listingId: listing.id,
            source: listing.source === 'official' ? 'official' : 'community',
            title: listing.title || cleaned.challenge.title,
            creatorName: listing.creator?.name || 'Learnium learner',
            creatorId,
            version: listing.version,
            allowRepublish: listing.allowRepublish === true,
            attribution,
          },
        };
        tx.objectStore('challenges').add(result);
        for (const row of entries) tx.objectStore('entries').add(row);
        for (const row of annotations) tx.objectStore('annotations').add(row);
        for (const row of settings) tx.objectStore('settings').add(row);
      } catch (error) {
        failure = error;
        tx.abort();
      }
    };
  });
  scheduleAutomaticBackup();
  return challenge;
}

// One Item and its contents, cleaned like a Community package but for personal transfer.
export async function exportBranch(loaded, branch) {
  const { challenge, module, data } = loaded;
  const root = branch.roots[0];
  const document = data.settings.find((row) => row.key === `module:${module.id}:${challenge.id}`)?.value;
  const ordered = [{ ...root, parentId: null, sortOrder: 0, originalOrder: 0 }];
  const visit = (parent) => {
    const mode = document?.sorts?.[parent] || data.settings.find((row) => row.key === `sort:${challenge.id}:${parent}`)?.value || 'manual';
    sortEntries(branch.all.filter((entry) => entry.parentId === parent && entry.id !== root.id), typeof mode === 'string' ? mode : 'manual').forEach((entry, index) => {
      ordered.push({ ...entry, sortOrder: index, originalOrder: index });
      visit(entry.id);
    });
  };
  visit(root.id);
  const wanted = new Set(ordered.map((entry) => entry.assetId).filter(Boolean));
  const assets = data.settings.filter((row) => /^[a-z][a-z0-9-]*-asset:/.test(row.key) && row.value?.challengeId === challenge.id && wanted.has(row.value.id)).map((row) => row.value);
  const options = Object.fromEntries((module.community.options || []).map((option) => [option.id, true]));
  const { entries, assets: files, annotations } = await normalize({
    format: PACKAGE_FORMAT, formatVersion: 1, moduleId: module.id, challenge: { title: '' },
    entries: ordered, assets, annotations: data.annotations.filter((row) => branch.ids.has(row.entryId)),
  }, { exporting: true, options });
  return { entries, assets: files, annotations };
}

export async function importBranch(moduleId, { entries, assets, annotations }, challengeId) {
  const module = communityModule(moduleId);
  const cleaned = await normalize({ format: PACKAGE_FORMAT, formatVersion: 1, moduleId, challenge: { title: '' }, entries, assets, annotations });
  const now = dateNow();
  return {
    entries: cleaned.entries.map((entry) => ({ ...entry, ...(module.community.identify?.(entry) || { moduleId }), challengeId, completed: false, createdAt: now, updatedAt: now, version: 1 })),
    annotations: cleaned.annotations.map((row) => ({ ...row, id: uid(), challengeId, createdAt: now, updatedAt: now })),
    settings: cleaned.assets.map((asset) => ({ key: `${moduleId}-asset:${encodeURIComponent(challengeId)}:${encodeURIComponent(asset.id)}`, value: { ...asset, challengeId, createdAt: now } })),
  };
}
