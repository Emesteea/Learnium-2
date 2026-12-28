// Change DEFAULT_PROFILE_LIMIT to allow more profiles. Use null for unlimited profiles.
// A future paid plan can call setProfileLimit() for the current account.
export const DEFAULT_PROFILE_LIMIT = 3;
export const DEFAULT_PROFILE_ID = 'default';
export const MAIN_WORKSPACE = 'main';

const REGISTRY_KEY = 'learnium2-profiles';
const TAB_KEY = 'learnium2-active-profile';
const COLORS = ['#1d3558', '#287d68', '#9a5278', '#a36325', '#5263a8', '#397b91'];

let memoryRegistry = null;
const listeners = new Set();

function uuid() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function initialWorkspace() {
  return {
    profiles: [{ id: DEFAULT_PROFILE_ID, name: 'My profile', createdAt: '', updatedAt: '', color: COLORS[0] }],
    activeId: DEFAULT_PROFILE_ID,
    owner: null,
  };
}

function readRegistry() {
  try {
    const raw = globalThis.localStorage?.getItem(REGISTRY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.workspaces?.[MAIN_WORKSPACE]) return parsed;
    }
  } catch {
    if (memoryRegistry) return memoryRegistry;
  }
  return memoryRegistry || { version: 1, activeWorkspace: MAIN_WORKSPACE, workspaces: { [MAIN_WORKSPACE]: initialWorkspace() } };
}

function saveRegistry(registry) {
  try {
    if (globalThis.localStorage) {
      globalThis.localStorage.setItem(REGISTRY_KEY, JSON.stringify(registry));
    } else {
      memoryRegistry = registry;
    }
  } catch (error) {
    throw new Error('Learnium could not save your profiles. Allow browser storage and try again.', { cause: error });
  }
  for (const listener of listeners) listener();
}

export function validProfileId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(id);
}

function initialContext() {
  const registry = readRegistry();
  let workspace = registry.workspaces[registry.activeWorkspace] ? registry.activeWorkspace : MAIN_WORKSPACE;
  let profile = registry.workspaces[workspace].activeId;
  try {
    const params = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
    const context = params?.get('learnium_context');
    if (context && typeof window !== 'undefined' && window.parent !== window) {
      const [w, p] = context.split(':');
      if (registry.workspaces[w] && validProfileId(p)) return { workspace: w, profile: p, background: true };
    }
    const saved = JSON.parse(globalThis.sessionStorage?.getItem(TAB_KEY) || 'null');
    if (saved && registry.workspaces[saved.workspace]) {
      workspace = saved.workspace;
      profile = saved.profile;
    }
  } catch { /* Use the default context when browser storage is unavailable. */ }
  const profiles = registry.workspaces[workspace].profiles.filter((p) => !p.deleted);
  if (!profiles.some((p) => p.id === profile)) profile = profiles[0]?.id || DEFAULT_PROFILE_ID;
  return { workspace, profile, background: false };
}

const context = initialContext();

export function getWorkspaceId() { return context.workspace; }
export function getCurrentProfileId() { return context.profile; }
export function isBackgroundProfile() { return context.background; }

function persistTab(selection = context) {
  if (context.background) return;
  try {
    globalThis.sessionStorage?.setItem(TAB_KEY, JSON.stringify({ workspace: selection.workspace, profile: selection.profile }));
  } catch { /* The global selection remains available. */ }
}
persistTab();

function workspaceData(registry = readRegistry(), workspace = context.workspace) {
  return registry.workspaces[workspace] || initialWorkspace();
}

export function listProfiles({ includeDeleted = false } = {}) {
  return workspaceData().profiles.filter((p) => includeDeleted || !p.deleted).map((p) => ({ ...p }));
}

export function getProfile(id = context.profile) {
  return listProfiles({ includeDeleted: true }).find((p) => p.id === id) || null;
}

export function getCurrentProfile() {
  return getProfile(context.profile) || { id: context.profile, name: 'My profile', color: COLORS[0] };
}

export function dataDatabaseName(profile = context.profile, workspace = context.workspace) {
  if (workspace === MAIN_WORKSPACE) {
    return profile === DEFAULT_PROFILE_ID ? 'chess-notebook-local' : `learnium-2-profile-${profile}`;
  }
  return `learnium-2-workspace-${workspace}-profile-${profile}`;
}

export function syncDatabaseName(profile = context.profile, workspace = context.workspace) {
  if (workspace === MAIN_WORKSPACE) {
    return profile === DEFAULT_PROFILE_ID ? 'learnium-2-sync' : `learnium-2-sync-${profile}`;
  }
  return `learnium-2-workspace-${workspace}-sync-${profile}`;
}

export function workspaceKey(key, workspace = context.workspace) {
  return workspace === MAIN_WORKSPACE ? key : `${key}:${workspace}`;
}

export function profileKey(key, profile = context.profile) {
  if (context.workspace === MAIN_WORKSPACE && profile === DEFAULT_PROFILE_ID) return key;
  return `${key}:${context.workspace}:${profile}`;
}

export function getProfileLimit() {
  const limit = workspaceData().limit;
  return limit === null || (Number.isInteger(limit) && limit >= 1) ? limit : DEFAULT_PROFILE_LIMIT;
}

export function setProfileLimit(limit) {
  if (limit !== null && (!Number.isInteger(limit) || limit < 1)) throw new Error('Invalid profile limit.');
  const registry = readRegistry();
  registry.workspaces[context.workspace].limit = limit;
  saveRegistry(registry);
}

export function canCreateProfile(count = 1) {
  const limit = getProfileLimit();
  return limit === null || listProfiles().length + count <= limit;
}

export function assertProfileCapacity(count = 1) {
  if (!canCreateProfile(count)) {
    throw new Error(`You can have up to ${getProfileLimit()} profiles. Restore into an existing profile or delete a profile to free a place.`);
  }
}

function normalizedName(name) {
  return String(name || '').trim().replace(/\s+/g, ' ');
}

export function validateProfileName(name, excludeId = null, profiles = listProfiles()) {
  const value = normalizedName(name);
  if (!value) throw new Error('Enter a profile name.');
  if (value.length > 40) throw new Error('Profile names can contain up to 40 characters.');
  if (profiles.some((p) => !p.deleted && p.id !== excludeId && normalizedName(p.name).toLocaleLowerCase() === value.toLocaleLowerCase())) {
    throw new Error(`A profile named “${value}” already exists. Choose a different name.`);
  }
  return value;
}

export function availableProfileName(name, profiles = listProfiles(), excludeId = null) {
  const base = normalizedName(name).slice(0, 40) || 'Profile';
  let candidate = base;
  let index = 2;
  while (profiles.some((p) => !p.deleted && p.id !== excludeId && normalizedName(p.name).toLocaleLowerCase() === candidate.toLocaleLowerCase())) {
    const suffix = ` (${index++})`;
    candidate = base.slice(0, 40 - suffix.length) + suffix;
  }
  return candidate;
}

function nextTimestamp(previous) {
  const now = Date.now();
  const before = Date.parse(previous || '') || 0;
  return new Date(Math.max(now, before + 1)).toISOString();
}

async function withProfileLock(callback) {
  if (globalThis.navigator?.locks) return navigator.locks.request(workspaceKey('learnium-2-profiles'), callback);
  return callback();
}

export async function createProfile(name) {
  return withProfileLock(() => {
    assertProfileCapacity();
    const value = validateProfileName(name);
    const registry = readRegistry();
    const ws = registry.workspaces[context.workspace];
    const now = new Date().toISOString();
    const used = new Set(ws.profiles.filter((p) => !p.deleted).map((p) => p.color));
    const profile = {
      id: uuid(),
      name: value,
      color: COLORS.find((color) => !used.has(color)) || COLORS[ws.profiles.length % COLORS.length],
      createdAt: now,
      updatedAt: now,
      dirty: true,
    };
    ws.profiles.push(profile);
    saveRegistry(registry);
    return { ...profile };
  });
}

export async function createProfiles(names) {
  return withProfileLock(() => {
    assertProfileCapacity(names.length);
    const registry = readRegistry();
    const ws = registry.workspaces[context.workspace];
    const created = [];
    for (const name of names) {
      const value = validateProfileName(name, null, ws.profiles);
      const now = new Date().toISOString();
      const used = new Set(ws.profiles.filter((p) => !p.deleted).map((p) => p.color));
      const profile = {
        id: uuid(), name: value,
        color: COLORS.find((color) => !used.has(color)) || COLORS[ws.profiles.length % COLORS.length],
        createdAt: now, updatedAt: now, dirty: true,
      };
      ws.profiles.push(profile);
      created.push({ ...profile });
    }
    saveRegistry(registry);
    return created;
  });
}

export async function renameProfile(id, name) {
  return withProfileLock(() => {
    const value = validateProfileName(name, id);
    const registry = readRegistry();
    const profile = registry.workspaces[context.workspace].profiles.find((p) => p.id === id && !p.deleted);
    if (!profile) throw new Error('This profile no longer exists.');
    profile.name = value;
    profile.updatedAt = nextTimestamp(profile.updatedAt);
    profile.dirty = true;
    saveRegistry(registry);
    return { ...profile };
  });
}

export async function deleteProfile(id) {
  return withProfileLock(() => {
    const registry = readRegistry();
    const ws = registry.workspaces[context.workspace];
    const active = ws.profiles.filter((p) => !p.deleted);
    if (active.length <= 1) throw new Error('Keep at least one profile.');
    const profile = active.find((p) => p.id === id);
    if (!profile) throw new Error('This profile no longer exists.');
    profile.deleted = true;
    profile.updatedAt = nextTimestamp(profile.updatedAt);
    profile.dirty = true;
    if (ws.activeId === id) ws.activeId = active.find((p) => p.id !== id).id;
    saveRegistry(registry);
  });
}

export function newProfile(source = null) {
  const now = new Date().toISOString();
  return {
    id: uuid(), name: source?.name || 'My profile', color: source?.color || COLORS[0],
    createdAt: now, updatedAt: now,
  };
}

// Retire profiles and optionally add a replacement in one change.
export async function replaceProfiles(ids, replacement = null) {
  return withProfileLock(() => {
    const registry = readRegistry();
    const ws = registry.workspaces[context.workspace];
    for (const profile of ws.profiles) {
      if (profile.deleted || !ids.includes(profile.id)) continue;
      profile.deleted = true;
      profile.updatedAt = nextTimestamp(profile.updatedAt);
      profile.dirty = true;
    }
    if (replacement) ws.profiles.push({ ...replacement, dirty: true });
    if (!ws.profiles.some((p) => !p.deleted)) ws.profiles.push({ ...newProfile(), dirty: true });
    ws.activeId = replacement?.id || ws.profiles.find((p) => !p.deleted).id;
    saveRegistry(registry);
    return ws.activeId;
  });
}

export function selectProfile(id) {
  const profile = getProfile(id);
  if (!profile || profile.deleted) throw new Error('This profile no longer exists.');
  const registry = readRegistry();
  registry.workspaces[context.workspace].activeId = id;
  registry.activeWorkspace = context.workspace;
  saveRegistry(registry);
  // Keep this page bound to its original data until the browser reloads.
  persistTab({ workspace: context.workspace, profile: id });
}

// Merge metadata received from the account's Google Drive.
export async function mergeRemoteProfiles(remoteProfiles) {
  return withProfileLock(() => {
    const registry = readRegistry();
    const ws = registry.workspaces[context.workspace];
    let changed = false;
    for (const remote of remoteProfiles) {
      if (!remote || !validProfileId(remote.id) || typeof remote.name !== 'string' || !normalizedName(remote.name)) continue;
      const local = ws.profiles.find((p) => p.id === remote.id);
      const remoteTime = Date.parse(remote.updatedAt || '') || 0;
      const localTime = Date.parse(local?.updatedAt || '') || 0;
      if (local) {
        if (local.deleted) {
          // Deletion is permanent for this profile identifier.
          continue;
        }
        if (!remote.deleted && remoteTime <= localTime) continue;
      }
      const others = ws.profiles.filter((p) => p.id !== remote.id);
      const merged = {
        id: remote.id,
        name: availableProfileName(remote.name, others),
        color: /^#[0-9a-f]{6}$/i.test(remote.color || '') ? remote.color : COLORS[0],
        createdAt: remote.createdAt || '',
        updatedAt: remote.updatedAt || '',
        deleted: Boolean(remote.deleted),
        dirty: false,
      };
      if (merged.name !== remote.name && !merged.deleted) {
        merged.dirty = true;
        merged.updatedAt = nextTimestamp(merged.updatedAt);
      }
      if (local) Object.assign(local, merged);
      else ws.profiles.push(merged);
      changed = true;
    }
    const active = ws.profiles.filter((p) => !p.deleted);
    if (!active.length) {
      // Concurrent deletions on different devices must still leave a usable profile.
      const now = new Date().toISOString();
      ws.profiles.push({ id: uuid(), name: 'My profile', color: COLORS[0], createdAt: now, updatedAt: now, dirty: true });
      changed = true;
    }
    if (!ws.profiles.some((p) => p.id === ws.activeId && !p.deleted)) {
      ws.activeId = ws.profiles.find((p) => !p.deleted).id;
    }
    if (changed) saveRegistry(registry);
    return changed;
  });
}

export function markProfileSynced(id, updatedAt) {
  const registry = readRegistry();
  const profile = registry.workspaces[context.workspace].profiles.find((p) => p.id === id);
  if (profile && profile.updatedAt === updatedAt && profile.dirty) {
    profile.dirty = false;
    saveRegistry(registry);
  }
}

export function markAllProfilesDirty() {
  const registry = readRegistry();
  for (const profile of registry.workspaces[context.workspace].profiles) {
    if (profile.id !== DEFAULT_PROFILE_ID || profile.updatedAt) profile.dirty = true;
  }
  saveRegistry(registry);
}

export function getWorkspaceOwner() {
  return workspaceData().owner || null;
}

export function setWorkspaceOwner(owner, workspace = context.workspace) {
  const registry = readRegistry();
  const current = registry.workspaces[workspace].owner;
  if (JSON.stringify(current || null) === JSON.stringify(owner || null)) return;
  registry.workspaces[workspace].owner = owner;
  saveRegistry(registry);
}

export function listWorkspaces() {
  const registry = readRegistry();
  return Object.entries(registry.workspaces).map(([id, ws]) => ({ id, owner: ws.owner || null, guest: Boolean(ws.guest) }));
}

export function selectWorkspace(id) {
  const registry = readRegistry();
  const ws = registry.workspaces[id];
  if (!ws) throw new Error('This account is not available on this device.');
  registry.activeWorkspace = id;
  saveRegistry(registry);
  const profile = ws.profiles.find((p) => p.id === ws.activeId && !p.deleted)?.id || ws.profiles.find((p) => !p.deleted).id;
  persistTab({ workspace: id, profile });
}

export function createWorkspace({ owner = null, guest = false } = {}) {
  const registry = readRegistry();
  const id = uuid();
  registry.workspaces[id] = { ...initialWorkspace(), owner, guest };
  saveRegistry(registry);
  return id;
}

export function getWorkspace(id = context.workspace) {
  const ws = readRegistry().workspaces[id];
  return ws ? structuredClone(ws) : null;
}

export function listWorkspaceDetails() {
  return Object.entries(readRegistry().workspaces).map(([id, ws]) => ({ id, ...structuredClone(ws) }));
}

export function updateWorkspace(id, update) {
  const registry = readRegistry();
  const ws = registry.workspaces[id];
  if (!ws) throw new Error('This account is not available on this device.');
  update(ws);
  saveRegistry(registry);
  return structuredClone(ws);
}

export function removeWorkspace(id) {
  const registry = readRegistry();
  if (!registry.workspaces[id]) return;
  if (id === MAIN_WORKSPACE) {
    registry.workspaces[id] = { ...initialWorkspace(), transferred: true };
  } else {
    delete registry.workspaces[id];
  }
  if (!registry.workspaces[registry.activeWorkspace]) registry.activeWorkspace = MAIN_WORKSPACE;
  saveRegistry(registry);
}

export function selectWorkspaceProfile(workspace, profile) {
  const registry = readRegistry();
  const ws = registry.workspaces[workspace];
  if (!ws?.profiles.some((p) => p.id === profile && !p.deleted)) return;
  ws.activeId = profile;
  registry.activeWorkspace = workspace;
  saveRegistry(registry);
  persistTab({ workspace, profile });
}

export function onProfilesChanged(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', (event) => {
    if (event.key === REGISTRY_KEY) for (const listener of listeners) listener({ remoteTab: true });
  });
}
