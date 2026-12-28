import {
  DEFAULT_PROFILE_ID, DEFAULT_PROFILE_LIMIT, MAIN_WORKSPACE, availableProfileName,
  getCurrentProfileId, getWorkspace, getWorkspaceId, isBackgroundProfile, listProfiles,
  listWorkspaceDetails, markProfileSynced, mergeRemoteProfiles, removeWorkspace,
  selectWorkspace, selectWorkspaceProfile, updateWorkspace, createWorkspace, workspaceKey,
} from './profiles.js';
import {
  accountRequest, cacheAccountState, currentAccountSession, getSession, saveSession, sessionId,
} from './session.js';
import { applyDriveState, getStoredConnection } from './sync/auth.js';
import { appendWorkspaceData, deleteWorkspaceDatabases, hasLearningData, readWorkspaceData } from './workspace-data.js';

const TRANSFER_KEY = 'learnium2-pending-transfer';
const sameEmail = (a, b) => Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());

function readTransfer() {
  try { return JSON.parse(localStorage.getItem(TRANSFER_KEY) || 'null'); }
  catch { return null; }
}

function portableProfiles(profiles) {
  return profiles.map(({ id, name, color, createdAt, updatedAt, deleted }) => ({
    id, name, color, createdAt: createdAt || '', updatedAt: updatedAt || '', deleted: Boolean(deleted),
  }));
}

export function reloadApp(message = '', hash = null) {
  if (message) {
    try { sessionStorage.setItem('learnium2-account-message', message); } catch { /* Optional message. */ }
  }
  if (hash !== null) {
    history.replaceState(null, '', `${location.pathname}${location.search}${hash}`);
  }
  location.reload();
  return new Promise(() => {});
}

function ownerFor(user) {
  return {
    id: user.id,
    name: user.name || '',
    email: user.email || '',
    learnium: true,
    ...(user.legacyId ? { legacyId: user.legacyId } : {}),
  };
}

function findAccountWorkspace(user) {
  const workspaces = listWorkspaceDetails();
  return workspaces.find((ws) => ws.owner?.id === user.id) ||
    workspaces.find((ws) => user.legacyId && ws.owner?.id === user.legacyId) ||
    workspaces.find((ws) => ws.owner && !ws.owner.learnium && sameEmail(ws.owner.email, user.email)) ||
    null;
}

async function guestHasData(workspace) {
  const ws = getWorkspace(workspace);
  if (!ws) return false;
  for (const profile of ws.profiles.filter((p) => !p.deleted)) {
    if (hasLearningData(await readWorkspaceData(workspace, profile.id))) return true;
  }
  return ws.profiles.filter((p) => !p.deleted).length > 1 ||
    ws.profiles.some((p) => !p.deleted && p.name !== 'My profile');
}

async function closeCurrentDatabases() {
  const [{ closeDatabase }, { closeSyncDatabases }] = await Promise.all([
    import('./db.js'), import('./sync/storage.js'),
  ]);
  await closeDatabase();
  await closeSyncDatabases();
}

export async function finishGuestTransfer(session = currentAccountSession()) {
  let transfer = readTransfer();
  if (!transfer || !session || transfer.accountId !== session.user.id) return false;
  const source = getWorkspace(transfer.source);
  const target = getWorkspace(transfer.target);
  if (!source || !target) {
    localStorage.removeItem(TRANSFER_KEY);
    return false;
  }

  if (!transfer.mappings) {
    const profiles = [];
    for (const profile of source.profiles.filter((p) => !p.deleted)) {
      const data = await readWorkspaceData(transfer.source, profile.id);
      if (hasLearningData(data) || profile.name !== 'My profile') profiles.push(profile);
    }
    const mappings = [];
    const targetProfiles = target.profiles.map((p) => ({ ...p }));
    const limit = target.limit === null ? null : target.limit || DEFAULT_PROFILE_LIMIT;
    const fallback = targetProfiles.find((p) => p.id === target.activeId && !p.deleted) ||
      targetProfiles.find((p) => !p.deleted);
    for (const profile of profiles) {
      let destination = fallback.id;
      let create = false;
      if (profiles.length > 1 && (limit === null || targetProfiles.filter((p) => !p.deleted).length < limit)) {
        destination = crypto.randomUUID();
        create = true;
        targetProfiles.push({
          id: destination,
          name: availableProfileName(profile.name, targetProfiles),
          color: profile.color,
        });
      }
      mappings.push({
        source: profile.id,
        target: destination,
        create,
        name: create ? targetProfiles[targetProfiles.length - 1].name : profile.name,
        color: profile.color,
      });
    }
    transfer = { ...transfer, mappings };
    localStorage.setItem(TRANSFER_KEY, JSON.stringify(transfer));
  }

  for (const mapping of transfer.mappings) {
    if (mapping.create) {
      updateWorkspace(transfer.target, (ws) => {
        if (!ws.profiles.some((p) => p.id === mapping.target)) {
          const timestamp = new Date().toISOString();
          ws.profiles.push({
            id: mapping.target,
            name: availableProfileName(mapping.name, ws.profiles),
            color: mapping.color || '#1d3558',
            createdAt: timestamp,
            updatedAt: timestamp,
            dirty: true,
          });
        }
      });
    }
    const data = await readWorkspaceData(transfer.source, mapping.source);
    data.settings = data.settings.filter((row) => row.key !== 'backupFolder' && row.key !== 'lastAutomaticBackupAt');
    await appendWorkspaceData(transfer.target, mapping.target, data, `${transfer.id}:${mapping.source}`);
  }

  // Hide the source before removing it, after every destination has been saved.
  updateWorkspace(transfer.source, (ws) => { ws.transferred = true; });
  if (transfer.source === getWorkspaceId()) await closeCurrentDatabases();
  try {
    await deleteWorkspaceDatabases(transfer.source, source.profiles);
    removeWorkspace(transfer.source);
  } catch (error) {
    console.warn('Could not remove transferred guest data:', error);
  }
  localStorage.removeItem(TRANSFER_KEY);
  return transfer.mappings.length > 0;
}

export async function establishAccount(data, serviceUrl, options = {}) {
  const previous = getSession();
  const user = data.user;
  let guestWorkspace = null;
  if (previous?.mode === 'guest') guestWorkspace = previous.workspace;
  else if (!previous) {
    // Earlier versions allowed local learning before signing in.
    const main = getWorkspace(MAIN_WORKSPACE);
    if (main && !main.owner && !main.transferred) guestWorkspace = MAIN_WORKSPACE;
  }

  // A deleted account's leftover copy must not be reused by a new account.
  for (const stale of listWorkspaceDetails()) {
    if (stale.id === options.workspace || !stale.owner?.learnium || stale.owner.id === user.id) continue;
    if (stale.owner.id === user.legacyId || !sameEmail(stale.owner.email, user.email)) continue;
    const { eraseWorkspace } = await import('./workspace-erase.js');
    await eraseWorkspace(stale.id, { accountId: stale.owner.id }).catch(() => {});
  }
  let workspace = options.workspace || findAccountWorkspace(user)?.id || null;
  let adopted = false;
  if (!workspace && data.created && guestWorkspace) {
    workspace = guestWorkspace;
    adopted = true;
  }
  if (!workspace) workspace = createWorkspace({ owner: ownerFor(user) });

  updateWorkspace(workspace, (ws) => {
    ws.owner = ownerFor(user);
    ws.guest = false;
    delete ws.transferred;
  });

  const session = {
    mode: 'account',
    id: sessionId(),
    workspace,
    token: data.session,
    serviceUrl,
    user,
    state: {},
  };
  saveSession(session);
  cacheAccountState(data, session.id);

  if (adopted) {
    const ws = getWorkspace(workspace);
    const profiles = portableProfiles(ws.profiles);
    // Give transferred guest profiles timestamps so their names are saved to the new account.
    const timestamp = new Date().toISOString();
    for (const profile of profiles) {
      if (!profile.updatedAt && (profile.name !== 'My profile' || profile.deleted)) profile.updatedAt = timestamp;
    }
    const active = ws.profiles.some((p) => p.id === ws.activeId && !p.deleted) ? ws.activeId : DEFAULT_PROFILE_ID;
    try {
      const state = await accountRequest('/sync', {
        method: 'POST',
        session: getSession(),
        body: { profiles, activeProfile: { id: active, updatedAt: timestamp } },
      });
      cacheAccountState(state, session.id);
    } catch {
      updateWorkspace(workspace, (current) => {
        for (const profile of current.profiles) {
          if (!profile.updatedAt) profile.updatedAt = timestamp;
          profile.dirty = true;
        }
      });
    }
  } else if (guestWorkspace && guestWorkspace !== workspace && await guestHasData(guestWorkspace)) {
    const existing = readTransfer();
    if (existing && existing.accountId !== user.id) {
      throw new Error('Another guest data transfer is unfinished. Sign in to that account to finish it.');
    }
    if (!existing) {
      localStorage.setItem(TRANSFER_KEY, JSON.stringify({
        id: crypto.randomUUID(),
        source: guestWorkspace,
        target: workspace,
        accountId: user.id,
        mappings: null,
      }));
    }
    // Apply the account's profiles before deciding where guest data belongs.
    await mergeWorkspaceProfiles(workspace, data.profiles || []);
    const target = getWorkspace(workspace);
    if (data.activeProfile && target.profiles.some((p) => p.id === data.activeProfile && !p.deleted)) {
      updateWorkspace(workspace, (ws) => { ws.activeId = data.activeProfile; });
    }
    const transferred = await finishGuestTransfer(getSession());
    if (transferred) {
      try { sessionStorage.setItem('learnium2-account-message', 'Your guest data was added to your Learnium account.'); } catch { /* Optional. */ }
    }
  } else if (guestWorkspace && guestWorkspace !== workspace) {
    // An empty guest workspace contains nothing to transfer.
    const guest = getWorkspace(guestWorkspace);
    if (guest && guestWorkspace !== MAIN_WORKSPACE) {
      if (guestWorkspace === getWorkspaceId()) await closeCurrentDatabases();
      await deleteWorkspaceDatabases(guestWorkspace, guest.profiles).catch(() => {});
      removeWorkspace(guestWorkspace);
    }
  }

  const current = getSession();
  await mergeWorkspaceProfiles(workspace, current.state.profiles || []);
  await applyDriveState(current.state, workspace);
  const ws = getWorkspace(workspace);
  const active = current.state.activeProfile;
  selectWorkspace(workspace);
  if (active && ws.profiles.some((p) => p.id === active && !p.deleted)) selectWorkspaceProfile(workspace, active);
  try {
    localStorage.setItem(workspaceKey('learnium2-active-profile-seen', workspace), current.state.activeProfileUpdatedAt || '');
    if (data.created) sessionStorage.setItem('learnium2-show-setup', '1');
  } catch { /* Optional interface state. */ }
  return reloadApp('', options.hash ?? location.hash);
}

async function mergeWorkspaceProfiles(workspace, remoteProfiles) {
  if (workspace === getWorkspaceId()) return mergeRemoteProfiles(remoteProfiles);
  updateWorkspace(workspace, (ws) => {
    for (const remote of remoteProfiles) {
      const local = ws.profiles.find((p) => p.id === remote.id);
      if (local?.deleted) continue;
      const remoteTime = Date.parse(remote.updatedAt || '') || 0;
      const localTime = Date.parse(local?.updatedAt || '') || 0;
      if (local && !remote.deleted && remoteTime <= localTime) continue;
      const others = ws.profiles.filter((p) => p.id !== remote.id);
      const value = { ...portableProfiles([remote])[0], name: availableProfileName(remote.name, others), dirty: false };
      if (local) Object.assign(local, value);
      else ws.profiles.push(value);
    }
    if (!ws.profiles.some((p) => p.id === ws.activeId && !p.deleted)) {
      ws.activeId = ws.profiles.find((p) => !p.deleted)?.id || DEFAULT_PROFILE_ID;
    }
  });
}

let syncing = null;
let syncAgain = false;

export function pendingActiveProfileKey() {
  return workspaceKey('learnium2-pending-active-profile');
}

export async function rememberActiveProfile(id, { wait = true } = {}) {
  const session = currentAccountSession();
  if (!session) return;
  const value = { id, updatedAt: new Date().toISOString() };
  localStorage.setItem(pendingActiveProfileKey(), JSON.stringify(value));
  if (!wait) return;
  try {
    await Promise.race([
      syncCloudAccount(),
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]);
  } catch { /* Retried when the app opens again. */ }
}

export function syncCloudAccount(extra = {}) {
  if (!currentAccountSession() || isBackgroundProfile()) return Promise.resolve(null);
  if (syncing) {
    syncAgain = true;
    return syncing.then((result) => Object.keys(extra).length ? syncCloudAccount(extra) : result);
  }
  syncing = (async () => {
    const session = currentAccountSession();
    let result = null;
    let bodyExtra = extra;
    do {
      syncAgain = false;
      const local = listProfiles({ includeDeleted: true });
      let activeProfile;
      try { activeProfile = JSON.parse(localStorage.getItem(pendingActiveProfileKey()) || 'null'); } catch { activeProfile = null; }
      const profiles = portableProfiles(local).filter((p) => {
        const remote = currentAccountSession()?.state?.profiles?.find((item) => item.id === p.id);
        return !remote || p.deleted !== Boolean(remote.deleted) ||
          (Date.parse(p.updatedAt || '') || 0) > (Date.parse(remote.updatedAt || '') || 0);
      });
      const hasChanges = profiles.length || activeProfile || Object.keys(bodyExtra).length;
      result = hasChanges
        ? await accountRequest('/sync', {
          method: 'POST',
          session,
          body: { profiles, ...(activeProfile ? { activeProfile } : {}), ...(currentAccountSession()?.state?.resetAt ? { resetAt: currentAccountSession().state.resetAt } : {}), ...bodyExtra },
        })
        : await accountRequest('', { session });
      bodyExtra = {};
      if (currentAccountSession()?.id !== session.id) return null;
      if (activeProfile && localStorage.getItem(pendingActiveProfileKey()) === JSON.stringify(activeProfile)) {
        localStorage.removeItem(pendingActiveProfileKey());
      }
      cacheAccountState(result, session.id);
      await mergeRemoteProfiles(result.profiles || []);
      for (const profile of listProfiles({ includeDeleted: true })) {
        const remote = result.profiles.find((p) => p.id === profile.id);
        if (remote && remote.name === profile.name && Boolean(remote.deleted) === Boolean(profile.deleted) &&
            (Date.parse(remote.updatedAt || '') || 0) >= (Date.parse(profile.updatedAt || '') || 0)) {
          markProfileSynced(profile.id, profile.updatedAt);
        }
      }
      await applyDriveState(result);
      window.dispatchEvent(new Event('learnium-drive-status'));
    } while (syncAgain && currentAccountSession()?.id === session.id);
    return result;
  })().finally(() => { syncing = null; });
  return syncing;
}

export function remoteActiveProfileToOpen() {
  const session = currentAccountSession();
  if (!session?.state || localStorage.getItem(pendingActiveProfileKey())) return null;
  const key = workspaceKey('learnium2-active-profile-seen');
  const seen = localStorage.getItem(key) || '';
  const remote = session.state.activeProfileUpdatedAt || '';
  if (!remote || remote === seen) return null;
  localStorage.setItem(key, remote);
  const id = session.state.activeProfile;
  if (id && id !== getCurrentProfileId() && listProfiles().some((p) => p.id === id)) return id;
  return null;
}

export async function findLegacyConnection() {
  const workspaces = listWorkspaceDetails();
  workspaces.sort((a, b) => Number(b.id === getWorkspaceId()) - Number(a.id === getWorkspaceId()));
  for (const ws of workspaces) {
    if (ws.guest || ws.transferred) continue;
    const connection = await getStoredConnection(ws.id);
    if (connection?.credential && !connection.managed) return { workspace: ws.id, connection };
  }
  return null;
}
