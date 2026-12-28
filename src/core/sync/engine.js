import { getCurrentProfileId, getProfile, profileKey } from '../profiles.js';
import { openDatabase } from '../db.js';
import { listModules } from '../modules.js';
import { cleanModuleData } from '../syllabus/data/cleanup.js';
import { deleteMeta, getMeta, setMeta, syncTransaction } from './storage.js';
import { challengeRecordKeys } from '../challenge-data.js';
import { getConnection } from './auth.js';
import { createDriveClient, profileDriveApp, SyncError } from './drive.js';
import {
  FORMAT, VERSION, canonical, sha256, encodeRecord, decodeRecord, blobReferences,
  mergeHeads, winner, versionContent, makeVersion, verifyVersion, isObject,
} from './codec.js';
import { DATA_STORES, recordKey, setTrackingEnabled, isPortable, primaryKey, notifyChange } from './tracking.js';
import { readLocal, applyLocal, portableEntries } from './local.js';
import { repairData, toData, validateBasicData } from './integrity.js';

const SNAPSHOT_FORMAT = 'learnium-2-sync-snapshot';
const DAY = 24 * 60 * 60 * 1000;

let fullScanNeeded = true;
let activePromise = null;

export function requestFullScan() {
  fullScanNeeded = true;
}

export async function withSyncLock(callback) {
  if (globalThis.navigator?.locks) {
    return navigator.locks.request(profileKey('learnium-2-sync'), callback);
  }
  while (activePromise) await activePromise.catch(() => {});
  const promise = Promise.resolve().then(callback);
  activePromise = promise;
  try { return await promise; } finally { if (activePromise === promise) activePromise = null; }
}

async function loadState() {
  return syncTransaction(['meta', 'records'], 'readonly', async (tx) => {
    const meta = tx.objectStore('meta');
    const read = (request) => new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const [state, records, pending] = await Promise.all([
      read(meta.get('engine')),
      read(tx.objectStore('records').getAll()),
      read(meta.get('pendingSync')),
    ]);
    return {
      state: state?.value || null,
      records: new Map(records.map((row) => [row.key, row])),
      pending: pending?.value || null,
    };
  });
}

function initialState(accountId) {
  return {
    accountId,
    deviceId: crypto.randomUUID(),
    initialized: false,
    files: {},
    seen: [],
    cursor: null,
    conflicts: {},
    resolved: [],
    pendingResolved: [],
    lastSyncAt: null,
    lastSnapshotAt: null,
    changesSinceSnapshot: 0,
  };
}

export async function getSyncState() {
  return loadState();
}

export async function resetSyncState() {
  await syncTransaction(['meta', 'records'], 'readwrite', (tx) => {
    tx.objectStore('records').clear();
    for (const key of ['engine', 'pendingSync']) tx.objectStore('meta').delete(key);
  });
  fullScanNeeded = true;
}

async function encode(value, blobs) {
  if (value == null) return { data: null, hash: null };
  const data = await encodeRecord(value, blobs);
  return { data, hash: await sha256(canonical(data)) };
}

function sameVersionContent(a, b) {
  return versionContent(a) === versionContent(b);
}

function addConflicts(state, record) {
  const heads = record.heads || [];
  if (heads.length < 2) return;
  const selected = winner(heads);
  const resolved = new Set(state.resolved);
  for (const version of heads) {
    if (version.rev === selected.rev || sameVersionContent(version, selected)) continue;
    const id = JSON.stringify([record.store, record.id, version.rev]);
    if (resolved.has(id) || state.conflicts[id]) continue;
    state.conflicts[id] = {
      id,
      store: record.store,
      recordId: record.id,
      version,
      createdAt: new Date(version.time).toISOString(),
    };
  }
}

function mergeConflict(state, conflict) {
  if (!isObject(conflict) || typeof conflict.id !== 'string' || !isPortable(conflict.store, conflict.recordId)) {
    throw new SyncError('Google Drive contains an invalid conflict record.', { code: 'integrity' });
  }
  if (!state.resolved.includes(conflict.id)) {
    Object.defineProperty(state.conflicts, conflict.id, {
      value: conflict, enumerable: true, writable: true, configurable: true,
    });
  }
}

function mergeResolution(state, id) {
  if (typeof id !== 'string') throw new SyncError('Google Drive contains an invalid conflict resolution.');
  if (!state.resolved.includes(id)) state.resolved.push(id);
  delete state.conflicts[id];
}

function fileKind(file) {
  return file?.appProperties?.kind;
}

function parseFile(text) {
  try { return JSON.parse(text); }
  catch { throw new SyncError('Google Drive contains an unreadable synchronisation file.', { code: 'integrity' }); }
}

export function createEngine({ drive = createDriveClient(), connection = getConnection } = {}) {
  const blobCache = new Map();

  function cacheBlob(hash, content) {
    blobCache.set(hash, content);
    // Bound memory used by attachment caching.
    let size = 0;
    for (const value of blobCache.values()) size += value.length;
    while (size > 32 * 1024 * 1024 && blobCache.size > 1) {
      const first = blobCache.keys().next().value;
      size -= blobCache.get(first).length;
      blobCache.delete(first);
    }
  }

  async function getBlob(state, hash) {
    if (blobCache.has(hash)) return blobCache.get(hash);
    const file = Object.values(state.files).find((item) =>
      fileKind(item) === 'blob' && item.appProperties.sha256 === hash);
    if (!file) throw new SyncError('A synchronised attachment is missing from Google Drive.', { code: 'integrity' });
    const content = await drive.download(file);
    cacheBlob(hash, content);
    return content;
  }

  async function decode(state, data) {
    if (data === null || data === undefined) return null;
    return decodeRecord(data, (hash) => getBlob(state, hash));
  }

  async function refreshInventory(state, full) {
    const previous = state.files || {};
    let files = { ...previous };
    let cursor = state.cursor;
    let listed = false;

    if (full || !cursor) {
      cursor = await drive.startToken();
      files = Object.fromEntries((await drive.list()).map((file) => [file.id, file]));
      listed = true;
    } else {
      try {
        const changes = await drive.changes(cursor);
        for (const change of changes.changes) {
          if (change.removed || change.file?.trashed) delete files[change.fileId];
          else if (change.file?.appProperties?.learniumApp === profileDriveApp()) files[change.fileId] = change.file;
        }
        cursor = changes.cursor;
      } catch (error) {
        if (![400, 404, 410].includes(error.status)) throw error;
        cursor = await drive.startToken();
        files = Object.fromEntries((await drive.list()).map((file) => [file.id, file]));
        listed = true;
      }
    }
    state.files = files;
    state.cursor = cursor;
    return listed;
  }

  async function readSnapshot(file) {
    const snapshot = parseFile(await drive.download(file));
    if (snapshot.format !== SNAPSHOT_FORMAT || snapshot.version !== VERSION || !Array.isArray(snapshot.records)) {
      throw new SyncError('Google Drive contains an unsupported recovery snapshot.', { code: 'integrity' });
    }
    for (const row of snapshot.records) {
      if (!isObject(row) || !Array.isArray(row.heads) || row.key !== recordKey(row.store, row.id)) {
        throw new SyncError('Google Drive contains an invalid recovery snapshot.', { code: 'integrity' });
      }
      for (const version of row.heads) await verifyVersion(row.store, row.id, version);
    }
    return snapshot;
  }

  function snapshots(state) {
    return Object.values(state.files).filter((file) => fileKind(file) === 'snapshot')
      .sort((a, b) => String(b.appProperties.createdAt || b.createdTime || '')
        .localeCompare(String(a.appProperties.createdAt || a.createdTime || '')));
  }

  function putRemote(records, store, id, version) {
    const key = recordKey(store, id);
    const existing = records.get(key) || { key, store, id, heads: [], localHash: null };
    records.set(key, { ...existing, heads: mergeHeads(existing.heads, [version]) });
    return key;
  }

  async function importSnapshotState(state, records, snapshot, touched) {
    for (const row of snapshot.records) {
      for (const version of row.heads) touched.add(putRemote(records, row.store, row.id, version));
    }
    for (const conflict of snapshot.conflicts || []) {
      await verifyVersion(conflict.store, conflict.recordId, conflict.version);
      mergeConflict(state, conflict);
    }
    for (const id of snapshot.resolved || []) mergeResolution(state, id);
  }

  async function pull(state, records, full) {
    await refreshInventory(state, full);
    const touched = new Set();
    const seen = new Set(state.seen);
    const missing = state.seen.filter((id) => !state.files[id]);
    const changeFiles = Object.values(state.files).filter((file) => fileKind(file) === 'changes');

    // Compacted snapshots replace synchronisation history after the user frees space.
    const compacted = snapshots(state).filter((file) => file.appProperties.compacted === '1');
    for (const file of [...compacted].reverse()) {
      if ((state.compactedSnapshots || []).includes(file.id)) continue;
      const snapshot = await readSnapshot(file);
      await importSnapshotState(state, records, snapshot, touched);
      state.compactedSnapshots = [...(state.compactedSnapshots || []), file.id].slice(-20);
      state.compacted = true;
      state.recoveredFiles = [...new Set([...(state.recoveredFiles || []), ...(snapshot.includedFiles || [])])];
    }

    for (const file of Object.values(state.files)) {
      if (!['changes', 'blob', 'snapshot'].includes(fileKind(file))) {
        throw new SyncError('Google Drive contains data from a newer version of Learnium 2. Update the app to continue syncing.', { code: 'version' });
      }
    }

    if (missing.length || (!state.initialized && !changeFiles.length && snapshots(state).length)) {
      let recovered = null;
      for (const file of snapshots(state)) {
        try {
          const snapshot = await readSnapshot(file);
          if (missing.every((id) => (snapshot.includedFiles || []).includes(id))) {
            recovered = snapshot;
            break;
          }
        } catch (error) {
          if (error.code === 'network' || error.code === 'reconnect_required') throw error;
        }
      }
      if (!recovered) {
        throw new SyncError('Some Learnium 2 files are missing from Google Drive. Your local data is safe. Use a recovery snapshot or download a backup before reconnecting.', { code: 'missing_remote' });
      }
      await importSnapshotState(state, records, recovered, touched);
      state.recoveredFiles = [...new Set([...(state.recoveredFiles || []), ...missing, ...(recovered.includedFiles || [])])];
      state.seen = state.seen.filter((id) => state.files[id]);
    }

    changeFiles.sort((a, b) => String(a.appProperties.createdAt || '').localeCompare(String(b.appProperties.createdAt || '')) || a.id.localeCompare(b.id));
    for (const file of changeFiles) {
      if (seen.has(file.id)) continue;
      const pack = parseFile(await drive.download(file));
      if (pack.format !== FORMAT || pack.version !== VERSION || !Array.isArray(pack.changes)) {
        throw new SyncError('Google Drive contains an unsupported synchronisation format. Update Learnium 2 and try again.', { code: 'version' });
      }
      for (const change of pack.changes) {
        await verifyVersion(change.store, change.id, change.version);
        if (change.version.previous) {
          // Previous content is retained only to recover references after concurrent deletion.
          if (!isObject(change.version.previous)) throw new SyncError('Google Drive contains an invalid deleted record.');
        }
        touched.add(putRemote(records, change.store, change.id, change.version));
      }
      for (const conflict of pack.conflicts || []) {
        await verifyVersion(conflict.store, conflict.recordId, conflict.version);
        mergeConflict(state, conflict);
      }
      for (const id of pack.resolved || []) mergeResolution(state, id);
      state.seen.push(file.id);
      seen.add(file.id);
      state.changesSinceSnapshot++;
    }
    return touched;
  }

  async function finishPending(journal, recovering = false) {
    for (const file of journal.uploads) {
      if (recovering) file.attempted = true;
      const saved = await drive.upload(file, { checkExisting: Boolean(file.attempted) });
      journal.state.files[saved.id] = saved;
      if (fileKind(saved) === 'changes' && !journal.state.seen.includes(saved.id)) {
        journal.state.seen.push(saved.id);
      }
    }
    const applied = await applyLocal(journal);
    // If the user edited a record while a remote change was arriving, retain the
    // earlier ancestry so the next synchronisation records both versions.
    for (const key of applied.skipped || []) {
      const row = journal.records.find((record) => record.key === key);
      if (row) row.localBaseHeads = journal.previousHeads?.[key] || [];
    }
    await syncTransaction(['meta', 'records'], 'readwrite', (tx) => {
      const records = tx.objectStore('records');
      for (const row of journal.records) records.put(row);
      tx.objectStore('meta').put({ key: 'engine', value: journal.state });
      tx.objectStore('meta').delete('pendingSync');
    });
    return applied;
  }

  async function prepareBlobUploads(state, blobs, required) {
    const uploads = [];
    const existing = new Set(Object.values(state.files)
      .filter((file) => fileKind(file) === 'blob')
      .map((file) => file.appProperties.sha256));
    for (const hash of required) {
      if (existing.has(hash)) continue;
      const content = blobs.get(hash) ?? blobCache.get(hash);
      if (content === undefined) {
        throw new SyncError('An attachment could not be prepared for Google Drive.', { code: 'integrity' });
      }
      uploads.push(await drive.prepare('blob', content, { name: hash }));
      cacheBlob(hash, content);
      existing.add(hash);
    }
    return uploads;
  }

  async function decodedSnapshot(state, records) {
    const data = Object.fromEntries(DATA_STORES.map((name) => [name, []]));
    for (const row of records.values()) {
      const selected = winner(row.heads);
      if (selected && !selected.deleted) data[row.store].push(await decode(state, selected.data));
    }
    return data;
  }

  async function saveSnapshot(state, records, { force = false } = {}) {
    const hasData = [...records.values()].some((row) => row.heads.length);
    if (!hasData) return null;
    const existing = snapshots(state);
    const due = force || !existing.length ||
      state.changesSinceSnapshot >= 25 ||
      (state.changesSinceSnapshot > 0 && Date.now() - Date.parse(state.lastSnapshotAt || 0) >= DAY) ||
      (state.changesSinceSnapshot > 0 && !state.lastSnapshotAt);
    if (!due) return null;

    const createdAt = new Date().toISOString();
    const snapshot = {
      format: SNAPSHOT_FORMAT,
      version: VERSION,
      createdAt,
      records: [...records.values()].map(({ key, store, id, heads }) => ({ key, store, id, heads })),
      conflicts: Object.values(state.conflicts),
      resolved: state.resolved,
      includedFiles: Object.values(state.files).filter((file) => fileKind(file) === 'changes').map((file) => file.id),
    };
    // Include files recovered from earlier snapshots so a chain of missing files remains recoverable.
    const previousIncluded = new Set(state.recoveredFiles || []);
    for (const id of previousIncluded) {
      if (!snapshot.includedFiles.includes(id)) snapshot.includedFiles.push(id);
    }

    const prepared = await drive.prepare('snapshot', JSON.stringify(snapshot), {
      name: createdAt.replace(/[:.]/g, '-'),
      properties: { createdAt, ...(state.compacted ? { compacted: '1' } : {}) },
    });
    const saved = await drive.upload(prepared);
    await drive.download(saved);
    state.files[saved.id] = saved;
    if (state.compacted) state.compactedSnapshots = [...(state.compactedSnapshots || []), saved.id].slice(-20);
    state.lastSnapshotAt = createdAt;
    state.changesSinceSnapshot = 0;
    await setMeta('engine', state);

    const ordered = snapshots(state);
    for (const old of ordered.slice(3)) {
      try {
        await drive.remove(old);
        delete state.files[old.id];
      } catch {
        // Keeping an extra recovery snapshot is safe.
      }
    }
    await setMeta('engine', state);
    return saved;
  }

  async function uploadLocalRecovery(state) {
    const backups = await getMeta('localRecovery') || [];
    let changed = false;
    for (const backup of backups) {
      if (backup.uploadedTo?.includes(state.accountId)) continue;
      const blobs = new Map();
      const records = [];
      for (const item of portableEntries(backup.data).values()) {
        const encoded = await encode(item.value, blobs);
        const version = makeVersion({ data: encoded.data, hash: encoded.hash, device: state.deviceId });
        records.push({ key: recordKey(item.store, item.id), store: item.store, id: item.id, heads: [version] });
      }
      const uploads = await prepareBlobUploads(state, blobs, blobs.keys());
      for (const upload of uploads) {
        const saved = await drive.upload(upload);
        state.files[saved.id] = saved;
      }
      const createdAt = backup.createdAt;
      const snapshot = {
        format: SNAPSHOT_FORMAT,
        version: VERSION,
        createdAt,
        reason: backup.reason,
        records,
        conflicts: [],
        resolved: [],
        includedFiles: [],
      };
      const prepared = await drive.prepare('snapshot', JSON.stringify(snapshot), {
        name: `before-restore-${createdAt.replace(/[:.]/g, '-')}`,
        properties: { createdAt },
      });
      const saved = await drive.upload(prepared);
      await drive.download(saved);
      state.files[saved.id] = saved;
      backup.uploadedTo = [...(backup.uploadedTo || []), state.accountId];
      changed = true;
    }
    if (changed) {
      await setMeta('localRecovery', backups);
      await setMeta('engine', state);
    }
  }

  async function run({ full = false, pullOnly = false } = {}) {
    if (getProfile(getCurrentProfileId())?.deleted) return { connected: false };
    const connected = await connection();
    if (!connected) return { connected: false };
    setTrackingEnabled(true);

    const cleanup = await getMeta('pendingCleanup');
    if (cleanup) await finishCleanup(cleanup);

    let loaded = await loadState();
    if (loaded.state && loaded.state.accountId !== connected.account.id) {
      throw new SyncError('This device was previously synchronised with a different Google account.', { code: 'account_mismatch' });
    }

    let changed = false;
    let concurrent = false;
    if (loaded.pending && pullOnly) {
      // Recalculate an upload that could not finish because Google Drive was full.
      // Files already uploaded are read again as remote changes.
      await deleteMeta('pendingSync');
      loaded = await loadState();
    }
    if (loaded.pending) {
      const recovered = await finishPending(loaded.pending, true);
      changed ||= recovered.changed;
      concurrent ||= recovered.concurrent;
      loaded = await loadState();
    }

    const state = loaded.state ? structuredClone(loaded.state) : initialState(connected.account.id);
    const records = loaded.records;
    const originalRecords = new Map([...records].map(([key, row]) => [key, row]));
    const scanAll = full || fullScanNeeded || !state.initialized;

    const touched = await pull(state, records, scanAll);
    const local = await readLocal();
    const localMap = portableEntries(local.data);
    const blobs = new Map();
    const outgoing = new Map();

    const candidates = scanAll
      ? new Set([...localMap.keys(), ...records.keys(), ...local.queue.keys()])
      : new Set(local.queue.keys());

    for (const [key, row] of records) {
      if (row.localBaseHeads) candidates.add(key);
    }
    const localEncoded = new Map();
    for (const key of candidates) {
      const item = localMap.get(key);
      const [store, id] = JSON.parse(key);
      if (!isPortable(store, id)) continue;
      const base = originalRecords.get(key);
      const encoded = await encode(item?.value ?? null, blobs);
      localEncoded.set(key, encoded);
      if (encoded.hash === (base?.localHash ?? null)) {
        if (base?.localBaseHeads) touched.add(key);
        continue;
      }

      const current = records.get(key) || { key, store, id, heads: [], localHash: null };
      const remoteWinner = winner(current.heads);

      // Identical content on the first connection, or identical concurrent edits,
      // can share the existing remote version.
      if (current.heads.length && versionContent(remoteWinner) === encoded.hash &&
          current.heads.every((head) => versionContent(head) === encoded.hash)) {
        touched.add(key);
        continue;
      }

      const version = makeVersion({
        heads: base?.localBaseHeads ?? base?.heads ?? [],
        data: encoded.data,
        hash: encoded.hash,
        device: state.deviceId,
      });
      if (version.deleted && ['challenges', 'entries'].includes(store)) {
        const previous = winner(base?.heads || []);
        version.previous = previous ? (previous.deleted ? previous.previous || null : previous.data) : null;
      }
      records.set(key, { ...current, heads: mergeHeads(current.heads, [version]) });
      outgoing.set(key, version);
      touched.add(key);
    }

    for (const key of touched) {
      const row = records.get(key);
      if (row) addConflicts(state, row);
    }

    const desired = new Map(localMap);
    for (const key of touched) {
      const row = records.get(key);
      if (!row) continue;
      const selected = winner(row.heads);
      const selectedHash = versionContent(selected);
      let localHash;
      if (localEncoded.has(key)) localHash = localEncoded.get(key).hash;
      else localHash = (await encode(localMap.get(key)?.value ?? null, blobs)).hash;

      if (selectedHash === localHash) continue;
      if (!selected || selected.deleted) desired.delete(key);
      else desired.set(key, { store: row.store, id: row.id, value: await decode(state, selected.data) });
    }

    if (touched.size) {
      const recover = async (store, id) => {
        const row = records.get(recordKey(store, id));
        for (const head of [...(row?.heads || [])].reverse()) {
          const data = head.deleted ? head.previous : head.data;
          if (data) return decode(state, data);
        }
        return null;
      };
      await repairData(desired, recover);
      const data = toData(desired);
      validateBasicData(data);

      // Apply the same sanitisation and module validation used by backup restoration.
      cleanModuleData(data, listModules());
      for (const module of listModules()) {
        await module.data?.prepareRestore?.(data);
        if (module.data?.validate) {
          const prefix = `module:${module.id}:`;
          for (const setting of data.settings) {
            if (setting.key.startsWith(prefix)) {
              await module.data.validate(setting.value, setting.key.slice(prefix.length));
            }
          }
        }
      }
      const validated = portableEntries(data);
      desired.clear();
      for (const [key, item] of validated) desired.set(key, item);

      // Record repairs and sanitisation as new changes so every device converges.
      const allKeys = new Set([...desired.keys(), ...records.keys()]);
      for (const key of allKeys) {
        const row = records.get(key);
        const item = desired.get(key);
        const selected = winner(row?.heads || []);
        if (!row && !item) continue;

        // Untouched records that were not edited locally already match their baseline.
        if (!touched.has(key)) {
          const before = localMap.get(key)?.value;
          const after = item?.value;
          if (before === after) continue;
          if (before && after && canonicalSafe(before) === canonicalSafe(after)) continue;
        }

        const encoded = await encode(item?.value ?? null, blobs);
        if (encoded.hash === versionContent(selected)) continue;
        const [store, id] = JSON.parse(key);
        const version = makeVersion({
          heads: row?.heads || [],
          data: encoded.data,
          hash: encoded.hash,
          device: state.deviceId,
        });
        if (version.deleted && ['challenges', 'entries'].includes(store)) {
          version.previous = selected ? (selected.deleted ? selected.previous || null : selected.data) : null;
        }
        records.set(key, { key, store, id, heads: [version], localHash: row?.localHash ?? null });
        outgoing.set(key, version);
        touched.add(key);
      }
    }

    const writes = [];
    const updatedRecords = [];
    for (const key of touched) {
      const row = records.get(key);
      if (!row) continue;
      const selected = winner(row.heads);
      const hash = versionContent(selected);
      const before = localMap.get(key)?.value ?? null;
      const after = desired.get(key)?.value ?? null;
      let beforeHash;
      if (localEncoded.has(key)) beforeHash = localEncoded.get(key).hash;
      else if (before === after) beforeHash = hash;
      else beforeHash = (await encode(before, blobs)).hash;

      if (beforeHash !== hash) writes.push({ store: row.store, id: row.id, value: after });
      const updated = { ...row, localHash: hash };
      delete updated.localBaseHeads;
      updatedRecords.push(updated);
    }

    const uploads = [];
    const resolutions = [...(state.pendingResolved || [])];
    if (pullOnly) {
      state.needsCompaction = true;
    } else if (outgoing.size || resolutions.length) {
      const changes = [...outgoing].map(([key, version]) => {
        const [store, id] = JSON.parse(key);
        return { store, id, version };
      });
      const conflicts = Object.values(state.conflicts).filter((conflict) =>
        outgoing.has(recordKey(conflict.store, conflict.recordId)));
      const required = new Set();
      for (const change of changes) {
        blobReferences(change.version.data, required);
        blobReferences(change.version.previous, required);
      }
      for (const conflict of conflicts) blobReferences(conflict.version.data, required);

      // Local content can supply blobs that were referenced by an earlier version.
      uploads.push(...await prepareBlobUploads(state, blobs, required));
      const createdAt = new Date().toISOString();
      const pack = {
        format: FORMAT,
        version: VERSION,
        id: crypto.randomUUID(),
        device: state.deviceId,
        createdAt,
        changes,
        conflicts,
        resolved: resolutions,
      };
      uploads.push(await drive.prepare('changes', JSON.stringify(pack), { properties: { createdAt } }));
      state.changesSinceSnapshot++;
    }
    if (!pullOnly) state.pendingResolved = [];
    state.initialized = true;
    state.lastSyncAt = new Date().toISOString();

    const journal = {
      id: crypto.randomUUID(),
      uploads,
      records: updatedRecords,
      writes,
      previousHeads: Object.fromEntries(writes.map((write) => {
        const key = recordKey(write.store, write.id);
        const base = originalRecords.get(key);
        return [key, base?.localBaseHeads ?? base?.heads ?? []];
      })),
      queue: [...local.queue].map(([key, row]) => [key, row.value.token]),
      state,
    };

    // Avoid rewriting local storage when a periodic check finds no changes.
    if (!uploads.length && !updatedRecords.length && !local.queue.size) {
      await setMeta('engine', state);
    } else {
      await setMeta('pendingSync', journal);
      const applied = await finishPending(journal);
      changed ||= applied.changed;
      concurrent ||= applied.concurrent;
    }
    fullScanNeeded = false;
    if (pullOnly) return { connected: true, changed, concurrent, uploaded: 0, downloaded: writes.length, conflicts: Object.keys(state.conflicts).length, snapshotError: null };

    if (state.needsCompaction) {
      await compactDrive();
    }

    let snapshotError = null;
    try {
      await uploadLocalRecovery(state);
      const finalRecords = new Map(records);
      for (const row of updatedRecords) finalRecords.set(row.key, row);
      await saveSnapshot(state, finalRecords);
    } catch (error) {
      snapshotError = error;
    }

    return {
      connected: true,
      changed,
      concurrent,
      uploaded: outgoing.size,
      downloaded: writes.length,
      conflicts: Object.keys(state.conflicts).length,
      snapshotError: snapshotError?.message || null,
    };
  }

  async function finishCleanup(journal) {
    const connected = await connection();
    if (!connected || connected.account.id !== journal.accountId) {
      throw new SyncError('Reconnect the same Google Drive to finish freeing space.', { code: 'not_connected' });
    }
    const removed = new Set(journal.removed || []);
    const remove = async (file) => {
      if (removed.has(file.id)) return;
      await drive.removeCompacted(file);
      removed.add(file.id);
      journal.removed = [...removed];
      await setMeta('pendingCleanup', journal);
    };
    const uploadAll = async () => {
      for (const blob of journal.blobs) {
        const saved = await drive.upload(blob, { checkExisting: true });
        journal.savedBlobs = { ...(journal.savedBlobs || {}), [saved.id]: saved };
      }
      journal.saved = await drive.upload(journal.snapshot, { checkExisting: true });
      await drive.download(journal.saved);
    };

    if (!journal.saved) {
      try {
        await uploadAll();
      } catch (error) {
        if (error.code !== 'quota') throw error;
        // Free redundant copies first. The local journal preserves the complete replacement.
        const oldSnapshots = journal.remove.filter((file) => fileKind(file) === 'snapshot')
          .sort((a, b) => String(b.appProperties.createdAt || b.createdTime || '')
            .localeCompare(String(a.appProperties.createdAt || a.createdTime || '')));
        for (const file of oldSnapshots.slice(1)) await remove(file);
        for (const file of journal.unusedBlobs) await remove(file);
        try {
          await uploadAll();
        } catch (retryError) {
          if (retryError.code !== 'quota') throw retryError;
          const oldChanges = journal.remove.filter((file) => fileKind(file) === 'changes');
          const keeper = oldSnapshots[0];
          if (keeper && oldChanges.every((file) => (journal.keeperCoverage?.[keeper.id] || []).includes(file.id))) {
            for (const file of oldChanges) await remove(file);
          }
          try {
            await uploadAll();
          } catch (lastError) {
            if (lastError.code !== 'quota') throw lastError;
            // Google Drive is completely full. Keep the replacement locally and remove
            // the remaining superseded files so the replacement can be uploaded.
            for (const file of journal.remove) {
              if (fileKind(file) !== 'blob' || journal.unusedBlobs.some((blob) => blob.id === file.id)) await remove(file);
            }
            await uploadAll();
          }
        }
      }
      await setMeta('pendingCleanup', journal);
    }

    for (const file of journal.remove) {
      if (file.id !== journal.saved.id) await remove(file);
    }

    const loaded = await loadState();
    const state = loaded.state;
    for (const id of removed) delete state.files[id];
    for (const blob of Object.values(journal.savedBlobs || {})) state.files[blob.id] = blob;
    state.files[journal.saved.id] = journal.saved;
    state.recoveredFiles = [...new Set([...(state.recoveredFiles || []), ...journal.includedFiles])];
    state.seen = state.seen.filter((id) => state.files[id]);
    state.compacted = true;
    state.compactedSnapshots = [journal.saved.id];
    state.needsCompaction = false;
    state.lastSnapshotAt = journal.createdAt;
    state.changesSinceSnapshot = 0;
    state.pendingResolved = [];
    await syncTransaction(['meta', 'records'], 'readwrite', (tx) => {
      const meta = tx.objectStore('meta');
      meta.put({ key: 'engine', value: state });
      meta.delete('pendingCleanup');
    });
    return { removedBytes: journal.remove.reduce((sum, file) => sum + Number(file.size || 0), 0) };
  }

  async function compactDrive() {
    const existing = await getMeta('pendingCleanup');
    if (existing) return finishCleanup(existing);
    const { state, records, pending } = await loadState();
    if (!state) throw new Error('Synchronise with Google Drive before freeing space.');
    if (pending) throw new Error('Finish the pending synchronisation before freeing space.');

    const local = portableEntries((await readLocal()).data);
    const localBlobs = new Map();
    for (const item of local.values()) await encodeRecord(item.value, localBlobs);

    const required = new Set();
    for (const row of records.values()) {
      for (const head of row.heads) {
        blobReferences(head.data, required);
        blobReferences(head.previous, required);
      }
    }
    for (const conflict of Object.values(state.conflicts || {})) {
      blobReferences(conflict.version.data, required);
      blobReferences(conflict.version.previous, required);
    }

    const files = await drive.list();
    state.files = Object.fromEntries(files.map((file) => [file.id, file]));
    // A different device may have uploaded changes since this device last synchronised.
    const unknown = files.filter((file) => fileKind(file) === 'changes' && !state.seen.includes(file.id));
    if (unknown.length) {
      const touched = new Set();
      for (const file of unknown) {
        const pack = parseFile(await drive.download(file));
        if (pack.format !== FORMAT || pack.version !== VERSION || !Array.isArray(pack.changes)) {
          throw new SyncError('Google Drive contains an unsupported synchronisation format.', { code: 'version' });
        }
        for (const change of pack.changes) {
          await verifyVersion(change.store, change.id, change.version);
          touched.add(putRemote(records, change.store, change.id, change.version));
        }
        for (const conflict of pack.conflicts || []) {
          await verifyVersion(conflict.store, conflict.recordId, conflict.version);
          mergeConflict(state, conflict);
        }
        for (const id of pack.resolved || []) mergeResolution(state, id);
        state.seen.push(file.id);
      }
      // Preserve concurrent remote changes by stopping before replacing Drive history.
      // The next synchronisation applies these changes locally.
      for (const file of unknown) state.seen = state.seen.filter((id) => id !== file.id);
      throw new SyncError('Another device uploaded changes. Synchronise and try freeing space again.', { code: 'concurrent_changes' });
    }

    const blobs = await prepareBlobUploads(state, localBlobs, required);
    const includedFiles = [...new Set([
      ...(state.recoveredFiles || []),
      ...files.filter((file) => fileKind(file) === 'changes').map((file) => file.id),
    ])];
    const createdAt = new Date().toISOString();
    const snapshot = {
      format: SNAPSHOT_FORMAT,
      version: VERSION,
      createdAt,
      reason: 'Storage cleanup',
      records: [...records.values()].map(({ key, store, id, heads }) => ({ key, store, id, heads })),
      conflicts: Object.values(state.conflicts || {}),
      resolved: state.resolved || [],
      includedFiles,
    };
    const prepared = await drive.prepare('snapshot', JSON.stringify(snapshot), {
      name: createdAt.replace(/[:.]/g, '-'),
      properties: { createdAt, compacted: '1' },
    });
    const unusedBlobs = files.filter((file) => fileKind(file) === 'blob' && !required.has(file.appProperties.sha256));
    const remove = [
      ...files.filter((file) => ['changes', 'snapshot'].includes(fileKind(file))),
      ...unusedBlobs,
    ];
    const keeperCoverage = {};
    const latest = snapshots(state)[0];
    if (latest) {
      try {
        const previous = await readSnapshot(latest);
        keeperCoverage[latest.id] = previous.includedFiles || [];
      } catch (error) {
        if (error.code === 'network' || error.code === 'reconnect_required') throw error;
      }
    }
    const journal = {
      id: crypto.randomUUID(),
      accountId: state.accountId,
      createdAt,
      snapshot: prepared,
      blobs,
      remove,
      unusedBlobs,
      includedFiles,
      keeperCoverage,
      removed: [],
    };
    await setMeta('engine', state);
    await setMeta('pendingCleanup', journal);
    return finishCleanup(journal);
  }

  async function purgeChallenges(challengeIds = []) {
    const connected = await connection();
    let quota = false;
    if (connected) {
      try {
        await sync({ full: true });
      } catch (error) {
        if (error.code !== 'quota') throw error;
        quota = true;
      }
    }
    return withSyncLock(async () => {
      const ids = [...new Set(challengeIds)];
      if (connected && quota) {
        const cleanup = await getMeta('pendingCleanup');
        if (cleanup) await finishCleanup(cleanup);
        await run({ full: true, pullOnly: true });
      }
      const loaded = await loadState();
      const local = await readLocal();
      const historical = [];
      for (const row of loaded.records.values()) {
        for (const head of row.heads || []) {
          if (head.data) historical.push({ store: row.store, id: row.id, value: head.data });
          if (head.previous) historical.push({ store: row.store, id: row.id, value: head.previous });
        }
      }
      const keys = challengeRecordKeys(local.data, ids, historical);

      // Do not remove records that now belong to a different, retained challenge.
      for (const store of DATA_STORES) {
        for (const value of local.data[store] || []) {
          const key = recordKey(store, primaryKey(store, value));
          if (!keys.has(key)) continue;
          if (store === 'challenges' && !ids.includes(value.id)) keys.delete(key);
          if (['entries', 'sessions', 'imports'].includes(store) && value.challengeId && !ids.includes(value.challengeId)) keys.delete(key);
        }
      }

      if (keys.size) {
        const db = await openDatabase();
        await new Promise((resolve, reject) => {
          const tx = db.transaction(DATA_STORES, 'readwrite');
          tx.oncomplete = resolve;
          tx.onabort = tx.onerror = () => reject(tx.error || new Error('Could not delete the selected challenges.'));
          for (const key of keys) {
            const [store, id] = JSON.parse(key);
            tx.objectStore(store).delete(id);
          }
        });
      }

      if (loaded.state) {
        const state = loaded.state;
        const changedRecords = [];
        for (const key of keys) {
          const row = loaded.records.get(key);
          if (!row) continue;
          const [store, id] = JSON.parse(key);
          const alreadyDeleted = row.heads.length && row.heads.every((head) => head.deleted && !head.previous);
          const heads = alreadyDeleted ? row.heads : [
            makeVersion({ heads: row.heads, data: null, hash: null, device: state.deviceId }),
          ];
          changedRecords.push({ key, store, id, heads, localHash: null });
        }
        for (const [id, conflict] of Object.entries(state.conflicts || {})) {
          if (keys.has(recordKey(conflict.store, conflict.recordId))) mergeResolution(state, id);
        }
        // Remove historical content retained only for recovering deleted records.
        for (const row of loaded.records.values()) {
          if (keys.has(row.key)) continue;
          if (row.heads.some((head) => head.deleted && head.previous)) {
            const heads = row.heads.map((head) => {
              if (!head.deleted || !head.previous) return head;
              const { previous, ...rest } = head;
              return rest;
            });
            changedRecords.push({ ...row, heads });
          }
        }
        state.needsCompaction = true;
        await syncTransaction(['meta', 'records'], 'readwrite', (tx) => {
          for (const row of changedRecords) tx.objectStore('records').put(row);
          tx.objectStore('meta').put({ key: 'engine', value: state });
        });

        const backups = await getMeta('localRecovery') || [];
        if (backups.length) {
          for (const backup of backups) {
            const backupKeys = challengeRecordKeys(backup.data, ids);
            for (const store of DATA_STORES) {
              backup.data[store] = (backup.data[store] || []).filter((value) =>
                !backupKeys.has(recordKey(store, primaryKey(store, value))) &&
                !keys.has(recordKey(store, primaryKey(store, value))));
            }
            // The compacted snapshot replaces these recovery copies.
            if (connected) backup.uploadedTo = [...new Set([...(backup.uploadedTo || []), connected.account.id])];
          }
          await setMeta('localRecovery', backups);
        }
      }

      if (connected) {
        try {
          await compactDrive();
        } catch (error) {
          fullScanNeeded = true;
          throw new Error(`The selected challenges were deleted from this device, but Google Drive cleanup is unfinished. ${error.message}`, { cause: error });
        }
      }
      fullScanNeeded = true;
      notifyChange({ type: 'local' });
      return { deleted: ids.length };
    });
  }

  async function sync(options = {}) {
    return withSyncLock(async () => {
      let result = await run(options);
      if (result.concurrent) {
        const second = await run({ full: true });
        result = { ...second, changed: result.changed || second.changed };
      }
      return result;
    });
  }

  async function listRecoverySnapshots() {
    return withSyncLock(async () => {
      const { state } = await loadState();
      if (!state) return [];
      await refreshInventory(state, true);
      await setMeta('engine', state);
      return snapshots(state);
    });
  }

  async function readRecoverySnapshot(fileId) {
    return withSyncLock(async () => {
      const { state } = await loadState();
      if (!state) throw new Error('Connect Google Drive to read recovery snapshots.');
      await refreshInventory(state, true);
      const file = state.files[fileId];
      if (!file || fileKind(file) !== 'snapshot') throw new Error('This recovery snapshot is no longer available.');
      const snapshot = await readSnapshot(file);
      const records = new Map(snapshot.records.map((row) => [row.key, row]));
      return {
        format: 'chess-notebook-backup',
        formatVersion: 1,
        appVersion: '1.0.0',
        createdAt: snapshot.createdAt,
        data: await decodedSnapshot(state, records),
      };
    });
  }

  async function createSnapshot() {
    return withSyncLock(async () => {
      const { state, records, pending } = await loadState();
      if (pending) throw new Error('Finish the pending synchronisation before creating a recovery snapshot.');
      if (!state) throw new Error('Connect Google Drive first.');
      return saveSnapshot(state, records, { force: true });
    });
  }

  async function resolveConflict(id, choice) {
    return withSyncLock(async () => {
      let loaded = await loadState();
      if (loaded.pending) {
        await finishPending(loaded.pending, true);
        loaded = await loadState();
      }
      const { state, records } = loaded;
      const conflict = state?.conflicts[id];
      if (!conflict) return;

      const local = await readLocal();
      const map = portableEntries(local.data);
      const key = recordKey(conflict.store, conflict.recordId);
      const saved = conflict.version.deleted ? null : await decode(state, conflict.version.data);
      const writes = [];

      if (choice === 'saved') {
        writes.push({ store: conflict.store, id: conflict.recordId, value: saved });
      } else if (choice === 'both') {
        if (!saved) throw new Error('The saved version was deleted and cannot be copied.');
        const copy = structuredClone(saved);
        const newId = crypto.randomUUID();
        if (conflict.store === 'entries' || conflict.store === 'challenges') {
          copy.id = newId;
          copy.title = `${copy.title || 'Untitled'} (conflict copy)`;
          delete copy.deletedAt;
          copy.createdAt = new Date().toISOString();
          copy.updatedAt = copy.createdAt;
          writes.push({ store: conflict.store, id: newId, value: copy });
          if (conflict.store === 'entries') {
            for (const item of map.values()) {
              if (item.store === 'settings' && item.value?.value?.entryId === conflict.recordId &&
                  item.id.includes('-asset:')) {
                const asset = structuredClone(item.value.value);
                const assetId = crypto.randomUUID();
                const prefix = item.id.slice(0, item.id.indexOf('-asset:') + '-asset:'.length);
                asset.id = assetId;
                asset.entryId = newId;
                const assetKey = `${prefix}${encodeURIComponent(asset.challengeId)}:${encodeURIComponent(assetId)}`;
                writes.push({ store: 'settings', id: assetKey, value: { key: assetKey, value: asset } });
                if (copy.assetId && copy.assetId === item.value.value.id) copy.assetId = assetId;
              }
            }
          }
        } else {
          throw new Error('This type of conflict can be kept as the current version or restored as the saved version.');
        }
      } else if (choice !== 'current') {
        throw new Error('Unknown conflict resolution.');
      }

      // Use normal tracked writes. Persist the resolution only after those writes succeed.
      if (writes.length) {
        const db = await openDatabase();
        await new Promise((resolve, reject) => {
          const names = [...new Set(writes.map((write) => write.store))];
          const tx = db.transaction(names, 'readwrite');
          tx.oncomplete = resolve;
          tx.onabort = tx.onerror = () => reject(tx.error || new Error('Could not resolve the conflict.'));
          for (const write of writes) {
            if (write.value === null) tx.objectStore(write.store).delete(write.id);
            else tx.objectStore(write.store).put(write.value);
          }
        });
      }
      mergeResolution(state, id);
      state.pendingResolved = [...new Set([...(state.pendingResolved || []), id])];
      await setMeta('engine', state);
    });
  }

  async function describeConflicts() {
    const { state, records } = await loadState();
    if (!state) return [];
    const local = portableEntries((await readLocal()).data);
    const result = [];
    for (const conflict of Object.values(state.conflicts)) {
      let saved = null;
      let error = null;
      try {
        saved = conflict.version.deleted ? null : await decode(state, conflict.version.data);
      } catch (err) {
        error = err.message;
      }
      result.push({
        ...conflict,
        current: local.get(recordKey(conflict.store, conflict.recordId))?.value ?? null,
        saved,
        error,
        heads: records.get(recordKey(conflict.store, conflict.recordId))?.heads.length || 0,
      });
    }
    return result;
  }

  return { sync, purgeChallenges, listRecoverySnapshots, readRecoverySnapshot, createSnapshot, resolveConflict, describeConflicts };
}

function canonicalSafe(value) {
  try {
    return canonical(value);
  } catch {
    return String(Math.random());
  }
}

export const syncEngine = createEngine();

export async function rememberBeforeRestore() {
  const connected = await getConnection();
  if (!connected) return;
  const local = await readLocal();
  const backups = await getMeta('localRecovery') || [];
  backups.push({
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    reason: 'Before restoring a backup',
    data: local.data,
    uploadedTo: [],
  });
  await setMeta('localRecovery', backups.slice(-3));
}
