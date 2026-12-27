import { DATA_STORES, isPortable, primaryKey, recordKey } from './sync/tracking.js';

function unwrap(value) {
  if (value && typeof value === 'object' && value.$learnium === 'object') return value.value || {};
  return value;
}

// Collect a challenge and every record that belongs to it.
// Additional historical values identify records that were deleted earlier.
export function challengeRecordKeys(data, challengeIds, historical = []) {
  const challenges = new Set(challengeIds);
  const entries = new Set();
  const keys = new Set();
  const items = [];
  for (const store of DATA_STORES) {
    for (const value of data?.[store] || []) {
      const id = primaryKey(store, value);
      if (isPortable(store, id)) items.push({ store, id, value });
    }
  }
  for (const item of historical) {
    if (item.value) items.push({ ...item, value: unwrap(item.value) });
  }
  for (const id of challenges) keys.add(recordKey('challenges', id));
  for (const { store, id, value } of items) {
    if (store === 'entries' && challenges.has(value.challengeId)) entries.add(id);
  }
  for (const { store, id, value } of items) {
    let own = false;
    if (store === 'challenges') own = challenges.has(id);
    else if (store === 'entries') own = challenges.has(value.challengeId);
    else if (store === 'sessions') own = challenges.has(value.challengeId) || (!value.challengeId && entries.has(value.entryId));
    else if (store === 'annotations') own = entries.has(value.entryId);
    else if (store === 'imports') own = challenges.has(value.challengeId);
    else if (store === 'settings') {
      const content = unwrap(value.value);
      if (content && typeof content === 'object' && challenges.has(content.challengeId)) own = true;
      for (const challenge of challenges) {
        if (own) break;
        if (id.startsWith(`sort:${challenge}:`)) own = true;
        else if (id.startsWith('module:')) {
          const separator = id.indexOf(':', 'module:'.length);
          if (separator !== -1 && id.slice(separator + 1) === challenge) own = true;
        } else {
          const asset = /^[a-z][a-z0-9-]*-asset:/.exec(id);
          if (asset && id.slice(asset[0].length).startsWith(`${encodeURIComponent(challenge)}:`)) own = true;
        }
      }
    }
    if (own) keys.add(recordKey(store, id));
  }
  return keys;
}

export function selectChallenges(data, challengeIds) {
  const keys = challengeRecordKeys(data, challengeIds);
  const result = Object.fromEntries(DATA_STORES.map((name) => [name, []]));
  for (const store of DATA_STORES) {
    for (const value of data[store] || []) {
      if (keys.has(recordKey(store, primaryKey(store, value)))) result[store].push(value);
    }
  }
  return result;
}

export function dataSize(data) {
  try { return new TextEncoder().encode(JSON.stringify(data)).length; }
  catch { return 0; }
}

// Restore a conflicting challenge as an independent copy.
export function copyChallengeData(data, challengeId) {
  const selected = selectChallenges(data, [challengeId]);
  const mapping = new Map();
  for (const store of ['challenges', 'entries', 'sessions', 'annotations', 'imports']) {
    for (const row of selected[store]) mapping.set(row.id, crypto.randomUUID());
  }
  for (const row of selected.settings) {
    if (/^[a-z][a-z0-9-]*-asset:/.test(row.key) && row.value?.id && !mapping.has(row.value.id)) {
      mapping.set(row.value.id, crypto.randomUUID());
    }
  }
  const replace = (text) => {
    if (mapping.has(text)) return mapping.get(text);
    let result = text;
    for (const [from, to] of mapping) {
      // Short identifiers could occur accidentally inside ordinary text.
      if (from.length >= 8 && result.includes(from)) result = result.split(from).join(to);
      const encoded = encodeURIComponent(from);
      if (encoded !== from && from.length >= 8 && result.includes(encoded)) result = result.split(encoded).join(to);
    }
    return result;
  };
  const walk = (value) => {
    if (typeof value === 'string') return replace(value);
    if (Array.isArray(value)) return value.map(walk);
    if (!value || typeof value !== 'object') return value;
    if (typeof Blob !== 'undefined' && value instanceof Blob) return value;
    if (value instanceof ArrayBuffer || ArrayBuffer.isView(value) || value instanceof Date) return structuredClone(value);
    const result = {};
    for (const [key, item] of Object.entries(value)) {
      Object.defineProperty(result, replace(key), { value: walk(item), enumerable: true, writable: true, configurable: true });
    }
    return result;
  };
  const copied = walk(selected);
  for (const challenge of copied.challenges) {
    challenge.title = `${challenge.title || 'Untitled'} (restored copy)`;
    delete challenge.communityPublication;
  }
  return copied;
}
