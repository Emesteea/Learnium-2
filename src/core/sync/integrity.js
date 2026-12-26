import { DATA_STORES, primaryKey, recordKey } from './tracking.js';
import { isObject } from './codec.js';

export function attachmentOwner(key) {
  return typeof key === 'string' && /^[a-z][a-z0-9-]*-asset:/.test(key);
}

export function toData(map) {
  const data = Object.fromEntries(DATA_STORES.map((name) => [name, []]));
  for (const item of map.values()) {
    if (item.value != null) data[item.store].push(item.value);
  }
  return data;
}

export function fromData(data) {
  const map = new Map();
  for (const store of DATA_STORES) {
    for (const value of data[store] || []) {
      const id = primaryKey(store, value);
      map.set(recordKey(store, id), { store, id, value });
    }
  }
  return map;
}

// Concurrent edits can leave a child referring to content deleted on another device.
// Restore the referenced content when possible, preserving both devices' work.
export async function repairData(map, recover) {
  const changed = new Set();
  const get = (store, id) => map.get(recordKey(store, id))?.value ?? null;
  const set = (store, id, value) => {
    const key = recordKey(store, id);
    map.set(key, { store, id, value });
    changed.add(key);
  };

  async function ensure(store, id, activeChild = false) {
    if (!id) return null;
    let value = get(store, id);
    if (!value) {
      value = await recover(store, id);
      if (!value) throw new Error(`Synchronised data refers to missing ${store === 'challenges' ? 'challenge' : 'content'} (${id}). Your local data has been preserved.`);
      value = structuredClone(value);
      set(store, id, value);
    }
    if (activeChild && value.deletedAt) {
      value = { ...value, deletedAt: null };
      set(store, id, value);
    }
    return value;
  }

  // Iterate because restoring a parent can introduce further references.
  for (let pass = 0; pass < 100; pass++) {
    const before = changed.size;
    let mutations = 0;
    const snapshot = [...map.values()];
    for (const { store, id } of snapshot) {
      let value = get(store, id);
      if (!value) continue;
      if (store === 'entries') {
        const active = !value.deletedAt;
        const challengeBefore = get('challenges', value.challengeId);
        const challenge = await ensure('challenges', value.challengeId, active);
        if (!challenge) throw new Error('Synchronised content has no challenge.');
        if (challenge !== challengeBefore) mutations++;

        if (value.parentId) {
          let parent = get('entries', value.parentId);
          if (!parent) {
            const recovered = await recover('entries', value.parentId);
            if (recovered && recovered.challengeId === value.challengeId && recovered.type === 'item') {
              parent = structuredClone(recovered);
              set('entries', parent.id, parent);
              mutations++;
            }
          }
          if (!parent || parent.challengeId !== value.challengeId || parent.type !== 'item') {
            value = { ...value, parentId: null };
            set(store, id, value);
            mutations++;
          } else if (active && parent.deletedAt) {
            set('entries', parent.id, { ...parent, deletedAt: null });
            mutations++;
          }
        }
      } else if (store === 'sessions' || store === 'annotations') {
        if (store === 'sessions' && value.challengeId && !get('challenges', value.challengeId)) {
          await ensure('challenges', value.challengeId);
          mutations++;
        }
        if (value.entryId && !get('entries', value.entryId)) {
          await ensure('entries', value.entryId);
          mutations++;
        } else if (store === 'annotations' && !value.entryId) {
          throw new Error('Synchronised annotation has no linked content.');
        }
      } else if (store === 'settings' && attachmentOwner(id)) {
        const asset = value.value;
        if (!isObject(asset)) throw new Error('Synchronised attachment is invalid.');
        if (!get('challenges', asset.challengeId)) {
          await ensure('challenges', asset.challengeId);
          mutations++;
        }
        if (!get('entries', asset.entryId)) {
          await ensure('entries', asset.entryId);
          mutations++;
        }
      }
    }
    if (!mutations && changed.size === before) break;
    if (pass === 99) throw new Error('Synchronised content could not be reconciled.');
  }

  // Break cycles caused by two devices moving the same Items into each other.
  const entries = [...map.values()].filter((item) => item.store === 'entries' && item.value)
    .sort((a, b) => a.id.localeCompare(b.id));
  for (const item of entries) {
    const seen = new Set([item.id]);
    let current = get('entries', item.id);
    while (current?.parentId) {
      if (seen.has(current.parentId)) {
        const original = get('entries', item.id);
        set('entries', item.id, { ...original, parentId: null });
        break;
      }
      seen.add(current.parentId);
      current = get('entries', current.parentId);
    }
  }
  return changed;
}

export function validateBasicData(data) {
  for (const store of DATA_STORES) {
    if (!Array.isArray(data[store])) throw new Error(`Invalid synchronised ${store} data.`);
    const seen = new Set();
    for (const row of data[store]) {
      const id = primaryKey(store, row);
      if (!isObject(row) || typeof id !== 'string' || !id || seen.has(id)) {
        throw new Error(`Invalid or duplicate synchronised record in ${store}.`);
      }
      seen.add(id);
    }
  }
}
