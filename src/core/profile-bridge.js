import { getCurrentProfileId, getProfile, getWorkspaceId, isBackgroundProfile } from './profiles.js';

const frames = new Map();

function openFrame(id) {
  if (frames.has(id)) return frames.get(id);
  const workspace = getWorkspaceId();
  const frame = document.createElement('iframe');
  frame.hidden = true;
  frame.tabIndex = -1;
  frame.setAttribute('aria-hidden', 'true');
  frame.title = 'Learnium profile storage';
  frame.dataset.profileFrame = id;
  const url = new URL(import.meta.env.BASE_URL, location.origin);
  url.searchParams.set('learnium_context', `${workspace}:${id}`);

  let entry;
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => fail(new Error('Could not open this profile. Please try again.')), 20000);
    function cleanup() {
      clearTimeout(timer);
      window.removeEventListener('message', receive);
    }
    function fail(error) {
      cleanup();
      frame.remove();
      if (frames.get(id) === entry) frames.delete(id);
      reject(error);
    }
    function receive(event) {
      if (event.origin !== location.origin || event.source !== frame.contentWindow) return;
      if (event.data?.type === 'learnium-profile-ready') {
        const api = frame.contentWindow.learniumProfileBridge;
        if (!api || api.profile !== id || api.workspace !== workspace) {
          fail(new Error('Could not open the selected profile.'));
          return;
        }
        cleanup();
        resolve(api);
      } else if (event.data?.type === 'learnium-profile-error') {
        fail(new Error(event.data.message || 'Could not open this profile.'));
      }
    }
    window.addEventListener('message', receive);
    frame.addEventListener('error', () => fail(new Error('Could not open this profile.')));
  });
  entry = { frame, ready };
  frames.set(id, entry);
  frame.src = url.href;
  document.body.append(frame);
  return entry;
}

let localApi;

async function createApi() {
  const [backup, engine, syncStorage] = await Promise.all([
    import('./backup.js'),
    import('./sync/engine.js'),
    import('./sync/storage.js'),
  ]);
  return {
    profile: getCurrentProfileId(),
    workspace: getWorkspaceId(),
    exportData: () => backup.createBackupPayload(),
    async communityPublications() {
      const { getAll } = await import('./db.js');
      return (await getAll('challenges')).filter((row) => !row.deletedAt && row.communityPublication?.listingId).length;
    },
    async communityCopies(listingId) {
      const { getAll } = await import('./db.js');
      return (await getAll('challenges'))
        .filter((row) => !row.deletedAt && row.community?.listingId === listingId)
        .map((row) => ({ id: row.id, title: row.title, version: row.community.version }));
    },
    async addCommunityChallenge(pack, listing, allowDuplicate = false) {
      const { savePackage } = await import('./community/package.js');
      const challenge = await savePackage(pack, listing, { allowDuplicate: Boolean(allowDuplicate) });
      return { id: challenge.id, title: challenge.title };
    },
    validate: (data) => backup.validateProfileData(data),
    restore: (data, options) => backup.restoreProfileData(data, options),
    async sync(options = {}) {
      const result = await engine.syncEngine.sync(options);
      const { state } = await engine.getSyncState();
      return {
        ...result,
        conflicts: state ? Object.keys(state.conflicts || {}).length : 0,
        lastSyncAt: state?.lastSyncAt || null,
      };
    },
    async purgeChallenges(ids) {
      return engine.syncEngine.purgeChallenges(ids);
    },
    async resetSync() {
      await engine.withSyncLock(engine.resetSyncState);
      engine.requestFullScan();
    },
    async syncAccount() {
      const state = await syncStorage.getMeta('engine');
      return state?.accountId || null;
    },
    async automaticBackup(payload) {
      return backup.writeAutomaticBackup(payload);
    },
    async hasAutomaticBackup() {
      const { getSetting } = await import('./db.js');
      return Boolean(await getSetting('backupFolder'));
    },
    async close() {
      const { closeDatabase } = await import('./db.js');
      await closeDatabase();
      await syncStorage.closeSyncDatabases();
    },
  };
}

export async function startProfileBridge() {
  try {
    const { sessionAllowsCurrentWorkspace } = await import('./session.js');
    if (!sessionAllowsCurrentWorkspace()) throw new Error('This account is not open in this browser.');
    const [{ registerModules }, { default: modules }] = await Promise.all([
      import('./modules.js'),
      import('../modules/registry.js'),
    ]);
    registerModules(modules);
    window.learniumProfileBridge = await createApi();
    document.querySelector('#app-shell')?.remove();
    window.parent.postMessage({ type: 'learnium-profile-ready' }, location.origin);
  } catch (error) {
    window.parent.postMessage({ type: 'learnium-profile-error', message: error.message }, location.origin);
  }
}

export async function callProfile(id, method, ...args) {
  if (isBackgroundProfile()) throw new Error('This profile operation must start in the main window.');
  const profile = getProfile(id);
  if (!profile || profile.deleted) throw new Error('This profile no longer exists.');
  let api;
  if (id === getCurrentProfileId()) {
    localApi ||= createApi();
    api = await localApi;
  } else {
    api = await openFrame(id).ready;
  }
  if (getProfile(id)?.deleted) throw new Error('This profile no longer exists.');
  try {
    const result = await api[method](...args.map((arg) => structuredCloneSafe(arg)));
    return result === undefined ? undefined : structuredCloneSafe(result);
  } catch (error) {
    const copy = new Error(error?.message || 'The profile operation failed.');
    if (error?.code) copy.code = error.code;
    throw copy;
  }
}

function structuredCloneSafe(value) {
  // JSON backups and synchronisation results contain only portable values.
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

export async function closeProfileFrame(id) {
  const entry = frames.get(id);
  if (!entry) return;
  frames.delete(id);
  try {
    const api = await entry.ready;
    await api.close();
  } catch { /* The frame may already have closed. */ }
  entry.frame.remove();
}
