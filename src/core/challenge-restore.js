import { workspaceTransaction } from './workspace-data.js';
import { getCurrentProfileId, getWorkspaceId } from './profiles.js';
import { copyChallengeData, selectChallenges } from './challenge-data.js';
import { DATA_STORES, isPortable, primaryKey, queueRow, notifyChange } from './sync/tracking.js';
import { canonical } from './sync/codec.js';

function same(a, b) {
  try { return canonical(a) === canonical(b); }
  catch { return false; }
}

export async function restoreChallenges(input, profile = getCurrentProfileId()) {
  const workspace = getWorkspaceId();
  const result = await workspaceTransaction(workspace, profile, 'readwrite', (data, tx) => {
    let restored = 0;
    let copied = 0;
    let skipped = 0;
    const maps = Object.fromEntries(DATA_STORES.map((store) => [
      store, new Map((data[store] || []).map((row) => [primaryKey(store, row), row])),
    ]));
    const current = () => Object.fromEntries(DATA_STORES.map((store) => [store, [...maps[store].values()]]));
    const write = (store, row) => {
      const id = primaryKey(store, row);
      tx.objectStore(store).put(row);
      maps[store].set(id, row);
      if (isPortable(store, id)) tx.objectStore('settings').put(queueRow(store, id));
    };
    const remove = (store, id) => {
      tx.objectStore(store).delete(id);
      maps[store].delete(id);
      if (isPortable(store, id)) tx.objectStore('settings').put(queueRow(store, id));
    };

    for (const challenge of input.challenges || []) {
      if (challenge.deletedAt) continue;
      let incoming = selectChallenges(input, [challenge.id]);
      const existing = maps.challenges.get(challenge.id);
      if (existing && !existing.deletedAt) {
        const present = selectChallenges(current(), [challenge.id]);
        if (same(present, incoming)) {
          skipped++;
          continue;
        }
        incoming = copyChallengeData(input, challenge.id);
        copied++;
      } else if (existing?.deletedAt) {
        const previous = selectChallenges(current(), [challenge.id]);
        for (const store of DATA_STORES) {
          for (const row of previous[store]) remove(store, primaryKey(store, row));
        }
      }

      let collision = false;
      for (const store of DATA_STORES) {
        for (const row of incoming[store]) {
          const previous = maps[store].get(primaryKey(store, row));
          if (previous && !same(previous, row)) collision = true;
        }
      }
      if (collision) {
        incoming = copyChallengeData(input, challenge.id);
        copied++;
      }
      for (const store of DATA_STORES) {
        for (const row of incoming[store]) {
          if (maps[store].has(primaryKey(store, row)) && !same(maps[store].get(primaryKey(store, row)), row)) {
            throw new Error('The restored challenge conflicts with existing content. Your existing data has been kept.');
          }
          write(store, row);
        }
      }
      restored++;
    }
    return { restored, copied, skipped };
  });
  if (result.restored) notifyChange({ type: 'local' });
  return result;
}
